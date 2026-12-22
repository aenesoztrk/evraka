import sharp from "sharp";
import { BaseDocumentReader } from "./BaseDocumentReader.js";
import { parsePlainText } from "./fieldParser.js";
import { createOcrWorker } from "../../utils/ocr.js";
import { stampTextDetected } from "./approvalLayout.js";
import { createScanState, fillFromTextLines, isReliableScan, ocrSource, scanFormPage, wordSource } from "./formScanner.js";
import { recognizeWithVision, visionEnabled } from "../../utils/visionOcr.js";
import { pageToPng, preparePage } from "./pageImage.js";

async function calculateInkRatio(buffer, leftRatio, topRatio, widthRatio, heightRatio, { masks = [], ignoreRuleLines = false } = {}) {
  const image = sharp(buffer).flatten({ background: "#ffffff" }).greyscale();
  const metadata = await image.metadata();
  const left = Math.max(0, Math.floor(metadata.width * leftRatio));
  const top = Math.max(0, Math.floor(metadata.height * topRatio));
  const width = Math.max(1, Math.min(metadata.width - left, Math.floor(metadata.width * widthRatio)));
  const height = Math.max(1, Math.min(metadata.height - top, Math.floor(metadata.height * heightRatio)));
  const { data, info } = await image.extract({ left, top, width, height }).raw().toBuffer({ resolveWithObject: true });
  const masked = (x, y) => masks.some((box) => {
    const pixelX = (left + x) / metadata.width;
    const pixelY = (top + y) / metadata.height;
    return pixelX >= box.left && pixelX <= box.right && pixelY >= box.top && pixelY <= box.bottom;
  });
  const dark = new Uint8Array(info.width * info.height);
  const columnTotals = new Uint32Array(info.width);
  const rowTotals = new Uint32Array(info.height);
  for (let y = 0; y < info.height; y += 1) {
    for (let x = 0; x < info.width; x += 1) {
      if (data[(y * info.width + x) * info.channels] < 165 && (!masks.length || !masked(x, y))) {
        dark[y * info.width + x] = 1;
        columnTotals[x] += 1;
        rowTotals[y] += 1;
      }
    }
  }
  const ruleColumn = (x) => ignoreRuleLines && columnTotals[x] > info.height * 0.6;
  const ruleRow = (y) => ignoreRuleLines && rowTotals[y] > info.width * 0.6;
  let count = 0;
  for (let y = 0; y < info.height; y += 1) {
    if (ruleRow(y)) continue;
    for (let x = 0; x < info.width; x += 1) if (dark[y * info.width + x] && !ruleColumn(x)) count += 1;
  }
  return count / (info.width * info.height);
}

const regionArgs = (region) => [region.left, region.top, region.right - region.left, region.bottom - region.top];

async function analyzeLocatedRegions(buffer, layout) {
  const ink = (region, masks = []) => (region ? calculateInkRatio(buffer, ...regionArgs(region), { masks, ignoreRuleLines: true }) : Promise.resolve(0));
  const stampBoxes = (layout.employerTextBoxes || [])
    .filter((box) => !layout.employerSignatureText?.includes(box.text))
    .map((box) => ({ left: box.left - 0.004, right: box.right + 0.004, top: box.top - 0.004, bottom: box.bottom + 0.005 }));
  const [studentInk, advisorInk, employerInk, employerSignatureInk] = await Promise.all([
    ink(layout.student), ink(layout.advisor), ink(layout.employer), ink(layout.employer, stampBoxes),
  ]);
  const stampText = stampTextDetected(layout.employerStampText);
  return {
    approvalAnalysisAvailable: true,
    approvalLayout: "pdf-text-positions",
    approvalRegions: { studentInk, advisorInk, employerInk, employerSignatureInk },
    studentApprovalSignal: Boolean(layout.student) && studentInk > 0.01,
    advisorApprovalSignal: Boolean(layout.advisor) && advisorInk > 0.01,
    employerSignatureSignal: Boolean(layout.employerSignatureText?.length) || employerSignatureInk > 0.004,
    employerStampSignal: stampText || employerInk > 0.12,
    employerStampText: layout.employerStampText,
  };
}

