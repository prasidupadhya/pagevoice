import { expect, it } from "vitest";
import JSZip from "jszip";
import { analyzeSections } from "./analysis";
import { parseBookFile } from "./parsers";

const prose = (words) => `<p>She had the ${words} and it was in the house.</p>`;
const text = (words) => `She had the ${words} and it was in the house.`;

/** A book with these files, in this order, and this contents list. */
async function read(
  files,
  { toc = "", title = "The Lantern", pictures = {} } = {},
) {
  const zip = new JSZip(),
    names = Object.keys(files);
  zip.file(
    "META-INF/container.xml",
    '<container><rootfiles><rootfile full-path="O/p.opf"/></rootfiles></container>',
  );
  zip.file(
    "O/p.opf",
    `<package xmlns:dc="http://purl.org/dc/elements/1.1/"><metadata><dc:title>${title}</dc:title><dc:language>en</dc:language></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>${names.map((n) => `<item id="${n}" href="${n}.xhtml" media-type="application/xhtml+xml"/>`).join("")}</manifest><spine>${names.map((n) => `<itemref idref="${n}"/>`).join("")}</spine></package>`,
  );
  zip.file(
    "O/nav.xhtml",
    `<html><body><nav><ol>${toc}</ol></nav></body></html>`,
  );
  for (const [name, body] of Object.entries(files))
    zip.file(
      `O/${name}.xhtml`,
      `<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>${title}</title></head><body>${body}</body></html>`,
    );
  for (const [name, size] of Object.entries(pictures))
    zip.file(`O/${name}`, new Uint8Array(size));
  const data = await zip.generateAsync({ type: "uint8array" });
  return parseBookFile(Object.assign(new Blob([data]), { name: "a.epub" }));
}
const link = (href, label, inner = "") =>
  `<li><a href="${href}">${label}</a>${inner && `<ol>${inner}</ol>`}</li>`;
const titles = (book) =>
  book.chapters.map((c) => (c.part ? [c.part, c.title] : c.title));

it("keeps the name of a part with its first chapter", async () => {
  const toc =
    link(
      "a.xhtml#p1",
      "Part One",
      link("a.xhtml#c1", "Chapter 1", link("a.xhtml#n1", "The Key")) +
        link("b.xhtml", "Chapter 2"),
    ) +
    "<li><span>Part Two</span><ol>" +
    link("c.xhtml", "Chapter 3") +
    "</ol></li>";
  const book = await read(
    {
      a: `<h1 id="p1">Part One</h1><h2 id="c1">Chapter 1</h2><h3 id="n1">The Key</h3>${prose("key")}`,
      b: `<h2>Chapter 2</h2><h3>The Door</h3>${prose("door")}`,
      c: prose("lamp"),
    },
    { toc },
  );
  expect(titles(book)).toEqual([
    ["Part One", "Chapter 1. The Key"],
    "Chapter 2. The Door",
    ["Part Two", "Chapter 3"],
  ]);
});

it("finds chapters that are only lines of text, and not in a list of them", async () => {
  const book = await read({
    a: `<div>CHAPTER I</div><div>CHAPTER II</div><div>CHAPTER III</div>${prose("list")}`,
    b: `<div class="chapter">CHAPTER I</div><div class="note">The Key</div>${prose("key")}`,
    c: `<p>CHAPTER II. The Door</p>${prose("door")}`,
  });
  expect(titles(book)).toEqual([
    "Section 1",
    "CHAPTER I. The Key",
    "CHAPTER II. The Door",
  ]);
  expect(book.chapters[1].sentences).toEqual([text("key")]);
});

it("continues a chapter in a file that the contents list leaves out", async () => {
  const book = await read(
    { a: prose("key"), b: prose("door"), c: prose("lamp") },
    { toc: link("a.xhtml", "One") + link("c.xhtml", "Two") },
  );
  expect(titles(book)).toEqual(["One", "Two"]);
  expect(book.chapters[0].sentences).toHaveLength(2);
});

it("leaves out what Project Gutenberg adds and starts at the first chapter", async () => {
  const before = `<h2>The Project Gutenberg eBook of The Lantern</h2>${prose("licence")}`;
  const book = await read(
    {
      a: `${before}<div>*** START OF THE PROJECT GUTENBERG EBOOK THE LANTERN ***</div><h1>The Lantern</h1>${prose("title")}`,
      b: `${link("c.xhtml", "I. The first chapter")}${link("c.xhtml", "II. The second")}${link("c.xhtml", "III. The third")}${link("c.xhtml", "IV. The fourth")}${link("c.xhtml", "V. The fifth")}`,
      c: `<h2>Chapter 1</h2>${prose("key")}`,
      d: `<h2>Chapter 2</h2>${prose("door")}<p>*** END OF THE PROJECT GUTENBERG EBOOK THE LANTERN ***</p>${before}`,
    },
    { toc: link("a.xhtml", "The Lantern") + link("c.xhtml", "Chapter 1") },
  );
  const { sections, startChapter } = analyzeSections(book);
  expect(JSON.stringify(book.chapters)).not.toMatch(/gutenberg|licence/iu);
  expect(sections.map((s) => s.kind)).toEqual([
    "front_matter",
    "chapter",
    "chapter",
  ]);
  expect(book.chapters[startChapter].title).toBe("Chapter 1");
});

