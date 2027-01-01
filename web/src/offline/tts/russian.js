// Russian numbers in words. Years, centuries and days are ordinals there, in
// the case of the word that follows.
const UNITS =
    "один два три четыре пять шесть семь восемь девять десять одиннадцать двенадцать тринадцать четырнадцать пятнадцать шестнадцать семнадцать восемнадцать девятнадцать".split(
      " ",
    ),
  TENS =
    "двадцать тридцать сорок пятьдесят шестьдесят семьдесят восемьдесят девяносто".split(
      " ",
    ),
  HUNDREDS =
    "сто двести триста четыреста пятьсот шестьсот семьсот восемьсот девятьсот".split(
      " ",
    ),
  // One, two to four, and five or more of them.
  SCALES = [
    [1e6, ["миллион", "миллиона", "миллионов"]],
    [1000, ["тысяча", "тысячи", "тысяч"]],
  ];

function small(value, feminine) {
  const rest = value % 100,
    unit = rest < 20 ? rest : rest % 10,
    word = UNITS[unit - 1];
  return [
    HUNDREDS[Math.floor(value / 100) - 1],
    rest >= 20 && TENS[Math.floor(rest / 10) - 2],
    (feminine && { 1: "одна", 2: "две" }[unit]) || word,
  ];
}
export function russianNumber(value) {
  if (!value) return "ноль";
  const parts = [];
  for (const [size, [one, few, many]] of SCALES) {
    const count = Math.floor(value / size),
      unit = count % 100 > 10 && count % 100 < 20 ? 0 : count % 10;
    value %= size;
    if (!count) continue;
    if (count > 1) parts.push(...small(count, size === 1000));
    parts.push(unit === 1 ? one : unit > 1 && unit < 5 ? few : many);
  }
  return [...parts, ...small(value)].filter(Boolean).join(" ");
}

const ORDINALS = {
  1: "перв",
  2: "втор",
  3: "трет",
  4: "четвёрт",
  5: "пят",
  6: "шест",
  7: "седьм",
  8: "восьм",
  9: "девят",
  10: "десят",
  11: "одиннадцат",
  12: "двенадцат",
  13: "тринадцат",
  14: "четырнадцат",
  15: "пятнадцат",
  16: "шестнадцат",
  17: "семнадцат",
  18: "восемнадцат",
  19: "девятнадцат",
  20: "двадцат",
  30: "тридцат",
  40: "сороков",
  50: "пятидесят",
  60: "шестидесят",
  70: "семидесят",
  80: "восьмидесят",
  90: "девяност",
  100: "сот",
  200: "двухсот",
  300: "трёхсот",
  400: "четырёхсот",
  500: "пятисот",
  600: "шестисот",
  700: "семисот",
  800: "восьмисот",
  900: "девятисот",
  1000: "тысячн",
  2000: "двухтысячн",
};
/** The case of "год" and "век" is the case of their number. */
export const RUSSIAN_CASES = {
  год: "ый",
  года: "ого",
  году: "ом",
  годом: "ым",
  век: "ый",
  века: "ого",
  веке: "ом",
  веку: "ому",
  веком: "ым",
};
/** Only the last part changes: "тысяча восемьсот шестьдесят пятого". */
export function russianOrdinal(value, ending) {
  const last = [value % 100, value % 10, value % 1000, value].find(
    (part) => part && ORDINALS[part],
  );
  if (!last) return String(value);
  const end =
    last === 3
      ? { ый: "ий", ым: "ьим" }[ending] || `ь${ending.replace("о", "е")}`
      : ending === "ый" && [2, 6, 7, 8, 40].includes(last)
        ? "ой"
        : ending;
  return `${value > last ? `${russianNumber(value - last)} ` : ""}${ORDINALS[last]}${end}`;
}
