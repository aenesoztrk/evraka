import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { Application } from "../src/models/Application.js";
import { assertRequiredQuestionsMapped, buildFormBody, findOptionWarnings, formData, inspectGoogleForm, normalizeMapping, parseGoogleForm, submitGoogleForm, suggestField, validateGoogleFormUrl } from "../src/services/googleFormService.js";
import { googleFormPage, mockGoogle } from "./helpers.js";

const url = "https://docs.google.com/forms/d/e/example/viewform";
const manualData = {
  student: { name: "Ayşe Nur Yılmaz", studentNo: "230229045", email: "ayse@example.com" },
  company: { name: "Körfez Yazılım A.Ş.", startDate: "2027-07-05", abroad: false },
};

test("Google Forms URL biçimini doğrular", () => {
  assert.equal(validateGoogleFormUrl(url), true);
  assert.equal(validateGoogleFormUrl("https://forms.gle/AbC123"), true);
  for (const invalid of ["https://example.com/forms/d/e/x", "http://docs.google.com/forms/d/e/x/viewform", "https://docs.google.com.evil.com/forms/d/x", "https://docs.google.com/document/d/x", "", "metin"]) assert.equal(validateGoogleFormUrl(invalid), false, invalid);
});

test("form sorularını Ek-16 alanlarıyla eşleştirir", () => {
  const expected = {
    "Adınız Soyadınız": "student.name", "Adı": "student.firstName", "Soyadı": "student.lastName", "Öğrenci Numarası": "student.studentNo",
    "T.C. Kimlik No": "student.identityNo", "E-posta adresi": "student.email", "Telefon Numarası": "student.phone", "Bölümü": "student.department",
    "Staj Yapılacak Firma Adı": "company.name", "Firma Adresi": "company.address", "Firma telefonu": "company.phone", "Staj Başlangıç Tarihi": "company.startDate",
    "Staj Bitiş Tarihi": "company.endDate", "Staj Gün Sayısı": "company.internshipDays", "Öğretim yılı / Dönem": "student.academicYear", "Sağlık Yardım Statüsü": "student.healthStatus",
    "İşveren / Yetkili Adı Soyadı": "employer.name", "Yetkili e-posta": "employer.email", "Mühendis Sayısı": "company.engineerCount", "Görüş ve önerileriniz": "",
  };
  for (const [title, path] of Object.entries(expected)) assert.equal(suggestField(title), path, title);
});

test("eşleme veritabanı modeline kaydedilebilir", () => {
  const application = new Application({ student: new mongoose.Types.ObjectId() });
  application.googleForm = { url, mapping: [{ entryId: "entry.1", path: "student.name", title: "Ad soyad" }] };
  assert.equal(application.validateSync(), undefined);
  assert.equal(application.googleForm.mapping[0].path, "student.name");
});

test("geçersiz eşlemeyi ve eksik zorunlu soruyu reddeder", () => {
  assert.throws(() => normalizeMapping([{ entryId: "name", path: "student.name" }]), /entry\.123456/);
  assert.throws(() => normalizeMapping([{ entryId: "entry.1", path: "student.passwordHash" }]), /Bilinmeyen/);
  assert.throws(() => normalizeMapping([]), /En az bir/);
  const { questions } = parseGoogleForm(googleFormPage([["Ad soyad", 0, 1, true], ["Öğrenci no", 0, 2, true]]));
  assert.throws(() => assertRequiredQuestionsMapped(questions, [{ entryId: "entry.1" }]), /Öğrenci no/);
});

test("tarih ve seçenekli soruları formun beklediği biçimde doldurur", () => {
  const form = parseGoogleForm(googleFormPage([["Adı", 0, 1], ["Başlangıç", 9, 2], ["Yurtdışı mı", 2, 3, true, ["Evet", "Hayır"]], ["Başlangıç metin", 0, 4], ["Bölüm sonu", 8, null]]));
  const body = buildFormBody(form, [
    { entryId: "entry.1", path: "student.firstName" }, { entryId: "entry.2", path: "company.startDate" },
    { entryId: "entry.3", path: "company.abroad" }, { entryId: "entry.4", path: "company.startDate" },
  ], manualData);
  assert.deepEqual(Object.fromEntries(body), {
    "entry.1": "Ayşe Nur", "entry.2_year": "2027", "entry.2_month": "7", "entry.2_day": "5", "entry.3": "Hayır", "entry.4": "05.07.2027",
    fvv: "1", pageHistory: "0,1", fbzx: "-123", partialResponse: '[null,"-123"]', submissionTimestamp: "-1",
  });
});

