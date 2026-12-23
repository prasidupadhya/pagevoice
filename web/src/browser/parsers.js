import JSZip from "jszip";
import { DOMParser } from "@xmldom/xmldom";
import { splitSentences } from "./sentences";
import { detectLanguage } from "./languages";

const MAX_FILE_BYTES = 100 * 1024 * 1024;
const MAX_ENTRIES = 50_000;
const MAX_EXPANDED_BYTES = 200 * 1024 * 1024;
const MAX_ENTRY_BYTES = 50 * 1024 * 1024;
const MAX_PDF_PAGES = 2_500;
const MAX_TEXT_CHARS = 30_000_000;
// Elements that start and end a run of prose. Text directly inside any of them
// counts: many books use <div> or bare text instead of <p>.
const BLOCKS = new Set(
  (
    "address article aside blockquote body caption center dd details div dl dt " +
    "fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hr li " +
    "main ol p pre section summary table tbody tfoot thead tr ul"
  ).split(" "),
);
const HEADING = /^h[1-4]$/u;
const OMIT = new Set(
  "audio head nav noscript script style svg template video".split(" "),
);

export class ReaderError extends Error {
  constructor(code, message = "") {
    super(message || code);
    this.name = "ReaderError";
    this.code = code;
  }
}

function clean(value) {
  return String(value || "")
    .normalize("NFC")
    .replace(/\u00ad/g, "")
    .replace(/\s+/gu, " ")
    .trim();
}

function localName(node) {
  return String(node.localName || node.nodeName || "")
    .split(":")
    .pop()
    .toLowerCase();
}

function nodes(root, name) {
  const all = root.getElementsByTagName("*");
  return Array.from(all).filter((node) => localName(node) === name);
}

function firstNode(root, name) {
  return nodes(root, name)[0] || null;
}

function parseMarkup(source, type, tolerated) {
  try {
    const doc = new DOMParser({
      onError(level, message) {
        if (!tolerated.includes(level)) throw new Error(message);
      },
    }).parseFromString(source.replace(/^\ufeff/u, ""), type);
    if (
      !doc.documentElement ||
      localName(doc.documentElement) === "parsererror" ||
      nodes(doc, "parsererror").length
    )
      throw new Error("Malformed XML");
    return doc;
  } catch {
    throw new ReaderError("invalidBook");
  }
}

const xml = (source) => parseMarkup(source, "application/xml", ["warning"]);

/** A content document. The XHTML type knows named entities such as &nbsp;. Books
 * with unclosed tags are read as HTML instead of being refused. */
function xhtml(source) {
  try {
    return parseMarkup(source, "application/xhtml+xml", ["warning"]);
  } catch {
    return parseMarkup(source, "text/html", ["warning", "error"]);
  }
}

function normalizeEntryPath(base, href) {
  let decoded;
  try {
    decoded = decodeURIComponent(href);
  } catch {
    throw new ReaderError("invalidBook");
  }
  if (
    /^[a-z][a-z0-9+.-]*:/iu.test(decoded) ||
    decoded.startsWith("/") ||
    decoded.includes("\\")
  )
    throw new ReaderError("invalidBook");
  const stack = base ? base.split("/").filter(Boolean) : [];
  for (const part of decoded.split("/").filter(Boolean)) {
    if (part === ".") continue;
    if (part === "..") {
      if (!stack.length) throw new ReaderError("invalidBook");
      stack.pop();
    } else {
      stack.push(part);
    }
  }
  return stack.join("/");
}

function resolveHref(base, href) {
  const [pathname, fragment = ""] = href.split("#", 2);
  const [resource] = pathname.split("?", 1);
  let decodedFragment;
  try {
    decodedFragment = fragment ? decodeURIComponent(fragment) : "";
  } catch {
    throw new ReaderError("invalidBook");
  }
  return {
    path: normalizeEntryPath(base, resource),
    fragment: decodedFragment,
  };
}

function childElements(node, name) {
  return Array.from(node?.childNodes || []).filter(
    (child) => child.nodeType === 1 && (!name || localName(child) === name),
  );
}

