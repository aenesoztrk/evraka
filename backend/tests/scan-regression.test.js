import { wordSource } from "../src/domain/readers/formScanner.js";
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PdfReader } from "../src/domain/readers/PdfReader.js";
import { ImageOcrReader } from "../src/domain/readers/ImageOcrReader.js";

const file = async path => ({ buffer: await readFile(new URL(path, import.meta.url)) });

// Use synthetic cells so the suite never depends on private local PDFs.
async function approvalSignal(kind) {
  const width = 480, height = 140;
  const cell = { left: 0, top: 0, right: width, bottom: height };
  const page = { width, height, cells: [cell], data: Buffer.alloc(width * height, 255), lineZone: Buffer.alloc(width * height) };
  const lines = [];
  if (kind === "karalama") {
    for (let y = 35; y < 95; y++) {
      for (let x = 40; x < 300; x += 20) {
        const offset = y * width + x + Math.floor(y / 3);
        page.data.fill(0, offset, offset + 4);
      }
    }
  } else {
    const word = { left: 260, right: 440, top: 40, bottom: 65, text: "VKN 1234567890", confidence: 99 };
    lines.push({ ...word, words: [word], fromTextLayer: true });
    if (kind === "soluk-kase") {
      for (let y = 40; y < 65; y++) page.data.fill(240, y * width + 260, y * width + 440);
    }
  }
  return wordSource(page, []).analyzeEmployer(cell, { lines }, {});
}

test("metin katmanındaki görünmez kaşeyi reddeder, görünür kaşeyi korur", async () => {
  const hidden = await approvalSignal("örtülü");
  assert.equal(hidden.employerStampSignal, false);
  const { meta } = await new PdfReader().read(await file("../../sample-data/ek16-ornek-gecerli.pdf"));
  assert.equal(meta.employerStampSignal, true);
  assert.equal(meta.employerSignatureSignal, true);
});

test("iletişim hücresini profil bilgisi olmadan farklı ölçeklerde okur", async () => {
  const { data } = await new ImageOcrReader().read(await file("../../sample-data/ek16-ornek-el-yazisi.png"));
  assert.equal(data.student.email, "elif.sahin@example.com");
});

for (const name of ["karalama", "soluk-kase"]) {
  test(name + " tek başına imza veya kaşe kanıtı sayılmaz", async () => {
    const meta = await approvalSignal(name);
    assert.equal(meta.employerStampSignal, false);
    assert.equal(meta.employerSignatureSignal, false);
  });
}
