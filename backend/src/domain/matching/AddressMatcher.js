import { similarity } from "../../utils/similarity.js";
import { ReferenceMatcher, comparableWord } from "./ReferenceMatcher.js";

const addressWords = new Set([
  "mah", "mahalle", "mahallesi", "cad", "cadde", "caddesi", "sok", "sokak", "sokagi", "bulvar", "bulvari", "blv",
  "no", "bina", "daire", "kat", "blok", "apt", "apartmani", "site", "sitesi", "osb", "sanayi", "organize",
  "universitesi", "universite", "yerleskesi", "kampusu", "kampus", "fakultesi", "merkezi", "koyu", "koy", "yolu",
]);

function wordTokens(text) {
  return [...String(text).matchAll(/[\p{L}\d]+/gu)]
    .map((match) => ({ text: match[0], start: match.index, end: match.index + match[0].length, key: comparableWord(match[0]), plain: comparableWord(match[0], { ocr: false }) }))
    .filter((token) => token.key.length >= 3 && /[a-z]/.test(token.key) && !addressWords.has(token.key));
}

export class AddressMatcher {
  #provinces;
  #districts;
  #districtOwners;
  #provinceKeys;

  constructor(provinces, { provinceThreshold = 0.7, districtThreshold = 0.7, looseProvinceThreshold = 0.5, margin = 0.08 } = {}) {
    this.#provinces = new ReferenceMatcher(provinces.map((item) => item.name), { threshold: provinceThreshold, margin });
    this.#districts = new Map(provinces.map((item) => [item.name, new ReferenceMatcher(item.districts, { threshold: districtThreshold, margin })]));
    this.#provinceKeys = new Set(provinces.map((item) => comparableWord(item.name)));
    this.#districtOwners = new Map();
    for (const province of provinces) {
      for (const district of province.districts) {
        const key = comparableWord(district);
        this.#districtOwners.set(key, [...(this.#districtOwners.get(key) || []), { province: province.name, district }]);
      }
    }
    this.looseProvinceThreshold = looseProvinceThreshold;
  }

  #isDistrictName(token) {
    return this.#districtOwners.has(token.key) && !this.#provinceKeys.has(token.key);
  }

  #districtIn(province, tokens, skip) {
    const matcher = this.#districts.get(province);
    return tokens
      .filter((token) => !skip.has(token))
      .map((token) => ({ token, match: matcher.match(token.text) }))
      .filter((item) => item.match)
      .sort((first, second) => second.match.score - first.match.score)[0] || null;
  }

  #ownerFromDistrict(tokens) {
    for (const token of [...tokens].reverse().slice(0, 3)) {
      const owners = this.#districtOwners.get(token.key) || [];
      const index = tokens.indexOf(token);
      const neighbours = [tokens[index + 1], tokens[index - 1]].filter(Boolean);
      const scored = owners.map((owner) => {
        const near = neighbours.map((item) => ({ item, score: similarity(item.key, comparableWord(owner.province)) })).sort((first, second) => second.score - first.score)[0];
        return { owner, near };
      });
      const withProvince = scored.filter(({ near }) => near && near.score >= this.looseProvinceThreshold).sort((first, second) => second.near.score - first.near.score)[0];
      if (withProvince) return { token, ...withProvince.owner, provinceToken: withProvince.near.item, provinceScore: withProvince.near.score };
      if (owners.length === 1 && owners[0].district !== "Merkez") return { token, ...owners[0] };
    }
    return null;
  }

  correct(address) {
    const text = String(address ?? "");
    const tokens = wordTokens(text);
    const replacements = [];
    const used = new Set();
    const replace = (token, value, score, kind) => { replacements.push({ token, value, score, kind }); used.add(token); };
    const matches = tokens.map((token) => ({ token, match: this.#isDistrictName(token) ? null : this.#provinces.match(token.text) }));
    const provinceIndex = matches.map((item) => Boolean(item.match)).lastIndexOf(true);
    let province = null;
    let district = null;
    if (provinceIndex >= 0) {
      province = matches[provinceIndex].match.value;
      for (const { token, match } of matches) if (match?.value === province) replace(token, province, match.score, "province");
      const window = [tokens[provinceIndex - 1], tokens[provinceIndex + 1], tokens[provinceIndex - 2]].filter(Boolean);
      const found = this.#districtIn(province, window, used) || this.#districtIn(province, tokens.slice(-3), used);
      if (found) {
        district = found.match.value;
        replace(found.token, district, found.match.score, "district");
      }
    } else {
      const owner = this.#ownerFromDistrict(tokens);
      if (owner) {
        ({ province, district } = owner);
        replace(owner.token, district, 1, "district");
        if (owner.provinceToken) replace(owner.provinceToken, province, Number(owner.provinceScore.toFixed(3)), "province");
      }
    }
    if (province && district) {
      const districtToken = replacements.find((item) => item.kind === "district")?.token;
      const index = tokens.indexOf(districtToken);
      for (const token of [tokens[index + 1], tokens[index - 1]]) {
        if (!token || used.has(token)) continue;
        const score = similarity(token.key, comparableWord(province));
        if (score >= this.looseProvinceThreshold) { replace(token, province, Number(score.toFixed(3)), "province"); break; }
      }
    }
    const changed = replacements.filter(({ token, value }) => token.plain !== comparableWord(value, { ocr: false }));
    let corrected = text;
    for (const { token, value } of [...changed].sort((first, second) => second.token.start - first.token.start)) {
      corrected = corrected.slice(0, token.start) + value + corrected.slice(token.end);
    }
    return {
      text: corrected,
      province,
      district,
      corrections: changed.map(({ token, value, score, kind }) => ({ kind, original: token.text, corrected: value, score })),
    };
  }
}
