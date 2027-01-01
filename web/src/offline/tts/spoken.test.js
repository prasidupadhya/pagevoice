import { describe, expect, it } from "vitest";
import { pronounced, spokenEnglish, spokenSpanish } from "./spoken";
import { kokoroPhonemes } from "./kokoro";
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
  expect(spokenSpanish("Según el estudio [3–5], sí.")).toBe(
    "Según el estudio, sí.",
  );
  expect(spokenEnglish("[12] He, K. 2016.")).toBe("[12] He, K. 2016.");
});

it("reads Spanish abbreviations and grouped digits as words", () => {
  expect(spokenSpanish("El Sr. García y la Dra. Pérez.")).toBe(
    "El señor García y la doctora Pérez.",
  );
  expect(spokenSpanish("EE. UU., pág. 3, n.º 12")).toBe(
    "Estados Unidos, página 3, número 12",
  );
  expect(spokenSpanish("Costó 1.250,50 € en 1928.")).toBe(
    "Costó 1250,50 € en 1928.",
  );
  expect(spokenSpanish("Leyó la carta tres veces.")).toBe(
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

it("writes eSpeak affricates in Kokoro's alphabet", () => {
  expect(
    kokoroPhonemes([
      { phonemes: ["n", "o", "t", "ʃ", "e"] },
      { phonemes: ["d", "ʒ"] },
    ]),
  ).toBe("noʧe ʤ");
});

it("rejects takes far shorter or longer than their text", () => {
  const text = "She had read the letter three times.";
  expect(plausible(text, 2.2)).toBe(true);
  expect(plausible(text, 0.3)).toBe(false);
  expect(plausible(text, 30)).toBe(false);
  expect(plausible("Yes.", 0.6)).toBe(true);
});
