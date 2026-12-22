import { ValidationRule } from "./ValidationRule.js";
import { calculateInternshipDays, daysBetween, toUtcCalendarDate } from "../../utils/date.js";
import { getPath, isValidPhone, normalizeText, toComparable } from "../../utils/normalization.js";

function fullAddress(value) {
  if (!value || typeof value !== "object") return value;
  return value.fullText || [value.neighborhood, value.street, value.buildingNo, value.apartmentNo, value.district, value.city].filter(Boolean).join(" ");
}

function compareProfile(expected, data, fields) {
  return fields.flatMap(([expectedPath, actualPath, label]) => {
    let expectedValue = getPath(expected, expectedPath);
    let actualValue = getPath(data, actualPath);
    if (expectedPath === "address" || actualPath.endsWith("address")) {
      expectedValue = fullAddress(expectedValue);
      actualValue = fullAddress(actualValue);
    }
    if (actualPath.endsWith("academicYear")) {
      expectedValue = String(expectedValue).match(/20\d{2}\s*[-/–—]\s*20\d{2}/)?.[0] || expectedValue;
      actualValue = String(actualValue).match(/20\d{2}\s*[-/–—]\s*20\d{2}/)?.[0] || actualValue;
    }
    if (expectedValue === undefined || expectedValue === null || expectedValue === "") return [];
    return toComparable(expectedValue, actualPath) === toComparable(actualValue, actualPath) ? [] : [label];
  });
}

export class RequiredFieldsRule extends ValidationRule {
  constructor() { super("REQUIRED_FIELDS", "Zorunlu alanlar"); }
  validate({ data }) {
    const fields = [
      ["student.identityNo", "Kimlik numarası"], ["student.nationality", "Uyruk"], ["student.department", "Bölüm"],
      ["student.name", "Ad soyad"], ["student.birthDate", "Doğum tarihi"], ["student.academicYear", "Öğretim yılı"],
      ["student.studentNo", "Öğrenci numarası"], ["student.email", "E-posta"], ["student.phone", "Telefon"],
      ["student.address", "İkametgâh adresi"], ["student.healthStatus", "Sağlık yardım statüsü"],
      ["company.name", "Staj yapılan yer"], ["company.startDate", "Staj başlangıç tarihi"], ["company.endDate", "Staj bitiş tarihi"],
      ["company.internshipDays", "Staj gün sayısı"], ["company.email", "Firma e-postası"], ["company.phone", "Firma telefonu"],
      ["company.address", "Firma adresi"], ["company.engineerCount", "Mühendis sayısı"],
      ["employer.name", "İşveren adı"], ["employer.title", "İşveren görevi"], ["employer.email", "İşveren e-postası"], ["employer.phone", "İşveren telefonu"],
    ];
    const missing = fields.filter(([path]) => !String(getPath(data, path) ?? "").trim()).map(([, label]) => label);
    return missing.length ? this.result("error", `${missing.length} zorunlu alan boş.`, undefined, missing) : this.result("success", "Tüm zorunlu alanlar doldurulmuş.");
  }
}

export class IdentityRule extends ValidationRule {
  constructor() { super("IDENTITY", "Kimlik numarası"); }
  validate({ data }) {
    const identity = String(getPath(data, "student.identityNo") ?? "").replace(/\D/g, "");
    const nationality = normalizeText(getPath(data, "student.nationality"));
    if (identity.length !== 11) return this.result("error", "Kimlik numarası 11 haneli olmalıdır.", "student.identityNo");
    if (nationality.includes("t.c") || nationality === "tc" || nationality.includes("turk")) {
      if (identity.startsWith("0")) return this.result("error", "T.C. kimlik numarasının ilk hanesi 0 olamaz.", "student.identityNo");
    } else if (!identity.startsWith("99")) return this.result("error", "Yabancı kimlik numarası 99 ile başlamalıdır.", "student.identityNo");
    return this.result("success", "Kimlik numarası biçimi uygun.", "student.identityNo");
  }
}

