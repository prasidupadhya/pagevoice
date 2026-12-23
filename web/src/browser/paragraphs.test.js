import { expect, it } from "vitest";
import { paragraphsOf, shiftParagraphs } from "./paragraphs";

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

it("keeps paragraphs in place when a sentence is split", () => {
  expect(shiftParagraphs([0, 2, 5], 2, 3)).toEqual([0, 2, 7]);
  expect(shiftParagraphs(undefined, 2, 3)).toBeUndefined();
});
