import { expect, it } from "vitest";
import { summarizer } from "./summary";

const filler = () => [
  "Some days went by without anything that anyone would call an event.",
  "People had supper early and talked about prices until it was dark.",
  "Nobody thought of asking why the road to town was still closed then.",
];
const book = {
  language: "en",
  chapters: [
    { title: "Contents", sentences: ["One.", "Two."] },
    {
      title: "The lighthouse",
      sentences: [
        "The keeper lit the lamp of the lighthouse before the storm came in.",
        ...filler(),
        "“The lighthouse, the keeper, the lamp and the storm,” he said.",
        "And then he told the keeper of the lighthouse about the storm.",
        "The storm broke the lamp, and the keeper of the lighthouse was lost.",
      ],
      paragraphs: [0, 4],
    },
    {
      title: "The harbour",
      sentences: [
        "The fishing boats stayed in the harbour while the storm went over.",
        ...filler(),
        "In the morning the boats left the harbour to look for the keeper.",
      ],
    },
  ],
  analysis: {
    sections: [
      { kind: "front_matter" },
      { kind: "chapter" },
      { kind: "chapter" },
    ],
  },
};
const ids = ({ order }) => order.map((s) => `${s.chapter}:${s.sentence}`);

it("puts what a section is about before small talk, speech and loose ends", () => {
  const summary = summarizer(book)({ chapter: 1 });
  expect(ids(summary).slice(0, 2).sort()).toEqual(["1:0", "1:6"]);
  expect(summary.order).toHaveLength(7);
  expect(summary.topics.toSorted()).toEqual([
    "keeper",
    "lamp",
    "lighthouse",
    "storm",
  ]);
});

it("takes from every section of the book, and not from the front matter", () => {
  const order = ids(summarizer(book)());
  expect(order).toHaveLength(12);
  expect(new Set(order.slice(0, 2).map((id) => id[0]))).toEqual(
    new Set(["1", "2"]),
  );
});

it("tells nothing beyond the place that has been reached", () => {
  const until = { chapter: 2, sentence: 1 },
    order = ids(summarizer(book)({ until }));
  expect(order).toContain("2:0");
  expect(order).toHaveLength(8);
  expect(order).not.toContain("2:4");
});

it("has an answer for a section without text", () => {
  const empty = { language: "ja", chapters: [{ title: "", sentences: [] }] };
  expect(summarizer(empty)({ chapter: 0 })).toEqual({ order: [], topics: [] });
});
