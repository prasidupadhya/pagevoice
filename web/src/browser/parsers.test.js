import { describe, expect, it, vi } from "vitest";
import JSZip from "jszip";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseBookFile } from "./parsers";

const container =
  '<?xml version="1.0"?><container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OPS/package.opf" media-type="application/oebps-package+xml"/></rootfiles></container>';

async function epubFile(
  version = 3,
  title = "The Lantern",
  withNavigation = true,
  withCover = false,
) {
  const zip = new JSZip();
  zip.file("mimetype", "application/epub+zip", { compression: "STORE" });
  zip.file("META-INF/container.xml", container);
  const navItem = !withNavigation
    ? ""
    : version === 3
      ? '<item id="nav" href="nav.xhtml" properties="nav" media-type="application/xhtml+xml"/>'
      : '<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>';
  const toc =
    version === 3
      ? '<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="toc"><ol><li><a href="text/front.xhtml#bio">About the Author</a></li><li><a href="text/chapter.xhtml#one">Chapter One</a></li></ol></nav></body></html>'
      : '<?xml version="1.0"?><ncx xmlns="http://www.daisy.org/z3986/2005/ncx/"><navMap><navPoint id="bio"><navLabel><text>About the Author</text></navLabel><content src="text/front.xhtml#bio"/></navPoint><navPoint id="one"><navLabel><text>Chapter One</text></navLabel><content src="text/chapter.xhtml#one"/></navPoint></navMap></ncx>';
  const versionAttr = version === 2 ? ' toc="ncx"' : "";
  const coverItem = withCover
    ? '<item id="cover" href="cover.png" media-type="image/png" properties="cover-image"/>'
    : "";
  zip.file(
    "OPS/package.opf",
    '<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="' +
      version +
      '.0"' +
      versionAttr +
      '><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>A Short Reader</dc:title><dc:creator>PageVoice Test</dc:creator><dc:language>en</dc:language></metadata><manifest>' +
      navItem +
      coverItem +
      '<item id="front" href="text/front.xhtml" media-type="application/xhtml+xml"/><item id="story" href="text/chapter.xhtml" media-type="application/xhtml+xml"/></manifest><spine' +
      versionAttr +
      '><itemref idref="front"/><itemref idref="story"/></spine></package>',
  );
  zip.file("OPS/nav.xhtml", toc);
  zip.file("OPS/toc.ncx", toc);
  zip.file(
    "OPS/text/front.xhtml",
    '<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>About</title></head><body><section epub:type="frontmatter"><h1 id="bio">About the Author</h1><p>The author lived beside the old harbour. She wrote this story in spring.</p></section></body></html>',
  );
  zip.file(
    "OPS/text/chapter.xhtml",
    '<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>' +
      title +
      '</title></head><body><section><h1 id="one">' +
      title +
      "</h1><p>Mira opened the door. A little light crossed the room.</p><p>She carried a brass lantern toward the shore.</p></section></body></html>",
  );
  if (withCover)
    zip.file(
      "OPS/cover.png",
      new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    );
  const data = await zip.generateAsync({
    type: "uint8array",
    compression: "DEFLATE",
  });
  return Object.assign(new Blob([data], { type: "application/epub+zip" }), {
    name: "sample-" + version + ".epub",
  });
}

function fileFrom(buffer, name) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  return {
    name,
    size: bytes.byteLength,
    arrayBuffer: async () => bytes.slice().buffer,
    slice(start, end) {
      const part = bytes.slice(start, end);
      return { arrayBuffer: async () => part.buffer };
    },
  };
}

function fakePdfLoader(pages = [], outline = [], info = undefined) {
  const pdf = {
    numPages: pages.length,
    getPage: vi.fn(async (pageNumber) => ({
      getTextContent: async () => ({ items: pages[pageNumber - 1] }),
    })),
    getOutline: async () =>
      outline.map((item) => ({
        title: item.title,
        dest: [item.page, { name: "XYZ" }, 0, item.top],
        items: [],
      })),
    getPageIndex: async (reference) => reference - 1,
    getDestination: async (destination) => destination,
    getMetadata: async () => ({
      info: info || { Title: "A Short Reader", Author: "PageVoice Test" },
    }),
  };
  const task = {
    promise: Promise.resolve(pdf),
    destroy: vi.fn(async () => {}),
  };
  const loader = vi.fn(async () => ({ getDocument: () => task }));
  loader.task = task;
  return loader;
}

