import { AppError } from "../utils/AppError.js";
import { getPath, normalizeDate, normalizeText } from "../utils/normalization.js";

const formHosts = new Set(["docs.google.com", "forms.gle"]);

export const questionTypes = Object.freeze({
  0: "short", 1: "paragraph", 2: "choice", 3: "dropdown", 4: "checkbox", 5: "scale", 7: "grid", 9: "date", 10: "time", 13: "file",
});

/** Formdaki sorularla eşleştirilebilen Ek-16 alanları. Arayüzdeki seçim listesi de buradan gelir. */
export const mappableFields = Object.freeze([
  ["student.name", "Ad soyad"], ["student.firstName", "Ad"], ["student.lastName", "Soyad"],
  ["student.studentNo", "Öğrenci no"], ["student.identityNo", "Kimlik no"], ["student.nationality", "Uyruk"],
  ["student.birthDate", "Doğum tarihi"], ["student.department", "Bölüm"], ["student.academicYear", "Öğretim yılı / yarıyıl"],
  ["student.email", "Öğrenci e-posta"], ["student.phone", "Öğrenci telefon"], ["student.address", "İkametgâh adresi"],
  ["student.previousInternshipDays", "Önceki staj günü"], ["student.healthStatus", "Sağlık yardım statüsü"],
  ["company.name", "Kurum adı"], ["company.serviceArea", "Hizmet alanı"], ["company.address", "Kurum adresi"],
  ["company.email", "Kurum e-posta"], ["company.phone", "Kurum telefon"], ["company.fax", "Kurum faks"], ["company.website", "Kurum web adresi"],
  ["company.startDate", "Staj başlangıç tarihi"], ["company.endDate", "Staj bitiş tarihi"], ["company.internshipDays", "Staj gün sayısı"],
  ["company.employeeCount", "Çalışan sayısı"], ["company.engineerCount", "Mühendis sayısı"], ["company.engineerDepartment", "Mühendisin bölümü"],
  ["company.abroad", "Yurtdışı stajı mı"], ["company.weekendWork", "Hafta sonu çalışılıyor mu"], ["company.paid", "Ücret alıyor mu"],
  ["employer.name", "İşveren / yetkili"], ["employer.title", "Yetkili görevi"], ["employer.email", "Yetkili e-posta"], ["employer.phone", "Yetkili telefon"],
].map(([path, label]) => Object.freeze({ path, label })));

const mappablePaths = new Set(mappableFields.map((field) => field.path));

export function validateGoogleFormUrl(value) {
  try {
    const url = new URL(String(value ?? "").trim());
    if (url.protocol !== "https:" || url.port || url.username) return false;
    if (url.hostname === "forms.gle") return url.pathname.length > 1;
    return url.hostname === "docs.google.com" && /^\/forms\/(?:u\/\d+\/)?d\//.test(url.pathname);
  } catch {
    return false;
  }
}

function viewUrl(value) {
  const url = new URL(value);
  if (url.hostname === "docs.google.com") {
    url.pathname = url.pathname.replace(/\/(?:viewform|formResponse|edit|prefill|closedform)?\/?$/i, "/viewform");
    url.search = "";
    url.hash = "";
  }
  return url.toString();
}

async function googleFetch(url, options = {}) {
  try {
    return await fetch(url, { ...options, redirect: "manual", signal: AbortSignal.timeout(15_000) });
  } catch (error) {
    throw new AppError(`Google Form bağlantısına erişilemedi: ${error.message}`, 422);
  }
}

const isRedirect = (status) => status >= 300 && status < 400;

