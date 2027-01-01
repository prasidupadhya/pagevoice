import JSZip from "jszip";
import { DOMParser } from "@xmldom/xmldom";
import { detectLanguage } from "./languages";
import {
  INITIAL,
  MAX_TEXT_CHARS,
  ReaderError,
  clean,
  setOpenings,
  splitParagraphs,
} from "./prose";
import {
  fold,
  isChapterLine,
  isNumber,
  sectionTitle,
  titleAfter,
  titleKind,
} from "./titles";

const MAX_ENTRIES = 50_000;
const MAX_EXPANDED_BYTES = 200 * 1024 * 1024;
const MAX_ENTRY_BYTES = 50 * 1024 * 1024;
// Smaller pictures are ornaments.
const MIN_PICTURE_BYTES = 2_000;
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
// Printed page numbers and the licence Project Gutenberg adds are not the book.
const OMIT_CLASS =
  /(?:^|[\s-])(?:page-?n(?:um(?:ber)?|o)s?|pg-boilerplate)\b/iu;
const CAPTION = /(?:^|\s)caption/iu;
const VERSE = /(?:^|[\s_-])(?:poe(?:m|try)|stanza|verse|line-?group|canto)/iu;
const GUTENBERG =
  /^(?:\*{3} ?)?(start|end) of (?:the |this )?project gutenberg/iu;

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

const folderOf = (path) => path.split("/").slice(0, -1).join("/");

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

const attribute = (node, name) => node?.getAttribute?.(name) || "";
const meaning = (node) =>
  `${attribute(node, "epub:type")} ${attribute(node, "role")}`.toLowerCase();

/** The number or sign of a note, such as [12] or a raised 3: a reader sees it, a
 * listener should not hear it. In "10" and a raised 2 the number is an exponent,
 * so it counts only when it is a link or follows a word or a full stop. */
function isNoteMark(node, name, before) {
  if (/noteref/u.test(meaning(node))) return true;
  if (name !== "a" && name !== "sup") return false;
  const text = clean(textOf(node));
  if (name === "sup")
    return (
      /^[[(]?(?:\d{1,3}|[*†‡§]+)[\])]?$/u.test(text) &&
      (firstNode(node, "a") || /(?:\p{L}{4}|[^\p{L}\p{N}\s])$/u.test(before))
    );
  return /^(?:\[(?:\d{1,3}|[a-z]{1,2}|[*†‡§]+)\]|[*†‡§]+)$/iu.test(text);
}

function inFigure(node) {
  for (let up = node.parentNode; up?.nodeType === 1; up = up.parentNode)
    if (
      localName(up) === "figure" ||
      /figure/u.test(meaning(up)) ||
      /(?:^|\s)fig/iu.test(attribute(up, "class"))
    )
      return true;
  return false;
}

/** Lines of text as one paragraph. Verse keeps its lines; prose that was only
 * broken to fit does not. */
function joinLines(text, pre, poem) {
  const lines = text
    .split("\n")
    .map((line) => ({ text: clean(line), indent: line.search(/\S/u) }))
    .filter((line) => line.text);
  const whole = [];
  for (const line of lines) {
    const last = whole.at(-1);
    // The rest of a line that was too long for the page.
    if (pre && last && line.indent > last.indent && /^\p{Ll}/u.test(line.text))
      last.text += ` ${line.text}`;
    else whole.push(line);
  }
  const short = (length) => whole.every((line) => line.text.length <= length),
    capitals = whole.slice(1).filter((line) => !/^\p{Ll}/u.test(line.text));
  const verse =
    poem ||
    (!pre && whole.length > 2 && short(50)) ||
    (short(140) && capitals.length * 2 > whole.length - 1);
  return whole.map((line) => line.text).join(verse ? "\n" : " ");
}

/** The document's prose in reading order, one entry per block. `ids` are the
 * link targets passed since the previous entry, so a contents link to a wrapper
 * or an empty anchor labels the text that follows it. Pictures are entries of
 * their own. */
