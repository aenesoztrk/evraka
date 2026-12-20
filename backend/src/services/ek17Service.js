import path from "node:path";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import JSZip from "jszip";
import * as cheerio from "cheerio";
import { AppError } from "../utils/AppError.js";
import { toUtcCalendarDate } from "../utils/date.js";
import { getPath, normalizeText } from "../utils/normalization.js";

// Ek-17, bölümün paylaştığı "Staj Başvuru Listesi" Excel şablonudur. Dosya sıfırdan çizilmez;
// şablonun kendisi açılıp yalnızca hücreleri doldurulur. Böylece kenarlıklar, dipnotlar ve sayfa düzeni aynen korunur.
const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
const templatePath = path.resolve(currentDirectory, "../../templates/ek17-template.xlsx");
const sheetPath = "xl/worksheets/sheet1.xml";

export const ek17MimeType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

const firstStudentRow = 6;
const templateCapacity = 17;
const lastStudentRow = firstStudentRow + templateCapacity - 1;

function academicYearText(value) {
  const match = String(value ?? "").match(/(20\d{2})\s*[-/]\s*(20\d{2})/);
  return match ? `${match[1]}-${match[2]}` : "";
}

function departmentName(value) {
  // Şablon başlığı "… MÜHENDİSLİĞİ BÖLÜMÜ" ile bittiği için bölüm adından bu kısım çıkarılır.
  return String(value ?? "").trim().replace(/\s*mühendisliği(\s+bölümü)?\s*$/iu, "").toLocaleUpperCase("tr-TR");
}

export function splitFullName(value) {
  const words = String(value ?? "").trim().split(/\s+/).filter(Boolean);
  if (words.length < 2) return { firstName: words[0] || "", lastName: "" };
  return { firstName: words.slice(0, -1).join(" "), lastName: words.at(-1) };
}

function addressText(value) {
  if (!value || typeof value !== "object") return String(value ?? "").trim();
  return value.fullText || [value.neighborhood, value.street, value.buildingNo, value.apartmentNo, value.district, value.city].filter(Boolean).join(" ");
}

/** Tamamlanan bir başvuruyu Ek-17 satırına dönüştürür. Arayüzdeki önizleme de bu satırları kullanır. */
export function ek17Row(application) {
  const data = application.manualData || {};
  const identityNo = String(getPath(data, "student.identityNo") ?? "").replace(/\D/g, "");
  const nationality = String(getPath(data, "student.nationality") ?? "").trim();
  return {
    id: String(application._id ?? ""),
    ...splitFullName(getPath(data, "student.name")),
    studentNo: getPath(data, "student.studentNo"),
    identityNo,
    // Dipnot: 99 ile başlayan numaralar yabancı uyrukludur ve uyruk bilgisinin yazılması gerekir.
    nationality: identityNo.startsWith("99") ? nationality || "Yabancı" : "",
    birthDate: getPath(data, "student.birthDate"),
    healthStatus: getPath(data, "student.healthStatus"),
    startDate: getPath(data, "company.startDate"),
    endDate: getPath(data, "company.endDate"),
    internshipDays: getPath(data, "company.internshipDays"),
    absentDays: application.absentDays ?? 0,
    abroad: [true, "true", "E", "e"].includes(getPath(data, "company.abroad")) ? "E" : "H",
    company: [getPath(data, "company.name"), addressText(getPath(data, "company.address"))].filter(Boolean).join(" - "),
  };
}

/** Liste tek bir bölüm ve öğretim yılı içindir; karışık seçim şablon başlığını yanlış yapar. */
export function ek17Heading(applications) {
  if (!applications.length) throw new AppError("Ek-17 için en az bir tamamlanan başvuru seçin.", 422);
  const departments = new Map(applications.map((item) => {
    const name = departmentName(getPath(item.manualData, "student.department"));
    return [normalizeText(name), name];
  }));
  const years = new Set(applications.map((item) => academicYearText(getPath(item.manualData, "student.academicYear"))));
  if (departments.size > 1) throw new AppError("Ek-17 listesi tek bir bölüm için hazırlanır. Aynı bölümden öğrencileri seçin.", 422);
  if (years.size > 1) throw new AppError("Ek-17 listesi tek bir öğretim yılı için hazırlanır. Aynı öğretim yılındaki başvuruları seçin.", 422);
  return { department: [...departments.values()][0] || "……………", academicYear: [...years][0] || "……-……" };
}

function excelDate(value) {
  const date = toUtcCalendarDate(value);
  return date ? Math.round(date.getTime() / 86_400_000) + 25_569 : null;
}

/** Şablondaki bir hücre biçimini kopyalar; uzun metinler için satır kaydırma ve küçük punto ekler. */
function addStyle($, baseIndex, { fontSize, wrap = false, horizontal } = {}) {
  const formats = $("cellXfs");
  const style = formats.children("xf").eq(baseIndex).clone();
  if (fontSize) {
    const fonts = $("fonts");
    const font = fonts.children("font").eq(Number(style.attr("fontId"))).clone();
    font.children("sz").attr("val", String(fontSize));
    fonts.append(font);
    const fontIndex = fonts.children("font").length - 1;
    fonts.attr("count", String(fontIndex + 1));
    style.attr("fontId", String(fontIndex)).attr("applyFont", "1");
  }
  const alignment = style.children("alignment");
  if (wrap) alignment.attr("wrapText", "1").removeAttr("shrinkToFit");
  if (horizontal) alignment.attr("horizontal", horizontal);
  formats.append(style);
  const index = formats.children("xf").length - 1;
  formats.attr("count", String(index + 1));
  return String(index);
}