const readPages = (pages, outline, info) =>
  parseBookFile(
    fileFrom(new TextEncoder().encode("%PDF-1.7"), "a.pdf"),
    "en",
    () => {},
    { pdfLoader: fakePdfLoader(pages, outline, info) },
  );

const readPage = (page) => readPages([page]);

function textItem(str, x, y, size = 12) {
  return { str, transform: [1, 0, 0, size, x, y], height: size, hasEOL: true };
}

describe("browser EPUB parser", () => {
  it("detects Spanish body text despite incorrect English metadata", async () => {
    const zip = await JSZip.loadAsync(
      await readFile(
        resolve(process.cwd(), "src/browser/fixtures/sample-epub3.epub"),
      ),
    );
    for (const resource of ["OPS/text/front.xhtml", "OPS/text/chapter.xhtml"]) {
      zip.file(
        resource,
        "<html><body><h1>Capítulo uno</h1><p>La mujer abrió el libro y miró hacia la ventana. Los niños estaban en la casa cuando ella llegó del río. El hombre le dijo que no saliera por la puerta.</p></body></html>",
      );
    }
    const data = await zip.generateAsync({ type: "uint8array" });
    const book = await parseBookFile(
      Object.assign(new Blob([data]), { name: "novela.epub" }),
    );
    expect(book.language).toBe("es");
    expect(book.languageDetection.metadata_mismatch).toBe(true);
    expect(book.chapters[0].sentences).toHaveLength(3);
  });
  it.each([
    [3, "sample-epub3.epub"],
    [2, "sample-epub2.epub"],
  ])("reads EPUB %s spine and its navigation labels", async (version, name) => {
    const bytes = await readFile(
      resolve(process.cwd(), "src/browser/fixtures/" + name),
    );
    const file = Object.assign(new Blob([bytes]), { name });
    const book = await parseBookFile(file, "en");
    expect(book).toMatchObject({
      title: "A Short Reader",
      author: "PageVoice Test",
      format: "epub",
    });
    expect(book.chapters.map((chapter) => chapter.title)).toEqual([
      "About the Author",
      "Chapter One. The Lantern",
    ]);
    expect(book.chapters[0].role).toBe("front_matter");
    expect(book.chapters[1].evidence).toBe("navigation");
    expect(book.chapters[1].source).toContain("#one");
    expect(book.chapters[1].sentences).toHaveLength(3);
  });

  it("keeps an unlabelled EPUB section heading as metadata", async () => {
    const book = await parseBookFile(
      await epubFile(3, "Untitled section", false),
      "en",
    );
    expect(book.chapters[1].title).toBe("Untitled section");
    expect(book.chapters[1].evidence).toBe("heading");
    expect(book.chapters[1].sentences.join(" ")).not.toContain(
      "Untitled section.",
    );
  });

  it("extracts an EPUB cover as an in-memory Blob", async () => {
    const book = await parseBookFile(
      await epubFile(3, "The Lantern", true, true),
      "en",
    );
    expect(book.cover).toBeInstanceOf(Blob);
    expect(book.cover.type).toBe("image/png");
  });

  it("rejects unsupported extensions and archive paths that escape the EPUB root", async () => {
    await expect(
      parseBookFile(fileFrom(new Uint8Array([1, 2, 3]), "notes.mobi")),
    ).rejects.toMatchObject({ code: "unsupportedFile" });
    const zip = new JSZip();
    zip.file(
      "META-INF/container.xml",
      container.replace("OPS/package.opf", "../../outside.opf"),
    );
    const protectedEpub = Object.assign(
      new Blob([await zip.generateAsync({ type: "uint8array" })]),
      { name: "bad.epub" },
    );
    await expect(parseBookFile(protectedEpub)).rejects.toMatchObject({
      code: "invalidBook",
    });
  });
});