/** Yönlendirmeleri tek tek izler; yalnızca Google Forms adreslerine gidilmesine izin verir. */
async function loadFormPage(value) {
  let url = viewUrl(String(value).trim());
  for (let step = 0; step < 6; step += 1) {
    const response = await googleFetch(url);
    if (!isRedirect(response.status)) {
      if (response.status === 401 || response.status === 403) throw new AppError("Form giriş gerektiriyor. Form ayarlarından oturum açma ve “1 yanıtla sınırla” seçeneklerini kapatın.", 422);
      if (response.status === 404) throw new AppError("Google Form bulunamadı. Bağlantıyı kontrol edin.", 422);
      if (!response.ok) throw new AppError(`Google Form erişim kontrolü başarısız (${response.status}).`, 422);
      return { url, html: await response.text() };
    }
    const next = new URL(response.headers.get("location") || "", url);
    if (next.hostname === "accounts.google.com") throw new AppError("Form giriş gerektiriyor. Form ayarlarından oturum açma ve “1 yanıtla sınırla” seçeneklerini kapatın.", 422);
    if (/\/closedform\/?$/.test(next.pathname)) throw new AppError("Bu Google Form artık yanıt kabul etmiyor.", 422);
    if (next.protocol !== "https:" || !formHosts.has(next.hostname)) throw new AppError("Bağlantı bir Google Form sayfasına yönlenmiyor.", 422);
    url = next.toString();
  }
  throw new AppError("Google Form bağlantısı çok fazla yönlendirme içeriyor.", 422);
}

/** Form sayfasına gömülü FB_PUBLIC_LOAD_DATA_ verisinden soruları çıkarır. */
export function parseGoogleForm(html) {
  const raw = String(html).match(/FB_PUBLIC_LOAD_DATA_\s*=\s*([\s\S]*?);\s*<\/script>/)?.[1];
  if (!raw) throw new AppError("Bağlantı yanıtlanabilir bir Google Form sayfası döndürmedi.", 422);
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new AppError("Google Form soruları okunamadı.", 422);
  }
  const items = Array.isArray(data?.[1]?.[1]) ? data[1][1] : [];
  const questions = items.flatMap((item) => (Array.isArray(item?.[4]) ? item[4] : []).filter((entry) => entry?.[0]).map((entry) => ({
    entryId: `entry.${entry[0]}`,
    title: String(item[1] ?? "").trim() || "Başlıksız soru",
    type: questionTypes[item[3]] || "other",
    required: Boolean(entry[2]),
    options: Array.isArray(entry[1]) ? entry[1].map((option) => String(option?.[0] ?? "")).filter(Boolean) : [],
  })));
  return {
    title: String(data?.[1]?.[8] || data?.[3] || "Google Form"),
    questions,
    pageCount: 1 + items.filter((item) => item?.[3] === 8).length,
    collectsEmail: /name="emailAddress"/.test(html),
    token: String(html).match(/name="fbzx"\s+value="([^"]+)"/)?.[1],
  };
}

const companyContext = /firma|kurum|isletme|is ?yeri|staj (?:yapilan )?yer|sirket/;
const employerContext = /isveren|yetkili|sorumlu/;

// Sıra önemlidir: özel ifadeler genel olanlardan önce denenir.
const titleRules = [
  [/dogum/, "birthDate"], [/(?:kimlik|\btc(?:kn)?\b|t\.c)/, "identityNo"], [/uyru[gk]/, "nationality"],
  [/(?:ogretim|egitim|akademik).*(?:yil|donem)|yariyil|donem/, "academicYear"],
  [/(?:daha once|onceki).*staj/, "previousInternshipDays"], [/saglik/, "healthStatus"],
  [/baslama|baslangic/, "company.startDate"], [/bitis|bitme/, "company.endDate"],
  [/muhendis.*(?:bolum|mezun)/, "company.engineerDepartment"], [/muhendis.*sayi/, "company.engineerCount"], [/(?:calisan|personel).*sayi/, "company.employeeCount"],
  [/hafta sonu/, "company.weekendWork"], [/yurt ?disi/, "company.abroad"], [/ucret/, "company.paid"],
  [/hizmet alani|faaliyet/, "company.serviceArea"], [/fa(?:x|ks)/, "company.fax"], [/web/, "company.website"],
  [/gun.*sayi|kac gun|staj suresi/, "company.internshipDays"],
  [/(?:ogrenci|okul).*(?:no\b|numara)/, "studentNo"], [/e-? ?posta|e-?mail/, "email"], [/telefon|\bgsm\b|\bcep\b|\btel\b/, "phone"],
  [/adres/, "address"], [/gorev|unvan/, "employer.title"], [/bolum|program/, "department"],
];
const studentOnly = new Set(["birthDate", "identityNo", "nationality", "academicYear", "previousInternshipDays", "healthStatus", "studentNo", "department"]);

