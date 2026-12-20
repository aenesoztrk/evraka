import JSZip from "jszip";
import * as cheerio from "cheerio";
import sharp from "sharp";
import { normalizeText } from "../../utils/normalization.js";
import { createOcrWorker } from "../../utils/ocr.js";
import { stampTextDetected } from "./approvalLayout.js";

// Word belgesinde imza ve kaşe hücreye resim ya da metin olarak eklenir. Onay hücreleri belge XML'inden
// bulunur; hücredeki resim sayısı ve etiket dışındaki metin değerlendirilir.

async function imageHasStampText(buffers) {
  const worker = await createOcrWorker();
  try {
    await worker.setParameters({ tessedit_pageseg_mode: "11" });
    for (const buffer of buffers) {
      const image = await sharp(buffer).flatten({ background: "#ffffff" }).resize({ width: 1000 }).greyscale().normalize().withMetadata({ density: 200 }).png().toBuffer().catch(() => null);
      if (!image) continue;
      const { data } = await worker.recognize(image);
      if (stampTextDetected(data.text.split("\n")) || /\d{10}/.test(data.text.replace(/\s/g, ""))) return true;
    }
    return false;
  } finally {
    await worker.terminate();
  }
}

export async function analyzeDocxApprovals(buffer) {
  const archive = await JSZip.loadAsync(buffer);
  const $ = cheerio.load(await archive.file("word/document.xml").async("string"), { xml: true });
  const relations = cheerio.load(await archive.file("word/_rels/document.xml.rels")?.async("string") || "", { xml: true });
  const targets = new Map(relations("Relationship").map((_index, item) => [[relations(item).attr("Id"), relations(item).attr("Target")]]).get().map((pair) => pair));

  const cells = $("w\\:tc").filter((_index, cell) => !$(cell).find("w\\:tc").length).map((_index, cell) => {
    const imageIds = new Set($(cell).find("a\\:blip").map((_i, blip) => $(blip).attr("r:embed")).get().concat($(cell).find("v\\:imagedata").map((_i, image) => $(image).attr("r:id")).get()).filter(Boolean));
    const paragraphs = $(cell).find("w\\:p").map((_i, paragraph) => $(paragraph).find("w\\:t").map((_j, text) => $(text).text()).get().join("")).get();
    return { imageIds: [...imageIds], drawings: $(cell).find("w\\:drawing, w\\:pict").length, paragraphs, text: normalizeText(paragraphs.join(" ")) };
  }).get();

  const meta = { approvalAnalysisAvailable: true, approvalLayout: "docx-cells" };
  const employer = cells.find((cell) => cell.text.includes("imza") && cell.text.includes("kase"));
  if (!employer) return { approvalAnalysisAvailable: false };
  const contents = employer.paragraphs.map((text) => text.replace(/[iİ]mza\s*\/?\s*kaşe\s*:?/iu, "").trim()).filter(Boolean);
  const images = (await Promise.all(employer.imageIds.map((id) => archive.file(`word/${String(targets.get(id)).replace(/^\/?(?:word\/)?/, "")}`)?.async("nodebuffer")))).filter(Boolean);
  meta.employerStampSignal = stampTextDetected(contents) || images.length > 1 || (images.length === 1 && await imageHasStampText(images));
  meta.employerSignatureSignal = employer.drawings > 0 || contents.some((line) => !stampTextDetected([line]) && !/\d/.test(line));
  // Yalnızca kaşe resmi varsa ve başka işaret yoksa imza kanıtlanmış sayılmaz; yönetici uyarılır.
  meta.employerSignatureUncertain = images.length === 1 && meta.employerStampSignal && !stampTextDetected(contents);

  for (const cell of cells.filter((item) => item !== employer && /imza\s*:?/.test(item.text))) {
    const key = /belge uzerindeki|arz ederim/.test(cell.text) ? "studentApprovalSignal" : "advisorApprovalSignal";
    const written = cell.paragraphs.map((text) => text.match(/[iİ]mza\s*:?\s*(.*)$/iu)?.[1] || "").join("").replace(/[\s._…-]/g, "");
    meta[key] = cell.drawings > 0 || written.length > 1;
  }
  return meta;
}
