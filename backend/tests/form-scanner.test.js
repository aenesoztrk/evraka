import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Document, ImageRun, Packer, Paragraph, Table, TableCell, TableRow } from "docx";
import sharp from "sharp";
import { analyzeDocxApprovals } from "../src/domain/readers/docxApprovals.js";
import { findFieldSpec, transformValue } from "../src/domain/readers/fieldParser.js";
import { pickByVote } from "../src/domain/readers/formScanner.js";
import { preparePage } from "../src/domain/readers/pageImage.js";
import { PdfReader } from "../src/domain/readers/PdfReader.js";
import { createApplicationReport } from "../src/services/reportService.js";
import { turkishSearchRegex } from "../src/utils/search.js";

const sample = (name) => readFile(new URL(`../../sample-data/${name}`, import.meta.url));

test("geçerli örnek PDF'in alanlarını ve onay kutularını okur", async () => {
  const { data, meta } = await new PdfReader().read({ buffer: await sample("ek16-ornek-gecerli.pdf") });
  assert.equal(data.student.identityNo, "18365274902");
  assert.equal(data.student.academicYear, "2026-2027 Güz");
  assert.equal(data.student.healthStatus, 2);
  assert.equal(data.student.address, "Yenidoğan Mah. Gül Sok. Bina No: 12 Daire No: 4 İzmit / Kocaeli");
  assert.equal(data.employer.email, "murat.aydin@korfezyazilim.example.com");
  assert.deepEqual([meta.employerSignatureSignal, meta.employerStampSignal, meta.studentApprovalSignal, meta.advisorApprovalSignal], [true, true, false, false]);
});

test("kaşesi olmayan belgede yalnızca imzayı algılar", async () => {
  const { meta } = await new PdfReader().read({ buffer: await sample("ek16-ornek-kasesiz.pdf") });
  assert.deepEqual([meta.employerSignatureSignal, meta.employerStampSignal], [true, false]);
});

test("eğik ve gölgeli taramada eğikliği düzeltip tablo hücrelerini bulur", async () => {
  const page = await preparePage(await sample("ek16-ornek-taranmis.jpg"));
  assert.ok(Math.abs(page.skew - 1.3) < 0.2);
  assert.ok(page.cells.length >= 55);
});

test("benzer etiketleri bölüme göre ayırır", () => {
  assert.equal(findFieldSpec("Adı", "company").path, "company.name");
  assert.equal(findFieldSpec("Adres Bilgisi", "company").path, "company.address");
  assert.equal(findFieldSpec("Adı Soyadı", "employer").path, "employer.name");
  assert.equal(transformValue("E-Posta Adresi", "boolean"), "");
  assert.equal(transformValue("E", "boolean"), true);
});

test("farklı okumalardan en çok desteklenen değeri seçer", () => {
  const pick = pickByVote([{ value: "0262 311 22 33", confidence: 60 }, { value: "0262 311 22 23", confidence: 70 }, { value: "02623112233", confidence: 55 }, { value: "", confidence: 99 }], "phone");
  assert.equal(pick.value, "0262 311 22 33");
  assert.equal(pickByVote([{ value: "" }], "date"), null);
});

const wordForm = async (employer, student = "Tarih:    İmza:") => {
  const row = (...cells) => new TableRow({ children: cells.map((children) => new TableCell({ children })) });
  return Packer.toBuffer(new Document({ sections: [{ children: [new Table({ rows: [
    row([new Paragraph("Adı Soyadı")], [new Paragraph("İmza / Kaşe"), ...employer]),
    row([new Paragraph("Belge üzerindeki bilgilerin doğru olduğunu arz ederim"), new Paragraph(student)], [new Paragraph("Adı: Soyadı: Tarih:    İmza:")]),
  ] })] }] }));
};

test("Word belgesinde onay hücrelerini belge yapısından denetler", async () => {
  const empty = await analyzeDocxApprovals(await wordForm([]));
  assert.deepEqual([empty.employerSignatureSignal, empty.employerStampSignal, empty.studentApprovalSignal, empty.advisorApprovalSignal], [false, false, false, false]);
  const image = await sharp({ create: { width: 60, height: 30, channels: 3, background: "#224" } }).png().toBuffer();
  const signature = new Paragraph({ children: [new ImageRun({ type: "png", data: image, transformation: { width: 60, height: 30 } })] });
  const signed = await analyzeDocxApprovals(await wordForm([new Paragraph("Körfez Yazılım A.Ş."), signature], "Tarih: İmza: Elif Şahin"));
  assert.deepEqual([signed.employerSignatureSignal, signed.employerStampSignal, signed.studentApprovalSignal], [true, true, true]);
});

test("başvuru raporunu Word belgesi olarak üretir", async () => {
  const buffer = await createApplicationReport({ _id: "1", status: "error", manualData: { student: { name: "Elif Şahin" } }, validationReport: [{ title: "Kimlik", status: "success", message: "Uygun" }], comparisonReport: [{ label: "Yurtdışı", manual: false, extracted: true, status: "mismatch" }] });
  assert.equal(buffer.subarray(0, 2).toString(), "PK");
});

test("aramada Türkçe karakter ve büyük/küçük harf farkını yok sayar", () => {
  assert.ok(turkishSearchRegex("insaat").test("İnşaat Mühendisliği"));
  assert.ok(turkishSearchRegex("BİLGİSAYAR").test("Bilgisayar Mühendisliği"));
  assert.ok(!turkishSearchRegex("a.b").test("acb"));
});
