import { describe, expect, it } from "vitest";
import { pronounced, spokenEnglish, spokenText } from "./spoken";
import { kittenPhonemes } from "./kitten";
import { plausible } from "./phonon";

describe("spokenEnglish", () => {
  it("reads numerals in headings as numbers", () => {
    expect(spokenEnglish("CHAPTER XII")).toBe("Chapter 12");
    expect(spokenEnglish("Chapter IV: The Lighthouse")).toBe(
      "Chapter 4: The Lighthouse",
    );
    expect(spokenEnglish("Part I.")).toBe("Part 1.");
    expect(spokenEnglish("See Book XLIX, act ii")).toBe("See Book 49, Act 2");
  });
  it("leaves ordinary words alone", () => {
    for (const text of [
      "The part I played was small.",
      "Part I'll never forget.",
      "The book did well.",
      "Act civil.",
      "A section mix.",
      "Louis XIV reigned.",
    ])
      expect(spokenEnglish(text)).toBe(text);
  });
});

it("leaves out web prefixes and citation numbers, but not years or lone notes", () => {
  expect(
    spokenEnglish("Networks [41, 44] and VGG[7] are at https://www.a.org/x."),
  ).toBe("Networks and VGG are at a.org/x.");
  expect(spokenText("Según el estudio [3–5], sí.", "es")).toBe(
    "Según el estudio, sí.",
  );
  expect(spokenEnglish("[12] He, K. 2016.")).toBe("[12] He, K. 2016.");
});

it("reads Spanish abbreviations and grouped digits as words", () => {
  expect(spokenText("El Sr. García y la Dra. Pérez.", "es")).toBe(
    "El señor García y la doctora Pérez.",
  );
  expect(spokenText("EE. UU., pág. 3, n.º 12", "es")).toBe(
    "Estados Unidos, página 3, número 12",
  );
  expect(spokenText("Costó 1.250,50 € en 1928.", "es")).toBe(
    "Costó 1250,50 € en 1928.",
  );
  expect(spokenText("Leyó la carta tres veces.", "es")).toBe(
    "Leyó la carta tres veces.",
  );
});

it("says whole words the way the reader wrote them", () => {
  const say = [
    ["hermione", "Her-my-oh-nee"],
    ["Dr. No", "Doctor $& No"],
  ];
  expect(pronounced("Hermione’s cat saw HERMIONE. Dr. No left.", say)).toBe(
    "Her-my-oh-nee’s cat saw Her-my-oh-nee. Doctor $& No left.",
  );
  expect(pronounced("Hermiones and Dr. Nolan.", say)).toBe(
    "Hermiones and Dr. Nolan.",
  );
  expect(pronounced("El niño.", [["ni", "no"]])).toBe("El niño.");
});

it("reads abbreviations, Roman numerals and dates in every language", () => {
  for (const [language, written, spoken] of [
    ["fr", "M. Dupont et MM. Roux", "monsieur Dupont et messieurs Roux"],
    ["fr", "CHAPITRE V", "CHAPITRE 5"],
    ["fr", "Louis XIV, au XIXe siècle", "Louis 14, au dix-neuvième siècle"],
    ["fr", "Il a dix vis.", "Il a dix vis."],
    ["de", "z. B. Dr. Weber, S. 12", "zum Beispiel Doktor Weber, Seite 12"],
    ["de", "Kapitel IV", "Kapitel 4"],
    ["de", "Am 14. März", "Am vierzehnten März"],
    [
      "de",
      "Ludwig XIV. regierte 1.250 Tage.",
      "Ludwig vierzehnte regierte 1250 Tage.",
    ],
    [
      "it",
      "Il sig. Rossi e la sig.ra Bianchi",
      "Il signor Rossi e la signora Bianchi",
    ],
    [
      "pt",
      "O Sr. Silva e D. Maria, pág. 3",
      "O senhor Silva e dona Maria, página 3",
    ],
    ["pt", "D. Pedro II", "dom Pedro II"],
    // Years, centuries and days are ordinals, in the case of the next word.
    [
      "ru",
      "25 июля 1865 г. он был в Риме, т. е. в Италии.",
      "двадцать пятого июля тысяча восемьсот шестьдесят пятого года он был в Риме, то есть в Италии.",
    ],
    [
      "ru",
      "В 1900 г. и в 2003 году",
      "В тысяча девятисотом году и в две тысячи третьем году",
    ],
    [
      "ru",
      "до конца XIX века, 1941 год",
      "до конца девятнадцатого века, тысяча девятьсот сорок первый год",
    ],
    ["ru", "Глава I, стр. 7", "Глава один, страница семь"],
    [
      "ru",
      "45 000 и 2 312 011",
      "сорок пять тысяч и два миллиона триста двенадцать тысяч одиннадцать",
    ],
    ["fr", "45 000 hommes", "45000 hommes"],
    ["de", "Im Jahr 1865", "Im Jahr 18 hundert 65"],
    ["hi", "रु. १२,५०,३५० और २०२४", "12 लाख 50 हज़ार 3 सौ 50 रुपये और 2 हज़ार 24"],
    ["hi", "डॉ. शर्मा १९३६ में आए।", "डॉक्टर शर्मा 19 सौ 36 में आए."],
  ])
    expect(spokenText(written, language)).toBe(spoken);
});

it("pauses at an ellipsis instead of joining the words around it", () => {
  for (const [written, spoken] of [
    ["No sé… quizá mañana.", "No sé; quizá mañana."],
    ["C’era una volta... — Un re!", "C’era una volta; Un re!"],
    ["…y entonces?", "y entonces?"],
    ["«¿Qué…?» Nada…", "«¿Qué?» Nada."],
  ])
    expect(spokenText(written, "it")).toBe(spoken);
});

it("writes eSpeak's phonemes in the alphabet of the Kitten voices", () => {
  const line = (text) => ({ phonemes: [...text] });
  expect(kittenPhonemes([line("nˈotʃe."), line("dʒa")], "es")).toBe(
    "nˈoʧe. ʤa",
  );
  // The space that is missing after a full stop comes back.
  expect(kittenPhonemes([line("teɾθˈeɾo.la, ¿si?")], "es")).toBe(
    "teɾθˈeɾo. la, si?",
  );
  expect(kittenPhonemes([line("ɪc\u0327 tsaɪt")], "de")).toBe("ɪç ʦIt");
  expect(kittenPhonemes([line("tʁɑ̃tsis")], "fr")).toBe("tʁɑ̃tsis");
  expect(kittenPhonemes([line("jˈɵɭka")], "ru")).toBe("jˈølka");
});

it("rejects takes far shorter or longer than their text", () => {
  const text = "She had read the letter three times.";
  expect(plausible(text, 2.2)).toBe(true);
  expect(plausible(text, 0.3)).toBe(false);
  expect(plausible(text, 30)).toBe(false);
  expect(plausible("Yes.", 0.6)).toBe(true);
});
