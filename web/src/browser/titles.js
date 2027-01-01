const FRONT = new Set([
  "preface",
  "foreword",
  "introduction",
  "acknowledgments",
  "acknowledgements",
  "dedication",
  "copyright",
  "title page",
  "titlepage",
  "half title",
  "cover",
  "list of",
  "liste des",
  "lista de",
  "illustrations",
  "also by",
  "praise for",
  "contents",
  "epigraph",
  "about the author",
  "author biography",
  "author's life",
  "life of the author",
  "biography of the author",
  "table of contents",
  "biography",
  "prefacio",
  "prólogo",
  "prologo",
  "introducción",
  "introduccion",
  "agradecimientos",
  "dedicatoria",
  "derechos de autor",
  "créditos",
  "creditos",
  "índice",
  "epígrafe",
  "epigrafe",
  "sobre el autor",
  "sobre la autora",
  "vida del autor",
  "vida de la autora",
  "biografía del autor",
  "biografía",
  "biografia",
  "préface",
  "avant-propos",
  "remerciements",
  "dédicace",
  "table des matières",
  "sommaire",
  "à propos de l'auteur",
  "vorwort",
  "einleitung",
  "einführung",
  "danksagung",
  "widmung",
  "inhalt",
  "inhaltsverzeichnis",
  "impressum",
  "über den autor",
  "über die autorin",
  "prefazione",
  "premessa",
  "introduzione",
  "prologo",
  "ringraziamenti",
  "dedica",
  "indice",
  "sommario",
  "sull'autore",
  "prefácio",
  "introdução",
  "agradecimentos",
  "dedicatória",
  "sumário",
  "sobre o autor",
  "sobre a autora",
  "предисловие",
  "введение",
  "от автора",
  "об авторе",
  "благодарности",
  "посвящение",
  "содержание",
  "оглавление",
  "विषय-सूची",
  "लेखक के बारे में",
  "भूमिका",
  "प्रस्तावना",
  "प्राक्कथन",
  "दुई शब्द",
  "लेखकको भनाइ",
  "आभार",
  "समर्पण",
  "विषयसूची",
  "विषय सूची",
]);
const BACK = new Set([
  "index",
  "references",
  "endnotes",
  "bibliography",
  "appendix",
  "appendices",
  "notes",
  "footnotes",
  "glossary",
  "bibliografía",
  "bibliografia",
  "apéndice",
  "apendice",
  "notas",
  "referencias",
  "glosario",
  "bibliographie",
  "annexe",
  "annexes",
  "postface",
  "glossaire",
  "anhang",
  "anmerkungen",
  "literaturverzeichnis",
  "nachwort",
  "glossar",
  "note",
  "appendice",
  "postfazione",
  "riferimenti",
  "glossario",
  "notas",
  "apêndice",
  "posfácio",
  "referências",
  "glossário",
  "послесловие",
  "примечания",
  "приложение",
  "библиография",
  "список литературы",
  "глоссарий",
  "указатель",
  "संदर्भ",
  "शब्दावली",
  "परिशिष्ट",
  "उपसंहार",
  "सन्दर्भ",
  "सन्दर्भसूची",
  "शब्दार्थ",
  "अनुक्रमणिका",
]);
// Folded words, so without accents. German also writes "Erstes Kapitel", and
// so do Russian, Hindi and Nepali. \b knows only the Latin letters.
export const CHAPTER =
  "chapter|cap[ií]tulo|chapitre|kapitel|capitolo|глава|अध्याय|परिच्छेद";
export const PART = "part|parte|partie|teil|часть|भाग|खंड|खण्ड";
export const END = "(?![\\p{L}\\p{M}\\p{N}])";

