import { expect, it } from "vitest";
import { fold, findMatches, highlightParts, highlightWords } from "./find";

const folded = (chapters) => chapters.map((c) => c.map(fold));

it("finds matches across sections, ignoring case and accents", () => {
  const book = folded([
    ["Una canción triste.", "Nada aquí."],
    ["Otra CANCION.", "Fin."],
  ]);
  expect(findMatches(book, "cancion")).toEqual([
    { chapter: 0, sentence: 0 },
    { chapter: 1, sentence: 0 },
  ]);
});

it("keeps the vowels of other alphabets, and never marks half a letter", () => {
  expect(findMatches([["यो घर हो।", "घोर निद्रा"]], "घर")).toEqual([
    { chapter: 0, sentence: 0 },
  ]);
  expect(highlightParts("राम घरमा थियो", "घरम")[1]).toEqual({
    text: "घरमा",
    match: true,
  });
});

it("ignores one-letter queries", () => {
  expect(findMatches(folded([["a b c"]]), "a")).toEqual([]);
});

it("maps highlight ranges back onto the original accented text", () => {
  expect(highlightParts("Una Canción triste", "cancion")).toEqual([
    { text: "Una ", match: false },
    { text: "Canción", match: true },
    { text: " triste", match: false },
  ]);
});

it("highlights every occurrence", () => {
  const parts = highlightParts("lamp, Lamp and lamp", "lamp");
  expect(parts.filter((p) => p.match).map((p) => p.text)).toEqual([
    "lamp",
    "Lamp",
    "lamp",
  ]);
  expect(parts.map((p) => p.text).join("")).toBe("lamp, Lamp and lamp");
});

it("highlights whole accented words for folded search terms", () => {
  const marked = highlightWords("La canción del señor Cancionero.", [
    "cancion",
    "señor",
  ]);
  expect(marked.filter((p) => p.match).map((p) => p.text)).toEqual([
    "canción",
    "señor",
  ]);
  expect(marked.map((p) => p.text).join("")).toBe(
    "La canción del señor Cancionero.",
  );
});
