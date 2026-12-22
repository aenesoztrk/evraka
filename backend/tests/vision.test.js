import test from "node:test";
import assert from "node:assert/strict";
import { recognizeWithVision, visionWords } from "../src/utils/visionOcr.js";
import { createScanState, fillFromTextLines, wordSource } from "../src/domain/readers/formScanner.js";

const symbols = (text, breakType) => [...text].map((character, index, all) => ({
  text: character,
  ...(index === all.length - 1 && breakType ? { property: { detectedBreak: { type: breakType } } } : {}),
}));
const word = (text, left, top, right, bottom, breakType = "SPACE", confidence = 0.9) => ({
  confidence,
  symbols: symbols(text, breakType),
  boundingBox: { vertices: [{ x: left, y: top }, { x: right, y: top }, { x: right, y: bottom }, { x: left, y: bottom }] },
});
const response = (words) => ({ fullTextAnnotation: { text: "", pages: [{ blocks: [{ paragraphs: [{ words }] }] }] } });

test("Cloud Vision kelimelerini koordinat ve boşluk bilgisiyle ayrıştırır", () => {
  const words = visionWords(response([word("25", 10, 10, 30, 30, null), word("/", 30, 10, 36, 30, null), word("01", 36, 10, 56, 30, "EOL_SURE_SPACE")]));
  assert.deepEqual(words.map((item) => [item.text, item.space, item.confidence]), [["25", false, 90], ["/", false, 90], ["01", true, 90]]);
  assert.deepEqual({ left: words[0].left, right: words[0].right, top: words[0].top, bottom: words[0].bottom }, { left: 10, right: 30, top: 10, bottom: 30 });
});

test("Cloud Vision kelimeleri tablo hücrelerine dağıtılır ve alan değerine dönüşür", async () => {
  const label = { left: 0, top: 0, right: 200, bottom: 40 };
  const value = { left: 200, top: 0, right: 600, bottom: 40 };
  const page = { width: 800, height: 100, cells: [label, value] };
  const words = visionWords(response([
    word("Doğum", 10, 10, 70, 30), word("Tarihi", 75, 10, 130, 30, "EOL_SURE_SPACE"),
    word("01", 220, 8, 250, 32, null), word("/", 250, 8, 258, 32, null), word("01", 258, 8, 288, 32, null),
    word("/", 288, 8, 296, 32, null), word("2001", 296, 8, 350, 32, "EOL_SURE_SPACE"),
  ]));
  const source = wordSource(page, words);
  assert.equal((await source.read(label)).text, "Doğum Tarihi");
  const field = await source.readField(value, { path: "student.birthDate", type: "date" });
  assert.equal(field.text, "01/01/2001");
  assert.equal(field.confidence, 90);
  assert.ok(field.value);
});

test("Cloud Vision hata döndürürse anlaşılır bir hata verir", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ error: { message: "API key not valid" } }), { status: 400 });
  try {
    await assert.rejects(recognizeWithVision(Buffer.from("x")), /Google Cloud Vision hatası: API key not valid/);
  } finally {
    globalThis.fetch = original;
  }
});

test("Cloud Vision'ın daire olarak okuduğu sıfır sayı alanında 0 olur", async () => {
  const cell = { left: 0, top: 0, right: 200, bottom: 40 };
  const source = wordSource({ width: 200, height: 40, cells: [cell] }, visionWords(response([word("○", 90, 10, 110, 30, "EOL_SURE_SPACE")])));
  assert.equal((await source.readField(cell, { path: "student.previousInternshipDays", type: "number" })).value, "0");
});

test("tablonun sağına taşan el yazısı aynı satırdaki hücreye eklenir", async () => {
  const cell = { left: 0, top: 0, right: 400, bottom: 40 };
  const source = wordSource({ width: 1000, height: 40, cells: [cell] }, visionWords(response([
    word("Umuttepe", 300, 10, 380, 30), word("İzmit", 390, 10, 440, 30, "EOL_SURE_SPACE"),
    word("dipnot", 900, 10, 980, 30, "EOL_SURE_SPACE"),
  ])));
  assert.equal((await source.read(cell)).text, "Umuttepe İzmit");
});

test("çizgisi olmayan satırlardaki alanlar sütun konumuna göre doldurulur", () => {
  const cells = [0, 300, 600, 900].map((left, index, all) => ({ left, right: all[index + 1] ?? 1200, top: 100, bottom: 140 }));
  const words = visionWords(response([
    word("STAJ", 0, 40, 60, 60), word("YAPILAN", 70, 40, 160, 60), word("YERİN", 170, 40, 240, 60, "EOL_SURE_SPACE"),
    word("Telefon", 10, 200, 90, 220), word("No", 95, 200, 120, 220, "SURE_SPACE"),
    word("0262", 310, 200, 360, 220), word("321", 370, 200, 410, 220), word("45", 420, 200, 445, 220), word("67", 450, 200, 475, 220, "SURE_SPACE"),
    word("Çalışan", 610, 200, 690, 220), word("Sayısı", 695, 200, 760, 220, "SURE_SPACE"), word("24", 910, 200, 940, 220, "EOL_SURE_SPACE"),
  ]));
  const state = createScanState();
  state.data = { company: { employeeCount: "" } };
  fillFromTextLines(state, { width: 1200, height: 400, cells }, words);
  assert.equal(state.data.company.phone, "0262 321 45 67");
  assert.equal(state.data.company.employeeCount, "24");
});
