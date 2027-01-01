// Written Nepali as it is read aloud: numbers, dates, clock times, money,
// abbreviations and English words. The number words and most abbreviations come
// from Juneli's text rules (EigenOrbit LLC, Apache-2.0).
const NUMBERS =
    "शून्य एक दुई तीन चार पाँच छ सात आठ नौ दश एघार बाह्र तेह्र चौध पन्ध्र सोह्र सत्र अठार उन्नाइस बीस एक्काइस बाइस तेइस चौबीस पच्चीस छब्बीस सत्ताइस अट्ठाइस उनन्तीस तीस एकतीस बत्तीस तेत्तीस चौँतीस पैँतीस छत्तीस सैँतीस अठतीस उनन्चालीस चालीस एकचालीस बयालीस त्रिचालीस चवालीस पैँतालीस छयालीस सतचालीस अठचालीस उनन्चास पचास एकाउन्न बाउन्न त्रिपन्न चवन्न पचपन्न छपन्न सन्ताउन्न अन्ठाउन्न उनन्साठी साठी एकसट्ठी बयसट्ठी त्रिसट्ठी चौँसट्ठी पैँसट्ठी छयसट्ठी सतसट्ठी अठसट्ठी उनन्सत्तरी सत्तरी एकहत्तर बहत्तर त्रिहत्तर चौहत्तर पचहत्तर छयहत्तर सतहत्तर अठहत्तर उनासी असी एकासी बयासी त्रियासी चौरासी पचासी छयासी सतासी अठासी उनान्नब्बे नब्बे एकान्नब्बे बयान्नब्बे त्रियान्नब्बे चौरान्नब्बे पन्चान्नब्बे छयान्नब्बे सन्तान्नब्बे अन्ठान्नब्बे उनान्सय".split(
      " ",
    ),
  SCALES = [
    [1e11, "खर्ब"],
    [1e9, "अर्ब"],
    [1e7, "करोड"],
    [1e5, "लाख"],
    [1000, "हजार"],
    [100, "सय"],
  ],
  ORDINALS = {
    1: "पहिलो",
    2: "दोस्रो",
    3: "तेस्रो",
    4: "चौथो",
    6: "छैटौँ",
    9: "नवौँ",
  },
  // Bikram Sambat, and the Gregorian months.
  MONTHS = "वैशाख जेठ असार साउन भदौ असोज कात्तिक मङ्सिर पुस माघ फागुन चैत".split(" "),
  AD_MONTHS =
    "जनवरी फेब्रुअरी मार्च अप्रिल मे जुन जुलाई अगस्ट सेप्टेम्बर अक्टोबर नोभेम्बर डिसेम्बर".split(
      " ",
    ),
  MONEY = {
    रु: "रुपैयाँ",
    रू: "रुपैयाँ",
    rs: "रुपैयाँ",
    npr: "रुपैयाँ",
    "₨": "रुपैयाँ",
    भारु: "भारतीय रुपैयाँ",
    "₹": "भारतीय रुपैयाँ",
    $: "डलर",
    "€": "युरो",
    "£": "पाउन्ड",
  },
  ABBREVIATIONS = {
    "प्रा.डा.": "प्राध्यापक डाक्टर",
    "प्रा.लि.": "प्राइभेट लिमिटेड",
    "उ.म.न.पा.": "उपमहानगरपालिका",
    "म.न.पा.": "महानगरपालिका",
    "न.पा.": "नगरपालिका",
    "गा.पा.": "गाउँपालिका",
    "गा.वि.स.": "गाविस",
    "वि.सं.": "विक्रम संवत्",
    "वि.स.": "विक्रम संवत्",
    "ई.सं.": "इस्वी संवत्",
    "इ.सं.": "इस्वी संवत्",
    "ई.पू.": "इसा पूर्व",
    "ने.सं.": "नेपाल संवत्",
    "व.कि.मि.": "वर्ग किलोमिटर",
    "कि.मि.": "किलोमिटर",
    "कि.मी.": "किलोमिटर",
    "से.मि.": "सेन्टिमिटर",
    "से.मी.": "सेन्टिमिटर",
    "मि.मि.": "मिलिमिटर",
    "मि.लि.": "मिलिलिटर",
    "के.जी.": "किलो",
    "कि.ग्रा.": "किलोग्राम",
    "आ.व.": "आर्थिक वर्ष",
    "क्र.सं.": "क्रम सङ्ख्या",
    "डा.": "डाक्टर",
    "डॉ.": "डाक्टर",
    "प्रा.": "प्राध्यापक",
    "प्रो.": "प्रोफेसर",
    "स्व.": "स्वर्गीय",
    "नं.": "नम्बर",
    "पृ.": "पृष्ठ",
    "अधि.": "अधिवक्ता",
  },
  LETTERS =
    "ए बी सी डी ई एफ जी एच आई जे के एल एम एन ओ पी क्यु आर एस टी यु भी डब्लु एक्स वाई जेड".split(
      " ",
    );

