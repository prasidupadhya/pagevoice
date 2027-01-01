import { russianNumber, russianOrdinal, RUSSIAN_CASES } from "./russian";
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

/** "II. The Key" begins with a number, not with letters. */
export const spokenTitle = (title) =>
  title.replace(new RegExp(`^${NUMERAL}(?=$|[.:])`, "iu"), romanValue);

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

/** "XIV" becomes "14" where eSpeak NG would add the word "Roman". */
const romanNumbers = [
  new RegExp(`\\b(?=[IVXL]{2})(${NUMERAL})(?![\\p{L}’'])`, "giu"),
  (match, numeral) =>
    numeral === numeral.toUpperCase() ? romanValue(numeral) : match,
];
const headingNumbers = (words) => [
  new RegExp(
    `(?<!\\p{L})(${words})\\s+(${NUMERAL})(?![\\p{L}\\p{N}’'])`,
    "giu",
  ),
  (match, word, numeral) => `${word} ${romanValue(numeral)}`,
];
// 1865 is "eighteen hundred sixty-five".
const hundreds = (word) => [
  /(?<![\d.,])(1[1-9])(\d\d)(?![.,]?\d)/gu,
  (match, count, rest) =>
    `${count} ${word}${Number(rest) ? ` ${Number(rest)}` : ""}`,
];
// 1.250.000 is one number: the points only group its digits.
const groupedDigits = [
  /\b\d{1,3}(?:\.\d{3})+\b/gu,
  (number) => number.replaceAll(".", ""),
];
// 45 000 is one number too.
const spacedDigits = [/(?<=\d)[ \u00A0\u202F](?=\d{3}(?!\d))/gu, ""];
const FRENCH_ORDINALS =
  "deuxième troisième quatrième cinquième sixième septième huitième neuvième dixième onzième douzième treizième quatorzième quinzième seizième dix-septième dix-huitième dix-neuvième vingtième vingt-et-unième".split(
    " ",
  );
const GERMAN_ORDINALS =
  "erste zweite dritte vierte fünfte sechste siebte achte neunte zehnte elfte zwölfte dreizehnte vierzehnte fünfzehnte sechzehnte siebzehnte achtzehnte neunzehnte zwanzigste einundzwanzigste zweiundzwanzigste dreiundzwanzigste vierundzwanzigste fünfundzwanzigste sechsundzwanzigste siebenundzwanzigste achtundzwanzigste neunundzwanzigste dreißigste einunddreißigste".split(
    " ",
  );

const HINDI_SCALES = [
  [1e7, "करोड़"],
  [1e5, "लाख"],
  [1000, "हज़ार"],
  [100, "सौ"],
];
/** 1250 as "1 thousand 2 hundred 50". */
function hindiNumber(value) {
  const parts = [];
  for (const [size, name] of HINDI_SCALES) {
    const count = Math.floor(value / size);
    if (count) parts.push(count < 100 ? count : hindiNumber(count), name);
    value %= size;
  }
  return [...parts, ...(value ? [value] : [])].join(" ");
}

// eSpeak NG drops "…" and joins the words around it: "sé… quizá" is one word.
const DOTS = "\\s*(?:…|\\.{3,})\\s*";
const ellipses = [
  [new RegExp(`^${DOTS}`, "u"), ""],
  [new RegExp(`${DOTS}(?=[?!.,;:»”)])`, "gu"), ""],
  [new RegExp(`${DOTS}(?:[—–]\\s*)?(?=\\S)`, "gu"), "; "],
  [new RegExp(DOTS, "gu"), "."],
];