export async function analyzeApprovalRegions(buffer, { continuationPage = false, layout = null } = {}) {
  if (layout?.employer || layout?.student || layout?.advisor) return analyzeLocatedRegions(buffer, layout);
  const studentRegion = continuationPage
    ? [0.24, 0.01, 0.26, 0.11]
    : [0.27, 0.88, 0.23, 0.10];
  const [studentInk, advisorInk, employerInk] = await Promise.all([
    calculateInkRatio(buffer, ...studentRegion),
    calculateInkRatio(buffer, 0.54, 0.88, 0.27, 0.10),
    calculateInkRatio(buffer, 0.52, 0.72, 0.36, 0.12),
  ]);
  return {
    approvalAnalysisAvailable: true,
    approvalLayout: "fixed-regions",
    approvalRegions: { studentInk, advisorInk, employerInk },
    studentApprovalSignal: studentInk > 0.026,
    advisorApprovalSignal: advisorInk > 0.026,
    employerSignatureSignal: employerInk > 0.024,
    employerStampSignal: employerInk > 0.12,
  };
}

export function mergeApprovalMeta(items) {
  const analyzed = items.filter((item) => item?.approvalAnalysisAvailable);
  const located = analyzed.filter((item) => item.approvalLayout !== "fixed-regions");
  const available = located.length ? located : analyzed;
  if (!available.length) return { approvalAnalysisAvailable: false };
  const regionKeys = [...new Set(available.flatMap((item) => Object.keys(item.approvalRegions || {})))];
  return {
    approvalAnalysisAvailable: true,
    approvalLayout: available[0].approvalLayout,
    approvalRegions: Object.fromEntries(regionKeys.map((key) => [key, Math.max(...available.map((item) => item.approvalRegions?.[key] ?? 0))])),
    studentApprovalSignal: available.some((item) => item.studentApprovalSignal),
    advisorApprovalSignal: available.some((item) => item.advisorApprovalSignal),
    employerSignatureSignal: available.some((item) => item.employerSignatureSignal),
    employerStampSignal: available.some((item) => item.employerStampSignal),
  };
}

const average = (values) => (values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : undefined);

export async function readScannedPages(pages) {
  let worker = null;
  const getWorker = async () => { worker ||= await createOcrWorker(); return worker; };
  let visionError = visionEnabled() ? null : undefined;
  try {
    const state = createScanState();
    const prepared = [];
    const visionTexts = [];
    for (const buffer of pages) {
      const page = await preparePage(buffer);
      prepared.push(page);
      let source = null;
      if (visionError === null) {
        try {
          const result = await recognizeWithVision(await pageToPng(page));
          visionTexts.push(result.text);
          source = wordSource(page, result.words, getWorker);
        } catch (error) {
          visionError = error.message;
          console.error("Google Cloud Vision kullanılamadı, Tesseract ile devam ediliyor:", error.message);
        }
      }
      await scanFormPage(source || ocrSource(await getWorker(), page), page, state);
      if (source) fillFromTextLines(state, page, source.words);
    }
    const engine = visionTexts.length === pages.length ? "google-vision" : visionTexts.length ? "mixed" : "tesseract";
    const reliable = isReliableScan(state);
    const texts = [];
    const confidences = [];
    if (engine === "google-vision") texts.push(...visionTexts);
    else {
      const ocr = await getWorker();
      await ocr.setParameters({ tessedit_pageseg_mode: "11", tessedit_char_whitelist: "", preserve_interword_spaces: "1" });
      for (const page of reliable ? prepared.slice(0, 1) : prepared) {
        const result = await ocr.recognize(await pageToPng(page));
        texts.push(result.data.text);
        confidences.push(result.data.confidence);
      }
    }
    const fixed = state.approvals.length ? [] : await Promise.all(prepared.map(async (page, index) => analyzeApprovalRegions(await pageToPng(page), { continuationPage: index > 0 })));
    return {
      data: reliable ? state.data : parsePlainText(texts.join("\n")),
      text: [...texts, ...state.texts].join("\n"),
      meta: {
        ocrEngine: engine,
        ...(visionError ? { ocrFallbackReason: visionError } : {}),
        layout: reliable ? "table-cells" : "plain-text",
        confidence: average(reliable || !confidences.length ? state.confidences : confidences),
        processedPages: pages.length,
        ...mergeApprovalMeta([...state.approvals, ...fixed]),
      },
    };
  } finally {
    if (worker) await worker.terminate();
  }
}

export class ImageOcrReader extends BaseDocumentReader {
  async read(file) {
    const { data, text, meta } = await readScannedPages([file.buffer]);
    return { data, text, meta: { method: meta.ocrEngine === "google-vision" ? "vision-ocr" : "tesseract-ocr", ...meta } };
  }
}