test("formu okur, yanıtı formResponse adresine gönderir", async () => {
  const google = mockGoogle(googleFormPage([["Ad Soyad", 0, 11, true], ["Öğrenci No", 0, 12, true]]));
  try {
    const form = await inspectGoogleForm(`${url}?usp=sf_link`);
    assert.deepEqual(form.questions.map((question) => question.suggestion), ["student.name", "student.studentNo"]);
    const mapping = form.questions.map(({ entryId, suggestion, title }) => ({ entryId, path: suggestion, title }));
    const result = await submitGoogleForm({ url: form.url, mapping }, { manualData });
    assert.equal(result.status, 200);
    const post = google.requests.at(-1);
    assert.equal(post.url, "https://docs.google.com/forms/d/e/example/formResponse");
    assert.equal(post.body.get("entry.11"), "Ayşe Nur Yılmaz");
  } finally { google.restore(); }
});

test("giriş isteyen formu başarılı gönderim saymaz", async () => {
  const login = () => new Response(null, { status: 302, headers: { location: "https://accounts.google.com/ServiceLogin" } });
  const closed = mockGoogle(login);
  try { await assert.rejects(inspectGoogleForm(url), /giriş gerektiriyor/); } finally { closed.restore(); }
  const submit = mockGoogle(googleFormPage([["Ad Soyad", 0, 11]]), login);
  try { await assert.rejects(submitGoogleForm({ url, mapping: [{ entryId: "entry.11", path: "student.name" }] }, { manualData }), /yanıt kaydedilmedi/); } finally { submit.restore(); }
});

test("Google dışına yönlenen kısa bağlantıyı izlemez", async () => {
  const google = mockGoogle(() => new Response(null, { status: 302, headers: { location: "http://127.0.0.1:27017/" } }));
  try {
    await assert.rejects(inspectGoogleForm("https://forms.gle/AbC123"), /yönlenmiyor/);
    assert.equal(google.requests.length, 1);
  } finally { google.restore(); }
});

test("gerçek staj teslim formundaki soruları doldurur", () => {
  const form = parseGoogleForm(googleFormPage([
    ["Bölümünüz", 3, 1, false, ["Bilgisayar Mühendisliği", "Elektrik Elektronik Mühendisliği"]], ["Stajın Başlangıç ve Bitiş Tarihleri", 0, 2],
    ["Teslim Edilen Evraklar", 4, 3, false, ["Staj Sicil Fişi", "Staj Defteri", "Zorunlu Staj Formu"]], ["Formu Teslim Tarihi", 9, 4],
  ]));
  const mapping = form.questions.map(({ entryId, title }) => ({ entryId, path: suggestField(title) }));
  assert.deepEqual(mapping.map((item) => item.path), ["student.department", "company.dateRange", "application.documentType", "application.submissionDate"]);
  const data = (department) => ({ student: { department }, company: { startDate: "2027-07-05", endDate: "2027-08-02" } });
  const body = buildFormBody(form, mapping, data("Elektrik-Elektronik Mühendisliği"));
  assert.equal(body.get("entry.1"), "Elektrik Elektronik Mühendisliği");
  assert.equal(body.get("entry.2"), "05.07.2027 - 02.08.2027");
  assert.equal(body.get("entry.3"), "Zorunlu Staj Formu");
  assert.match(body.get("entry.4_year"), /^20\d{2}$/);
  assert.deepEqual(findOptionWarnings(form.questions, mapping, data("Elektrik-Elektronik Mühendisliği")), []);
  assert.match(findOptionWarnings(form.questions, mapping, data("Yazılım Mühendisliği"))[0], /Bölümünüz.*Yazılım Mühendisliği/);
});

test("Ek-17 sütunlarındaki devam etmediği gün ve işletme adı-adresi forma yazılır", () => {
  assert.equal(suggestField("Devam Etmediği Günler"), "application.absentDays");
  assert.equal(suggestField("İşletme Adı-Adresi"), "company.nameAddress");
  const form = {
    questions: [
      { entryId: "entry.1", title: "Devam Etmediği Günler", type: "short", required: true, options: [] },
      { entryId: "entry.2", title: "İşletme Adı-Adresi", type: "paragraph", required: true, options: [] },
    ],
    hiddenFields: {},
    pageCount: 1,
  };
  const application = { manualData: { company: { name: "Örnek Yazılım A.Ş.", address: "Kartepe / Kocaeli" } } };
  const body = buildFormBody(form, [{ entryId: "entry.1", path: "application.absentDays" }, { entryId: "entry.2", path: "company.nameAddress" }], formData(application));
  assert.equal(body.get("entry.1"), "0");
  assert.equal(body.get("entry.2"), "Örnek Yazılım A.Ş. - Kartepe / Kocaeli");
});
test("HTTP 200 ile geri dönen boş veya yeniden gösterilen formu tamamlanmış saymaz", async () => {
  const page = googleFormPage([["Ad Soyad", 0, 11]]);
  for (const html of ["", page, '<form action="/formResponse"></form>', '<html>Beklenmeyen sayfa</html>']) {
    const google = mockGoogle(page, () => new Response(html));
    try {
      await assert.rejects(submitGoogleForm({ url, mapping: [{ entryId: "entry.11", path: "student.name" }] }, { manualData }), /doğrulanamadı/);
    } finally { google.restore(); }
  }
});
