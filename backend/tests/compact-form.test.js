import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { preparePage, readCheckedBox } from "../src/domain/readers/pageImage.js";
import { wordSource, createScanState, scanFormPage } from "../src/domain/readers/formScanner.js";

function blank(width, height, cells) {
  return { width, height, cells, data: Buffer.alloc(width * height, 255), lineZone: Buffer.alloc(width * height) };
}
function rect(page, x, y, w, h) {
  for (let j = y; j < y+h; j++) page.data.fill(0, j*page.width+x, j*page.width+x+w);
}
const box = (left, top, right, bottom) => ({ left, top, right, bottom });
const token = (text, bounds, confidence = 98) => ({ text, ...bounds, confidence, space: true });

test("dar satırlardaki komşu hücreleri korur", async () => {
  const input = Buffer.from('<svg width="1700" height="250"><rect width="100%" height="100%" fill="white"/><path d="M100 50H900V152H100Z M100 84H900 M100 118H900 M500 50V152" stroke="black" stroke-width="2" fill="none"/></svg>');
  const page = await preparePage(await sharp(input).png().toBuffer(), { deskew: false });
  assert.equal(page.cells.length, 6);
});

test("OCR yıl ayracını atladığında iki yılı okur, eksik yılı uydurmaz", async () => {
  const cell = box(0,0,300,42), page = blank(300,42,[cell]);
  for (const [text, expected] of [["2025 2026 Güz","2025-2026 Güz"],["2025 Güz",""]]) {
    const source = wordSource(page,[token(text, cell)]);
    assert.equal((await source.readField(cell,{type:"academicYear"})).value, expected);
  }
});

test("telefonla birleşen hücrede kenarı aşan işareti bulur, boş kutuyu seçmez", async () => {
  const label = box(0,45,200,260), value = box(205,0,400,260);
  const page = blank(400,260,[label,value]);
  for (let i = 0; i < 6; i++) {
    const y = 56 + i*32;
    rect(page,230,y,22,2); rect(page,230,y+20,22,2);
    rect(page,230,y,2,22); rect(page,250,y,2,22);
  }
  assert.equal(readCheckedBox(page,value),null);
  for(let j=0;j<23;j++) rect(page,236+j,56+3*32+14-j,2,4);
  const state = createScanState();
  await scanFormPage(wordSource(page,[token("Sağlık Yardım Statüsü",label)]),page,state);
  assert.equal(state.data.student.healthStatus,4);
  rect(page,235,61,12,12);
  assert.equal(readCheckedBox(page,value),null);
});

test("kaşe ile aynı satırdaki büyük belirsiz OCR kutusu mürekkep yoksa imza sayılmaz", async () => {
  const cell=box(0,0,500,140), page=blank(500,140,[cell]);
  const source=wordSource(page,[token("İmza / Kaşe",box(5,3,120,18)),token("iz",box(30,46,150,106),58),token("Firma",box(300,54,395,74))]);
  rect(page,300,54,95,20);
  const check=async()=>source.analyzeEmployer(cell,await source.read(cell),{company:{name:"Firma"}});
  assert.equal((await check()).employerSignatureSignal,false);
  for(let x=0;x<115;x++) rect(page,30+x,Math.round(74+18*Math.sin(x/18)),1,8);
  assert.equal((await check()).employerSignatureSignal,true);
});
