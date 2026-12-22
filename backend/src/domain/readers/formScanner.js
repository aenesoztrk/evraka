import { normalizeText, setPath } from "../../utils/normalization.js";
import { similarity } from "../../utils/similarity.js";
import { stampTextDetected } from "./approvalLayout.js";
import { findFieldSpec, transformValue } from "./fieldParser.js";
import { cropCell, groupRows, hasRegularHatching, inkRatio, readCheckedBox } from "./pageImage.js";

const whitelists = {
  identity: "0123456789", studentNo: "0123456789", number: "0123456789",
  date: "0123456789./-", phone: "0123456789+() ", boolean: "EHeh",
};

const signatureInkPixels = 650;
const approvalInkThreshold = 0.008;
const minimumFieldCount = 12;
const unreadInkPixels = 30;
const overflowRatio = 0.08;

async function recognizeCell(worker, page, cell, { whitelist = "", mode = "6", scale = 2 } = {}) {
  const crop = await cropCell(page, cell, { scale });
  if (!crop) return { text: "", confidence: null, lines: [], empty: true };
  await worker.setParameters({ tessedit_pageseg_mode: mode, tessedit_char_whitelist: whitelist, preserve_interword_spaces: "0" });
  const { data } = await worker.recognize(crop.image, {}, { text: true, blocks: true });
  const lines = (data.blocks || []).flatMap((block) => block.paragraphs.flatMap((paragraph) => paragraph.lines)).map((line) => ({
    text: line.text.trim(),
    ...crop.toPage(line.bbox),
    words: line.words.map((word) => ({ text: word.text, confidence: word.confidence, ...crop.toPage(word.bbox) })),
  }));
  return { text: data.text.trim(), confidence: data.confidence, lines };
}

const compactDigits = (text) => text.replace(/(\d)[ \t]+(?=\d)/g, "$1");

const repairDigits = (text) => (/^[oO○◯]$/.test(text.trim()) ? "0" : text.replace(/(?<=[\d./-])[oO○◯]|[oO○◯](?=[\d./-])/g, "0").replace(/(?<=\d)[lI|](?=[\d./-])/g, "1"));

function joinEmail(lines) {
  const joined = lines.filter((line) => line.replace(/\D/g, "").length < 9 || line.includes("@")).join("").replace(/\s+/g, "");
  return joined.includes("@") ? joined.replace(/\(@\)?/, "@") : joined.replace(/\((?:©|®|[adOQ])\)?|©|®/, "@");
}

function parseEmailPhone(text) {
  const lines = text.split("\n").map((line) => line.trim()).filter(Boolean);
  const phoneLine = lines.find((line) => !line.includes("@") && line.replace(/\D/g, "").length >= 10) || text;
  return { email: transformValue(joinEmail(lines), "email"), phone: transformValue(repairDigits(phoneLine), "phone") };
}

function parseCellValue(text, type) {
  if (type === "identity" || type === "studentNo") return transformValue(compactDigits(repairDigits(text)), type);
  if (type === "email") return transformValue(joinEmail(text.split("\n")), "email");
  if (type === "website") return transformValue(text.replace(/\s+/g, ""), type);
  if (type === "date") return transformValue(repairDigits(text).replace(/\s+/g, "").replace(/,/g, "."), "date");
  if (type === "academicYear") {
    // Handwritten separators sometimes disappear between the two year tokens.
    return transformValue(repairDigits(text).replace(/\b(20\d{2})[\s–—-]+(20\d{2})\b/, "$1-$2"), type);
  }
  if (["number", "phone"].includes(type)) return transformValue(repairDigits(text), type);
  return transformValue(text, type);
}

const voteKey = (value, type) => (["phone", "identity", "studentNo"].includes(type) ? String(value).replace(/\D/g, "") : normalizeText(value));

export function pickByVote(readings, type) {
  const votes = new Map();
  for (const reading of readings) {
    if (reading.value === "" || reading.value === undefined) continue;
    const key = voteKey(reading.value, type);
    const vote = votes.get(key) || { score: 0, best: reading };
    vote.score += Math.max(1, reading.confidence || 0);
    if ((reading.confidence || 0) > (vote.best.confidence || 0)) vote.best = reading;
    votes.set(key, vote);
  }
  return [...votes.values()].sort((first, second) => second.score - first.score)[0]?.best || null;
}

