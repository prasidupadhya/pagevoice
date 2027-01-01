// Words written with a point that does not end a sentence.
const SHORTENED = Object.fromEntries(
  Object.entries({
    en: "mr mrs ms dr prof rev st jr sr vs no fig pp vol",
    es: "sr sra srta dr dra prof profa d dña ud uds núm num pág págs pag pags art arts vol fig aprox",
    fr: "m mm mme mlle dr pr st ste p pp chap art vol fig éd av apr",
    de: "hr fr dr prof st nr bd s abb vgl bzw ca evtl ggf geb gest kap str hrsg sog",
    it: "sig sigg sigra dott prof avv ing on art pag pagg cap vol fig n",
    ru: "г гг в вв т е д п др пр им стр гл рис тыс руб млн млрд проф акад ул см ср напр кн н э св",
    hi: "डॉ प्रो पं नं पृ रु सं ई मि कि श्री",
    ne: "डा डॉ प्रा प्रो इ ई वि बि सं नं पृ रु रू स्व अधि कि मि मी लि",
    pt: "sr sra srs sras srta dr dra prof profa d exmo exma pág págs pag cap art vol fig n",
  }).map(([language, words]) => [language, new Set(words.split(" "))]),
);
// Nepali and Hindi end a sentence with "।".
const DANDA = "[।॥.!?]+[”»\"'’)]*";
// What closes a quotation after the end of a sentence.
const CLOSERS = {
  // « Oui. » has a space inside.
  fr: "[.!?]+(?:[”»\"'’)]|\\s»)*",
  // »Ja.« and „Ja.“ close with what opens elsewhere.
  de: "[.!?]+[“«\"'’)]*",
  hi: DANDA,
  ne: DANDA,
};

const ABBREVIATIONS =
  /(?:[\u0900-\u097F]{1,4}\.){2,}|\b(?:e\.g\.|i\.e\.|p\.\s?ej\.|a\.m\.|p\.m\.|EE\.\s?UU\.|J\.-C\.|c\.-à-d\.|p\.\s?ex\.|z\.\s?B\.|d\.\s?h\.|u\.\s?a\.|V\.\s?Ex\.)/gi;
const NETWORK =
  /(?:https?:\/\/|www\.)[^\s<>]+|[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}|\b[\w-]+\.(?:com|org|net|edu|gov|es|fr|de|it|pt|br|io)(?:\/[^\s<>]*)?/gi;

/** Sentence splitting, ported from pagevoice/text.py. A line break is kept, also
 * at the end of a sentence: it sets the lines of a poem. */
export function splitSentences(input, language = "en") {
  const text = String(input || "")
    .replace(/\s+/gu, (space) => (space.includes("\n") ? "\n" : " "))
    .trim();
  if (!text) return [];
  if (!SHORTENED[language])
    return Array.from(
      new Intl.Segmenter(language, { granularity: "sentence" }).segment(text),
      ({ segment }) => segment.trimStart().replace(/ +$/u, ""),
    );
  const protectedPositions = new Set();
  for (const pattern of [ABBREVIATIONS, NETWORK]) {
    pattern.lastIndex = 0;
    for (const match of text.matchAll(pattern)) {
      let end = match.index + match[0].length;
      if (pattern === NETWORK) {
        while (end > match.index && ".!?;,:”»\"'’".includes(text[end - 1]))
          end--;
      }
      for (let i = match.index; i < end; i++) protectedPositions.add(i);
    }
  }

  const result = [];
  let start = 0;
  const boundaries = new RegExp(CLOSERS[language] || "[.!?]+[”»\"'’)]*", "gu");
  for (const match of text.matchAll(boundaries)) {
    const punctuation = match[0];
    const position = match.index;
    const end = position + punctuation.length;
    if (protectedPositions.has(position)) continue;
    if (punctuation.startsWith(".")) {
      if (
        position > 0 &&
        position + 1 < text.length &&
        /\p{Nd}/u.test(text[position - 1]) &&
        /\p{Nd}/u.test(text[position + 1])
      )
        continue;
      const before = text.slice(0, position).match(/([\p{L}\p{M}\p{N}]+)$/u);
      const word = before?.[1] || "";
      const following = text.slice(end).trimStart();
      if (
        following &&
        /^(?:\p{Nd}+|[IVXLCDM]+)\.$/iu.test(text.slice(start, end).trim())
      )
        continue;
      if (
        following &&
        SHORTENED[language].has(word.toLocaleLowerCase()) &&
        // "No. 5" is an abbreviation; "He said no. She left." is not.
        (word.toLocaleLowerCase() !== "no" || /^\d/u.test(following))
      )
        continue;
      // "am 14. März", "im 19. Jahrhundert"
      if (
        language === "de" &&
        /^\d{1,2}$/u.test(word) &&
        /^\p{L}/u.test(following)
      )
        continue;
      if (following && /(?:\b[A-Z]\.)+[A-Z]$/u.test(text.slice(0, position)))
        continue;
      if (
        following &&
        /^\d/u.test(following) &&
        new Set([
          "jan",
          "feb",
          "mar",
          "apr",
          "jun",
          "jul",
          "aug",
          "sep",
          "sept",
          "oct",
          "nov",
          "dec",
          "ene",
          "abr",
          "ago",
          "dic",
        ]).has(word.toLocaleLowerCase())
      )
        continue;
      if (word.length === 1 && word === word.toUpperCase() && following) {
        const first = [...following][0];
        if (first && first === first.toLocaleUpperCase()) continue;
      }
      if (
        ["etc", "cf", "incl"].includes(word.toLocaleLowerCase()) &&
        following &&
        (/^\p{Ll}/u.test(following) || /^[,;:]/u.test(following))
      )
        continue;
      if (punctuation.startsWith("...") && /^\p{Ll}/u.test(following)) continue;
    }
    if (/^[,;:]/u.test(text.slice(end).trimStart())) continue;
    // “Why?” asked the boy. The sentence goes on after the quotation.
    if (/[”“»«"'’]$/u.test(punctuation) && /^\s\p{Ll}/u.test(text.slice(end)))
      continue;
    const value = text.slice(start, end).trim();
    if (value) result.push(text[end] === "\n" ? `${value}\n` : value);
    start = end;
  }
  if (text.slice(start).trim()) result.push(text.slice(start).trim());

  const joined = [];
  for (const part of result) {
    if (joined.length && !/[\p{L}\p{N}]/u.test(part))
      joined[joined.length - 1] += part;
    else joined.push(part);
  }
  return joined;
}