function textOf(node) {
  if (!node) return "";
  if (node.nodeType === 3 || node.nodeType === 4) return node.nodeValue || "";
  if (node.nodeType !== 1 && node.nodeType !== 9) return "";
  if (OMIT.has(localName(node))) return "";
  if (node.nodeType === 1 && localName(node) === "br") return " ";
  return Array.from(node.childNodes || [])
    .map(textOf)
    .join("");
}

/** The document's prose in reading order, one entry per block. `ids` are the
 * link targets passed since the previous entry, so a contents link to a wrapper
 * or an empty anchor labels the text that follows it. */
function collectBlocks(body) {
  const found = [];
  let text = "",
    ids = [],
    heading = null;
  const flush = (node) => {
    const value = clean(text);
    text = "";
    if (!value) return;
    found.push({ node, name: localName(node), text: value, ids });
    ids = [];
  };
  const visit = (node, container) => {
    if (node.nodeType === 3 || node.nodeType === 4) text += node.nodeValue;
    if (node.nodeType !== 1) return;
    const name = localName(node);
    if (OMIT.has(name)) return;
    // A heading is one entry, whatever it contains.
    const block = BLOCKS.has(name) && !heading;
    if (block) flush(container);
    else if (BLOCKS.has(name) || ["br", "td", "th"].includes(name)) text += " ";
    const id = node.getAttribute("id");
    if (id) ids.push(id);
    if (block && HEADING.test(name)) heading = node;
    for (const child of Array.from(node.childNodes))
      visit(child, block ? node : container);
    if (block) flush(node);
    if (heading === node) heading = null;
  };
  visit(body, body);
  flush(body);
  return found;
}

/** Sentences with the index of each paragraph's first one. */
function splitParagraphs(texts, language) {
  const sentences = [],
    paragraphs = [];
  for (const text of texts) {
    const split = splitSentences(text, language);
    if (!split.length) continue;
    paragraphs.push(sentences.length);
    sentences.push(...split);
  }
  return { sentences, paragraphs };
}

/** Sentences never run across paragraphs, except where a paragraph was broken in
 * the middle of a sentence, as in books converted from PDF. */
function joinBroken(paragraphs) {
  const whole = [];
  for (const text of paragraphs)
    if (
      whole.length &&
      /[\p{L}\p{N},;-]$/u.test(whole.at(-1)) &&
      /^\p{Ll}/u.test(text)
    )
      whole[whole.length - 1] += ` ${text}`;
    else whole.push(text);
  return whole;
}