async function readField(worker, page, cell, spec) {
  if (spec.type === "health") return { value: readCheckedBox(page, cell) ?? "", confidence: null };
  const isContact = spec.path === "student.emailPhone";
  const read = async (options) => {
    const { text, confidence, empty } = await recognizeCell(worker, page, cell, options);
    if (!isContact) return { text, confidence, empty, value: parseCellValue(text, spec.type) };
    const contact = parseEmailPhone(text);
    return { text, confidence, empty, contact, value: contact.email && contact.phone ? text : "" };
  };
  const first = await read({});
  if (first.empty || (!isContact && first.value !== "" && first.confidence >= 88)) return first;
  const readings = [first, await read({ scale: 1 }), await read({ scale: 1.5 }), await read({ scale: 3 })];
  if (whitelists[spec.type]) readings.push(await read({ whitelist: whitelists[spec.type], mode: "7" }));
  if (["boolean", "number"].includes(spec.type)) readings.push(await read({ whitelist: whitelists[spec.type], mode: "10", scale: 1.5 }));
  if (isContact) {
    const pick = (type) => pickByVote(readings.map((reading) => ({ ...reading, value: reading.contact[type] })), type);
    // Recheck disputed characters independently of the user profile.
    const emails = readings.map(r => r.contact.email);
    if (!emails[0] || new Set(emails).size > 1) {
      for (const scale of [1.75, 2.25, 2.5]) readings.push(await read({ scale }));
    }
    const email = pick("email");
    const phone = pick("phone");
    return { text: first.text, confidence: Math.min(email?.confidence ?? 0, phone?.confidence ?? 0), contact: { email: email?.value, phone: phone?.value } };
  }
  return pickByVote(readings, spec.type) || first;
}

