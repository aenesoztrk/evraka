import test from "node:test";
import assert from "node:assert/strict";
import { AcademicDateRule, AddressRule, ContactRule, DatasetMatchRule, EmployerApprovalRule, EngineerCountRule, IdentityRule, UserMatchRule } from "../src/domain/validators/rules.js";

test("T.C. kimlik numarası biçimini kabul eder", () => {
  const result = new IdentityRule().validate({ data: { student: { identityNo: "12345678901", nationality: "T.C." } } });
  assert.equal(result.status, "success");
});

test("yabancı kimlik numarası 99 ile başlamalıdır", () => {
  const result = new IdentityRule().validate({ data: { student: { identityNo: "12345678901", nationality: "Almanya" } } });
  assert.equal(result.status, "error");
});

test("beşten az mühendis için bölüm ister", () => {
  const result = new EngineerCountRule().validate({ data: { company: { engineerCount: 3 } } });
  assert.equal(result.status, "warning");
});

const completeStudent = {
  name: "Deniz Yılmaz", studentNo: "220201045", identityNo: "12345678901", nationality: "T.C.",
  birthDate: "2003-02-14", address: "Yenidoğan Mah. Gül Sok. Bina No 12 Daire No 4 İzmit/Kocaeli",
  department: "Yazılım Mühendisliği", academicYear: "2026-2027 Güz", previousInternshipDays: 0,
  email: "deniz@example.com", phone: "+90 532 412 34 56", healthStatus: 2,
};

test("giriş yapan kullanıcı profilinin tüm dolu alanlarını karşılaştırır", () => {
  const result = new UserMatchRule().validate({ currentUser: { ...completeStudent, address: { fullText: completeStudent.address } }, data: { student: completeStudent } });
  assert.equal(result.status, "success");
});

test("veri setindeki iletişim uyuşmazlığını raporlar", () => {
  const result = new DatasetMatchRule().validate({ datasetRecord: { ...completeStudent, phone: "+90 555 000 00 00" }, data: { student: completeStudent } });
  assert.equal(result.status, "error");
  assert.match(result.message, /Telefon/);
});

test("öğrenci ve kurum iletişim biçimlerini birlikte doğrular", () => {
  const result = new ContactRule().validate({ data: {
    student: { email: "student@example.com", phone: "+90 532 111 22 33" },
    company: { email: "company@example.com", phone: "+90 262 111 22 33" },
    employer: { email: "employer@example.com", phone: "+90 533 111 22 33" },
  } });
  assert.equal(result.status, "success");
});

test("eksik ilçe ve il içeren adresi reddeder", () => {
  const result = new AddressRule().validate({ data: { student: { address: "Mah. Sok. No 1 Daire 2" }, company: { address: "Mah. Cad. No 5" } } });
  assert.equal(result.status, "error");
});

test("aynı takvim günündeki saat farkı 30 günlük teslim kuralını bozmaz", () => {
  const result = new AcademicDateRule().validate({
    data: { student: { academicYear: "2026-2027 Bahar" }, company: { startDate: "2027-06-21", endDate: "2027-07-16" } },
    application: { createdAt: new Date("2027-05-22T23:30:00+03:00") },
  });
  assert.equal(result.status, "success");
  assert.equal(result.details.leadDays, 30);
});

test("yarıyılı eksik veya öğretim yılı dışındaki stajı reddeder", () => {
  const validate = (academicYear, startDate, endDate) => new AcademicDateRule().validate({
    data: { student: { academicYear }, company: { startDate, endDate } }, application: { createdAt: new Date("2026-01-05T12:00:00+03:00") },
  });
  assert.match(validate("2026-2027", "2027-06-21", "2027-07-16").message, /Yarıyıl bilgisi eksik/);
  assert.match(validate("2026-2027 Güz", "2026-07-06", "2026-07-31").message, /öğretim yılıyla uyumlu değildir/);
  assert.equal(validate("2026-2027 Güz", "2027-07-05", "2027-08-02").status, "success");
});

const located = { approvalAnalysisAvailable: true, approvalLayout: "table-cells", employerSignatureSignal: true, employerStampSignal: true };
const approvals = (extractionMeta, data = {}) => new EmployerApprovalRule().validate({ data: { employer: {}, approvals: {}, ...data }, extractionMeta });

test("belgede algılanan işveren imzası ve kaşesini kabul eder", () => {
  assert.equal(approvals(located).status, "success");
});

test("öğrencinin beyanı belgedeki eksik kaşenin yerine geçmez", () => {
  const result = approvals({ ...located, employerStampSignal: false }, { employer: { signaturePresent: true, stampPresent: true } });
  assert.equal(result.status, "error");
  assert.match(result.message, /kaşesi belgede algılanamadı/);
});

test("dolu öğrenci veya danışman onayını hata sayar", () => {
  assert.match(approvals({ ...located, studentApprovalSignal: true }).message, /Öğrenci onay kısmı boş olmalıdır/);
  assert.match(approvals({ ...located, advisorApprovalSignal: true }).message, /danışmanı onay kısmı boş olmalıdır/);
  assert.equal(approvals(located, { approvals: { studentSigned: true } }).status, "error");
});

test("kutuların yeri bulunamadığında hata yerine yönetici incelemesi ister", () => {
  const result = approvals({ ...located, approvalLayout: "fixed-regions", studentApprovalSignal: true });
  assert.equal(result.status, "warning");
  assert.equal(result.details.requiresManualReview, true);
});

test("görsel analiz yapılamayan dosyada beyan yalnızca uyarıyla kabul edilir", () => {
  assert.equal(approvals({ approvalAnalysisAvailable: false }, { employer: { signaturePresent: true, stampPresent: true } }).status, "warning");
  assert.equal(approvals({ approvalAnalysisAvailable: false }).status, "error");
});

test("telefonda +90 ve 10 haneyi zorunlu tutar", () => {
  const status = (phone) => new ContactRule().validate({ data: {
    student: { email: "a@b.com", phone }, company: { email: "a@b.com", phone: "+902623112233" }, employer: { email: "a@b.com", phone: "0533 222 11 00" },
  } }).status;
  for (const valid of ["+90 532 412 34 56", "0532 412 34 56", "+49 1512 3456789"]) assert.equal(status(valid), "success", valid);
  for (const invalid of ["+90 532 412 34", "+90 532 412 34 5678", "+90 012 345 67 89", ""]) assert.equal(status(invalid), "error", invalid);
});

test("adres bileşenlerini ve sırasını denetler", () => {
  const check = (address) => new AddressRule().validate({ data: { student: { address }, company: { address: "Cumhuriyet Mah. Teknoloji Cad. No: 8 Başiskele / Kocaeli" } } });
  for (const valid of [
    "Yenidoğan Mah. Gül Sok. Bina No: 12 Daire No: 4 İzmit / Kocaeli", "Yenidoğan Mah. Gül Sok. No: 12 D: 4 İzmit/Kocaeli", "Yenidoğan Mah. Gül Sok. No: 12/4 İzmit / Kocaeli",
    "Yenidoğan Mahallesi, Gül Sokak, No:12, Daire:4, İzmit/Kocaeli",
  ]) assert.equal(check(valid).status, "success", `${valid}: ${check(valid).message}`);
  assert.match(check("İzmit / Kocaeli Daire No: 4 Bina No: 12 Gül Sok. Yenidoğan Mah.").message, /sırasıyla yazılmalıdır/);
  assert.equal(check("Tepebaşı / Eskişehir").message, "İkametgâh adresinde eksik: Mahalle, Cadde/Sokak, Bina No, Daire No.");
});
