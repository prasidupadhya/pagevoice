// The free books that come with the site: [file, title, author, minutes].
// Where they come from is in licenses/credits.html.
const SHELVES = {
  en: [
    ["alice", "Alice’s Adventures in Wonderland", "Lewis Carroll", 156],
    [
      "sherlock-holmes",
      "The Adventures of Sherlock Holmes",
      "Arthur Conan Doyle",
      624,
    ],
    ["peter-rabbit", "The Tale of Peter Rabbit", "Beatrix Potter", 6],
  ],
  es: [
    ["raton-perez", "Ratón Pérez", "Luis Coloma", 24],
    ["cuentos-de-la-selva", "Cuentos de la selva", "Horacio Quiroga", 107],
    ["lazarillo-de-tormes", "Lazarillo de Tormes", "Anónimo", 104],
  ],
  fr: [
    [
      "tour-du-monde",
      "Le Tour du monde en quatre-vingts jours",
      "Jules Verne",
      452,
    ],
    ["contes-de-perrault", "Contes de Perrault", "Charles Perrault", 120],
    ["lettres-de-mon-moulin", "Lettres de mon moulin", "Alphonse Daudet", 296],
  ],
  de: [
    ["grimms-maerchen", "Grimms Märchen", "Jacob und Wilhelm Grimm", 223],
    ["max-und-moritz", "Max und Moritz", "Wilhelm Busch", 14],
    ["die-verwandlung", "Die Verwandlung", "Franz Kafka", 134],
  ],
  it: [
    ["pinocchio", "Le avventure di Pinocchio", "Carlo Collodi", 256],
    ["le-tigri-di-mompracem", "Le tigri di Mompracem", "Emilio Salgari", 591],
    ["un-cavallo-nella-luna", "Un cavallo nella luna", "Luigi Pirandello", 236],
  ],
  pt: [
    ["dom-casmurro", "Dom Casmurro", "Machado de Assis", 401],
    ["o-alienista", "O Alienista", "Machado de Assis", 107],
    [
      "contos-para-a-infancia",
      "Contos para a infância",
      "Guerra Junqueiro",
      172,
    ],
  ],
  hi: [
    ["bade-ghar-ki-beti", "बड़े घर की बेटी और अन्य कहानियाँ", "प्रेमचंद", 57],
    ["masala-chai", "मसाला चाय", "तान्या लूथर अग्रवाल", 14],
    ["jadav-ka-jungle", "जादव का जंगल", "विनायक वर्मा", 10],
  ],
  ne: [
    ["hajuraama-ra-kera", "हजूरआमा र केराको जादू", "उर्सुला नाफुला", 3],
    ["ramayana-balkanda", "रामायण: बालकाण्ड", "भानुभक्त आचार्य", 31],
    ["ghansi", "घाँसी र अन्य कविता", "भानुभक्त आचार्य", 7],
  ],
};
export const SAMPLES = Object.entries(SHELVES).flatMap(([language, books]) =>
  books.map(([file, title, author, minutes]) => ({
    file,
    title,
    author,
    minutes,
    language,
  })),
);
/** The language to show first: the interface's, or the browser's when the
 * interface is not translated into it. */
export const firstShelf = (locale, preferred = navigator.languages) =>
  (locale === "en" &&
    preferred.map((l) => l.split("-")[0]).find((l) => SHELVES[l])) ||
  locale;
export const FREE_BOOKS = [
  ["Standard Ebooks", "https://standardebooks.org/ebooks"],
  ["Project Gutenberg", "https://www.gutenberg.org/"],
];
