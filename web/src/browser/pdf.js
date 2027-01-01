import { detectLanguage } from "./languages";
import {
  lineGroups,
  splitSideways,
  startsParagraph,
  trimMargins,
  withoutNumbers,
} from "./lines";
import {
  MAX_TEXT_CHARS,
  ReaderError,
  clean,
  setOpenings,
  splitParagraphs,
  wordForms,
} from "./prose";
import { isChapterLine, isNumber, joined, letters, titleAfter } from "./titles";

const MAX_PDF_PAGES = 2_500;
// Names that come from a file or a program rather than from the book.
const NO_TITLE =
  /^(?:microsoft word|untitled|document\d*$|title$|[\w.-]*[\d_.-][\w.-]*$)|\.(?:docx?|pdf|tex|indd|qxd|rtf|txt|dvi)$/iu;
// A section list with more entries than this is read at a higher level.
const SECTION_CHARS = 4_000;

const middle = (values) => {
  const sorted = values.filter((v) => v > 0).sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] || 0;
};
const withoutNumber = (text) => letters(text.replace(/^\d[\d.]*\s+/u, ""));
/** Whether a line is the beginning of a title, or all of it. */
const begins = (title, line) =>
  letters(line).length > 0 &&
  (letters(title).startsWith(letters(line)) ||
    (withoutNumber(line).length > 0 &&
      withoutNumber(title).startsWith(withoutNumber(line))));

function headingCandidate(lines, i, medianHeight) {
  const line = lines[i],
    { text } = line;
  if (!text || text.length > 100 || /[.!?]$/u.test(text)) return false;
  const isChapter = (l) =>
    l && isChapterLine(l.text) && !/(?:\s|\.{2,})\d+$/u.test(l.text);
  // A run of them is a list of chapters.
  if (isChapter(line) && !isChapter(lines[i - 1]) && !isChapter(lines[i + 1]))
    return true;
  // "3.1. Residual learning": numbered headings are often barely larger.
  if (
    /^\d{1,2}(?:\.\d{1,2})*\.?\s+\p{Lu}/u.test(text) &&
    line.height >= medianHeight * 1.15
  )
    return medianHeight > 0;
  return (
    medianHeight > 0 &&
    line.height >= medianHeight * 1.45 &&
    /\p{L}/u.test(text) &&
    line.y > 40
  );
}

/** The title that starts at a line, with the index of the line after it. */
function titleAt(lines, start, title, medianHeight) {
  let rest = letters(title),
    number = "",
    end = start;
  for (; end < lines.length && end < start + 6; end++) {
    const { text } = lines[end],
      whole = letters(text),
      bare = withoutNumber(text);
    if (whole && rest.startsWith(whole)) rest = rest.slice(whole.length);
    else if (bare && rest.startsWith(bare)) rest = rest.slice(bare.length);
    // The number of a chapter whose name alone is in the contents list.
    else if (
      !number &&
      rest === letters(title) &&
      isNumber(text) &&
      begins(title, lines[end + 1]?.text || "")
    )
      number = text;
    else break;
  }
  // Or the name of one that is there by its number.
  const name = [];
  if (isNumber(title) && end > start)
    for (; end < lines.length && name.length < 3; end++) {
      const { text, height } = lines[end];
      if (
        !/\p{L}{2}/u.test(text) ||
        (height < medianHeight * 1.12 && text !== text.toUpperCase()) ||
        text.length > 90
      )
        break;
      name.push(text);
    }
  return {
    title: name.length
      ? joined(title, name.join(" "))
      : number
        ? joined(number, title)
        : title,
    end: rest && !name.length && end === start ? start : end,
  };
}

/** The entries of the PDF's own contents list, with the page and the height each
 * one points at. */
async function outlineOf(pdf) {
  const entries = [];
  const visit = async (items, depth) => {
    for (const item of items || []) {
      try {
        const destination =
          typeof item.dest === "string"
            ? await pdf.getDestination(item.dest)
            : item.dest;
        const title = clean(item.title);
        if (
          title &&
          !/^(?:front|main|back) ?matter$/iu.test(title) &&
          Array.isArray(destination) &&
          destination[0] != null
        ) {
          const [reference, mode, ...at] = destination,
            top = { XYZ: at[1], FitH: at[0], FitBH: at[0], FitR: at[3] };
          entries.push({
            title,
            depth,
            page: (await pdf.getPageIndex(reference)) + 1,
            top: top[mode?.name] ?? null,
          });
        }
      } catch {
        // One broken entry does not spoil the rest.
      }
      await visit(item.items, depth + 1);
    }
  };
  try {
    await visit(await pdf.getOutline(), 0);
  } catch {
    // A broken optional outline must not prevent extracting the text layer.
  }
  return entries;
}