export class ContactRule extends ValidationRule {
  constructor() { super("CONTACT", "İletişim bilgileri"); }
  validate({ data }) {
    const contacts = [
      ["student", "Öğrenci"], ["company", "Kurum"], ["employer", "İşveren"],
    ];
    const errors = [];
    for (const [path, label] of contacts) {
      const email = String(getPath(data, `${path}.email`) ?? "");
      const phone = getPath(data, `${path}.phone`);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push(`${label} e-posta biçimi geçersiz.`);
      if (!isValidPhone(phone)) errors.push(`${label} telefonu +90 xxx xxx xx xx biçiminde olmalıdır.`);
    }
    return errors.length ? this.result("error", errors.join(" "), "student.emailPhone") : this.result("success", "E-posta ve telefon biçimleri uygun.");
  }
}

const addressParts = [
  { label: "Mahalle", pattern: /\bmah|\bosb\b|organize sanayi|sanayi sitesi/g },
  { label: "Cadde/Sokak", pattern: /sok|cad|\bcd\b|\bsk\b|bulvar|\bblv\b|\bbulv\b|asfalt|\byolu?\b|meydan/g },
  { label: "Bina No", pattern: /(?<!daire )(?<!d )\bno\s*\d+/g },
  { label: "Daire No", pattern: /\b(?:daire|d)\b\.?\s*(?:no\s*)?\d+|(?<=\bno\s*\d+[a-z]?\s*)\/\s*\d+/g, studentOnly: true },
  { label: "İlçe/İl", pattern: /[a-z]{3,}\s*\/\s*[a-z]{3,}/g },
];

function checkAddress(value, isStudent) {
  const address = normalizeText(String(fullAddress(value) ?? "").replace(/[:,]/g, " "));
  const missing = [];
  let ordered = true;
  let cursor = 0;
  for (const { label, pattern, studentOnly } of addressParts) {
    if (studentOnly && !isStudent) continue;
    const positions = [...address.matchAll(pattern)].map((match) => match.index);
    const next = positions.find((position) => position >= cursor);
    if (!positions.length) missing.push(label);
    else if (next === undefined) ordered = false;
    else cursor = next;
  }
  return { missing, ordered };
}

export class AddressRule extends ValidationRule {
  constructor() { super("ADDRESS", "Adres alanları"); }
  validate({ data }) {
    const errors = [];
    for (const [path, label, isStudent] of [["student.address", "İkametgâh", true], ["company.address", "Kurum", false]]) {
      const { missing, ordered } = checkAddress(getPath(data, path), isStudent);
      if (missing.length) errors.push(`${label} adresinde eksik: ${missing.join(", ")}.`);
      if (!ordered) errors.push(`${label} adresi Mahalle, Cadde/Sokak, Bina No${isStudent ? ", Daire No" : ""}, İlçe/İl sırasıyla yazılmalıdır.`);
    }
    return errors.length ? this.result("error", errors.join(" "), "student.address") : this.result("success", "Öğrenci ve kurum adresleri tam ve doğru sırada.");
  }
}