describe("EPUB markup found in real books", () => {
  const prose = "<p>The cat was in the house and she had the key.</p>";
  const sentence = "The cat was in the house and she had the key.";
  const link = (href, label) => `<li><a href="${href}">${label}</a></li>`;
  async function read(
    body,
    { toc = link("c.xhtml", "One"), lang = "en" } = {},
  ) {
    const zip = new JSZip();
    zip.file("META-INF/container.xml", container);
    zip.file(
      "OPS/package.opf",
      `<package xmlns:dc="http://purl.org/dc/elements/1.1/"><metadata><dc:title>T</dc:title><dc:language>${lang}</dc:language></metadata><manifest><item id="n" href="n.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="c" href="c.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="c"/></spine></package>`,
    );
    if (toc)
      zip.file(
        "OPS/n.xhtml",
        `<html><body><nav><ol>${toc}</ol></nav></body></html>`,
      );
    zip.file(
      "OPS/c.xhtml",
      `\ufeff<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>x</title></head><body>${body}</body></html>`,
    );
    const data = await zip.generateAsync({ type: "uint8array" });
    const book = await parseBookFile(
      Object.assign(new Blob([data]), { name: "a.epub" }),
    );
    return book.chapters.map((c) => [c.title, c.sentences]);
  }

  it.each([
    [
      "named entities",
      "<p>Wait&nbsp;here &mdash; now.</p>",
      ["Wait here — now."],
    ],
    [
      "paragraphs in <div>",
      "<div>One was.</div><div>Two.</div>",
      ["One was.", "Two."],
    ],
    [
      "loose text",
      "<div>Before.<p>Middle.</p>After.</div>",
      ["Before.", "Middle.", "After."],
    ],
    [
      "small headings",
      "<h5>Aside</h5><p>After it.</p>",
      ["Aside", "After it."],
    ],
    [
      "list items without full stops",
      "<ul><li>Apples</li><li>Oranges</li></ul>",
      ["Apples", "Oranges"],
    ],
    ["table rows", "<table><tr><td>Tea</td><td>4</td></tr></table>", ["Tea 4"]],
    ["unclosed tags", "<p>One<br>two.</p>", ["One two."]],
    [
      "a sentence broken across paragraphs",
      "<p>The man at the</p><p>door left.</p>",
      ["The man at the door left."],
    ],
  ])("keeps %s", async (_, body, expected) => {
    expect(await read(prose + body)).toEqual([
      ["One", [sentence, ...expected]],
    ]);
  });

  it("keeps the text of a section that the contents link to by its wrapper", async () => {
    const body = `<section id="ch1"><h1>1</h1>${prose}<p>She left.</p></section>`;
    expect(
      await read(body, { toc: link("c.xhtml#ch1", "Chapter One") }),
    ).toEqual([["Chapter One", [sentence, "She left."]]]);
  });

  it("splits at contents links to paragraphs and to empty anchors", async () => {
    const body = `<p id="a">He was first.</p><h2><a id="b"></a>B</h2>${prose}`;
    const toc = link("c.xhtml#a", "A") + link("c.xhtml#b", "Second");
    expect(await read(body, { toc })).toEqual([
      ["A", ["He was first."]],
      ["Second", [sentence]],
    ]);
  });

  it.each([
    [
      "links to a website",
      link("c.xhtml", "One") + link("https://a.com", "Web"),
    ],
    ["is missing", ""],
  ])("opens a book whose contents list %s", async (_, toc) => {
    expect((await read(prose, { toc }))[0][1]).toEqual([sentence]);
  });

  it.each(["eng", "und", "en-GB"])(
    "accepts the language tag %s",
    async (lang) => {
      expect((await read(prose, { lang }))[0][1]).toEqual([sentence]);
    },
  );
});

