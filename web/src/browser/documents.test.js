import { expect, it } from "vitest";
import JSZip from "jszip";
import { analyzeSections } from "./analysis";
import { parseBookFile } from "./parsers";
import { articleOf } from "./webpage";

const file = (name, ...parts) => Object.assign(new Blob(parts), { name });
const read = (name, ...parts) => parseBookFile(file(name, ...parts));
const titles = (book) => book.chapters.map((c) => c.title);
const sentences = (book) => book.chapters.map((c) => c.sentences);

it("reads plain text: wrapped lines, poems, chapters and letters", async () => {
  const book = await read(
    "the_lantern.txt",
    `The Project Gutenberg eBook of The Lantern

Title: The Old Lantern
Author: A. Writer

*** START OF THE PROJECT GUTENBERG EBOOK THE LANTERN ***

CHAPTER I.
The Key


She had the key of the old house by the sea, and it was with her when
Mary came to the door in the morning. She was _very_ tired.

    The sun was up,
    And all was still,
    She had the key.

[Illustration: The key]

He wrote this to her.

“MARY.”


II


And it was in the house.

*** END OF THE PROJECT GUTENBERG EBOOK THE LANTERN ***

The licence.`,
  );
  expect(book).toMatchObject({
    title: "The Old Lantern",
    author: "A. Writer",
    language: "en",
    format: "txt",
  });
  expect(titles(book)).toEqual(["CHAPTER I. The Key", "II"]);
  expect(sentences(book)).toEqual([
    [
      "She had the key of the old house by the sea, and it was with her when Mary came to the door in the morning.",
      "She was very tired.",
      "The sun was up,\nAnd all was still,\nShe had the key.",
      "He wrote this to her.",
      "“MARY.”",
    ],
    ["And it was in the house."],
  ]);
});

it("reads text with a line for each paragraph, in the encoding it has", async () => {
  const line =
    "The house was by the sea and she had been there with him for all of the summer, which was long and very warm that year, as it always was.";
  expect(
    (await read("my_first-story.txt", `${line}\n${line}\n“No.”\n“Yes.”`))
      .chapters[0],
  ).toMatchObject({ title: "my first story", paragraphs: [0, 1, 2, 3] });
  // "Café" as older Windows programs wrote it, and "Она" in Cyrillic.
  const latin = await read("a.txt", Uint8Array.of(67, 97, 102, 0xe9, 46));
  expect(latin.chapters[0].sentences).toEqual(["Café."]);
  const cyrillic = await read("a.txt", Uint8Array.of(0xce, 0xed, 0xe0, 46));
  expect(cyrillic.chapters[0].sentences).toEqual(["Она."]);
  const utf16 = await read("a.txt", Uint8Array.of(0xff, 0xfe, 72, 0, 105, 0));
  expect(utf16.chapters[0].sentences).toEqual(["Hi"]);
});

it("reads Markdown by its headings", async () => {
  const book = await read(
    "notes.md",
    '---\nauthor: "B. Writer"\n---\n# My notes\n\nFirst **bold** [words](https://example.com).\n\n## Two\n\n- One thing\n- Another\n',
  );
  expect(book).toMatchObject({ title: "My notes", author: "B. Writer" });
  expect(titles(book)).toEqual(["My notes", "Two"]);
  expect(sentences(book)).toEqual([
    ["First bold words."],
    ["One thing", "Another"],
  ]);
  // Notes are read from the beginning.
  expect(analyzeSections(book).startChapter).toBe(0);
});

it("reads only the article of a saved web page", async () => {
  const page = await articleOf(
    file(
      "page.html",
      `<!doctype html><html><head><title>The Sea - A Site</title><meta name=author content="C. Writer"></head><body>
      <nav><a href=/>Home</a></nav><main><article><h1>The Sea</h1><p onclick="alert(1)">It was <b>blue.
      <script>alert(1)</script><ul><li><a href=a>One</a><li><a href=b>Two</a><li><a href=c>Three</a><li><a href=d>Four</a></ul>
      <h2>Tides<button>Edit</button></h2><p>They come and go.<br>Twice a day.<aside>Buy now</aside></article></main><footer>Contact</footer></body></html>`,
    ),
  );
  expect(await page.text()).not.toMatch(/alert|onclick/u);
  const book = await parseBookFile(page);
  expect(book).toMatchObject({
    title: "The Sea",
    author: "C. Writer",
    format: "html",
  });
  expect(titles(book)).toEqual(["The Sea", "Tides"]);
  expect(sentences(book)).toEqual([
    ["It was blue."],
    ["They come and go.\n", "Twice a day."],
  ]);
});

async function word(body) {
  const zip = new JSZip(),
    w =
      'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"';
  zip.file(
    "word/document.xml",
    `<w:document ${w}><w:body>${body}</w:body></w:document>`,
  );
  zip.file(
    "word/styles.xml",
    `<w:styles ${w}><w:style w:styleId="T"><w:name w:val="Title"/></w:style><w:style w:styleId="H1"><w:name w:val="heading 1"/></w:style><w:style w:styleId="C"><w:name w:val="toc 1"/></w:style></w:styles>`,
  );
  zip.file(
    "word/_rels/document.xml.rels",
    '<Relationships><Relationship Id="r1" Target="media/key.png"/></Relationships>',
  );
  zip.file("word/media/key.png", new Uint8Array(3000));
  zip.file(
    "docProps/core.xml",
    '<c xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:creator>D. Writer</dc:creator></c>',
  );
  return read("file.docx", await zip.generateAsync({ type: "uint8array" }));
}
const p = (text, style = "") =>
  `<w:p><w:pPr>${style && `<w:pStyle w:val="${style}"/>`}</w:pPr><w:r><w:t>${text}</w:t></w:r></w:p>`;

it("reads a Word document by its styles", async () => {
  const book = await word(
    p("The Sea", "T") +
      p("The tide 3", "C") +
      p("The tide", "H1") +
      "<w:p><w:r><w:t>It comes</w:t></w:r><w:del><w:r><w:t> never</w:t></w:r></w:del><w:hyperlink><w:r><w:t> &amp; goes.</w:t></w:r></w:hyperlink></w:p>" +
      '<w:p><w:r><w:drawing><a:blip r:embed="r1"/></w:drawing></w:r></w:p>' +
      p("The moon", "H1") +
      `<w:tbl><w:tr><w:tc>${p("Full")}</w:tc><w:tc>${p("New")}</w:tc></w:tr></w:tbl>`,
  );
  expect(book).toMatchObject({
    title: "The Sea",
    author: "D. Writer",
    format: "docx",
  });
  expect(titles(book)).toEqual(["The tide", "The moon"]);
  expect(sentences(book)).toEqual([["It comes & goes."], ["Full New"]]);
  expect(book.chapters[0].images).toEqual([
    { path: "word/media/key.png", before: 1 },
  ]);
});