export function fold(value) {
  return String(value || "")
    .toLocaleLowerCase()
    .replace(/ñ/g, "\uE000")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\uE000/g, "ñ")
    .replace(/[’']/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.:;!?]+$/g, "");
}

/** What a title says about its section, such as "Preface" or "Chapter 2". */
export function titleKind(title) {
  const value = fold(title);
  const startsWithKeyword = (keywords) =>
    [...keywords].some((entry) => {
      const keyword = fold(entry);
      return (
        value === keyword ||
        [" ", ":", "—", "–", "-"].some((separator) =>
          value.startsWith(keyword + separator),
        )
      );
    });
  if (startsWithKeyword(FRONT)) return "front_matter";
  if (startsWithKeyword(BACK)) return "back_matter";
  if (
    new RegExp(
      `^(?:${CHAPTER}|${PART})\\s+\\S|^\\S+ (?:kapitel|teil|глава|часть|अध्याय|परिच्छेद|भाग|खंड|खण्ड)${END}`,
      "u",
    ).test(value)
  )
    return "chapter";
  return "";
}

// Names of the groups that chapters come in, besides PART.
const GROUP = new RegExp(
  `^(?:\\S+ )?(?:${PART}|book|libro|livre|buch|livro|книга|tome|tomo|том|volume|volumen|band|act|acte|acto|akt|atto)${END}`,
  "u",
);
const NUMBER = "\\d{1,3}|[ivxlcdm]+";
const NUMBER_ONLY = new RegExp(
    `^(?:${NUMBER}|(?:${CHAPTER}) [\\p{L}\\p{M}\\p{N}-]+|\\S+ (?:kapitel|глава|अध्याय|परिच्छेद))$`,
    "u",
  ),
  NUMBERED = new RegExp(`^(?:${CHAPTER}) (?:${NUMBER}) ?[.:—–-]`, "iu"),
  // "He sat down. CHAPTER II." A picture's caption came along with the title.
  CAPTIONED = new RegExp(
    `^.*[.!?…"”»’\\]]\\s+((?:${CHAPTER}) (?:${NUMBER})${END}.*)$`,
    "iu",
  );

/** Whether a title is only a number, such as "Chapter IV" or "12.". */
export const isNumber = (title) => NUMBER_ONLY.test(fold(title));

/** Whether a line of text is a chapter's title. */
export const isChapterLine = (text) =>
  text.length <= 90 &&
  /^[^\p{Ll}]/u.test(text) &&
  ((/\s/u.test(text) && isNumber(text)) || NUMBERED.test(text));

/** A title without what does not belong to it. */
export function sectionTitle(text) {
  if (/project gutenberg/iu.test(text)) return "";
  const named = text.match(CAPTIONED);
  return named && !GROUP.test(fold(text)) ? named[1] : text;
}

/** "Chapter IV. The Key" as its number and its name. */
export function titleParts(title) {
  const [, number, name] =
    title.match(/^(.{1,30}?)(?:[.:]| ?[—–-]) (.+)$/u) || [];
  return number && isNumber(number) ? { number, name } : { name: title };
}

const same = (a, b) => fold(a) === fold(b);
export const letters = (title) => fold(title).replace(/[^\p{L}\p{N}]/gu, "");
/** Whether a heading is the name of the whole book. "The Happy Prince" is the
 * first story of "The Happy Prince and Other Tales". */
export function isBookTitle(title, bookTitle) {
  const [a, b] = [letters(title), letters(bookTitle)],
    rest = fold(bookTitle).split(fold(title))[1];
  if (/^,? (?:and|y|et|und|e|и|और|र) /u.test(rest)) return false;
  return (
    a === b ||
    (a.length > 7 && b.includes(a)) ||
    (b.length > 7 && a.includes(b) && !isNumber(title))
  );
}
export const joined = (...titles) =>
  titles
    .filter(Boolean)
    .map((title, i, all) =>
      i < all.length - 1 && !/[.!?:…]$/u.test(title) ? `${title}.` : title,
    )
    .join(" ");

/** The title of a section whose heading comes right after another one. A number
 * and a name are one title; the name of a part is kept as `part`. `listed` says
 * that the title is from the contents list. */
export function titleAfter(above, next, bookTitle) {
  if (
    !above?.title ||
    (isBookTitle(above.title, bookTitle) && !same(above.title, next.title))
  )
    return { ...next, part: joined(above?.part, next.part) };
  const { title, part, listed } = above,
    continues = !next.title || same(title, next.title),
    numbered = isNumber(title) && !isNumber(next.title);
  if (continues)
    return listed || next.listed || isNumber(title) || GROUP.test(fold(title))
      ? { title, part, listed: listed || next.listed }
      : { ...next, part };
  if (numbered && next.title.length <= 90)
    return {
      title: fold(next.title).startsWith(fold(title))
        ? next.title
        : joined(title, next.title),
      part,
      listed: listed || next.listed,
    };
  // A heading inside a section that the contents list already names.
  if (listed && !next.listed) return above;
  return {
    ...next,
    part:
      listed || isNumber(next.title) || GROUP.test(fold(title))
        ? joined(part, title, next.part)
        : part,
  };
}
