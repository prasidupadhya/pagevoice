import { describe, it, expect } from "vitest";
import cases from "../../../tests/language_cases.json";
import { detectLanguage } from "./languages";

describe("offline language detection", () => {
  it.each(cases)("detects $language from body text", (example) => {
    const result = detectLanguage([example.text], example.metadata);
    expect(result.language).toBe(example.language);
    expect(result.source).toBeTruthy();
    if (example.review) expect(result.review).toBe(true);
  });
  it.each([
    [
      "fr",
      "Longtemps, je me suis couché de bonne heure. Parfois, à peine ma bougie éteinte, mes yeux se fermaient si vite que je n'avais pas le temps de me dire que je m'endormais.",
    ],
    [
      "de",
      "Als Gregor Samsa eines Morgens aus unruhigen Träumen erwachte, fand er sich in seinem Bett zu einem ungeheuren Ungeziefer verwandelt. Er lag auf seinem Rücken.",
    ],
    [
      "it",
      "Nel mezzo del cammin di nostra vita mi ritrovai per una selva oscura, ché la diritta via era smarrita. Non so ben ridir come vi entrai, ma era la notte più lunga della mia vita.",
    ],
    [
      "pt",
      "Algum tempo hesitei se devia abrir estas memórias pelo princípio ou pelo fim, isto é, se poria em primeiro lugar o meu nascimento ou a minha morte. Não sou um autor defunto.",
    ],
    [
      "es",
      "En un lugar de la Mancha, de cuyo nombre no quiero acordarme, no ha mucho tiempo que vivía un hidalgo de los de lanza en astillero, adarga antigua y galgo corredor.",
    ],
  ])("tells %s from its neighbours in one paragraph", (language, text) => {
    for (const declared of ["", "en", "eng"])
      expect(detectLanguage([text], declared)).toMatchObject({
        language,
        source: "text",
      });
  });
  it("preserves an explicit override, and a declared language without a voice", () => {
    expect(detectLanguage(["The book was open."], "en", "es").source).toBe(
      "manual",
    );
    expect(detectLanguage(["Det var en gång en flicka."], "sv")).toMatchObject({
      language: "sv",
      source: "metadata",
      review: false,
    });
    // Not a language code.
    expect(detectLanguage(["Hm."], "english please").language).toBe("en");
  });
});
