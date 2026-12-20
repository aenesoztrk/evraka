import pdfParse from "pdf-parse";
import { pdf } from "pdf-to-img";
import { BaseDocumentReader } from "./BaseDocumentReader.js";
import { parsePlainText } from "./fieldParser.js";
import { createScanState, isReliableScan, scanFormPage, textLayerSource } from "./formScanner.js";
import { analyzeApprovalRegions, mergeApprovalMeta, readScannedPages } from "./ImageOcrReader.js";
import { createOcrWorker } from "../../utils/ocr.js";
import { layoutFromTextItems, readPdfTextPages } from "./approvalLayout.js";
import { preparePage } from "./pageImage.js";

const maximumPages = 5;

async function renderPages(buffer) {
  const document = await pdf(`data:application/pdf;base64,${buffer.toString("base64")}`, { scale: 2.8 });
  const images = [];
  try {
    for await (const image of document) {
      images.push(image);
      if (images.length >= maximumPages) break;
    }
  } finally {
    await document.destroy();
  }
  return images;
}

function mergeFields(target, source) {
  const output = { ...target };
  for (const [key, value] of Object.entries(source)) output[key] = value && typeof value === "object" ? mergeFields(output[key] || {}, value) : value;
  return output;
}

export class PdfReader extends BaseDocumentReader {
  async read(file, { allowOcr = true, analyzeApprovals = true } = {}) {
    const parsed = await pdfParse(file.buffer);
    const base = { pages: parsed.numpages, info: parsed.info };
    if (parsed.text.trim().length >= 80) return this.#readTextLayer(file.buffer, parsed.text, base, analyzeApprovals);
    if (!allowOcr) {
      return { data: {}, text: parsed.text, meta: { ...base, method: "pdf-ocr-deferred", processedPages: 0, requiresOcr: true, approvalAnalysisAvailable: false } };
    }
    const { data, text, meta } = await readScannedPages(await renderPages(file.buffer));
    return { data, text, meta: { ...base, method: "pdf-tesseract-ocr", ...meta } };
  }

  /** Metni PDF'in kendisinden alır; hangi değerin hangi alana ait olduğunu tablo hücrelerinden belirler. */
  async #readTextLayer(buffer, text, base, analyzeApprovals) {
    const textPages = await readPdfTextPages(buffer, maximumPages);
    const images = await renderPages(buffer);
    const state = createScanState();
    const fallbackApprovals = [];
    let worker = null;
    const getWorker = async () => { worker ||= await createOcrWorker(); return worker; };
    try {
      for (const [index, image] of images.entries()) {
        const textPage = textPages[index];
        const page = await preparePage(image, { deskew: false });
        const located = state.approvals.length;
        if (textPage) await scanFormPage(textLayerSource(page, textPage, getWorker), page, state);
        if (analyzeApprovals && state.approvals.length === located) {
          fallbackApprovals.push(await analyzeApprovalRegions(image, { continuationPage: index > 0, layout: textPage ? layoutFromTextItems(textPage.items, textPage.viewport) : null }));
        }
      }
    } finally {
      if (worker) await worker.terminate();
    }
    const plain = parsePlainText(text);
    const approvals = analyzeApprovals ? mergeApprovalMeta([...state.approvals, ...fallbackApprovals]) : { approvalAnalysisAvailable: false };
    return {
      data: isReliableScan(state) ? mergeFields(plain, state.data) : plain,
      text,
      meta: { ...base, method: analyzeApprovals ? "pdf-text-visual-approval" : "pdf-text", processedPages: images.length, ...approvals },
    };
  }
}