// What eSpeak NG spells out, pauses at or misreads, by language.
const RULES = {
  es: [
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
    groupedDigits,
  ],
  fr: [
    spacedDigits,
    [/\bMM\.\s/gu, "messieurs "],
    [/\bM\.\s(?=\p{Lu})/gu, "monsieur "],
    [/\bDr\.?\s(?=\p{Lu})/gu, "docteur "],
    [/\bav\.\sJ\.-C\./gu, "avant Jésus-Christ"],
    [/\bapr?\.\sJ\.-C\./gu, "après Jésus-Christ"],
    [/\bpp?\.\s(?=\d)/gu, "page "],
    [/\bchap\.\s(?=\d)/giu, "chapitre "],
    [/\bn[°º]\s?(?=\d)/giu, "numéro "],
    headingNumbers("chapitre|livre|partie|tome|volume|acte|scène|chant"),
    [
      /\b([IVXL]+|\d{1,2})(?:e|è|ème)(?!\p{L})/gu,
      (match, number) =>
        FRENCH_ORDINALS[(Number(number) || romanValue(number)) - 2] || match,
    ],
    romanNumbers,
  ],
  de: [
    [/\bz\.\s?B\./gu, "zum Beispiel"],
    [/\bd\.\s?h\./gu, "das heißt"],
    [/\bu\.\s?a\./gu, "unter anderem"],
    [/\bHr\.\s/gu, "Herr "],
    [/\bFr\.\s(?=\p{Lu})/gu, "Frau "],
    [/\bDr\.\s/gu, "Doktor "],
    [/\bProf\.\s/gu, "Professor "],
    [/\bSt\.\s(?=\p{Lu})/gu, "Sankt "],
    [/\bNr\.\s/gu, "Nummer "],
    [/\bS\.\s(?=\d)/gu, "Seite "],
    [/\bBd\.\s/gu, "Band "],
    [/\bKap\.\s/gu, "Kapitel "],
    [/\bvgl\.\s/giu, "vergleiche "],
    [/\bbzw\./gu, "beziehungsweise"],
    [/\bca\.\s/gu, "circa "],
    [/\busw\b(?:\.(?=\s\p{Ll}))?/gu, "und so weiter"],
    headingNumbers("kapitel|buch|teil|band|akt|szene|gesang"),
    romanNumbers,
    hundreds("hundert"),
    groupedDigits,
    // "am 14. März", "im 19. Jahrhundert", "Ludwig XIV. regierte".
    [
      /(\b(?:am|im|vom|zum|beim|dem|den|des)\s)?\b(\d{1,2})\.(?=\s\p{L})/giu,
      (match, before = "", number) => {
        const word = GERMAN_ORDINALS[number - 1];
        return word ? `${before}${word}${before && "n"}` : match;
      },
    ],
  ],
  it: [
    [/\bsig\.?ra\s/giu, "signora "],
    [/\bsig\.?na\s/giu, "signorina "],
    [/\bsigg\.\s/giu, "signori "],
    [/\bsig\.\s/giu, "signor "],
    [/\bdott\.?ssa\s/giu, "dottoressa "],
    [/\b(?:dott|dr)\.\s/giu, "dottor "],
    [/\bprof\.\s/giu, "professor "],
    [/\bpagg?\.\s(?=\d)/giu, "pagina "],
    [/\bcap\.\s(?=\d)/giu, "capitolo "],
    [/\bn\.\s(?=\d)/gu, "numero "],
    [/\becc\b/gu, "eccetera"],
    groupedDigits,
  ],
  ru: [
    spacedDigits,
    [/(?<!\p{L})и\sт\.\s?д\./gu, "и так далее"],
    [/(?<!\p{L})и\sт\.\s?п\./gu, "и тому подобное"],
    [/(?<!\p{L})и\sдр\./gu, "и другие"],
    [/(?<!\p{L})т\.\s?е\./gu, "то есть"],
    [/(?<!\p{L})до\sн\.\s?э\./gu, "до нашей эры"],
    [/(?<!\p{L})н\.\s?э\./gu, "нашей эры"],
    [/(?<!\p{L})стр\.\s?(?=\d)/giu, "страница "],
    [/(?<!\p{L})гл\.\s?(?=\d|[IVXLC])/giu, "глава "],
    [/(?<!\p{L})им\.\s/gu, "имени "],
    [/(?<!\p{L})св\.\s/gu, "святого "],
    [/(?<!\p{L})тыс\./gu, "тысяч"],
    [/(?<!\p{L})руб\./gu, "рублей"],
    [/№\s?/gu, "номер "],
    // "в 1865 г.", "25 июля 1865 г."
    [/(?<=(?<!\p{L})[Вв]о?\s\d{4})\sг\./gu, " году"],
    [/(?<=\d{4})\sг\./gu, " года"],
    [
      /(?<!\d)(\d{3,4})\s(год(?:а|у|ом)?)(?!\p{L})/gu,
      (match, number, word) =>
        `${russianOrdinal(Number(number), RUSSIAN_CASES[word])} ${word}`,
    ],
    [
      /(?<![\p{L}\d])([IVX]+|\d{1,2})(?:-?(?:й|го|м))?\s(век(?:а|е|у|ом)?)(?!\p{L})/gu,
      (match, number, word) =>
        `${russianOrdinal(Number(number) || romanValue(number), RUSSIAN_CASES[word])} ${word}`,
    ],
    [
      /(?<!\d)(\d{1,2})(?=\s(?:января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря)(?!\p{L}))/gu,
      (number) => russianOrdinal(Number(number), "ого"),
    ],
    headingNumbers("глава|часть|книга|том|акт|сцена|песнь"),
    romanNumbers,
    // eSpeak NG runs the parts of a Russian number together.
    [
      /(?<![\d.,])\d{1,9}(?![\d.,]*\d)/gu,
      (number) => russianNumber(Number(number)),
    ],
  ],
  hi: [
    [/[०-९]/gu, (digit) => digit.codePointAt(0) - 0x966],
    [/[।॥]/gu, "."],
    [/(?<![\p{L}\p{M}])डॉ\.\s?/gu, "डॉक्टर "],
    [/(?<![\p{L}\p{M}])प्रो\.\s?/gu, "प्रोफ़ेसर "],
    [/(?<![\p{L}\p{M}])पं\.\s?/gu, "पंडित "],
    [/(?<![\p{L}\p{M}])नं\.\s?/gu, "नंबर "],
    [/(?<![\p{L}\p{M}])पृ\.\s?/gu, "पृष्ठ "],
    [/(?<![\p{L}\p{M}])(?:रु\.|₹)\s?(\d[\d,.]*\d|\d)/gu, "$1 रुपये"],
    [/(?<=\d)\sई\./gu, " ईस्वी"],
    hundreds("सौ"),
    [/(?<=\d),(?=\d{2})/gu, ""],
    // eSpeak NG runs the parts of a Hindi number together.
    [
      /(?<![\d.,])\d{3,9}(?![\d.,]*\d)/gu,
      (number) => hindiNumber(Number(number)),
    ],
  ],
  pt: [
    [/\bV\.\s?Ex\.?ª/gu, "vossa excelência"],
    [/\bSrs\.\s/giu, "senhores "],
    [/\bSra\.\s/giu, "senhora "],
    [/\bSr\.\s/giu, "senhor "],
    [/\bDra\.\s/giu, "doutora "],
    [/\bDr\.\s/giu, "doutor "],
    [/\bProfa\.\s/giu, "professora "],
    [/\bProf\.\s/giu, "professor "],
    [/\bD\.\s(?=\p{Lu}\p{L}*a\b)/gu, "dona "],
    [/\bD\.\s(?=\p{Lu}\p{Ll})/gu, "dom "],
    [/\bpágs?\.\s(?=\d)/giu, "página "],
    [/\bcap\.\s(?=\d)/giu, "capítulo "],
    [/\bn\.?º\s?(?=\d)/giu, "número "],
    groupedDigits,
  ],
};
/** The text as it should be read aloud, for the languages eSpeak NG reads. */
export const spokenText = (text, language) =>
  [...ellipses, ...RULES[language]].reduce(
    (value, [from, to]) => value.replace(from, to),
    withoutNoise(text),
  );