function semanticRole(node) {
  for (
    let current = node;
    current?.nodeType === 1;
    current = current.parentNode
  ) {
    const values = [
      current.getAttribute("epub:type"),
      current.getAttribute("role"),
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    if (
      /frontmatter|preface|foreword|dedication|titlepage|copyright-page|doc-preface|doc-foreword/u.test(
        values,
      )
    )
      return "front_matter";
    if (
      /backmatter|endnotes|bibliography|appendix|doc-endnotes|doc-bibliography/u.test(
        values,
      )
    )
      return "back_matter";
    if (/bodymatter|chapter|doc-chapter/u.test(values)) return "chapter";
  }
  return "";
}

function entrySizes(zip) {
  const entries = Object.values(zip.files).filter((entry) => !entry.dir);
  if (entries.length > MAX_ENTRIES) throw new ReaderError("zipLimit");
  let total = 0;
  for (const entry of entries) {
    const size = Number(entry._data?.uncompressedSize || 0);
    if (size > MAX_ENTRY_BYTES) throw new ReaderError("zipLimit");
    total += size;
    if (total > MAX_EXPANDED_BYTES) throw new ReaderError("zipLimit");
  }
  return entries;
}

async function entryText(zip, path) {
  const entry = zip.file(path);
  if (!entry) throw new ReaderError("invalidBook");
  return entry.async("string");
}

/** Contents labels by "path#fragment". Navigation only names sections, so broken
 * files and links in it are skipped rather than failing the book. */
async function navForEpub(zip, manifest, packagePath) {
  const navigation = new Map();
  const packageDir = packagePath.split("/").slice(0, -1).join("/");
  for (const item of Object.values(manifest)) {
    const isNav = item.properties.split(/\s+/u).includes("nav");
    if (!isNav && item.mediaType !== "application/x-dtbncx+xml") continue;
    let links;
    let base;
    try {
      const path = normalizeEntryPath(packageDir, item.href);
      base = path.split("/").slice(0, -1).join("/");
      const doc = xhtml(await entryText(zip, path));
      if (isNav) {
        const navs = nodes(doc, "nav");
        const toc =
          navs.find((node) =>
            /(?:^|\s)(?:toc|doc-toc)(?:\s|$)/iu.test(
              `${node.getAttribute("epub:type")} ${node.getAttribute("role")}`,
            ),
          ) || navs[0];
        links = nodes(toc || doc, "a").map((link) => [
          link.getAttribute("href"),
          link,
        ]);
      } else
        links = nodes(doc, "navpoint").map((point) => [
          firstNode(point, "content")?.getAttribute("src"),
          firstNode(point, "text"),
        ]);
    } catch {
      continue;
    }
    for (const [href, label] of links) {
      if (!href || !label) continue;
      try {
        const { path, fragment } = resolveHref(base, href);
        const key = `${path}#${fragment}`;
        // An EPUB 3 contents list replaces the older NCX one.
        if (isNav || !navigation.has(key))
          navigation.set(key, clean(textOf(label)));
      } catch {
        // For example a link to a website.
      }
    }
  }
  return navigation;
}

function assetMime(path, declared) {
  if (declared && /^[\w.+-]+\/[\w.+-]+$/u.test(declared)) return declared;
  const extension = path.split(".").pop()?.toLowerCase();
  return (
    {
      jpg: "image/jpeg",
      jpeg: "image/jpeg",
      png: "image/png",
      gif: "image/gif",
      svg: "image/svg+xml",
      webp: "image/webp",
    }[extension] || "application/octet-stream"
  );
}

async function parseEpub(file, language, progress) {
  let zip;
  try {
    zip = await JSZip.loadAsync(file, {
      checkCRC32: false,
      createFolders: false,
    });
  } catch {
    throw new ReaderError("encryptedOrInvalid");
  }
  const entries = entrySizes(zip);
  const encryption = zip.file("META-INF/encryption.xml");
  if (encryption) {
    const source = await encryption.async("string");
    if (/<(?:\w+:)?EncryptedData\b/iu.test(source))
      throw new ReaderError("encryptedBook");
  }
  const container = xml(await entryText(zip, "META-INF/container.xml"));
  const rootfile = firstNode(container, "rootfile");
  const packagePath = rootfile?.getAttribute("full-path");
  if (!packagePath) throw new ReaderError("invalidBook");
  const safePackagePath = normalizeEntryPath("", packagePath);
  const packageDoc = xml(await entryText(zip, safePackagePath));
  const metadata = firstNode(packageDoc, "metadata");
  const metadataValue = (name, fallback) => {
    const node = nodes(metadata || packageDoc, name)[0];
    return clean(textOf(node)) || fallback;
  };
  const manifest = {};
  for (const item of nodes(packageDoc, "item")) {
    const id = item.getAttribute("id");
    if (!id) continue;
    manifest[id] = {
      href: item.getAttribute("href"),
      mediaType: item.getAttribute("media-type"),
      properties: item.getAttribute("properties") || "",
    };
  }
  const packageDir = safePackagePath.split("/").slice(0, -1).join("/");
  const navigation = await navForEpub(zip, manifest, safePackagePath);
  const spine = firstNode(packageDoc, "spine");
  const spineItems = childElements(spine, "itemref");
  if (!spineItems.length) throw new ReaderError("invalidBook");
  const chapters = [];
  let index = 0;
  let extractedChars = 0;
  for (const itemref of spineItems) {
    if (itemref.getAttribute("linear") === "no") continue;
    const manifestItem = manifest[itemref.getAttribute("idref")];
    if (!manifestItem || manifestItem.properties.split(/\s+/u).includes("nav"))
      continue;
    if (
      !/^(?:application\/xhtml\+xml|text\/html)$/iu.test(manifestItem.mediaType)
    )
      continue;
    const resource = normalizeEntryPath(packageDir, manifestItem.href);
    const doc = xhtml(await entryText(zip, resource));
    const body = firstNode(doc, "body") || doc.documentElement;
    const bodyNav = navigation.get(`${resource}#`);
    const bodyTitle = bodyNav || clean(textOf(firstNode(doc, "title"))) || "";
    const role = semanticRole(body);
    let current = {
      title: bodyTitle,
      source: resource,
      evidence: bodyNav ? "navigation" : "spine",
      role,
      sentences: [],
    };
    for (const block of collectBlocks(body)) {
      extractedChars += block.text.length;
      if (extractedChars > MAX_TEXT_CHARS)
        throw new ReaderError("epubTextLimit");
      const target = block.ids.find((id) =>
        navigation.has(`${resource}#${id}`),
      );
      const label = target ? navigation.get(`${resource}#${target}`) : "";
      const anchor = target || block.ids[0];
      const heading = HEADING.test(block.name);
      const blockRole = semanticRole(block.node) || role;
      const started = current.sentences.length > 0;
      if (!started && blockRole) current.role = blockRole;
      if (label || heading || (started && blockRole !== current.role)) {
        if (started) chapters.push(current);
        // Headings right under a contents entry keep that entry's title.
        const named = !started && !label && current.evidence === "navigation";
        current = {
          title: named ? current.title : label || (heading ? block.text : ""),
          source: resource + (anchor ? `#${anchor}` : ""),
          evidence:
            label || named ? "navigation" : heading ? "heading" : "spine",
          role: blockRole,
          sentences: [],
        };
      }
      // Titles are kept as metadata instead of being read as prose.
      if (!heading && block.text !== label) current.sentences.push(block.text);
    }
    if (current.sentences.length) chapters.push(current);
    index++;
    progress({ stage: "reading", current: index, total: spineItems.length });
  }
  if (!chapters.length) throw new ReaderError("noReadableText");

  const languageDetection = detectLanguage(
    chapters.map((chapter) => chapter.sentences.join(" ")),
    metadataValue("language", ""),
    language,
  );
  for (const chapter of chapters)
    Object.assign(
      chapter,
      splitParagraphs(
        joinBroken(chapter.sentences),
        languageDetection.language,
      ),
    );

  let cover = null;
  const coverMeta = nodes(metadata || packageDoc, "meta").find(
    (node) => node.getAttribute("name")?.toLowerCase() === "cover",
  );
  let coverId = coverMeta?.getAttribute("content") || "";
  let coverItem = Object.values(manifest).find((item) =>
    item.properties.split(/\s+/u).includes("cover-image"),
  );
  if (coverId && manifest[coverId]) coverItem = manifest[coverId];
  if (coverItem?.href) {
    const coverPath = normalizeEntryPath(packageDir, coverItem.href);
    const item = zip.file(coverPath);
    if (item && item._data?.uncompressedSize <= MAX_ENTRY_BYTES) {
      const bytes = await item.async("uint8array");
      cover = new Blob([bytes], {
        type: assetMime(coverPath, coverItem.mediaType),
      });
    }
  }
  return {
    title: metadataValue("title", file.name.replace(/\.epub$/iu, "")),
    author: metadataValue("creator", ""),
    language: languageDetection.language,
    languageDetection,
    format: "epub",
    chapters,
    cover,
    warnings: [],
    sourceSize: file.size,
    archiveEntries: entries.length,
  };
}

/** The left edge of a second text column, or null for a single column. Both
 * sides need several wide lines, so page numbers in a contents list and figures
 * in a table do not count as columns. */
function columnEdge(segments) {
  const extent =
      Math.max(...segments.map((s) => s.end)) -
      Math.min(...segments.map((s) => s.x)),
    wide = segments.filter((s) => s.end - s.x >= extent / 4);
  let edge = null,
    most = 4;
  for (const x of new Set(wide.map((s) => Math.floor(s.x)))) {
    const left = wide.filter((s) => s.end <= x).length,
      right = wide.filter((s) => s.x >= x).length,
      fewest = Math.min(left, right);
    if (fewest > most && wide.length - left - right <= fewest) {
      edge = x;
      most = fewest;
    }
  }
  return edge;
}

/** Reads each column from top to bottom. A line across both columns, such as a
 * title, ends the columns above it. */
function readingOrder(segments) {
  const edge = columnEdge(segments);
  if (edge === null) return segments;
  const ordered = [];
  let left = [],
    right = [];
  const flush = () => {
    ordered.push(...readingOrder(left), ...readingOrder(right));
    left = [];
    right = [];
  };
  for (const segment of segments)
    if (segment.end <= edge) left.push(segment);
    else if (segment.x >= edge) right.push(segment);
    else {
      flush();
      ordered.push(segment);
    }
  flush();
  return ordered;
}

/** Separates sideways text, such as a stamp in the margin or a chart's axis
 * label, from a page's horizontal text. A page set entirely sideways is kept. */
function splitSideways(items) {
  const text = items.filter((item) => item.str?.trim()),
    sideways = text.filter(
      ({ transform: m }) => m && Math.abs(m[1]) > Math.abs(m[0]),
    );
  return sideways.length * 2 > text.length
    ? { upright: text, sideways: [] }
    : { upright: text.filter((item) => !sideways.includes(item)), sideways };
}

function lineGroups(items) {
  const rows = [];
  const sorted = items
    .map((item) => ({
      text: item.str,
      y: Number(item.transform?.[5] || 0),
      x: Number(item.transform?.[4] || 0),
      width: Number(item.width || 0),
      height: Math.abs(Number(item.height || item.transform?.[3] || 0)),
    }))
    .sort((a, b) => b.y - a.y || a.x - b.x);
  for (const item of sorted) {
    let row = rows.at(-1);
    // Raised or lowered text, such as a note number, belongs to its line.
    const reach = Math.max(3, 0.5 * Math.max(row?.height || 0, item.height));
    if (!row || Math.abs(row.y - item.y) >= reach) {
      row = { y: item.y, height: 0, parts: [] };
      rows.push(row);
    }
    if (item.height > row.height) {
      row.height = item.height;
      row.y = item.y;
    }
    row.parts.push(item);
  }
  // Pieces of a line are joined by the space between them on the page: a word
  // set in two styles has none, and a column gap starts a new segment.
  const segments = rows.flatMap((row) => {
    const line = [];
    for (const part of row.parts.sort((a, b) => a.x - b.x)) {
      const last = line.at(-1),
        gap = last?.width ? part.x - last.end : null;
      if (!last || gap > row.height)
        line.push({ ...part, row, end: part.x + part.width });
      else {
        last.text +=
          gap === null || gap > part.height * 0.12
            ? ` ${part.text}`
            : part.text;
        last.width = part.width;
        last.end = Math.max(last.end, part.x + part.width);
      }
    }
    return line;
  });
  const lines = [];
  for (const { row, x, text } of readingOrder(segments)) {
    const last = lines.at(-1);
    if (last?.row === row) last.text += ` ${text}`;
    else lines.push({ row, x, text });
  }
  return lines
    .map(({ row, x, text }) => ({
      text: clean(text),
      x,
      y: row.y,
      height: row.height,
    }))
    .filter((line) => line.text);
}

function normalizedMargin(line) {
  return clean(line)
    .toLocaleLowerCase()
    .replace(/\d+/gu, "#")
    .replace(/\s+/gu, " ");
}

/** Whether a line starts a paragraph: after a finished sentence, it is indented
 * or stands further below the line above it than lines usually do. */
function startsParagraph(line, last, leading) {
  if (!last || !/[.!?:…][\p{Pf}\p{Pe}"'\]]*$/u.test(last.text)) return false;
  const gap = last.y - line.y,
    indent = line.x - last.x;
  return (
    (leading > 0 && gap > leading * 1.3) ||
    (gap > 0 && indent > line.height * 0.8 && indent < line.height * 5)
  );
}

function headingCandidate(line, medianHeight) {
  const text = clean(line.text);
  if (!text || text.length > 100 || /[.!?]$/u.test(text)) return false;
  if (
    /^(?:chapter|cap[ií]tulo)\s+(?:\d+|[ivxlcdm]+|one|two|three|uno|dos|tres)\b/iu.test(
      text,
    )
  )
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

async function pdfWorkerLibrary() {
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

function flattenOutline(items, output = []) {
  for (const item of items || []) {
    if (Array.isArray(item)) flattenOutline(item, output);
    else {
      output.push(item);
      if (item.items?.length) flattenOutline(item.items, output);
    }
  }
  return output;
}

async function parsePdf(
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
  const close = async () => {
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
      await close();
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
          [
            pdfjs.OPS.paintImageXObject,
            pdfjs.OPS.paintInlineImageXObject,
            pdfjs.OPS.paintImageMaskXObject,
          ].includes(fn),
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
        await close();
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
      await close();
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

    const topCounts = new Map();
    const bottomCounts = new Map();
    for (const page of pageData) {
      const lines = page.lines;
      if (lines.length > 2) {
        for (const [line, counts] of [
          [lines[0], topCounts],
          [lines.at(-1), bottomCounts],
        ]) {
          if (line.text.length <= 80) {
            const key = normalizedMargin(line.text);
            counts.set(key, (counts.get(key) || 0) + 1);
          }
        }
      }
    }
    const threshold = Math.max(3, Math.ceil(pageData.length * 0.6));
    const repeated = new Set(
      [...topCounts, ...bottomCounts]
        .filter(([, count]) => count >= threshold)
        .map(([line]) => line),
    );
    for (const page of pageData) {
      const lines = page.lines;
      if (lines.length > 2) {
        while (
          lines.length > 2 &&
          repeated.has(normalizedMargin(lines[0].text))
        ) {
          page.warnings.push(lines.shift().text);
        }
        while (
          lines.length > 2 &&
          repeated.has(normalizedMargin(lines.at(-1).text))
        ) {
          page.warnings.push(lines.pop().text);
        }
      }
      if (
        lines.length &&
        /^(?:page\s+)?(?:\d+|[ivxlcdm]+)$/iu.test(lines[0].text)
      ) {
        page.warnings.push(lines.shift().text);
      }
      if (
        lines.length &&
        /^(?:page\s+)?(?:\d+|[ivxlcdm]+)$/iu.test(lines.at(-1).text)
      ) {
        page.warnings.push(lines.pop().text);
      }
    }

    const outlineStarts = new Map();
    try {
      const outline = await pdf.getOutline();
      for (const item of flattenOutline(outline)) {
        let destination = item.dest;
        if (typeof destination === "string")
          destination = await pdf.getDestination(destination);
        if (!Array.isArray(destination) || !destination[0]) continue;
        const page = (await pdf.getPageIndex(destination[0])) + 1;
        if (page >= 1 && page <= pdf.numPages && !outlineStarts.has(page))
          outlineStarts.set(page, clean(item.title));
      }
    } catch {
      // A broken optional outline must not prevent extracting the text layer.
    }

    const outlinePages = [...outlineStarts.keys()].sort((a, b) => a - b);
    const heights = pageData
      .flatMap((page) => page.lines.map((line) => line.height))
      .filter(Boolean)
      .sort((a, b) => a - b);
    const medianHeight = heights.length
      ? heights[Math.floor(heights.length / 2)]
      : 0;
    const gaps = pageData
      .flatMap(({ lines }) =>
        lines.slice(1).map((line, i) => lines[i].y - line.y),
      )
      .filter((gap) => gap > 0)
      .sort((a, b) => a - b);
    const leading = gaps[Math.floor(gaps.length / 2)] || 0;
    const headings = new Map();
    if (!outlinePages.length) {
      for (const page of pageData) {
        for (const [lineIndex, line] of page.lines.entries()) {
          if (headingCandidate(line, medianHeight)) {
            headings.set(`${page.page}:${lineIndex}`, line.text);
          }
        }
      }
    }

    const chapters = [];
    let current = {
      title: "",
      source: "page:1",
      evidence: "page-fallback",
      role: "",
      sentences: [],
      warnings: [],
    };
    // Lines of the section being read, one list for each paragraph.
    let prose = [];
    const joinLines = (lines) =>
      clean(
        lines.reduce(
          (joined, line) =>
            /\p{L}-$/u.test(joined) && /^\p{Ll}/u.test(line)
              ? joined.slice(0, -1) + line
              : joined + " " + line,
          "",
        ),
      );
    const flush = () => {
      Object.assign(current, splitParagraphs(prose.map(joinLines), language));
      prose = [];
      if (current.sentences.length) chapters.push(current);
    };
    for (const page of pageData) {
      const outlineTitle = outlineStarts.get(page.page);
      if (outlineTitle) {
        flush();
        current = {
          title: outlineTitle,
          source: `page:${page.page}`,
          evidence: "outline",
          role: "",
          sentences: [],
          warnings: [],
        };
      }
      let last;
      for (const [lineIndex, line] of page.lines.entries()) {
        const heading = headings.get(`${page.page}:${lineIndex}`);
        if (
          outlineTitle &&
          normalizedMargin(line.text) === normalizedMargin(outlineTitle)
        )
          continue;
        if (heading) {
          if (prose.length) flush();
          current = {
            title: heading,
            source: `page:${page.page}`,
            evidence: "heading",
            role: "",
            sentences: [],
            warnings: [],
          };
        } else {
          if (!prose.length || startsParagraph(line, last, leading))
            prose.push([]);
          prose.at(-1).push(line.text);
        }
        last = line;
      }
      current.warnings.push(...page.warnings);
    }
    flush();
    if (!chapters.length) throw new ReaderError("noReadableText");
    const book = {
      title: clean(info.Title) || file.name.replace(/\.pdf$/iu, ""),
      author: clean(info.Author),
      language,
      languageDetection,
      format: "pdf",
      pageCount: pdf.numPages,
      chapters,
      warnings: pageData.flatMap((page) =>
        page.warnings.map((text) => ({ page: page.page, text })),
      ),
      sourceSize: file.size,
    };
    await close();
    return book;
  } catch (error) {
    await close();
    throw error;
  }
}

/** Sections without a heading still need a name in the contents list. */
function nameSections(book) {
  const word = book.language === "es" ? "Sección" : "Section";
  for (const [index, chapter] of book.chapters.entries())
    chapter.title ||= `${word} ${index + 1}`;
  return book;
}

export async function parseBookFile(
  file,
  language = "auto",
  progress = () => {},
  { pdfLoader = pdfWorkerLibrary, ...options } = {},
) {
  if (!file || !/\.(pdf|epub)$/iu.test(file.name || ""))
    throw new ReaderError("unsupportedFile");
  if (file.size > MAX_FILE_BYTES) throw new ReaderError("fileTooLarge");
  const lang = language;
  progress({ stage: "reading", current: 0, total: 1 });
  if (/\.epub$/iu.test(file.name)) {
    const book = nameSections(await parseEpub(file, lang, progress));
    progress({ stage: "structuring", current: 0, total: 1 });
    return book;
  }
  const header = new Uint8Array(await file.slice(0, 5).arrayBuffer());
  if (new TextDecoder().decode(header) !== "%PDF-")
    throw new ReaderError("invalidBook");
  const book = nameSections(
    await parsePdf(file, lang, progress, pdfLoader, options),
  );
  progress({ stage: "structuring", current: 0, total: 1 });
  return book;
}