export class AcademicDateRule extends ValidationRule {
  constructor() { super("ACADEMIC_DATE", "Öğretim yılı ve teslim tarihi"); }
  validate({ data, application }) {
    const academicYear = String(getPath(data, "student.academicYear") ?? "");
    const match = academicYear.match(/(20\d{2})\s*[-/–—]\s*(20\d{2})/);
    const issues = [];
    if (!match || Number(match[2]) !== Number(match[1]) + 1) issues.push("Öğretim yılı ardışık iki yıl olmalıdır.");
    if (!/\b(?:guz|bahar|yaz)\b/.test(normalizeText(academicYear))) issues.push("Yarıyıl bilgisi eksik. Örnek: 2026-2027 Güz.");
    const start = getPath(data, "company.startDate") || application.internshipStart;
    const end = getPath(data, "company.endDate") || application.internshipEnd;
    const leadDays = daysBetween(application.createdAt, start);
    const startDate = toUtcCalendarDate(start);
    const endDate = toUtcCalendarDate(end);
    if (!startDate || !endDate || startDate > endDate) issues.push("Staj başlangıç ve bitiş tarihleri geçerli ve sıralı olmalıdır.");
    if (match && startDate && endDate) {
      const firstYear = Number(match[1]);
      const lastYear = Number(match[2]);
      const yearStart = new Date(Date.UTC(firstYear, 8, 1));
      const yearEnd = new Date(Date.UTC(lastYear, 8, 30));
      if (startDate < yearStart || endDate > yearEnd) issues.push(`Staj tarihleri ${firstYear}-${lastYear} öğretim yılıyla uyumlu değildir.`);
    }
    const suggestedSubmissionDate = startDate ? new Date(startDate.getTime() - 30 * 86_400_000).toISOString().slice(0, 10) : undefined;
    if (leadDays !== null && leadDays < 30) issues.push(`Belge başlangıçtan en az 30 gün önce teslim edilmelidir. Önerilen son teslim: ${suggestedSubmissionDate}.`);
    return issues.length ? this.result("error", issues.join(" "), "company.startDate", { suggestedSubmissionDate, leadDays }) : this.result("success", "Öğretim yılı, yarıyıl, tarih sırası ve 30 gün teslim kuralı uygun.", undefined, { suggestedSubmissionDate, leadDays });
  }
}

export class InternshipDaysRule extends ValidationRule {
  constructor() { super("INTERNSHIP_DAYS", "Staj gün sayısı"); }
  validate({ data, application }) {
    const start = getPath(data, "company.startDate") || application.internshipStart;
    const end = getPath(data, "company.endDate") || application.internshipEnd;
    const weekdays = application.selectedWeekdays?.length ? application.selectedWeekdays : [1, 2, 3, 4, 5];
    const calculated = calculateInternshipDays(start, end, weekdays);
    const declared = Number(getPath(data, "company.internshipDays"));
    if (!calculated || !declared) return this.result("warning", "Staj günü hesabı için tarih ve gün bilgileri tamamlanmalıdır.");
    return calculated === declared
      ? this.result("success", `Staj gün sayısı tutarlı: ${calculated} gün.`, "company.internshipDays", { calculated })
      : this.result("error", `Belgede ${declared}, takvim hesabında ${calculated} gün bulundu.`, "company.internshipDays", { calculated, declared });
  }
}

export class EmployerApprovalRule extends ValidationRule {
  constructor() { super("APPROVALS", "İmza ve onay alanları"); }
  validate({ data, extractionMeta = {} }) {
    const analyzed = Boolean(extractionMeta.approvalAnalysisAvailable);
    const located = analyzed && extractionMeta.approvalLayout !== "fixed-regions";
    const errors = [];
    const warnings = [];

    for (const [path, signal, label] of [
      ["approvals.studentSigned", "studentApprovalSignal", "Öğrenci onay kısmı"],
      ["approvals.advisorSigned", "advisorApprovalSignal", "Staj danışmanı onay kısmı"],
    ]) {
      if (getPath(data, path)) errors.push(`${label} boş olmalıdır.`);
      else if (located && extractionMeta[signal]) errors.push(`${label} boş olmalıdır; belgede imza algılandı.`);
      else if (analyzed && extractionMeta[signal]) warnings.push(`${label} dolu görünüyor; alanın boş olduğunu görsel olarak kontrol edin.`);
    }

    for (const [path, signal, label] of [
      ["employer.signaturePresent", "employerSignatureSignal", "imzası"],
      ["employer.stampPresent", "employerStampSignal", "kaşesi"],
    ]) {
      if (analyzed && extractionMeta[signal]) continue;
      const declared = Boolean(getPath(data, path));
      if (located) errors.push(`İşveren ${label} belgede algılanamadı.`);
      else if (declared) warnings.push(`İşveren ${label} beyan edildi ancak bu dosyada otomatik doğrulanamadı; yönetici kontrol etmelidir.`);
      else errors.push(`İşveren ${label} bulunmalıdır.`);
    }

    if (extractionMeta.employerSignatureUncertain) warnings.push("İşveren hücresinde tek resim var; imza ve kaşenin ikisini de içerdiğini kontrol edin.");

    if (errors.length) return this.result("error", [...errors, ...warnings].join(" "), "approvals");
    return warnings.length
      ? this.result("warning", warnings.join(" "), "approvals", { requiresManualReview: true })
      : this.result("success", "Onay alanları beklenen durumda.");
  }
}

