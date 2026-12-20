const letterClasses = { c: "cçCÇ", g: "gğGĞ", i: "iıİI", o: "oöOÖ", s: "sşSŞ", u: "uüûUÜÛ", a: "aâAÂ" };
const baseLetters = { ç: "c", ğ: "g", ı: "i", i: "i", ö: "o", ş: "s", ü: "u", û: "u", â: "a" };

export function turkishSearchRegex(value) {
  const pattern = [...String(value ?? "").trim()].map((character) => {
    const lower = character.toLocaleLowerCase("tr-TR");
    const base = baseLetters[lower] || lower;
    return letterClasses[base] ? `[${letterClasses[base]}]` : character.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }).join("");
  return new RegExp(pattern, "i");
}