function collectBlocks(body) {
  const found = [];
  let text = "",
    ids = [],
    heading = null,
    pre = null,
    capital = "",
    linked = 0,
    picture = null;
  const flush = (node) => {
    // An empty line starts a new paragraph.
    for (const part of text.split(/\n\s*\n/u)) {
      const poem = VERSE.test(attribute(node, "class")),
        value = heading ? clean(part) : joinLines(part, pre, poem);
      if (!value) continue;
      const verse =
        !value.includes("\n") &&
        value.length <= 140 &&
        VERSE.test(attribute(node.parentNode, "class")) &&
        node.parentNode;
      const last = found.at(-1);
      // Lines of a poem that each have an element of their own.
      if (verse && last?.verse === verse && !ids.length) {
        last.text += `\n${value}`;
        last.linked += linked;
      } else
        found.push({
          node,
          name: localName(node),
          text: value,
          ids,
          linked,
          verse,
        });
      ids = [];
      linked = 0;
      picture = null;
    }
    text = "";
  };
  const write = (value, link) => {
    if (capital && /\S/u.test(value)) {
      // "W" as a picture, then "HEN": one word, or two such as "A" and "LARGE".
      if (/^\s*[\p{L}'’]/u.test(value))
        value = capital + INITIAL + value.trimStart();
      capital = "";
    }
    if (link) linked += value.length;
    text += value;
  };
  const visit = (node, container, link) => {
    if (node.nodeType === 3 || node.nodeType === 4)
      write(pre ? node.nodeValue : node.nodeValue.replace(/\s+/gu, " "), link);
    if (node.nodeType !== 1) return;
    const name = localName(node),
      kind = attribute(node, "class");
    const id = attribute(node, "id");
    if (id) ids.push(id);
    if (
      OMIT.has(name) ||
      OMIT_CLASS.test(kind) ||
      /pagebreak/u.test(meaning(node)) ||
      node.hasAttribute("hidden") ||
      isNoteMark(node, name, text)
    )
      return;
    if (name === "img") {
      const alt = clean(attribute(node, "alt"));
      if (/^["“‘'«„]?\p{L}$/u.test(alt)) capital = alt;
      else if (!text.trim() && attribute(node, "src")) {
        picture = { src: attribute(node, "src"), alt };
        found.push({ picture });
      }
      return;
    }
    if (name === "figcaption" || (name !== "caption" && CAPTION.test(kind))) {
      const caption = clean(textOf(node));
      if (picture && caption) picture.caption = caption;
      // Some books are published without their pictures.
      if (picture || inFigure(node)) return;
    }
    // A heading is one entry, whatever it contains.
    const block = BLOCKS.has(name) && !heading;
    if (block) flush(container);
    else if (BLOCKS.has(name) || ["td", "th"].includes(name)) text += " ";
    else if (name === "br") text += heading ? " " : "\n";
    if (block && HEADING.test(name)) heading = node;
    if (name === "pre") pre = node;
    for (const child of Array.from(node.childNodes))
      visit(
        child,
        block ? node : container,
        link || (name === "a" && !!attribute(node, "href")),
      );
    if (block) flush(node);
    if (heading === node) heading = null;
    if (pre === node) pre = null;
  };
  visit(body, body, false);
  flush(body);
  return found;
}

/** The section's text, with the place of each picture in it. Sentences never run
 * across paragraphs, except where a paragraph was broken in the middle of a
 * sentence, as in books converted from PDF. */
function layOut({ blocks, pictures }, language) {
  const texts = [],
    after = [];
  for (const text of blocks) {
    after.push(texts.length);
    const last = texts.at(-1);
    if (last && /^\p{Lu}$/u.test(last) && /^\p{Ll}/u.test(text))
      texts[texts.length - 1] += text;
    else if (last && /[\p{L}\p{N},;-]$/u.test(last) && /^\p{Ll}/u.test(text))
      texts[texts.length - 1] += ` ${text}`;
    else texts.push(text);
  }
  const { sentences, paragraphs } = splitParagraphs(texts, language);
  const images = pictures.map(({ block, ...picture }) => ({
    ...picture,
    before: paragraphs[after[block]] ?? sentences.length,
  }));
  return { sentences, paragraphs, ...(images.length && { images }) };
}

function semanticRole(node) {
  for (
    let current = node;
    current?.nodeType === 1;
    current = current.parentNode
  ) {
    const values = meaning(current);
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

/** Contents entries by "path#fragment", as { title, part }. Navigation only names
 * sections, so broken files and links in it are skipped rather than failing the
 * book. */
async function navForEpub(zip, manifest, packageDir, bookTitle) {
  const navigation = new Map();
  for (const item of manifest) {
    const isNav = item.properties.split(/\s+/u).includes("nav");
    if (!isNav && item.mediaType !== "application/x-dtbncx+xml") continue;
    const entries = [];
    let base;
    try {
      const path = normalizeEntryPath(packageDir, item.href);
      base = folderOf(path);
      const doc = xhtml(await entryText(zip, path));
      if (isNav) {
        const navs = nodes(doc, "nav");
        const toc =
          navs.find((node) =>
            /(?:^|\s)(?:toc|doc-toc)(?:\s|$)/u.test(meaning(node)),
          ) || navs[0];
        for (const node of Array.from((toc || doc).getElementsByTagName("*")))
          if (localName(node) === "a")
            entries.push([attribute(node, "href"), textOf(node)]);
          // The name of a group of chapters that is not a link.
          else if (
            localName(node) === "span" &&
            localName(node.parentNode) === "li"
          )
            entries.push(["", textOf(node)]);
      } else
        for (const point of nodes(doc, "navpoint"))
          entries.push([
            attribute(firstNode(point, "content"), "src"),
            textOf(firstNode(point, "text")),
          ]);
    } catch {
      continue;
    }
    const links = new Map();
    let above = null,
      last = "";
    for (const [href, text] of entries) {
      const title = sectionTitle(clean(text));
      if (!title) continue;
      let key = "";
      if (href)
        try {
          const { path, fragment } = resolveHref(base, href);
          key = `${path}#${fragment}`;
        } catch {
          // For example a link to a website.
          continue;
        }
      // Two entries for one place: a part and its first chapter.
      const entry = titleAfter(
        above || (key === last && links.get(key)) || null,
        { title, listed: true },
        bookTitle,
      );
      above = key ? null : entry;
      if (key) links.set(key, entry);
      last = key;
    }
    // An EPUB 3 contents list replaces the older NCX one.
    if (links.size && (isNav || !navigation.size)) {
      navigation.clear();
      for (const [key, entry] of links) navigation.set(key, entry);
      if (isNav) break;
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

/** The pieces of a content document with the title each one may open: `entry` from
 * the contents list, `heading` from the text itself. */
function headed(blocks, entryAt) {
  return blocks.map((block, i) => {
    if (block.picture) return block;
    const line = (b) => b?.text && !b.linked && isChapterLine(b.text),
      heading =
        (HEADING.test(block.name) && block.text.length <= 200) ||
        // A run of them is a list of chapters.
        (line(block) && !line(blocks[i - 1]) && !line(blocks[i + 1]));
    return { ...block, heading, entry: entryAt(block.ids) };
  });
}

export async function parseEpub(file, language, progress) {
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
  const packageDir = folderOf(safePackagePath);
  const named = metadataValue("title", file.name.replace(/\.epub$/iu, "")),
    // Catalogues add who illustrated or translated the book after a slash.
    title = named.length > 60 ? named.split(" / ")[0] : named;

  let cover = null,
    coverPath = "";
  const coverMeta = nodes(metadata || packageDoc, "meta").find(
    (node) => node.getAttribute("name")?.toLowerCase() === "cover",
  );
  const coverId = coverMeta?.getAttribute("content") || "";
  let coverItem = Object.values(manifest).find((item) =>
    item.properties.split(/\s+/u).includes("cover-image"),
  );
  if (coverId && manifest[coverId]) coverItem = manifest[coverId];
  if (coverItem?.href) {
    coverPath = normalizeEntryPath(packageDir, coverItem.href);
    const item = zip.file(coverPath);
    if (item && item._data?.uncompressedSize <= MAX_ENTRY_BYTES) {
      const bytes = await item.async("uint8array");
      cover = new Blob([bytes], {
        type: assetMime(coverPath, coverItem.mediaType),
      });
    }
  }

  const navigation = await navForEpub(
    zip,
    Object.values(manifest),
    packageDir,
    title,
  );
  const spine = childElements(firstNode(packageDoc, "spine"), "itemref");
  if (!spine.length) throw new ReaderError("invalidBook");
  const resources = spine
    .filter((itemref) => itemref.getAttribute("linear") !== "no")
    .map((itemref) => manifest[itemref.getAttribute("idref")])
    .filter(
      (item) =>
        item &&
        !item.properties.split(/\s+/u).includes("nav") &&
        /^(?:application\/xhtml\+xml|text\/html)$/iu.test(item.mediaType),
    )
    .map((item) => normalizeEntryPath(packageDir, item.href));
  // A file the contents list does not name belongs to the section before it,
  // unless the list names too few files to go by.
  const listed = new Set(
      [...navigation.keys()].map((key) => key.split("#")[0]),
    ),
    complete =
      resources.filter((resource) => listed.has(resource)).length * 5 >=
      resources.length;

  const chapters = [],
    documentTitles = new Map();
  let current = null,
    pictures = [],
    extractedChars = 0,
    ended = false;
  const close = () => {
    if (current?.blocks.length) chapters.push(current);
    current = null;
  };
  /** Starts a section, or adds to the title of one that has no text yet. */
  const open = (next, source, role) => {
    const above = current?.blocks.length ? null : current;
    if (!above) close();
    current = {
      ...titleAfter(above, next, title),
      source: above?.source.split("#")[0] === source ? above.source : source,
      role: role || above?.role || "",
      fallback: "",
      blocks: [],
      pictures: [],
      linked: 0,
    };
  };
  const pictureFor = (resource, { src, alt, caption }) => {
    try {
      const { path } = resolveHref(folderOf(resource), src),
        size = zip.file(path)?._data?.uncompressedSize;
      return path !== coverPath && size >= MIN_PICTURE_BYTES
        ? { path, ...(alt && { alt }), ...(caption && { caption }) }
        : null;
    } catch {
      return null;
    }
  };
  for (const [index, resource] of resources.entries()) {
    if (ended) break;
    const doc = xhtml(await entryText(zip, resource)),
      body = firstNode(doc, "body") || doc.documentElement,
      documentTitle = clean(textOf(firstNode(doc, "title"))),
      role = semanticRole(body),
      entry = navigation.get(`${resource}#`);
    documentTitles.set(
      documentTitle,
      (documentTitles.get(documentTitle) || 0) + 1,
    );
    if (
      entry ||
      !complete ||
      !current?.blocks.length ||
      (role && role !== current.role) ||
      titleKind(documentTitle)
    ) {
      open(entry || { title: "" }, resource, role);
      current.fallback = documentTitle;
    }
    const entryAt = (ids) => {
      const id = ids.find((id) => navigation.has(`${resource}#${id}`));
      return id && { id, ...navigation.get(`${resource}#${id}`) };
    };
    let number = false;
    for (const block of headed(collectBlocks(body), entryAt)) {
      if (block.picture) {
        const picture = pictureFor(resource, block.picture);
        if (picture) pictures.push(picture);
        continue;
      }
      extractedChars += block.text.length;
      if (extractedChars > MAX_TEXT_CHARS)
        throw new ReaderError("epubTextLimit");
      const gutenberg = block.text.match(GUTENBERG)?.[1].toLowerCase();
      if (gutenberg === "end" && chapters.length) {
        ended = true;
        break;
      }
      if (gutenberg === "start") {
        chapters.length = 0;
        pictures = [];
        current = null;
      }
      const blockRole = semanticRole(block.node) || role,
        started = current?.blocks.length > 0;
      if (gutenberg) continue;
      if (
        !current ||
        (started &&
          blockRole !== current.role &&
          ![blockRole, current.role].every((r) => !r || r === "chapter"))
      )
        open({ title: "" }, resource, blockRole);
      else if (!started && blockRole) current.role = blockRole;
      if (block.entry) {
        const { id, ...next } = block.entry;
        open(next, `${resource}#${id}`, blockRole);
      }
      // A chapter's name set below its number, without being a heading.
      const name =
        number &&
        isNumber(current.title) &&
        block.text.length <= 90 &&
        (block.name !== "p" || block.text === block.text.toUpperCase());
      number = block.heading && !HEADING.test(block.name);
      if (block.heading || name) {
        open(
          { title: sectionTitle(clean(block.text)) },
          resource + (block.ids[0] ? `#${block.ids[0]}` : ""),
          blockRole,
        );
        continue;
      }
      if (block.entry && fold(block.text) === fold(block.entry.title)) continue;
      current.pictures.push(
        ...pictures.map((p) => ({ ...p, block: current.blocks.length })),
      );
      pictures = [];
      current.blocks.push(block.text);
      current.linked += block.linked;
    }
    if (current?.blocks.length) {
      current.pictures.push(
        ...pictures.map((p) => ({ ...p, block: current.blocks.length })),
      );
      pictures = [];
    }
    progress({
      stage: "reading",
      current: index + 1,
      total: resources.length,
    });
  }
  close();
  if (!chapters.length) throw new ReaderError("noReadableText");
  setOpenings(chapters);

  const languageDetection = detectLanguage(
    chapters.map((chapter) => chapter.blocks.join(" ")),
    metadataValue("language", ""),
    language,
  );
  const own = (name) =>
    documentTitles.get(name) === 1 &&
    !fold(name).includes(fold(title)) &&
    !/^(?:unknown|untitled|cover|.*\.x?html?)$|project gutenberg/iu.test(name);
  return {
    title,
    author: metadataValue("creator", ""),
    language: languageDetection.language,
    languageDetection,
    format: "epub",
    chapters: chapters.map((chapter) => {
      const { part, fallback, blocks, linked } = chapter,
        length = blocks.reduce((n, text) => n + text.length, 0);
      return {
        title: chapter.title || (own(fallback) ? fallback : ""),
        ...(part && titleKind(chapter.title) !== "front_matter" && { part }),
        source: chapter.source,
        evidence: chapter.listed
          ? "navigation"
          : chapter.title
            ? "heading"
            : "spine",
        // A list of links is a contents page.
        role:
          chapter.role ||
          (blocks.length > 4 && linked > length * 0.6 ? "front_matter" : ""),
        ...layOut(chapter, languageDetection.language),
      };
    }),
    cover,
    warnings: [],
    sourceSize: file.size,
    archiveEntries: entries.length,
  };
}