function writeCell($, reference, value, style) {
  const cell = $(`c[r="${reference}"]`);
  if (style) cell.attr("s", style);
  cell.empty().removeAttr("t");
  if (value === null || value === undefined || value === "") return;
  if (typeof value === "number") cell.append($("<v/>").text(String(value)));
  else cell.attr("t", "inlineStr").append($("<is/>").append($("<t/>").attr("xml:space", "preserve").text(String(value))));
}

const numberOrText = (value) => (value !== "" && value !== null && value !== undefined && Number.isFinite(Number(value)) ? Number(value) : value);

function shiftRow($, row, offset) {
  const number = Number($(row).attr("r")) + offset;
  $(row).attr("r", String(number));
  $(row).children("c").each((_index, cell) => { $(cell).attr("r", $(cell).attr("r").replace(/\d+$/, String(number))); });
}

/** 17'den fazla öğrenci varsa dipnotları aşağı kaydırıp son öğrenci satırını çoğaltır. */
function ensureCapacity($, count) {
  const extra = Math.max(0, count - templateCapacity);
  if (!extra) return 0;
  $("sheetData > row").each((_index, row) => { if (Number($(row).attr("r")) > lastStudentRow) shiftRow($, row, extra); });
  let previous = $(`sheetData > row[r="${lastStudentRow}"]`);
  for (let index = 1; index <= extra; index += 1) {
    const clone = $(`sheetData > row[r="${lastStudentRow}"]`).clone();
    shiftRow($, clone, index);
    previous.after(clone);
    previous = clone;
  }
  $("mergeCell").each((_index, merge) => {
    const reference = $(merge).attr("ref");
    if (Number(reference.match(/\d+/)[0]) > lastStudentRow) $(merge).attr("ref", reference.replace(/\d+/g, (row) => String(Number(row) + extra)));
  });
  $("dimension").attr("ref", `B1:M${31 + extra}`);
  return extra;
}

export async function createEk17Workbook(applications, { preparer = {}, date = new Date() } = {}) {
  const heading = ek17Heading(applications);
  const rows = applications.map(ek17Row);
  const archive = await JSZip.loadAsync(await readFile(templatePath));
  const $styles = cheerio.load(await archive.file("xl/styles.xml").async("string"), { xml: true });
  const $ = cheerio.load(await archive.file(sheetPath).async("string"), { xml: true });

  const styles = {
    name: addStyle($styles, 14, { fontSize: 10, wrap: true }),
    identity: addStyle($styles, 13, { fontSize: 9, wrap: true }),
    date: addStyle($styles, 16, { fontSize: 10, horizontal: "center" }),
    center: addStyle($styles, 13, { fontSize: 10 }),
    company: addStyle($styles, 26, { fontSize: 8, wrap: true }),
  };

  // Şablondaki tarih sütunları gg.aa.yyyy değerine dar gelip "####" gösterir.
  $('col[min="8"]').attr("width", "10.7");
  $('col[min="9"]').attr("max", "9").attr("width", "10.7").after('<col min="10" max="10" width="7.7109375" style="1" customWidth="1"/>');

  const offset = ensureCapacity($, rows.length);
  writeCell($, "B2", `KOCAELİ ÜNİVERSİTESİ ${heading.department} MÜHENDİSLİĞİ BÖLÜMÜ`);
  writeCell($, "B3", `${heading.academicYear} EĞİTİM ÖĞRETİM DÖNEMİ STAJ BAŞVURU LİSTESİ`);

  rows.forEach((row, index) => {
    const number = firstStudentRow + index;
    const companyLines = Math.ceil(row.company.length / 36);
    $(`sheetData > row[r="${number}"]`).attr("ht", String(Math.max(27, companyLines * 11.5 + 3))).attr("customHeight", "1");
    writeCell($, `B${number}`, index + 1);
    writeCell($, `C${number}`, row.firstName, styles.name);
    writeCell($, `D${number}`, row.lastName, styles.name);
    writeCell($, `E${number}`, [row.identityNo, row.nationality].filter(Boolean).join("\n"), styles.identity);
    writeCell($, `F${number}`, excelDate(row.birthDate), styles.date);
    writeCell($, `G${number}`, numberOrText(row.healthStatus), styles.center);
    writeCell($, `H${number}`, excelDate(row.startDate), styles.date);
    writeCell($, `I${number}`, excelDate(row.endDate), styles.date);
    writeCell($, `J${number}`, numberOrText(row.internshipDays), styles.center);
    writeCell($, `K${number}`, numberOrText(row.absentDays), styles.center);
    writeCell($, `L${number}`, row.abroad, styles.center);
    writeCell($, `M${number}`, row.company, styles.company);
  });

  writeCell($, `C${27 + offset}`, `Tarih : ${new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul", day: "2-digit", month: "2-digit", year: "numeric" }).format(date)}`);
  if (preparer.name) writeCell($, `C${29 + offset}`, `Adı-Soyadı: ${preparer.name}`);
  if (preparer.phone) writeCell($, `C${30 + offset}`, `Telefon : ${preparer.phone}`);

  archive.file("xl/styles.xml", $styles.xml());
  archive.file(sheetPath, $.xml());
  return archive.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}
