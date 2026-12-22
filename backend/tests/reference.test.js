import test from "node:test";
import assert from "node:assert/strict";
import { correctExtraction, correctReferenceFields, referenceMatchers } from "../src/domain/matching/referenceCorrector.js";

test("il ve ilçe listesi 81 il ve 973 ilçe içerir", async () => {
  const { readFile } = await import("node:fs/promises");
  const provinces = JSON.parse(await readFile(new URL("../data/turkey-provinces.json", import.meta.url), "utf8"));
  assert.equal(provinces.length, 81);
  assert.equal(provinces.reduce((sum, item) => sum + item.districts.length, 0), 973);
  assert.ok(provinces.find((item) => item.name === "Kocaeli").districts.includes("İzmit"));
});

test("OCR ile bozulan bölüm adı listedeki en yakın mühendislik bölümüne düzeltilir", () => {
  const { departments } = referenceMatchers();
  assert.equal(departments.match("Youlin Mühendisliği")?.value, "Yazılım Mühendisliği");
  assert.equal(departments.match("Bilgisyar Muh.")?.value, "Bilgisayar Mühendisliği");
  assert.equal(departments.match("Makina Mühendisliği")?.value, "Makine Mühendisliği");
  assert.equal(departments.match("Psikoloji"), null);
  assert.equal(departments.match("Bilgisayar Programcılığı"), null);
  assert.equal(departments.match("Yonulum Heves El"), null);
});

test("adresteki il ve ilçe OCR hataları listeden düzeltilir, ilçe olmayan yerler değişmez", () => {
  const { addresses } = referenceMatchers();
  assert.equal(addresses.correct("Locoeli Universitesi Umuttepe 41001, 12mit | Kocoeli").text, "Kocaeli Universitesi Umuttepe 41001, İzmit | Kocaeli");
  assert.equal(addresses.correct("Umuttepe Yerleşkesi 41001, izmit / Kocodi").text, "Umuttepe Yerleşkesi 41001, izmit / Kocaeli");
  assert.equal(addresses.correct("Ankara Caddesi No 3 Cankaya Ankara").text, "Ankara Caddesi No 3 Cankaya Ankara");
  assert.equal(addresses.correct("Umuttepe / Kocaeli").corrections.length, 0);
  const inferred = addresses.correct("Bağlar Mah. No 3 Kadıköy");
  assert.deepEqual([inferred.province, inferred.district], ["İstanbul", "Kadıköy"]);
});

test("liste düzeltmesi yalnızca OCR ile okunan belgelere uygulanır ve kaydedilir", () => {
  const data = { student: { department: "Youlin Mühendisliği", address: "Gül Sok. No 2 Gebse / Kocaeli" } };
  const ocr = correctExtraction({ data, meta: { method: "vision-ocr" } });
  assert.equal(ocr.data.student.department, "Yazılım Mühendisliği");
  assert.equal(ocr.data.student.address, "Gül Sok. No 2 Gebze / Kocaeli");
  assert.deepEqual(ocr.meta.referenceCorrections.map((item) => item.corrected), ["Yazılım Mühendisliği", "Gebze"]);
  assert.equal(data.student.department, "Youlin Mühendisliği");
  const typed = correctExtraction({ data, meta: { method: "pdf-text" } });
  assert.equal(typed.data.student.department, "Youlin Mühendisliği");
  assert.equal(correctReferenceFields({}).corrections.length, 0);
});
