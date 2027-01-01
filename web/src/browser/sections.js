import { detectLanguage } from "./languages";
import {
  OMIT,
  attribute,
  firstNode,
  localName,
  meaning,
  textOf,
} from "./markup";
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
// Printed page numbers and the licence Project Gutenberg adds are not the book.
const OMIT_CLASS =
  /(?:^|[\s-])(?:page-?n(?:um(?:ber)?|o)s?|pg-boilerplate)\b/iu;
const CAPTION = /(?:^|\s)caption/iu;
const VERSE = /(?:^|[\s_-])(?:poe(?:m|try)|stanza|verse|line-?group|canto)/iu;
const GUTENBERG =
  /^(?:\*{3} ?)?(start|end) of (?:the |this )?project gutenberg/iu;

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
  return /^(?:\[(?:(?:note )?\d{1,3}|[a-z]{1,2}|[*†‡§]+)\]|[*†‡§]+)$/iu.test(
    text,
  );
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
      if (picture && fold(value) === fold(picture.alt)) {
        picture.caption = value;
        continue;
      }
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
      else if (attribute(node, "src")) {
        picture = {
          src: attribute(node, "src"),
          alt,
          inline: !!text.trim() && !heading,
        };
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

/** Whether a file is more than an ornament, or than a sign in a line of text. */
export const isPicture = (zip, path, inline) =>
  zip.file(path)?._data?.uncompressedSize >= (inline ? 10_000 : 2_000);

/** The sections of a book, from its content documents in reading order.
 * `navigation` is the contents list; `complete` says that it can be relied on to
 * name every section, `headpieces` that a picture above a title belongs to it. */
export async function readSections({
  resources,
  markup,
  title,
  declared = "",
  language,
  navigation = new Map(),
  complete = false,
  pictureAt = () => null,
  headpieces = false,
  progress = () => {},
}) {
  const chapters = [],
    documentTitles = new Map();
  let current = null,
    pictures = [],
    extractedChars = 0,
    ended = false;
  /** Puts the pictures found since the last text below it. */
  const placePictures = () => {
    current.pictures.push(
      ...pictures.map((p) => ({ ...p, block: current.blocks.length })),
    );
    pictures = [];
  };
  const close = () => {
    if (current?.blocks.length) {
      if (!headpieces) placePictures();
      chapters.push(current);
    }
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
  for (const [index, resource] of resources.entries()) {
    if (ended) break;
    const doc = await markup(resource),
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
        const { src, alt, caption, inline } = block.picture,
          path = pictureAt(resource, src, inline);
        if (path)
          pictures.push({
            path,
            ...(alt && { alt }),
            ...(caption && { caption }),
          });
        continue;
      }
      extractedChars += block.text.length;
      if (extractedChars > MAX_TEXT_CHARS) throw new ReaderError("textLimit");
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
      placePictures();
      current.blocks.push(block.text);
      current.linked += block.linked;
    }
    if (current?.blocks.length) placePictures();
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
    declared,
    language,
  );
  const own = (name) =>
    documentTitles.get(name) === 1 &&
    !fold(name).includes(fold(title)) &&
    !/^(?:unknown|untitled|cover|.*\.x?html?)$|project gutenberg/iu.test(name);
  const sections = chapters.map((chapter) => {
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
  });
  return { chapters: sections, languageDetection };
}
