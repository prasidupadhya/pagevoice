// Public-domain books that come with the site; see licenses/credits.html.
export const SAMPLES = [
  {
    file: "alice",
    title: "Alice’s Adventures in Wonderland",
    author: "Lewis Carroll",
    language: "en",
    languageName: "English",
    minutes: 155,
  },
  {
    file: "raton-perez",
    title: "Ratón Pérez",
    author: "Luis Coloma",
    language: "es",
    languageName: "Español",
    minutes: 23,
  },
];
/** The sample in the reader's language comes first. */
export const samplesFor = (locale) =>
  [...SAMPLES].sort(
    (a, b) => (b.language === locale) - (a.language === locale),
  );
export const FREE_BOOKS = [
  ["Standard Ebooks", "https://standardebooks.org/ebooks"],
  ["Project Gutenberg", "https://www.gutenberg.org/"],
];
