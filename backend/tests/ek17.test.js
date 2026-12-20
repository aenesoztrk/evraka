import test from "node:test";
import assert from "node:assert/strict";
import readXlsxFile from "read-excel-file/node";
import { createEk17Workbook, ek17Row } from "../src/services/ek17Service.js";

const application = (overrides = {}) => ({
  _id: "a1",
  absentDays: 1,
  manualData: {
    student: { name: "Ayşe Nur Yılmaz", studentNo: "220201045", identityNo: "12345678901", nationality: "T.C.", birthDate: "2003-02-14", healthStatus: 2, department: "Yazılım Mühendisliği", academicYear: "2026-2027 Güz", ...overrides.student },
    company: { name: "Örnek Teknoloji A.Ş.", address: "Maslak Mah. Dereboyu Cad. No:14 Sarıyer / İstanbul", startDate: "2027-07-06", endDate: "2027-08-24", internshipDays: 30, abroad: false, ...overrides.company },
  },
});

async function cells(applications, options) {
  return readXlsxFile(await createEk17Workbook(applications, options), { sheet: 1 });
}

const findRow = (rows, text) => rows.findIndex((row) => row.some((cell) => String(cell ?? "").includes(text)));

test("Ek-17 listesini resmî Excel şablonuna yazar", async () => {
  const rows = await cells([application()], { preparer: { name: "Ali Kaya", phone: "0262 303 00 00" }, date: new Date("2026-12-20T12:00:00Z") });
  assert.ok(findRow(rows, "KOCAELİ ÜNİVERSİTESİ YAZILIM MÜHENDİSLİĞİ BÖLÜMÜ") >= 0);
  assert.ok(findRow(rows, "2026-2027 EĞİTİM ÖĞRETİM DÖNEMİ") >= 0);
  const student = rows[findRow(rows, "Ayşe Nur")].map((cell) => (cell instanceof Date ? cell.toISOString().slice(0, 10) : cell)).filter((cell) => cell !== null);
  assert.deepEqual(student, [1, "Ayşe Nur", "Yılmaz", "12345678901", "2003-02-14", 2, "2027-07-06", "2027-08-24", 30, 1, "H", "Örnek Teknoloji A.Ş. - Maslak Mah. Dereboyu Cad. No:14 Sarıyer / İstanbul"]);
  assert.ok(findRow(rows, "Adı-Soyadı: Ali Kaya") >= 0);
  assert.ok(findRow(rows, "Tarih : 20.12.2026") >= 0);
});

test("yabancı uyruklu öğrencide uyruk bilgisini yazar", () => {
  assert.equal(ek17Row(application({ student: { identityNo: "99123456789", nationality: "Almanya" } })).nationality, "Almanya");
  assert.equal(ek17Row(application()).nationality, "");
});

test("17 öğrenciden uzun listede dipnotları bozmadan satır ekler", async () => {
  const rows = await cells(Array.from({ length: 20 }, (_value, index) => application({ student: { name: `Öğrenci Soyad${index + 1}` } })));
  const last = findRow(rows, "Soyad20");
  assert.equal(rows[last].find((cell) => cell !== null), 20);
  assert.equal(findRow(rows, "99 ile başlayan"), last + 1);
});

test("farklı bölüm veya öğretim yılını aynı listede birleştirmez", async () => {
  await assert.rejects(createEk17Workbook([application(), application({ student: { department: "Makine Mühendisliği" } })]), /tek bir bölüm/);
  await assert.rejects(createEk17Workbook([application(), application({ student: { academicYear: "2025-2026" } })]), /tek bir öğretim yılı/);
  await assert.rejects(createEk17Workbook([]), /en az bir/);
});
