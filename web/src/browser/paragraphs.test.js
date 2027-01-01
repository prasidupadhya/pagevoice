import { expect, it } from "vitest";
import {
  paragraphsOf,
  picturesOf,
  placeFinder,
  replaceSentence,
} from "./paragraphs";

const sentences = (n) => Array.from({ length: n }, (_, i) => `${i}.`);

it("returns every sentence once, in the document's paragraphs", () => {
  expect(
    paragraphsOf({ sentences: sentences(6), paragraphs: [0, 1, 4] }),
  ).toEqual([
    [0, 1],
    [1, 4],
    [4, 6],
  ]);
  expect(paragraphsOf({ sentences: [], paragraphs: [] })).toEqual([]);
});

it("sets text without known paragraphs in even blocks", () => {
  expect(paragraphsOf({ sentences: sentences(12) })).toEqual([
    [0, 5],
    [5, 10],
    [10, 12],
  ]);
});

it("keeps paragraphs and pictures in place when a sentence is split", () => {
  const section = {
    sentences: sentences(6),
    paragraphs: [0, 2, 5],
    images: [
      { path: "a.png", before: 2 },
      { path: "b.png", before: 6 },
    ],
  };
  const split = replaceSentence(section, 2, ["a", "b", "c"]);
  expect(split.sentences).toEqual([
    "0.",
    "1.",
    "a",
    "b",
    "c",
    "3.",
    "4.",
    "5.",
  ]);
  expect(split.paragraphs).toEqual([0, 2, 7]);
  expect(split.images.map((image) => image.before)).toEqual([2, 8]);
  const places = picturesOf(split, paragraphsOf(split));
  expect([...places.keys()]).toEqual([1, 3]);
  expect(
    replaceSentence({ sentences: ["a"] }, 0, ["b"]).paragraphs,
  ).toBeUndefined();
});

it("finds a place again when the book is read in anew", () => {
  const before = [
      { sentences: ["Licence.", "CHAPTER I"] },
      { sentences: ["IT WAS late.", "Yes.", "She left."] },
      { sentences: ["He came.", "Yes.", "The caption.", "The end."] },
    ],
    after = [
      { sentences: ["It was late.", "Yes.", "She left."] },
      { sentences: ["He came.", "Yes.", "The end."] },
    ],
    find = placeFinder(before, after),
    at = (chapter, sentence) => Object.values(find({ chapter, sentence }));
  expect(at(1, 0)).toEqual([0, 0]);
  expect(at(1, 1)).toEqual([0, 1]);
  expect(at(2, 1)).toEqual([1, 1]);
  // Gone: the next sentence that is still there.
  expect(at(0, 1)).toEqual([0, 0]);
  expect(at(2, 2)).toEqual([1, 2]);
});
