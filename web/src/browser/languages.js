/** The languages books are read in, by their own names. */
export const LANGUAGES = {
  en: "English",
  es: "Español",
  fr: "Français",
  de: "Deutsch",
  it: "Italiano",
  pt: "Português",
  hi: "हिन्दी",
  ne: "नेपाली",
};
/** What a section without a title is called, with its number. */
export const SECTION = {
  en: "Section",
  es: "Sección",
  fr: "Section",
  de: "Abschnitt",
  it: "Sezione",
  pt: "Seção",
  hi: "खंड",
  ne: "खण्ड",
};
const CODES = Object.keys(LANGUAGES);

// Frequent words of each language: a bounded heuristic, not model confidence.
const WORDS = {
  en: "the and of to in was were with she he they i his you her their had have has from this that which who would could should been when then there them we your our into through said but an for on not it is are as at its by all so what if about out up",
  es: "el la los las de del al que por para con una unos unas su sus se le les ella ellos ellas él en y es son era eran fue fueron había habían como cuando donde desde hacia entre estaba estaban este esta estos estas dijo pero sin un lo allí también muy más no ni ya si me mi te nos eso esa ese todo todos ser hay hasta porque ha no",
  fr: "le la les de du des et en un une est était que qui dans pour pas sur au aux avec ce cette ces il elle ils elles je vous nous son sa ses mais ou où plus par comme sont ont être avoir fait dit tout même leur lui sans si ne se y qu j n",
  de: "der die das den dem des und in zu ist war ich er sie es wir ihr nicht mit auf für von ein eine einen einem einer als auch an aus bei nach so wie aber oder wenn noch nur vor hatte haben werden wurde sich sein seine ihre dass daß über durch sagte",
  it: "il lo la i gli le di del della dei delle e è che un una in con per non si da dal dalla al alla sono era erano suo sua suoi nel nella ma come più anche io lui lei ci quando questo questa disse aveva ha perché se o su",
  pt: "o a os as de do da dos das e é que um uma em no na nos nas com por para não se ao à eu ele ela eles elas seu sua seus foi era eram mas como mais quando você também disse já até isso este esta está tinha havia lhe pelo pela muito",
  hi: "है हैं था थे थी और का की के को में से ने पर यह वह ये वे भी नहीं कि तो हो एक कर लिए कुछ उसने उसके उसकी मैं हम तुम आप जो अपने अपनी गया गई रहा रहे रही ही साथ",
  ne: "छ छन् छैन हो हुन् होइन थियो थिए थिइन् र पनि यो त्यो ती उनी उनको उनले उसले उसको म मेरो मैले हामी तिमी तपाईं भने गरेको भएको हुने हुन्छ गर्न गर्छ एउटा तर अनि पछि लागि आफ्नो यस त्यस त्यसैले किनभने",
};
// A word that several languages share says less about which one it is.
const MARKERS = new Map();
for (const code of CODES)
  for (const word of WORDS[code].split(" "))
    MARKERS.set(word, [...(MARKERS.get(word) || []), code]);
const noScores = () => Object.fromEntries(CODES.map((code) => [code, 0]));

// Older books use three-letter codes; the empty ones declare no language.
const DECLARED = {
  eng: "en",
  spa: "es",
  fra: "fr",
  fre: "fr",
  deu: "de",
  ger: "de",
  ita: "it",
  por: "pt",
  hin: "hi",
  nep: "ne",
  npi: "ne",
  und: "",
  mul: "",
  zxx: "",
};

function declaredLanguage(metadata) {
  const code = String(metadata || "")
    .trim()
    .toLowerCase()
    .replace(/_/gu, "-")
    .split("-")[0];
  return DECLARED[code] ?? (/^[a-z]{2,3}$/u.test(code) ? code : "");
}

export function detectLanguage(texts, metadata = "", override = "") {
  const declared = declaredLanguage(metadata);
  if (override && override !== "auto") {
    return {
      language: override,
      source: "manual",
      confidence: "high",
      review: false,
      scores: noScores(),
      metadata: declared,
      metadata_mismatch: false,
    };
  }
  const parts =
    texts.length > 24
      ? Array.from(
          { length: 24 },
          (_, i) => texts[Math.round((i * (texts.length - 1)) / 23)],
        )
      : texts;
  const scores = noScores();
  let letters = 0,
    known = 0;
  for (const value of parts) {
    const text = String(value);
    const middle = Math.floor(text.length / 2);
    const sample =
      text.length <= 6000
        ? text
        : `${text.slice(0, 2000)} ${text.slice(middle - 1000, middle + 1000)} ${text.slice(-2000)}`;
    letters += sample.match(/\p{L}/gu)?.length || 0;
    known +=
      sample.match(/[\p{Script=Latin}\p{Script=Devanagari}]/gu)?.length || 0;
    const counts = new Map();
    for (const word of sample
      .normalize("NFC")
      .toLowerCase()
      .match(/[\p{L}\p{M}]+/gu) || [])
      counts.set(word, (counts.get(word) || 0) + 1);
    for (const [word, codes] of MARKERS)
      for (const code of codes)
        scores[code] += Math.min(20, counts.get(word) || 0) / codes.length;
  }
  const [winner, second] = CODES.toSorted((a, b) => scores[b] - scores[a]);
  const share = scores[winner] / (scores[winner] + scores[second] || 1);
  const clear =
    scores[winner] >= 2.5 &&
    share >= 0.6 &&
    scores[winner] - scores[second] >= 1.5;
  // A book in another language can be read on the page, without a voice.
  const other = Boolean(declared && !CODES.includes(declared));
  const strong = clear && !other;
  // No voice knows this alphabet, so none should try.
  const foreign = !strong && !other && known < letters / 2;
  const chosen = strong ? winner : foreign ? "und" : declared || "en";
  const mismatch = Boolean(strong && declared && chosen !== declared);
  return {
    language: chosen,
    source: strong ? "text" : declared ? "metadata" : "fallback",
    confidence:
      strong && scores[winner] >= 8 && share >= 0.7
        ? "high"
        : strong
          ? "medium"
          : "low",
    review: (!strong && !other) || mismatch,
    scores,
    metadata: declared,
    metadata_mismatch: mismatch,
  };
}