it("starts a collection at the story that gives it its name", async () => {
  const book = await read(
    {
      a: `<h2>The Lantern</h2>${prose("key")}`,
      b: `<h2>The Door</h2>${prose("door")}`,
    },
    {
      title: "The Lantern and Other Stories",
      toc: link("a.xhtml", "The Lantern") + link("b.xhtml", "The Door"),
    },
  );
  const { sections, startChapter } = analyzeSections(book);
  expect(sections.map((s) => s.kind)).toEqual(["chapter", "chapter"]);
  expect(startChapter).toBe(0);
});

it.each([
  [
    "a picture of the first letter",
    '<div><img src="t.png" alt="T"/></div><p>HEY WENT to see the May Fair.</p>',
    "They went to see the May Fair.",
  ],
  [
    "a word of one letter",
    '<p><img src="a.png" alt="A"/>LARGE May stood there.</p>',
    "A large May stood there.",
  ],
  ["a name in capitals", "<p>MAY FAIR was open.</p>", "May Fair was open."],
  ["a line in capitals", "<p>NO ENTRY</p>", "NO ENTRY"],
])("sets an opening with %s", async (_, body, expected) => {
  const book = await read({
    a: `<h1>1</h1>${body}<p>They went to a large May Fair. They went there.</p>`,
  });
  expect(book.chapters[0].sentences[0]).toBe(expected);
});

it("places pictures between paragraphs, with their captions", async () => {
  const book = await read(
    {
      a: `<h1>1</h1><img src="i/one.png" alt="A key"/><p class="caption">The key.</p>${prose("key")}<div><img src="i/dot.png"/></div>${prose("door")}<img src="i/two.png"/><img src="../../gone.png"/>`,
    },
    { pictures: { "i/one.png": 4000, "i/two.png": 4000, "i/dot.png": 90 } },
  );
  expect(book.chapters[0]).toMatchObject({
    sentences: [text("key"), text("door")],
    images: [
      { path: "O/i/one.png", alt: "A key", caption: "The key.", before: 0 },
      { path: "O/i/two.png", before: 2 },
    ],
  });
});

it("keeps a large picture that stands in a paragraph, with its caption", async () => {
  const book = await read(
    {
      a: `<h1>1</h1>${prose("key")}<table><tr><td>The Sea</td><td><img src="sea.png" alt="The sea"/></td></tr></table><p>A sign <img src="sign.png" alt="sign"/> here.</p>`,
    },
    { pictures: { "sea.png": 20000, "sign.png": 3000 } },
  );
  expect(book.chapters[0]).toMatchObject({
    sentences: [text("key"), "A sign here."],
    images: [
      { path: "O/sea.png", alt: "The sea", caption: "The Sea", before: 1 },
    ],
  });
});

it("keeps the lines of a poem", async () => {
  const lines = ["The sun was up,", "And all was still.", "She had the key."];
  const expected = [
    "The sun was up,\nAnd all was still.\n",
    "She had the key.",
  ];
  const book = await read({
    a: `<h1>1</h1><p>${lines.join("<br/>")}</p>`,
    b: `<h1>2</h1><pre>  ${lines.join("\n  ")}</pre>`,
    c: `<h1>3</h1><div class="stanza">${lines.map((l) => `<div>${l}</div>`).join("")}</div>`,
    d: `<h1>4</h1><pre>This was only broken\nto fit the width and\nit is not a poem.</pre>`,
  });
  expect(book.chapters.map((c) => c.sentences)).toEqual([
    expected,
    expected,
    expected,
    ["This was only broken to fit the width and it is not a poem."],
  ]);
});

it("shortens a catalogue's title", async () => {
  const title =
    "The Lantern / Illustrated by A. Painter. With a Poem by B. Writer";
  expect((await read({ a: prose("key") }, { title })).title).toBe(
    "The Lantern",
  );
});

it("does not read page numbers and note marks", async () => {
  const book = await read({
    a: '<h1>1</h1><p><span class="pagenum">[12]</span>She had it.<sup><a href="#n">3</a></sup> He was <a epub:type="noteref" href="#m">4</a>there.<a href="#k">[5]</a> It was 10<sup>th</sup> or 10<sup>2</sup>.</p>',
  });
  expect(book.chapters[0].sentences).toEqual([
    "She had it.",
    "He was there.",
    "It was 10th or 102.",
  ]);
});
