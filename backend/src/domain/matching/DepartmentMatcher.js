import { similarity } from "../../utils/similarity.js";
import { ReferenceMatcher, comparableWord } from "./ReferenceMatcher.js";

const bareNameThreshold = 0.75;
const commonWords = new Set(["muhendisligi", "muhendislik", "muh", "bolumu", "bolum", "ve"]);

const coreOf = (key) => key.split(" ").filter((word) => !commonWords.has(word)).join(" ");

export class DepartmentMatcher extends ReferenceMatcher {
  constructor(departments, options = {}) {
    super(departments, { threshold: 0.55, margin: 0.06, ...options });
  }

  key(value) {
    return comparableWord(value).replace(/\bbolumu?\b/g, "").replace(/\bmuh\b/g, "muhendisligi").replace(/\s+/g, " ").trim();
  }

  score(inputKey, entryKey) {
    const inputCore = coreOf(inputKey);
    const entryCore = coreOf(entryKey);
    if (!inputCore) return 0;
    if (!entryCore) return similarity(inputKey, entryKey);
    const core = similarity(inputCore, entryCore);
    if (!/muhendis/.test(inputKey)) return core >= bareNameThreshold ? core : core / 2;
    return similarity(inputKey, entryKey) * 0.35 + core * 0.65;
  }
}
