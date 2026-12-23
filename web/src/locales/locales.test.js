import { expect, it } from "vitest";
import en from "./en";
import es from "./es";

const sources = Object.entries(
  import.meta.glob("../**/*.{js,jsx}", {
    query: "?raw",
    import: "default",
    eager: true,
  }),
)
  .filter(([path]) => !path.includes(".test."))
  .map(([, source]) => source);
// Caught inside the app, or a sign of a programming mistake.
const INTERNAL = [
  "blockedRequest",
  "bookRemoved",
  "cancelled",
  "downloadBusy",
  "duplicateBook",
  "tokenLimit",
  "unknownModel",
];

it("every error a reader can meet has a message", () => {
  const codes = sources.flatMap((source) =>
    [
      ...source.matchAll(
        /(?:Error|setError|showError)\(\s*"([a-z]+[A-Z]\w*|[a-z]+)"/gu,
      ),
    ].map((m) => m[1]),
  );
  expect(codes.length).toBeGreaterThan(20);
  expect(
    [...new Set(codes)].filter((c) => !(c in en) && !INTERNAL.includes(c)),
  ).toEqual([]);
});

it("Spanish messages exist in English and use the same placeholders", () => {
  expect(Object.keys(es).sort()).toEqual(Object.keys(en).sort());
  const holes = (text) => (text.match(/\{\w+\}/gu) || []).sort();
  for (const key of Object.keys(en))
    expect([key, holes(es[key])]).toEqual([key, holes(en[key])]);
});