/** Where sections begin, as { page, line, end, title, depth }: `line` to `end` are
 * the lines of the title. */
function headingsOf(pages, outline, medianHeight) {
  const marks = [];
  for (const { title, depth, page, top } of outline) {
    const lines = pages[page - 1]?.lines;
    if (!lines) continue;
    const near = (i) => (top === null ? i : Math.abs(lines[i].y - top)),
      found = [...lines.keys()]
        .filter(
          (i) =>
            begins(title, lines[i].text) ||
            (isNumber(lines[i].text) &&
              begins(title, lines[i + 1]?.text || "")),
        )
        .sort((a, b) => near(a) - near(b))[0],
      below = lines.findIndex((line) => line.y <= top);
    const line = found ?? (top === null ? 0 : below < 0 ? lines.length : below);
    marks.push({
      page,
      line,
      depth,
      ...titleAt(lines, line, title, medianHeight),
    });
  }
  if (!marks.length)
    for (const { page, lines } of pages)
      for (let i = 0; i < lines.length; i++) {
        if (!headingCandidate(lines, i, medianHeight)) continue;
        // A title on two lines.
        let end = i + 1;
        while (
          end < lines.length &&
          headingCandidate(lines, end, medianHeight) &&
          Math.abs(lines[end].height - lines[i].height) < 0.5 &&
          !isNumber(lines[i].text) &&
          !/^\d/u.test(lines[end].text) &&
          lines[end - 1].y - lines[end].y < lines[i].height * 2
        )
          end++;
        const title = lines
          .slice(i, end)
          .map((line) => line.text)
          .join(" ");
        marks.push({ page, line: i, end, title, depth: 0 });
        i = end - 1;
      }
  return marks.sort((a, b) => a.page - b.page || a.line - b.line);
}

/** How deep the contents list is followed: chapters, and their sections when
 * those are long enough to be read one by one. */
function sectionDepth(marks, chars) {
  let depth = 0;
  for (let next = 0; next < 4; next++) {
    const count = marks.filter((mark) => mark.depth <= next).length;
    if (count > 2 && chars / count < SECTION_CHARS) break;
    depth = next;
  }
  return depth;
}

