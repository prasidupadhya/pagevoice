// Small rewrites for text the voices misread. They change only what is spoken.
const ROMAN = { i: 1, v: 5, x: 10, l: 50, c: 100 };
const NUMERAL = "(?=[ivxlc])(?:x[cl]|l?x{0,3})(?:i[xv]|v?i{0,3})";
const HEADING = new RegExp(
  `\\b(chapter|book|part|volume|section|act|scene|canto)\\s+(${NUMERAL})(?=$|[^\\p{L}\\p{N}’'])`,
  "giu",
);
const romanValue = (numeral) =>
  [...numeral.toLowerCase()].reduce(
    (sum, letter, i, all) =>
      sum + (ROMAN[all[i + 1]] > ROMAN[letter] ? -1 : 1) * ROMAN[letter],
    0,
  );

const escaped = (text) => text.replace(/[\\^$.*+?()[\]{}|]/gu, "\\$&");
/** Says words the way the reader wrote them in "Pronunciation". */
export const pronounced = (text, say = []) =>
  say.reduce(
    (value, [written, spoken]) =>
      value.replace(
        new RegExp(
          `(?<![\\p{L}\\p{N}])${escaped(written)}(?![\\p{L}\\p{N}])`,
          "giu",
        ),
        () => spoken,
      ),
    text,
  );

// "https://" is noise aloud, and so are citation numbers such as "[4, 12]".
const withoutNoise = (text) =>
  text
    .replace(/\bhttps?:\/\/(?:www\.)?/giu, "")
    .replace(/(?<=\S)\s?\[\d+(?:\s?[,;–-]\s?\d+)*\]/gu, "");

export const spokenEnglish = (text) =>
  withoutNoise(text).replace(HEADING, (match, word, numeral, offset, all) =>
    // "The part I played" is the pronoun; a lone I is a number only at the end.
    /^i$/iu.test(numeral) &&
    !/^\s*(?:$|[.:—–-])/u.test(all.slice(offset + match.length))
      ? match
      : `${word[0].toUpperCase()}${word.slice(1).toLowerCase()} ${romanValue(numeral)}`,
  );

// eSpeak NG spells these out, or pauses at their points.
const SPANISH = [
  [/\bEE\.?\s?UU\b\.?/gu, "Estados Unidos"],
  [/\bSres\.\s/giu, "señores "],
  [/\bSra\.\s/giu, "señora "],
  [/\bSrta\.\s/giu, "señorita "],
  [/\bSr\.\s/giu, "señor "],
  [/\bDra\.\s/giu, "doctora "],
  [/\bDr\.\s/giu, "doctor "],
  [/\bD\.\s(?=\p{Lu}\p{Ll})/gu, "don "],
  [/\bD\.?ª\s/gu, "doña "],
  [/\bUds\.\s/gu, "ustedes "],
  [/\bUd\.\s/gu, "usted "],
  [/\bpágs?\.\s(?=\d)/giu, "página "],
  [/\bcap\.\s(?=\d)/giu, "capítulo "],
  [/\bAvda?\.\s/gu, "avenida "],
  [/\bn\.?º\s?(?=\d)/giu, "número "],
  // 1.250.000 is one number: the points only group its digits.
  [/\b\d{1,3}(?:\.\d{3})+\b/gu, (number) => number.replaceAll(".", "")],
];
export const spokenSpanish = (text) =>
  SPANISH.reduce(
    (value, [from, to]) => value.replace(from, to),
    withoutNoise(text),
  );