export function suggestField(title) {
  const text = normalizeText(title);
  const context = employerContext.test(text) ? "employer" : companyContext.test(text) ? "company" : "student";
  const rule = titleRules.find(([pattern]) => pattern.test(text))?.[1];
  if (rule?.includes(".")) return rule;
  if (rule) {
    const path = `${studentOnly.has(rule) ? "student" : context}.${rule}`;
    return mappablePaths.has(path) ? path : `company.${rule}`;
  }
  if (context !== "student" && /\b(?:ad|adi|isim|ismi|unvani?)\b|^(?:firma|kurum|isletme|staj yeri|is ?yeri|isveren|yetkili)/.test(text)) return `${context}.name`;
  const hasName = /\b(?:ad|adi|adiniz|isim|isminiz)\b/.test(text);
  const hasSurname = /soy ?(?:ad|isim)/.test(text);
  if (hasName && hasSurname) return "student.name";
  if (hasSurname) return "student.lastName";
  if (hasName) return "student.firstName";
  return "";
}

export async function inspectGoogleForm(value) {
  if (!validateGoogleFormUrl(value)) throw new AppError("Geçerli bir Google Forms bağlantısı girin.", 422);
  const page = await loadFormPage(value);
  const form = parseGoogleForm(page.html);
  if (!form.questions.length) throw new AppError("Formda yanıtlanabilir soru bulunamadı.", 422);
  const used = new Set();
  const questions = form.questions.map((question) => {
    const path = ["file", "grid"].includes(question.type) ? "" : suggestField(question.title);
    const suggestion = path && !used.has(path) ? path : "";
    if (suggestion) used.add(suggestion);
    return { ...question, suggestion };
  });
  return { ...form, url: page.url, questions };
}

export function normalizeMapping(mapping) {
  const entries = Array.isArray(mapping) ? mapping.filter((item) => item?.path) : [];
  if (!entries.length) throw new AppError("En az bir form sorusunu Ek-16 alanıyla eşleştirin.", 422);
  const seen = new Set();
  return entries.map(({ entryId, path, title }) => {
    if (!/^entry\.\d+$/.test(String(entryId))) throw new AppError("Google Form alan kimlikleri entry.123456 biçiminde olmalıdır.", 422);
    if (!mappablePaths.has(path)) throw new AppError(`Bilinmeyen Ek-16 alanı: ${path}`, 422);
    if (seen.has(entryId)) throw new AppError("Aynı form sorusu birden fazla kez eşleştirilemez.", 422);
    seen.add(entryId);
    return { entryId: String(entryId), path, title: String(title ?? "").slice(0, 300) };
  });
}

export function assertRequiredQuestionsMapped(questions, mapping) {
  const mapped = new Set(mapping.map((item) => item.entryId));
  const missing = questions.filter((question) => question.required && !mapped.has(question.entryId)).map((question) => question.title);
  if (missing.length) throw new AppError(`Formdaki zorunlu sorular eşleştirilmedi: ${missing.join(", ")}.`, 422, missing);
}

function fieldValue(data, path) {
  if (path === "student.firstName" || path === "student.lastName") {
    const words = String(getPath(data, "student.name") ?? "").trim().split(/\s+/).filter(Boolean);
    if (words.length < 2) return path.endsWith("firstName") ? words[0] : undefined;
    return path.endsWith("firstName") ? words.slice(0, -1).join(" ") : words.at(-1);
  }
  const value = getPath(data, path);
  if (value && typeof value === "object") return value.fullText || Object.values(value).filter(Boolean).join(" ");
  return value;
}

