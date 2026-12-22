import { AlignmentType, BorderStyle, Document, HeadingLevel, Packer, Paragraph, ShadingType, Table, TableCell, TableRow, TextRun, WidthType } from "docx";
import { getPath } from "../utils/normalization.js";

export const reportMimeType = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

const line = { style: BorderStyle.SINGLE, size: 4, color: "B8C2BE" };
const borders = { top: line, bottom: line, left: line, right: line, insideHorizontal: line, insideVertical: line };
const ruleLabels = { success: "Uygun", warning: "Uyarı", error: "Hata" };
const comparisonLabels = {
  match: "Eşleşti", similar: "Yakın eşleşme", mismatch: "Uyuşmuyor", "missing-document": "Belgede okunamadı",
  "missing-manual": "Formda boş", "missing-both": "İkisinde de boş",
};
const statusLabels = { draft: "Taslak", uploaded: "Yüklendi", reviewing: "İnceleniyor", error: "Hatalı / Eksik", approved: "Onaylandı", completed: "Tamamlandı" };

const dateTime = (value) => (value ? new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul", dateStyle: "medium", timeStyle: "short" }).format(new Date(value)) : "—");

function display(value) {
  if (typeof value === "boolean") return value ? "Evet" : "Hayır";
  if (value && typeof value === "object") return Object.values(value).filter(Boolean).join(" ");
  return value === undefined || value === null || value === "" ? "—" : String(value);
}

function table(widths, header, rows) {
  const row = (cells, isHeader) => new TableRow({
    tableHeader: isHeader,
    cantSplit: true,
    children: cells.map((text, index) => new TableCell({
      width: { size: widths[index], type: WidthType.DXA },
      margins: { top: 60, bottom: 60, left: 90, right: 90 },
      shading: isHeader ? { type: ShadingType.CLEAR, fill: "E4ECE8" } : undefined,
      children: [new Paragraph({ children: [new TextRun({ text: display(text), size: 18, bold: isHeader })] })],
    })),
  });
  return new Table({ width: { size: widths.reduce((sum, value) => sum + value, 0), type: WidthType.DXA }, columnWidths: widths, borders, rows: [...(header ? [row(header, true)] : []), ...rows.map((cells) => row(cells, false))] });
}

const heading = (text) => new Paragraph({ heading: HeadingLevel.HEADING_2, spacing: { before: 280, after: 120 }, children: [new TextRun({ text, bold: true, size: 24, color: "173F39" })] });

export async function createApplicationReport(application) {
  const data = application.manualData || {};
  const meta = application.extractionMeta || {};
  const review = application.adminReview;
  const rules = application.validationReport || [];
  const comparison = application.comparisonReport || [];
  const summary = [
    ["Öğrenci", getPath(data, "student.name") || application.student?.name],
    ["Öğrenci no", getPath(data, "student.studentNo") || application.student?.studentNo],
    ["Bölüm", getPath(data, "student.department") || application.student?.department],
    ["Öğretim yılı", getPath(data, "student.academicYear")],
    ["Staj yeri", getPath(data, "company.name")],
    ["Durum", statusLabels[application.status] || application.status],
    ["Belge", application.document?.originalName],
    ["Okuma yöntemi", [meta.method, Number.isFinite(meta.confidence) ? `OCR güveni %${Math.round(meta.confidence)}` : ""].filter(Boolean).join(" · ")],
    ...(meta.referenceCorrections?.length ? [["Liste düzeltmeleri", meta.referenceCorrections.map((item) => `${item.original} → ${item.corrected} (%${Math.round(item.score * 100)})`).join("; ")]] : []),
    ...(review?.approved ? [["Yönetici onayı", `${dateTime(review.reviewedAt)} · ${review.note}`]] : []),
  ];
  const document = new Document({
    styles: { default: { document: { run: { font: "Calibri" } } } },
    sections: [{
      properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 900, right: 900, bottom: 900, left: 900 } } },
      children: [
        new Paragraph({ alignment: AlignmentType.CENTER, heading: HeadingLevel.TITLE, spacing: { after: 60 }, children: [new TextRun({ text: "Ek-16 Kontrol Raporu", bold: true, size: 32, color: "173F39" })] }),
        new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 240 }, children: [new TextRun({ text: `Oluşturma: ${dateTime(new Date())}`, size: 18, color: "5D6F69" })] }),
        table([2600, 7500], null, summary),
        heading("Doğrulama kuralları"),
        rules.length ? table([2600, 1200, 6300], ["Kural", "Sonuç", "Açıklama"], rules.map((item) => [item.title, ruleLabels[item.status] || item.status, item.message])) : new Paragraph("Henüz doğrulama yapılmadı."),
        heading("Form ve belge karşılaştırması"),
        comparison.length ? table([2500, 2900, 2900, 1800], ["Alan", "Form", "Belge", "Sonuç"], comparison.map((item) => [item.label, item.manual, item.extracted, comparisonLabels[item.status] || item.status])) : new Paragraph("Henüz karşılaştırma yapılmadı."),
      ],
    }],
  });
  return Packer.toBuffer(document);
}
