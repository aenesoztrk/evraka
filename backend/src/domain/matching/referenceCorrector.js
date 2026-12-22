import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getPath, setPath } from "../../utils/normalization.js";
import { AddressMatcher } from "./AddressMatcher.js";
import { DepartmentMatcher } from "./DepartmentMatcher.js";
import { comparableWord } from "./ReferenceMatcher.js";

const dataDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../data");
const readJson = (name) => JSON.parse(readFileSync(path.join(dataDirectory, name), "utf8"));

let matchers = null;

export function referenceMatchers() {
  matchers ||= {
    departments: new DepartmentMatcher(readJson("engineering-departments.json")),
    addresses: new AddressMatcher(readJson("turkey-provinces.json")),
  };
  return matchers;
}

const departmentPaths = ["student.department", "company.engineerDepartment"];
const addressPaths = ["student.address", "company.address"];

export function correctReferenceFields(input) {
  const data = structuredClone(input || {});
  const corrections = [];
  const { departments, addresses } = referenceMatchers();
  for (const fieldPath of departmentPaths) {
    const value = getPath(data, fieldPath);
    if (typeof value !== "string" || !value.trim()) continue;
    const match = departments.match(value);
    if (!match || comparableWord(value, { ocr: false }) === comparableWord(match.value, { ocr: false })) continue;
    setPath(data, fieldPath, match.value);
    corrections.push({ path: fieldPath, kind: "department", original: value, corrected: match.value, score: match.score });
  }
  for (const fieldPath of addressPaths) {
    const value = getPath(data, fieldPath);
    const text = typeof value === "string" ? value : value?.fullText;
    if (typeof text !== "string" || !text.trim()) continue;
    const result = addresses.correct(text);
    if (!result.corrections.length) continue;
    setPath(data, fieldPath, typeof value === "string" ? result.text : { ...value, fullText: result.text });
    corrections.push(...result.corrections.map((item) => ({ path: fieldPath, ...item })));
  }
  return { data, corrections };
}

export function correctExtraction(extraction) {
  if (!String(extraction?.meta?.method || "").includes("ocr")) return extraction;
  const { data, corrections } = correctReferenceFields(extraction.data);
  return { ...extraction, data, meta: { ...extraction.meta, referenceCorrections: corrections } };
}