const LETTER = "[\\p{L}\\p{M}]",
  NUMBER = "\\d+(?:,\\d{2,3})*(?:\\.\\d+)?",
  ALONE = "(?<![\\d.,:/-])",
  escaped = (text) => text.replace(/[.$]/gu, "\\$&"),
  // "वि. सं." is written with and without the space.
  SHORT = new RegExp(
    `(?<!${LETTER}|\\.)(${Object.keys(ABBREVIATIONS)
      .toSorted((a, b) => b.length - a.length)
      .map((key) => escaped(key).replace(/\.(?=.)/gu, ".\\s?"))
      .join("|")})\\s*`,
    "gu",
  ),
  PRICE = new RegExp(
    `(?<!${LETTER})(${Object.keys(MONEY).map(escaped).join("|")})\\.?\\s*(${NUMBER})(?:\\s*(सय|हजार|लाख|करोड|अर्ब|खर्ब)(?!${LETTER}))?(?:\\s*/-)?(?:\\s*रुपैयाँ)?`,
    "giu",
  );

const digits = (text) =>
  [...text].map((digit) => NUMBERS[Number(digit)]).join(" ");
function cardinal(value) {
  if (value < 100) return NUMBERS[value];
  const parts = [];
  for (const [size, name] of SCALES) {
    const count = Math.floor(value / size);
    if (count) parts.push(cardinal(count), name);
    value %= size;
  }
  if (value) parts.push(NUMBERS[value]);
  return parts.join(" ");
}
/** "1,250.5" in words. Telephone numbers and codes are read digit by digit. */
function number(text) {
  const [whole, decimals] = text.replaceAll(",", "").split(".");
  return [
    /^0\d/u.test(whole) || whole.length > 9
      ? digits(whole)
      : cardinal(Number(whole)),
    ...(decimals ? ["दशमलव", digits(decimals)] : []),
  ].join(" ");
}
const ordinal = (value) =>
  ORDINALS[value] ||
  cardinal(value).replace(/.$/u, (last) =>
    /\p{M}/u.test(last) ? `${last}औँ` : `${last}ौँ`,
  );
/** 1990 is "nineteen hundred ninety". */
const year = (value) =>
  value >= 1100 && value < 2000
    ? [
        NUMBERS[Math.floor(value / 100)],
        "सय",
        ...(value % 100 ? [NUMBERS[value % 100]] : []),
      ].join(" ")
    : cardinal(value);
/** Years from 2040 on are Bikram Sambat. */
function date(match, y, m, d) {
  if (m < 1 || m > 12 || d < 1 || d > 32) return match;
  return y >= 2040
    ? `${year(Number(y))} साल ${MONTHS[m - 1]} ${NUMBERS[Number(d)]} गते`
    : `${year(Number(y))} ${AD_MONTHS[m - 1]} ${NUMBERS[Number(d)]} तारिख`;
}
function clock(match, hour, minute) {
  const h = Number(hour) % 12 || 12,
    m = Number(minute);
  if (hour > 24) return match;
  if (m === 0) return `${NUMBERS[h]} बजे`;
  if (m === 15) return `सवा ${NUMBERS[h]} बजे`;
  if (m === 30) return `${{ 1: "डेढ", 2: "अढाई" }[h] || `साढे ${NUMBERS[h]}`} बजे`;
  if (m === 45) return `पौने ${NUMBERS[(h % 12) + 1]} बजे`;
  return `${NUMBERS[h]} बजेर ${NUMBERS[m]} मिनेटमा`;
}

