import { similarity } from "../utils/similarity.js";
import { getPath, toComparable } from "../utils/normalization.js";

const comparisonFields = [
  ["student.identityNo", "T.C. / yabancı kimlik numarası"],
  ["student.nationality", "Uyruk"],
  ["student.department", "Bölüm"],
  ["student.name", "Ad soyad"],
  ["student.previousInternshipDays", "Önceki staj gün sayısı"],
  ["student.birthDate", "Doğum tarihi"],
  ["student.academicYear", "Öğretim yılı"],
  ["student.studentNo", "Öğrenci numarası"],
  ["student.email", "E-posta"],
  ["student.phone", "Telefon"],
  ["student.address", "İkametgâh adresi"],
  ["student.healthStatus", "Sağlık yardım statüsü"],
  ["company.name", "Staj yeri adı"],
  ["company.abroad", "Yurtdışı stajı"],
  ["company.serviceArea", "Hizmet alanı"],
  ["company.startDate", "Staj başlangıç tarihi"],
  ["company.endDate", "Staj bitiş tarihi"],
  ["company.internshipDays", "Staj gün sayısı"],
  ["company.email", "Staj yeri e-postası"],
  ["company.phone", "Staj yeri telefonu"],
  ["company.address", "Staj yeri adresi"],
  ["company.employeeCount", "Çalışan sayısı"],
  ["company.engineerCount", "Mühendis sayısı"],
  ["employer.name", "İşveren / yetkili adı"],
  ["employer.title", "Yetkili görevi"],
  ["employer.email", "Yetkili e-postası"],
  ["employer.phone", "Yetkili telefonu"],
];

// OCR tek harf hatası yapabildiği için yalnızca serbest metin alanlarında yakın eşleşme kabul edilir.
// Kimlik no, tarih, telefon ve gün sayısı gibi alanlar her zaman birebir aynı olmalıdır.
const freeTextFields = new Set([
  "student.name", "student.department", "student.address", "company.name", "company.serviceArea",
  "company.address", "employer.name", "employer.title",
]);
const similarityThreshold = 0.8;

export function compareManualAndExtracted(manualData, extractedData, { tolerant = false } = {}) {
  return comparisonFields.map(([path, label]) => {
    const manual = getPath(manualData, path);
    const extracted = getPath(extractedData, path);
    const manualComparable = toComparable(manual, path);
    const extractedComparable = toComparable(extracted, path);
    let status = "match";
    if (!manualComparable && !extractedComparable) status = "missing-both";
    else if (!manualComparable) status = "missing-manual";
    else if (!extractedComparable) status = "missing-document";
    else if (manualComparable !== extractedComparable) {
      status = tolerant && freeTextFields.has(path) && similarity(manualComparable, extractedComparable) >= similarityThreshold ? "similar" : "mismatch";
    }
    return { path, label, manual: manual ?? "", extracted: extracted ?? "", status };
  });
}