export class EngineerCountRule extends ValidationRule {
  constructor() { super("ENGINEER_COUNT", "Mühendis sayısı"); }
  validate({ data }) {
    const count = Number(getPath(data, "company.engineerCount"));
    if (!Number.isFinite(count) || count < 1) return this.result("error", "Mühendis sayısı en az 1 olmalıdır.", "company.engineerCount");
    if (count < 5 && !getPath(data, "company.engineerDepartment")) return this.result("warning", "Mühendis sayısı 5’in altında; mezun olunan bölüm girilmelidir.", "company.engineerDepartment");
    return this.result("success", "Mühendis sayısı kuralı uygun.");
  }
}

export class DatasetMatchRule extends ValidationRule {
  constructor() { super("DATASET_MATCH", "Test veri seti karşılaştırması"); }
  validate({ datasetRecord, data }) {
    if (!datasetRecord) return this.result("error", "Öğrenci numarası için test veri seti kaydı bulunamadı.");
    const mismatches = compareProfile(datasetRecord, data, [
      ["name", "student.name", "Ad soyad"], ["studentNo", "student.studentNo", "Öğrenci no"],
      ["identityNo", "student.identityNo", "Kimlik no"], ["nationality", "student.nationality", "Uyruk"],
      ["birthDate", "student.birthDate", "Doğum tarihi"], ["address", "student.address", "Adres"],
      ["department", "student.department", "Bölüm"], ["academicYear", "student.academicYear", "Öğretim yılı"],
      ["previousInternshipDays", "student.previousInternshipDays", "Önceki staj günü"], ["email", "student.email", "E-posta"],
      ["phone", "student.phone", "Telefon"], ["healthStatus", "student.healthStatus", "Sağlık statüsü"],
    ]);
    return mismatches.length ? this.result("error", `Veri setiyle uyuşmayan alanlar: ${mismatches.join(", ")}.`, undefined, mismatches) : this.result("success", "Öğrenci bilgileri test veri setiyle eşleşiyor.");
  }
}

export class UserMatchRule extends ValidationRule {
  constructor() { super("USER_MATCH", "Kullanıcı profili karşılaştırması"); }
  validate({ currentUser, data }) {
    if (!currentUser) return this.result("error", "Giriş yapan öğrenci profili bulunamadı.");
    const mismatches = compareProfile(currentUser, data, [
      ["name", "student.name", "Ad soyad"], ["studentNo", "student.studentNo", "Öğrenci no"],
      ["identityNo", "student.identityNo", "Kimlik no"], ["nationality", "student.nationality", "Uyruk"],
      ["birthDate", "student.birthDate", "Doğum tarihi"], ["address", "student.address", "Adres"],
      ["department", "student.department", "Bölüm"], ["academicYear", "student.academicYear", "Öğretim yılı"],
      ["previousInternshipDays", "student.previousInternshipDays", "Önceki staj günü"], ["email", "student.email", "E-posta"],
      ["phone", "student.phone", "Telefon"], ["healthStatus", "student.healthStatus", "Sağlık statüsü"],
    ]);
    return mismatches.length ? this.result("error", `Kullanıcı profiliyle uyuşmayan alanlar: ${mismatches.join(", ")}.`, undefined, mismatches) : this.result("success", "Belgedeki öğrenci bilgileri giriş yapan kullanıcıyla eşleşiyor.");
  }
}