describe("native text PDF structure extraction", () => {
  it("starts paragraphs at indents and wider gaps, never inside a sentence", async () => {
    const lines = [
      ["The lamp was lit before", 72, 700],
      ["the evening boat came in.", 72, 686],
      ["Nobody waited for it.", 90, 672],
      ["The harbour was empty, and", 72, 658],
      ["the rain had started.", 90, 644],
      ["Mira closed the door.", 72, 616],
    ].map(([text, x, y]) => textItem(text, x, y));
    const book = await parseBookFile(
      fileFrom(new TextEncoder().encode("%PDF-1.4"), "harbour.pdf"),
      "en",
      () => {},
      { pdfLoader: fakePdfLoader([lines]) },
    );
    expect(book.chapters[0].sentences).toEqual([
      "The lamp was lit before the evening boat came in.",
      "Nobody waited for it.",
      "The harbour was empty, and the rain had started.",
      "Mira closed the door.",
    ]);
    expect(book.chapters[0].paragraphs).toEqual([0, 1, 3]);
  });
  it("detects Spanish in a PDF with no language tag", async () => {
    const loader = fakePdfLoader([
      [
        textItem(
          "La mujer abrió el libro y miró hacia la ventana. Los niños estaban en la casa cuando ella llegó del río. El hombre le dijo que no saliera por la puerta.",
          72,
          650,
        ),
      ],
    ]);
    const book = await parseBookFile(
      fileFrom(new TextEncoder().encode("%PDF-1.4"), "novela.pdf"),
      undefined,
      () => {},
      { pdfLoader: loader },
    );
    expect(book.language).toBe("es");
    expect(book.languageDetection.source).toBe("text");
  });
  const fixture = resolve(
    process.cwd(),
    "src/browser/fixtures/native-text.pdf",
  );

  it("extracts bookmark chapters, sentences and metadata from a native PDF fixture", async () => {
    const bytes = await readFile(fixture);
    const loader = fakePdfLoader(
      [
        [
          textItem("Chapter One: The Lantern", 72, 710, 20),
          textItem(
            "Mira opened the old door. A little light crossed the quiet room.",
            72,
            670,
          ),
          textItem(
            "She found a brass lantern and carried it toward the harbour.",
            72,
            650,
          ),
        ],
        [
          textItem("Chapter Two: The Shore", 72, 710, 20),
          textItem(
            "At dawn, the sea was calm. The lighthouse keeper waved.",
            72,
            670,
          ),
          textItem(
            "Mira smiled, then walked home beneath the clear sky.",
            72,
            650,
          ),
        ],
      ],
      [
        { title: "Chapter One: The Lantern", page: 1 },
        { title: "Chapter Two: The Shore", page: 2 },
      ],
    );
    const book = await parseBookFile(
      fileFrom(bytes, "native-text.pdf"),
      "en",
      () => {},
      { pdfLoader: loader },
    );
    expect(book).toMatchObject({
      title: "A Short Reader",
      author: "PageVoice Test",
      format: "pdf",
    });
    expect(book.chapters.map((chapter) => chapter.title)).toEqual([
      "Chapter One: The Lantern",
      "Chapter Two: The Shore",
    ]);
    expect(book.chapters[0].sentences[0]).toBe("Mira opened the old door.");
    expect(book.chapters[0].sentences.join(" ")).not.toContain("Chapter One:");
    expect(loader.task.destroy).toHaveBeenCalledOnce();
  });

  it("recognizes a PDF with no text layer as scanned instead of inventing text", async () => {
    const loader = fakePdfLoader([[]]);
    const scan = fileFrom(
      new TextEncoder().encode("%PDF-1.4\n%%EOF"),
      "scan.pdf",
    );
    await expect(
      parseBookFile(scan, "es", () => {}, { pdfLoader: loader }),
    ).rejects.toMatchObject({ code: "ocrRequired" });
  });

  const run = (str, x, y, width, height = 10) => ({
    str,
    transform: [height, 0, 0, height, x, y],
    width,
    height,
  });

  it("reads two columns one after the other, below a title across both", async () => {
    const left = [
      "The left side",
      "is read from",
      "top to bottom",
      "before",
      "the other.",
    ];
    const right = [
      "Then the right",
      "side of this",
      "page is read",
      "in the same",
      "way.",
    ];
    const book = await readPage([
      run("A title set across the whole page.", 72, 740, 460),
      ...left.flatMap((text, i) => [
        run(text, 72, 700 - i * 12, 220),
        run(right[i], 312, 700 - i * 12, 220),
      ]),
    ]);
    expect(book.chapters[0].sentences).toEqual([
      "A title set across the whole page.",
      "The left side is read from top to bottom before the other.",
      "Then the right side of this page is read in the same way.",
    ]);
  });

  it("starts sections at numbered headings and names text without one", async () => {
    const book = await readPage([
      run("The paper was short.", 72, 720, 200),
      run("1. Introduction", 72, 700, 90, 12),
      run("It has a point.", 72, 680, 200),
      run("2 And then this line was only text.", 72, 660, 200),
    ]);
    expect(book.chapters.map((c) => c.title)).toEqual([
      "Section 1",
      "1. Introduction",
    ]);
    expect(book.chapters[1].sentences).toHaveLength(2);
  });

  it("does not take the page numbers of a contents list for a column", async () => {
    const book = await readPage(
      Array.from({ length: 6 }, (_, i) => [
        run(`Part ${i + 1} of it`, 72, 700 - i * 12, 220),
        run(`${i + 10}.`, 520, 700 - i * 12, 12),
      ]).flat(),
    );
    expect(book.chapters[0].sentences[0]).toBe("Part 1 of it 10.");
  });

  it("joins a line's pieces by their spacing and keeps raised text in place", async () => {
    const book = await readPage([
      run("The", 72, 700, 20),
      run("W", 96, 700, 11),
      run("orld was open", 107, 700, 80),
      run("1", 187, 704, 4, 6),
      run("then.", 195, 700, 30),
    ]);
    expect(book.chapters[0].sentences).toEqual(["The World was open1 then."]);
  });

  it("takes running titles and page numbers off every page", async () => {
    const page = (word, i) => [
      i % 2
        ? textItem(`The Lantern ${i + 3}`, 200, 770)
        : textItem(`${i + 3} Chapter One`, 72, 770),
      ...["She had the", "and saw the", "with the", "of the"].map((line, n) =>
        textItem(`${line} ${word}${n === 3 ? "." : ""}`, 72, 700 - n * 15),
      ),
      textItem("Free books at example.com", 72, 60),
    ];
    const book = await readPages(
      ["key", "door", "lamp", "cup", "hat", "box"].map(page),
    );
    expect(book.chapters).toHaveLength(1);
    expect(book.chapters[0].sentences[0]).toBe(
      "She had the key and saw the key with the key of the key.",
    );
    expect(book.chapters[0].sentences).toHaveLength(6);
    expect(book.warnings.map((w) => w.text)).toEqual([
      "3 Chapter One",
      "Free books at example.com",
      "The Lantern 4",
    ]);
  });

  it("starts a section at its heading, not at the top of the page", async () => {
    const book = await readPages(
      [
        [
          textItem("She had the key.", 72, 700),
          textItem("Chapter 2", 72, 600),
          textItem("THE DOOR", 72, 580),
          textItem("He was there.", 72, 540),
          textItem("2.1 The hinge", 72, 500),
          textItem("It was old.", 72, 480),
        ],
      ],
      [
        { title: "Chapter 1", page: 1, top: 720 },
        { title: "Chapter 2", page: 1, top: 610 },
        { title: "The hinge", page: 1, top: 510 },
      ],
    );
    expect(book.chapters.map((c) => [c.title, c.sentences])).toEqual([
      ["Chapter 1", ["She had the key."]],
      ["Chapter 2. THE DOOR", ["He was there."]],
      ["The hinge", ["It was old."]],
    ]);
  });

  it("joins a large initial and the words broken between lines", async () => {
    const book = await readPages([
      [
        textItem("I", 72, 670, 40),
        textItem("n the villages she had", 95, 690),
        textItem("a well-known key and the vil-", 95, 675),
        textItem("lages had a well-", 72, 660),
        textItem("known door.", 72, 645),
        textItem("It was known to work well.", 72, 630),
      ],
    ]);
    expect(book.chapters[0].sentences).toEqual([
      "In the villages she had a well-known key and the villages had a well-known door.",
      "It was known to work well.",
    ]);
  });

  it("reads footnotes after the text and takes the title from the first page", async () => {
    const book = await readPages(
      [
        [
          textItem("The Lantern", 72, 700, 24),
          textItem("She had the key and", 72, 660),
          textItem("she was in the", 72, 645),
          textItem("1 It was made of brass.", 72, 60, 8),
        ],
        [textItem("house with it.", 72, 700), textItem("He was not.", 72, 685)],
      ],
      [],
      { Title: "Microsoft Word - draft2.docx" },
    );
    expect(book.title).toBe("The Lantern");
    expect(book.chapters[0].sentences).toEqual([
      "She had the key and she was in the house with it.",
      "He was not.",
      "1 It was made of brass.",
    ]);
  });

  it("lists sideways margin text for review instead of reading it", async () => {
    const book = await readPage([
      run("The first line was", 72, 700, 220),
      {
        ...run("arXiv stamp", 20, 694, 90),
        transform: [0, 20, -20, 0, 20, 694],
      },
      run("cut in two.", 72, 688, 220),
    ]);
    expect(book.chapters[0].sentences).toEqual([
      "The first line was cut in two.",
    ]);
    expect(book.warnings).toEqual([{ page: 1, text: "arXiv stamp" }]);
  });
});