/** Notes at the foot of a page, in small type below the text. */
function takeNotes(lines, medianHeight) {
  let first = lines.length;
  while (first > 1 && lines[first - 1].height < medianHeight * 0.9) first--;
  const start = lines.findIndex(
    (line, i) =>
      i >= first && /^(?:\d{1,3}|[*†‡§]+)\s?[\p{L}“"‘(]/u.test(line.text),
  );
  return start > 0 ? lines.splice(start) : [];
}

/** Lines as one paragraph. A hyphen at the end of a line goes, unless the book
 * also writes the word with it. */
function joinLines(lines, forms) {
  const known = (word) => forms.has(word.toLowerCase());
  return clean(
    lines.reduce((text, line) => {
      const [, left] = text.match(/(\p{L}+)-$/u) || [],
        [right] = line.match(/^\p{Ll}+/u) || [];
      if (!left || !right) return `${text} ${line}`;
      return !known(left + right) && known(left) && known(right)
        ? text + line
        : text.slice(0, -1) + line;
    }, ""),
  );
}

/** The largest text on the first page, which is usually the title. */
function printedTitle({ lines }, medianHeight) {
  const largest = Math.max(...lines.map((line) => line.height)),
    first = lines.findIndex((line) => line.height > largest * 0.95);
  let end = first + 1;
  while (lines[end]?.height > largest * 0.95) end++;
  const title = lines
    .slice(first, end)
    .map((line) => line.text)
    .join(" ");
  return largest > medianHeight * 1.25 &&
    title.length < 150 &&
    /\p{L}{2}/u.test(title)
    ? title
    : "";
}

/** The first page as a picture, when it has one on it. */
async function coverOf(pdf, pdfjs) {
  if (typeof OffscreenCanvas === "undefined" || !pdfjs.OPS) return null;
  try {
    const page = await pdf.getPage(1),
      { fnArray } = await page.getOperatorList();
    if (!fnArray.some((fn) => pictureOperators(pdfjs).includes(fn)))
      return null;
    const { width } = page.getViewport({ scale: 1 }),
      viewport = page.getViewport({ scale: 600 / width }),
      canvas = new OffscreenCanvas(600, Math.ceil(viewport.height));
    await page.render({ canvasContext: canvas.getContext("2d"), viewport })
      .promise;
    return await canvas.convertToBlob({ type: "image/jpeg", quality: 0.86 });
  } catch (error) {
    console.warn("PDF cover not drawn:", error.message);
    return null;
  }
}

const pictureOperators = ({ OPS }) => [
  OPS.paintImageXObject,
  OPS.paintInlineImageXObject,
  OPS.paintImageMaskXObject,
];

export async function pdfWorkerLibrary() {
  const [pdfjs, worker] = await Promise.all([
    import("pdfjs-dist/legacy/build/pdf.mjs"),
    import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url"),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  // pdf.js normally expects a Window as its host. Supplying an explicit nested
  // worker port avoids its Window-only URL check and the fake-worker fallback
  // (whose protocol messages would otherwise reach our parsing worker's parent).
  const port = new Worker(new URL(worker.default, self.location.origin), {
    type: "module",
  });
  return {
    ...pdfjs,
    localWorker: new pdfjs.PDFWorker({ port }),
    localPort: port,
  };
}

export async function parsePdf(
  file,
  language,
  progress,
  loader = pdfWorkerLibrary,
  options = {},
) {
  let pdfjs;
  try {
    pdfjs = await loader();
  } catch (error) {
    console.warn("PDF module load failed:", error.message);
    throw new ReaderError("pdfUnavailable");
  }
  const task = pdfjs.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    isEvalSupported: false,
    useWorkerFetch: false,
    // A worker has no page to load fonts into: letters are drawn as shapes.
    disableFontFace: true,
    // Fonts that the PDF leaves out, and decoders for scanned pictures.
    standardFontDataUrl: "/runtime/pdf/",
    wasmUrl: "/runtime/pdf/",
    BinaryDataFactory: class {
      async fetch({ filename }) {
        const response = await fetch(
          `/runtime/pdf/${filename}?v=${pdfjs.version}`,
        );
        if (!response.ok) throw new Error(`${filename}: ${response.status}`);
        return new Uint8Array(await response.arrayBuffer());
      }
    },
    CanvasFactory:
      typeof OffscreenCanvas !== "undefined"
        ? class {
            create(width, height) {
              const canvas = new OffscreenCanvas(width, height);
              return { canvas, context: canvas.getContext("2d") };
            }
            getNoAlphaContext(canvas) {
              return canvas.getContext("2d", { alpha: false });
            }
            reset(target, width, height) {
              target.canvas.width = width;
              target.canvas.height = height;
            }
            destroy(target) {
              target.canvas.width = 0;
              target.canvas.height = 0;
              target.canvas = null;
              target.context = null;
            }
          }
        : undefined,
    worker: pdfjs.localWorker,
  });
  let pdf;
  try {
    pdf = await task.promise;
  } catch (error) {
    await task.destroy().catch(() => {});
    pdfjs.localWorker?.destroy();
    pdfjs.localPort?.terminate();
    if (error?.name === "PasswordException")
      throw new ReaderError("encryptedBook");
    throw new ReaderError("invalidBook");
  }
  let closed = false;
  let ocr;
  const release = async () => {
    if (closed) return;
    closed = true;
    await ocr?.dispose();
    try {
      await task.destroy();
    } catch {
      // The PDF is already released or its worker has stopped.
    } finally {
      pdfjs.localWorker?.destroy();
      pdfjs.localPort?.terminate();
    }
  };
  try {
    if (pdf.numPages > MAX_PDF_PAGES) {
      await release();
      throw new ReaderError("pdfPageLimit");
    }
    const pageData = [];
    let charCount = 0;
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      const { upright, sideways } = splitSideways(content.items);
      let lines = lineGroups(upright);
      let scanned = !lines.some((l) => /\p{L}/u.test(l.text));
      if (scanned && page.getOperatorList && pdfjs.OPS) {
        const operations = await page.getOperatorList();
        scanned = operations.fnArray.some((fn) =>
          pictureOperators(pdfjs).includes(fn),
        );
      }
      if (scanned) {
        if (!options.ocr) throw new ReaderError("ocrRequired");
        ocr ||= await (
          options.ocrFactory || (await import("../offline/ocr")).createOCR
        )((value) =>
          progress({ ...value, current: pageNumber, total: pdf.numPages }),
        );
        lines = await ocr.read(page);
      }
      charCount += lines.reduce((sum, line) => sum + line.text.length, 0);
      if (charCount > MAX_TEXT_CHARS) {
        await release();
        throw new ReaderError("pdfTextLimit");
      }
      pageData.push({
        page: pageNumber,
        lines,
        warnings: [
          ...(scanned ? ["ocr_inferred_text"] : []),
          ...sideways.map((item) => clean(item.str)),
        ],
      });
      progress({ stage: "reading", current: pageNumber, total: pdf.numPages });
    }
    if (charCount === 0) {
      await release();
      throw new ReaderError("scannedPdf");
    }

    let info = {};
    try {
      info = (await pdf.getMetadata())?.info || {};
    } catch {
      // Optional metadata never prevents reading the text layer.
    }
    const languageDetection = detectLanguage(
      pageData.map((page) => page.lines.map((line) => line.text).join(" ")),
      info.Language || info.Lang || "",
      language,
    );
    language = languageDetection.language;

    const medianHeight = middle(
        pageData.flatMap((page) => page.lines.map((line) => line.height)),
      ),
      leading = middle(
        pageData.flatMap(({ lines }) =>
          lines.slice(1).map((line, i) => lines[i].y - line.y),
        ),
      );
    trimMargins(pageData, leading);
    // A printed contents list: the app has its own.
    for (const page of pageData)
      page.lines = page.lines.filter(({ text }) => {
        const entry = /(?:\.\s?){5,}[\divxlc]+$/iu.test(text);
        if (entry) page.warnings.push(text);
        return !entry;
      });
    const named = clean(info.Title).replace(
        /^the project gutenberg e-?book (?:#\d+: |of )/iu,
        "",
      ),
      title =
        (!NO_TITLE.test(named) && named) ||
        printedTitle(pageData[0], medianHeight) ||
        named ||
        file.name.replace(/\.pdf$/iu, "").replace(/[_\s]+/gu, " ");

    const outline = await outlineOf(pdf),
      marks = headingsOf(pageData, outline, medianHeight),
      depth = sectionDepth(marks, charCount),
      // Without the words that a line's end breaks in two.
      forms = wordForms(
        pageData.map((page) =>
          page.lines
            .map((line) => line.text)
            .join("\n")
            .replace(/\p{L}+-\n\p{L}+/gu, " "),
        ),
      ),
      chapters = [];
    // Lines of the section being read, one list for each paragraph.
    let current = { title: "", source: "page:1", prose: [], notes: [] };
    const close = () => {
      if (current.prose.length) chapters.push(current);
    };
    for (const page of pageData) {
      const notes = takeNotes(page.lines, medianHeight);
      let last,
        apart = false;
      const begin = (mark) => {
        if (mark.depth > depth) {
          // The heading of a smaller section is a paragraph of its own.
          current.prose.push([mark.title]);
          apart = true;
          return;
        }
        const above = current.prose.length ? null : current;
        close();
        current = {
          ...titleAfter(
            above,
            { title: mark.title, listed: outline.length > 0 },
            title,
          ),
          source: `page:${page.page}`,
          prose: [],
          notes: [],
        };
      };
      const starts = marks.filter((mark) => mark.page === page.page);
      for (let i = 0; i <= page.lines.length; i++) {
        let next = i;
        for (const mark of starts)
          if (mark.line === i) {
            begin(mark);
            next = Math.max(next, mark.end);
          }
        if (next > i) {
          i = next - 1;
          last = undefined;
          continue;
        }
        const line = page.lines[i];
        if (!line) break;
        if (
          !current.prose.length ||
          apart ||
          startsParagraph(line, last, leading, medianHeight)
        )
          current.prose.push([]);
        apart = false;
        current.prose.at(-1).push(line.text);
        last = line;
      }
      for (const line of notes) {
        if (!current.notes.length || /^(?:\d|[*†‡§])/u.test(line.text))
          current.notes.push([]);
        current.notes.at(-1).push(line.text);
      }
    }
    close();
    if (!chapters.length) throw new ReaderError("noReadableText");
    for (const chapter of chapters)
      // Notes are read after the text, not in the middle of a sentence.
      chapter.blocks = [...chapter.prose, ...chapter.notes]
        .map((lines) => joinLines(lines, forms))
        .filter(Boolean);
    setOpenings(chapters);
    // A running title is listed once, with the first page that has it.
    const removed = new Map();
    for (const { page, warnings } of pageData)
      for (const text of warnings) {
        const key = withoutNumbers(text);
        if (!removed.has(key)) removed.set(key, { page, text });
      }
    const book = {
      title,
      author: clean(info.Author),
      language,
      languageDetection,
      format: "pdf",
      pageCount: pdf.numPages,
      chapters: chapters.map(({ title, part, source, listed, blocks }) => ({
        title,
        ...(part && { part }),
        source,
        evidence: !title ? "page-fallback" : listed ? "outline" : "heading",
        role: "",
        ...splitParagraphs(blocks, language),
      })),
      cover: await coverOf(pdf, pdfjs),
      warnings: [...removed.values()],
      sourceSize: file.size,
    };
    await release();
    return book;
  } catch (error) {
    await release();
    throw error;
  }
}
