import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { analyzeSections } from "../browser/analysis";
import { LANGUAGES } from "../browser/languages";
import { parseBookFile } from "../browser/parsers";
import { outlineOf, secondsLeft } from "../offline/format";
import { SAMPLES, firstShelf } from "./samples";

it("has three free books in every language", () => {
  for (const code of Object.keys(LANGUAGES))
    expect(SAMPLES.filter((s) => s.language === code)).toHaveLength(3);
});

it.each(SAMPLES)(
  "$file is the book its entry describes",
  async ({ file, title, author, minutes, language }) => {
    const path = `public/samples/${file}`;
    const book = await parseBookFile(
      new File([await readFile(`${path}.epub`)], "a.epub"),
    );
    expect(book).toMatchObject({ title, author, language });
    expect(book.cover).toBeTruthy();
    expect((await readFile(`${path}.jpg`)).length).toBeLessThan(40_000);
    const analysis = analyzeSections(book),
      outline = outlineOf({ ...book, analysis }),
      position = { chapter: analysis.startChapter, sentence: 0 };
    expect(Math.round(secondsLeft({ outline, position }) / 60)).toBe(minutes);
  },
);

it("starts with the language of the interface, or of the browser", () => {
  expect(firstShelf("es", ["en-US"])).toBe("es");
  expect(firstShelf("en", ["ja", "hi-IN", "en"])).toBe("hi");
  expect(firstShelf("en", ["ja"])).toBe("en");
});
