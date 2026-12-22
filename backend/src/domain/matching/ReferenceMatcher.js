import { normalizeText } from "../../utils/normalization.js";
import { similarity } from "../../utils/similarity.js";

const ocrLetters = { 0: "o", 1: "i", 2: "z", 3: "e", 4: "a", 5: "s", 6: "g", 7: "t", 8: "b", 9: "g" };

export function comparableWord(value, { ocr = true } = {}) {
  const text = normalizeText(value).replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
  if (!ocr) return text;
  return text.split(" ").map((word) => (/[a-z]/.test(word) && /\d/.test(word) ? word.replace(/\d/g, (digit) => ocrLetters[digit]) : word)).join(" ");
}

export class ReferenceMatcher {
  #entries;

  constructor(values, { threshold = 0.8, margin = 0.08 } = {}) {
    this.#entries = values.map((value) => ({ value, key: this.key(value) }));
    this.threshold = threshold;
    this.margin = margin;
  }

  key(value) {
    return comparableWord(value);
  }

  score(inputKey, entryKey) {
    return similarity(inputKey, entryKey);
  }

  rank(text) {
    const inputKey = this.key(text);
    if (!inputKey) return [];
    return this.#entries
      .map((entry) => ({ value: entry.value, score: this.score(inputKey, entry.key) }))
      .sort((first, second) => second.score - first.score);
  }

  match(text) {
    const [best, second] = this.rank(text);
    if (!best || best.score < this.threshold) return null;
    if (best.score < 1 && second && best.score - second.score < this.margin) return null;
    return { value: best.value, score: Number(best.score.toFixed(3)) };
  }
}