function matchOption(options, value, path) {
  const wanted = normalizeText(value);
  const exact = options.find((option) => normalizeText(option) === wanted);
  if (exact) return exact;
  if (typeof value === "boolean") return options.find((option) => (value ? /^(e|evet|var)\b/ : /^(h|hayir|yok)\b/).test(normalizeText(option)));
  if (path === "student.healthStatus") return options.find((option) => normalizeText(option).match(/\d/)?.[0] === String(value));
  return options.find((option) => wanted && (normalizeText(option).includes(wanted) || wanted.includes(normalizeText(option))));
}

/** Eşlenen alanları formun beklediği parametrelere çevirir (tarih soruları ve seçenekli sorular dahil). */
export function buildFormBody(form, mapping, data) {
  const questions = new Map(form.questions.map((question) => [question.entryId, question]));
  const body = new URLSearchParams();
  for (const { entryId, path } of mapping) {
    const question = questions.get(entryId);
    if (!question) throw new AppError("Google Form değiştirilmiş. Öğrenci formu yeniden eşleştirmelidir.", 422);
    const value = fieldValue(data, path);
    if (value === undefined || value === null || value === "") {
      if (question.required) throw new AppError(`“${question.title}” sorusu zorunlu ancak başvuruda bu bilgi boş.`, 422);
      continue;
    }
    if (question.type === "date") {
      const date = normalizeDate(value).match(/^(\d{4})-(\d{2})-(\d{2})$/);
      if (!date) throw new AppError(`“${question.title}” sorusu tarih bekliyor.`, 422);
      body.set(`${entryId}_year`, date[1]);
      body.set(`${entryId}_month`, String(Number(date[2])));
      body.set(`${entryId}_day`, String(Number(date[3])));
    } else if (["choice", "dropdown", "checkbox", "scale"].includes(question.type)) {
      const option = matchOption(question.options, value, path);
      if (option) body.set(entryId, option);
      else if (question.required) throw new AppError(`“${question.title}” sorusunun seçeneklerinde “${value}” bulunamadı.`, 422);
    } else if (typeof value === "boolean") body.set(entryId, value ? "Evet" : "Hayır");
    else if (/date$/i.test(path)) body.set(entryId, normalizeDate(value).split("-").reverse().join("."));
    else body.set(entryId, String(value));
  }
  if (form.collectsEmail) body.set("emailAddress", String(getPath(data, "student.email") ?? ""));
  body.set("fvv", "1");
  body.set("pageHistory", Array.from({ length: form.pageCount }, (_value, index) => index).join(","));
  if (form.token) body.set("fbzx", form.token);
  return body;
}

export async function submitGoogleForm(config, application) {
  if (!validateGoogleFormUrl(config?.url)) throw new AppError("Google Form bağlantısı geçersiz.", 422);
  const mapping = normalizeMapping(config.mapping?.map?.((item) => ({ entryId: item.entryId, path: item.path, title: item.title })));
  // Form kayıttan sonra değişmiş olabilir; sorular gönderimden hemen önce yeniden okunur.
  const page = await loadFormPage(config.url);
  const form = parseGoogleForm(page.html);
  assertRequiredQuestionsMapped(form.questions, mapping);
  const body = buildFormBody(form, mapping, application.manualData || {});
  const response = await googleFetch(page.url.replace(/\/viewform.*$/i, "/formResponse"), { method: "POST", body });
  if (isRedirect(response.status)) {
    const target = response.headers.get("location") || "";
    // Giriş sayfasına yönlendirme, yanıtın kaydedilmediği anlamına gelir.
    throw new AppError(target.includes("accounts.google.com") ? "Form giriş gerektirdiği için yanıt kaydedilmedi." : "Google Form yanıtı kabul etmedi.", 502);
  }
  if (response.status === 400) throw new AppError("Google Form yanıtı geçersiz buldu. Soru türlerini ve eşlemeyi kontrol edin.", 502);
  if (!response.ok) throw new AppError(`Google Form gönderimi başarısız (${response.status}).`, 502);
  return { submittedAt: new Date(), status: response.status };
}