function nationalityFrom(text, identityNo) {
  const named = String(text ?? "").match(/\d{6,}[^\p{L}]*\(?([\p{L}. ]{2,})/u)?.[1]?.trim();
  if (String(identityNo).startsWith("99")) return named || "Yabancı";
  return "T.C.";
}

function nextSection(current, labels) {
  const text = labels.map(normalizeText);
  if (text.some((label) => /gorev|unvan|isveren veya/.test(label))) return "employer";
  if (text.some((label) => /yurt ?disi|hizmet alani|staj yapilan yer/.test(label))) return "company";
  if (current === "company" && text.some((label) => /adi soyadi/.test(label))) return "employer";
  return current;
}

function analyzeEmployerCell(page, cell, recognized, data) {
  const { lines } = recognized;
  const label = lines.find((line) => /imza|kase/.test(normalizeText(line.text)));
  const labelWords = label ? label.words.filter((word) => /imza|kase|^[/|]$/.test(normalizeText(word.text))) : [];
  const contents = lines.filter((line) => line !== label && (!line.fromTextLayer || inkRatio(page, line) > 0.005) && line.text.replace(/[^\p{L}\d]/gu, "").length > 1);
  const employerName = normalizeText(data.employer?.name);
  const surname = employerName.split(" ").at(-1) || "";
  const companyWords = normalizeText(data.company?.name).split(/[^a-z0-9]+/).filter((word) => word.length >= 4);
  const labelHeight = label ? label.bottom - label.top : 20;
  const isWrittenName = (line) => {
    const text = normalizeText(line.text);
    if (line.fromTextLayer && (line.bottom - line.top) > labelHeight * 1.4) return true;
    return surname.length > 2 && text.split(" ").some((word) => similarity(word, surname) >= 0.75) && !companyWords.some((word) => text.includes(word)) && (line.bottom - line.top) > labelHeight * 1.15;
  };
  const stampLines = contents.filter((line) => !isWrittenName(line));
  const stampContents = stampLines.map((line) => line.text);
  const stampText = stampTextDetected(stampContents)
    || stampContents.some((text) => /\d{10}/.test(compactDigits(text)))
    || stampContents.some((text) => normalizeText(text).split(/[^a-z0-9]+/).some((word) => companyWords.some((expected) => similarity(word, expected) >= 0.8)));
  const grow = (box) => ({ left: box.left - 6, right: box.right + 6, top: box.top - 6, bottom: box.bottom + 8 });
  const readable = stampLines.filter((line) => line.words.some((word) => word.confidence >= 75 && /[\p{L}\d]{2}/u.test(word.text)));
  // Vision can group a cursive signature and printed stamp into a single line.
  // Keep unusually tall, uncertain strokes outside the printed-text mask.
  const printed = readable.flatMap(line => {
    const trusted = line.words.filter(w => w.confidence >= 75);
    const height = Math.max(...trusted.map(w => w.bottom - w.top));
    return line.words.some(w => w.confidence < 75 && w.bottom - w.top > height * 1.6)
      ? line.words.filter(w => w.confidence >= 75 || w.bottom - w.top <= height * 1.6)
      : [line];
  });
  const masks = [...labelWords, ...printed].map(grow);
  const employerInk = inkRatio(page, cell, labelWords.map(grow));
  const employerSignatureInk = inkRatio(page, cell, masks);
  const hatching = hasRegularHatching(page, cell, masks);
  return {
    employerInk, employerSignatureInk,
    employerSignatureSignal: !hatching && (contents.some(isWrittenName) || employerSignatureInk * (cell.right - cell.left) * (cell.bottom - cell.top) > signatureInkPixels),
    employerStampSignal: stampText || (!hatching && employerInk > 0.12),
    employerStampText: stampContents,
  };
}

function analyzeApprovalCell(page, cell, recognized) {
  const words = recognized.lines.flatMap((line) => line.words);
  const label = words.filter((word) => /^imza/.test(normalizeText(word.text))).at(-1);
  if (!label) return null;
  const height = Math.max(18, label.bottom - label.top);
  const region = { left: label.right + 6, right: cell.right - 4, top: Math.max(cell.top, label.top - height * 2.2), bottom: Math.min(cell.bottom - 3, label.bottom + height * 1.4) };
  const masks = words.filter((word) => word !== label && word.confidence >= 70 && word.bottom <= label.top + 2 && /[\p{L}\d]{2}/u.test(word.text))
    .map((word) => ({ left: word.left - 4, right: word.right + 4, top: word.top - 4, bottom: word.bottom + 6 }));
  return inkRatio(page, region, masks);
}

export const ocrSource = (worker, page) => ({
  read: (cell) => recognizeCell(worker, page, cell),
  readField: (cell, spec) => readField(worker, page, cell, spec),
  analyzeEmployer: async (cell, recognized, data) => analyzeEmployerCell(page, cell, recognized, data),
});

export function textLayerSource(page, { items, viewport }, getWorker) {
  const byCell = new Map();
  for (const line of textLines(items, viewport, page)) {
    const x = (line.left + line.right) / 2;
    const y = (line.top + line.bottom) / 2;
    const cell = page.cells.find((item) => x >= item.left && x <= item.right && y >= item.top && y <= item.bottom);
    if (cell) byCell.set(cell, [...(byCell.get(cell) || []), line]);
  }
  const read = async (cell) => {
    const lines = byCell.get(cell) || [];
    return { lines, text: joinTextLines(lines), confidence: 100 };
  };
  return {
    read,
    async readField(cell, spec) {
      const { text } = await read(cell);
      if (spec.type === "health") return { value: transformValue(text, "health") || readCheckedBox(page, cell) || "", confidence: null };
      return { text, confidence: null, contact: spec.path === "student.emailPhone" ? parseEmailPhone(text) : undefined, value: parseCellValue(text, spec.type) };
    },
    async analyzeEmployer(cell, recognized, data) {
      const result = analyzeEmployerCell(page, cell, recognized, data);
      if (result.employerStampSignal || result.employerInk <= 0.01) return result;
      const scanned = analyzeEmployerCell(page, cell, await recognizeCell(await getWorker(), page, cell), data);
      return { ...scanned, employerSignatureSignal: scanned.employerSignatureSignal || (result.employerSignatureSignal && !scanned.employerStampSignal) };
    },
  };
}

function cellLines(words) {
  const rows = [];
  for (const word of [...words].sort((first, second) => (first.top + first.bottom) - (second.top + second.bottom))) {
    const middle = (word.top + word.bottom) / 2;
    const row = rows.find((item) => Math.abs(item.middle - middle) < Math.max(item.height, word.bottom - word.top) * 0.55);
    if (row) row.words.push(word);
    else rows.push({ middle, height: word.bottom - word.top, words: [word] });
  }
  return rows.map(({ words: items }) => {
    const sorted = items.sort((first, second) => first.left - second.left);
    const text = sorted.reduce((value, word, index) => value + (index && sorted[index - 1].space ? " " : "") + word.text, "");
    return {
      text, words: sorted,
      left: Math.min(...sorted.map((word) => word.left)), right: Math.max(...sorted.map((word) => word.right)),
      top: Math.min(...sorted.map((word) => word.top)), bottom: Math.max(...sorted.map((word) => word.bottom)),
    };
  });
}

export function wordSource(page, words, getWorker) {
  const byCell = new Map();
  for (const word of words) {
    const x = (word.left + word.right) / 2;
    const y = (word.top + word.bottom) / 2;
    const cell = page.cells.find((item) => x >= item.left && x <= item.right && y >= item.top && y <= item.bottom)
      || page.cells
        .filter((item) => y >= item.top && y <= item.bottom && item.right <= x && x - item.right < page.width * overflowRatio)
        .sort((first, second) => second.right - first.right)[0];
    if (cell) byCell.set(cell, [...(byCell.get(cell) || []), word]);
  }
  const cache = new Map();
  const read = async (cell) => {
    if (!cache.has(cell)) {
      const cellWords = byCell.get(cell) || [];
      const lines = cellLines(cellWords);
      const confidence = cellWords.length ? cellWords.reduce((sum, word) => sum + word.confidence, 0) / cellWords.length : null;
      cache.set(cell, { lines, text: lines.map((line) => line.text).join("\n"), confidence });
    }
    return cache.get(cell);
  };
  return {
    words,
    read,
    async readField(cell, spec) {
      const { text, confidence } = await read(cell);
      if (spec.type === "health") return { value: readCheckedBox(page, cell) ?? transformValue(text, "health") ?? "", confidence: null };
      if (!text.trim() && getWorker && inkRatio(page, cell) * (cell.right - cell.left) * (cell.bottom - cell.top) > unreadInkPixels) {
        return readField(await getWorker(), page, cell, spec);
      }
      if (spec.path === "student.emailPhone") {
        const contact = parseEmailPhone(text);
        return { text, confidence, contact, value: contact.email && contact.phone ? text : "" };
      }
      return { text, confidence, value: parseCellValue(text, spec.type) };
    },
    analyzeEmployer: async (cell, recognized, data) => analyzeEmployerCell(page, cell, recognized, data),
  };
}

function joinTextLines(lines) {
  const rows = [];
  for (const line of [...lines].sort((first, second) => first.bottom - second.bottom)) {
    const row = rows.find((item) => Math.abs(item.bottom - line.bottom) < (line.bottom - line.top) * 0.5);
    if (row) row.lines.push(line); else rows.push({ bottom: line.bottom, lines: [line] });
  }
  return rows.map((row) => row.lines.sort((first, second) => first.left - second.left)
    .reduce((text, line, index, all) => text + (index && line.left - all[index - 1].right > 3 ? " " : "") + line.text, "")).join("\n");
}

export async function scanFormPage(source, page, state) {
  if (page.cells.length < 2) return;
  const { data } = state;
  const pending = [];
  for (const row of groupRows(page.cells)) {
    const recognized = new Map();
    const read = async (cell) => {
      if (!recognized.has(cell)) recognized.set(cell, await source.read(cell));
      return recognized.get(cell);
    };
    const labels = [];
    for (let index = 0; index < row.length; index += 2) labels.push((await read(row[index])).text);
    state.section = nextSection(state.section, labels);
    for (let index = 0; index < row.length; index += 1) {
      const cell = row[index];
      const isLabelColumn = index % 2 === 0;
      const result = isLabelColumn || row.length < 4 ? await read(cell) : null;
      if (!result) continue;
      const text = normalizeText(result.text);
      const employerBox = state.section === "employer" && index >= 2 && !state.employerBoxFound && cell.bottom - cell.top > (row[0].bottom - row[0].top) * 2;
      if ((/imza/.test(text) && /kase/.test(text)) || employerBox) { state.employerBoxFound = true; pending.push({ type: "employer", cell, result }); continue; }
      if (/imza/.test(text) || /belge uzerindeki/.test(text)) { pending.push({ type: cell.left < page.width * 0.4 ? "student" : "advisor", cell, result }); continue; }
      const valueCell = row[index + 1] || adjacentCell(page, cell);
      const spec = isLabelColumn && valueCell ? findFieldSpec(result.text, state.section) : null;
      if (!spec) continue;
      const field = await source.readField(valueCell, spec);
      if (spec.path.endsWith("address") && index === 0 && row.length === 3 && typeof field.value === "string") {
        const extra = (await read(row[2])).text.replace(/\s+/g, " ").trim();
        if (extra && !findFieldSpec(extra, state.section) && !/imza|kase/.test(normalizeText(extra))) field.value = [field.value, extra].filter(Boolean).join(" ");
      }
      state.matched += 1;
      state.texts.push(`${result.text}\n${field.text ?? field.value}`);
      if (Number.isFinite(field.confidence)) state.confidences.push(field.confidence);
      if (spec.path === "student.emailPhone") {
        const { email, phone } = field.contact || {};
        if (email) setPath(data, "student.email", email);
        if (phone) setPath(data, "student.phone", phone);
      } else if (field.value !== "" && field.value !== undefined) {
        setPath(data, spec.path, field.value);
        if (spec.type === "identity") setPath(data, "student.nationality", nationalityFrom(field.text, field.value));
      }
    }
  }
  const approvals = { approvalRegions: {} };
  for (const { type, cell, result } of pending) {
    state.texts.push(result.text);
    if (type === "employer") {
      const { employerInk, employerSignatureInk, ...signals } = await source.analyzeEmployer(cell, result, data);
      Object.assign(approvals, signals);
      Object.assign(approvals.approvalRegions, { employerInk, employerSignatureInk });
    } else {
      const ink = analyzeApprovalCell(page, cell, result);
      if (ink === null) continue;
      approvals.approvalRegions[`${type}Ink`] = ink;
      approvals[`${type}ApprovalSignal`] = ink > approvalInkThreshold;
    }
  }
  if (Object.keys(approvals.approvalRegions).length) state.approvals.push({ approvalAnalysisAvailable: true, approvalLayout: "table-cells", ...approvals });
}

function adjacentCell(page, cell) {
  const middle = (cell.top + cell.bottom) / 2;
  return page.cells.find((item) => item !== cell && item.left >= cell.right - 6 && item.left <= cell.right + 24 && item.top <= middle && item.bottom >= middle) || null;
}

function sectionAt(line, current) {
  const text = normalizeText(line.text);
  if (/staj yapilan yer/.test(text)) return "company";
  if (/isveren veya/.test(text)) return "employer";
  if (/ogrencinin onayi|staj danismani onayi|onemli not/.test(text)) return null;
  return current;
}

function columnEdges(page, line) {
  const middle = (line.top + line.bottom) / 2;
  const rows = groupRows(page.cells).filter((row) => row.length === 4);
  const nearest = rows.sort((first, second) => Math.abs(first[0].top - middle) - Math.abs(second[0].top - middle))[0];
  return nearest ? [...nearest.map((item) => item.left), nearest[3].right] : null;
}

export function fillFromTextLines(state, page, words) {
  let section = "student";
  for (const line of cellLines(words).sort((first, second) => first.top - second.top)) {
    section = sectionAt(line, section);
    if (!section) break;
    const edges = columnEdges(page, line);
    if (!edges) continue;
    const columns = edges.slice(0, -1).map(() => []);
    for (const word of line.words) {
      const center = (word.left + word.right) / 2;
      const index = edges.findIndex((edge, position) => position < edges.length - 1 && center >= edge && center < edges[position + 1]);
      if (index >= 0) columns[index].push(word);
    }
    const text = (items) => items.reduce((value, word, index) => value + (index && items[index - 1].space ? " " : "") + word.text, "").trim();
    for (const labelIndex of [0, 2]) {
      const label = text(columns[labelIndex]);
      const value = text(columns[labelIndex + 1]);
      if (!label || !value) continue;
      const spec = findFieldSpec(label, section);
      if (!spec || spec.type === "health" || spec.path === "student.emailPhone") continue;
      const current = spec.path.split(".").reduce((item, key) => item?.[key], state.data);
      if (current !== undefined && current !== "") continue;
      const parsed = parseCellValue(value, spec.type);
      if (parsed === "" || parsed === undefined) continue;
      setPath(state.data, spec.path, parsed);
      state.texts.push(`${label}\n${value}`);
    }
  }
}

export const createScanState = () => ({ section: "student", data: {}, texts: [], confidences: [], approvals: [], matched: 0 });
export const isReliableScan = (state) => state.matched >= minimumFieldCount;

function textLines(items, viewport, page) {
  const scaleX = page.width / viewport.width;
  const scaleY = page.height / viewport.height;
  return items.filter((item) => item.str?.trim()).map((item) => {
    const [, , , , x, baseline] = item.transform;
    const height = item.height || Math.abs(item.transform[3]) || 8;
    const box = { top: (viewport.height - baseline - height) * scaleY, bottom: (viewport.height - baseline + height * 0.25) * scaleY };
    const words = [...item.str.matchAll(/\S+/g)].map((match) => ({
      text: match[0], confidence: 100, ...box,
      left: (x + (item.width * match.index) / item.str.length) * scaleX,
      right: (x + (item.width * (match.index + match[0].length)) / item.str.length) * scaleX,
    }));
    return { text: item.str.trim(), ...box, left: words[0].left, right: words.at(-1).right, words, fromTextLayer: true };
  });
}