const RULES = [
  // "दु:ख" and "पुन:" typed with a colon.
  [
    /(?<!\p{L}|\p{M})((?:दु|नि|अन्त|प्रात|तप|छन्द)(?=:[क-ह])|(?:पुन|अत|क्रमश|स्वत|प्राय|विशेषत|मुख्यत|सामान्यत|अन्तत|मूलत|वस्तुत|सम्भवत)(?=:\s)):/gu,
    "$1ः",
  ],
  [/(?<=\d)\s+(?=(?:को|का|की|ले|मा|औँ|औं)(?!\p{L}|\p{M}))/gu, ""],
  [/(?<=\p{L}\p{M}*)\s+(?=(?:मा|लाई|बाट|देखि|सम्म|हरू|हरु)(?!\p{L}|\p{M}))/gu, ""],
  // A telephone number.
  [
    /(?<![\d.,/-])(0\d+)-(\d+)/gu,
    (match, area, rest) => `${digits(area)}, ${digits(rest)}`,
  ],
  [SHORT, (match, key) => `${ABBREVIATIONS[key.replace(/\s/gu, "")]} `],
  // "एस.एल.सी." is one word.
  [
    new RegExp(`(?<!${LETTER}|\\.)(?:${LETTER}{1,4}\\.){2,}`, "gu"),
    (letters) => `${letters.replaceAll(".", "")} `,
  ],
  [
    new RegExp(
      `${ALONE}(\\d{4})[-/.](\\d{1,2})[-/.](\\d{1,2})(?![\\d/-])(?:\\s*गते)?`,
      "gu",
    ),
    date,
  ],
  [
    /(?<![\d:])(\d{1,2}):([0-5]\d)(?![\d:])(?:\s*बजे)?(?:\s*मा(?!\p{L}|\p{M}))?/gu,
    clock,
  ],
  [
    PRICE,
    (match, sign, amount, scale) =>
      [
        number(amount),
        ...(scale ? [scale] : []),
        MONEY[sign.toLowerCase()],
      ].join(" "),
  ],
  [
    /(?<![\d.,])(\d+)\s?(?:लो|रो|थो|औँ|औं|ौँ|ौं)(?!\p{L}|\p{M})/gu,
    (match, value) => ordinal(Number(value)),
  ],
  // "2/3" is a fraction only between small numbers.
  [
    new RegExp(`${ALONE}(\\d{1,2})/(\\d{1,2})(?![\\d/])`, "gu"),
    (match, a, b) => `${number(a)} बटा ${number(b)}`,
  ],
  [
    // "5-6 people" is a guess: "five six". Any other range says "from".
    new RegExp(`(${NUMBER})\\s?[-–—]\\s?(${NUMBER})`, "gu"),
    (match, from, to) =>
      `${from}${to < 10 && to - from === 1 ? "" : "देखि"} ${to}`,
  ],
  [
    new RegExp(
      `${ALONE}(1[1-9]\\d\\d)(?=देखि|\\s*(?:साल|को|मा|सम्म)|[।,)]|\\s*$)`,
      "gu",
    ),
    (match, value) => year(Number(value)),
  ],
  [/(सन्|संवत्)\s*(1[1-9]\d\d)/gu, (match, era, y) => `${era} ${year(Number(y))}`],
  [new RegExp(NUMBER, "gu"), (match) => ` ${number(match)}`],
  [/\s*%/gu, " प्रतिशत"],
  [/\s*°\s?C?/gu, " डिग्री"],
  [/\s*&\s*/gu, " र "],
  [/["“”„«»'‘’*_[\]{}<>|]/gu, ""],
  [/\s*(?:[;:()…]|\.{2,}|\s[-–—]+\s|[–—]+)\s*/gu, ", "],
  [/[-/]/gu, " "],
  [/॥/gu, "।"],
  [/\.(?=\s|$)/gu, "।"],
  [/\./gu, " "],
  [/^[\s,]+/gu, ""],
  [/\s*,(?:\s*,)*\s*/gu, ", "],
  [/[\s,]+([।?!])/gu, "$1"],
  [/([।?!])[।?!]+/gu, "$1"],
  [/\s+/gu, " "],
];

// How the letters of a name sound when no list has it.
const SOUNDS = {
    sh: "श",
    ch: "च",
    th: "थ",
    ph: "फ",
    kh: "ख",
    gh: "घ",
    bh: "भ",
    dh: "ध",
    wh: "व",
    ck: "क",
    qu: "क्व",
    ng: "ङ",
    b: "ब",
    c: "क",
    d: "ड",
    f: "फ",
    g: "ग",
    h: "ह",
    j: "ज",
    k: "क",
    l: "ल",
    m: "म",
    n: "न",
    p: "प",
    q: "क",
    r: "र",
    s: "स",
    t: "ट",
    v: "भ",
    w: "व",
    x: "क्स",
    y: "य",
    z: "ज",
  },
  VOWELS = {
    aa: ["आ", "ा"],
    ee: ["ई", "ी"],
    ea: ["ई", "ी"],
    oo: ["ऊ", "ू"],
    ou: ["आउ", "ाउ"],
    ai: ["ऐ", "ै"],
    ay: ["ए", "े"],
    au: ["औ", "ौ"],
    a: ["आ", "ा"],
    e: ["ए", "े"],
    i: ["इ", "ि"],
    o: ["ओ", "ो"],
    u: ["उ", "ु"],
  };
function sounded(word) {
  const parts =
    word
      .normalize("NFD")
      .toLowerCase()
      .replace(/[^a-z]/gu, "")
      .replace(/([^aeiou])\1/gu, "$1")
      .replace(/(?<=[aeiou][^aeiou]+)e$/u, "")
      .replace(/c(?=[eiy])/gu, "s")
      .replace(/(?<=[^aeiou])y(?![aeiou])/gu, "i")
      .match(/[aeiou]{2}|[aeiou]|[sctpkgbdw]h|ck|qu|ng|[a-z]/gu) || [];
  let spoken = "",
    consonant = false;
  for (const part of parts.flatMap((p) =>
    p.length > 1 && !SOUNDS[p] && !VOWELS[p] ? [...p] : p,
  )) {
    const vowel = VOWELS[part];
    if (vowel) spoken += vowel[consonant ? 1 : 0];
    else spoken += `${consonant ? "्" : ""}${SOUNDS[part]}`;
    consonant = !vowel;
  }
  return spoken;
}
const named = (word) =>
  [...word.toUpperCase()]
    .map((letter) => LETTERS[letter.charCodeAt(0) - 65] || "")
    .join("");

/** `words` gives the Nepali spelling of English words and names. */
export const spokenNepali = (text, words = new Map()) =>
  RULES.reduce(
    (value, [from, to]) => value.replace(from, to),
    text
      .normalize("NFC")
      .replace(/[०-९]/gu, (digit) => digit.codePointAt(0) - 0x966)
      .replace(/\bhttps?:\/\/(?:www\.)?/giu, "")
      .replace(/(?<=\S)\s?\[\d+(?:\s?[,;–-]\s?\d+)*\]/gu, "")
      .replace(
        /(?<![a-z])(?!(?:rs|npr)\.?\s*\d)[a-z](?:[a-z'’]*[a-z])?/giu,
        (word) => {
          const plain = word.replace(/[’']s$|[’']/gu, "");
          return (
            words.get(plain) ||
            words.get(plain.toLowerCase()) ||
            (/^[A-Z]{1,5}$/u.test(plain) ? named(plain) : sounded(plain))
          );
        },
      ),
  ).trim();
