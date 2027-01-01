import JSZip from "jszip";
import { decode } from "./decode";
import {
  attribute,
  childElements,
  firstNode,
  localName,
  nodes,
  textOf,
  xhtml,
  xml,
} from "./markup";
import { ReaderError, clean } from "./prose";
import { isPicture, readSections } from "./sections";
import { isChapterLine, isNumber } from "./titles";

const escape = (text) =>
  text.replace(/[&<>"]/gu, (c) => `&#${c.charCodeAt(0)};`);
const page = (body, head = "") =>
  xhtml(`<html><head>${head}</head><body>${body}</body></html>`);
/** "my_first_story.txt" as a title. */
const nameOf = (file) => {
  const name = file.name.replace(/\.\w+$/u, "");
  return /\s/u.test(name) ? name : name.replace(/[_-]+/gu, " ");
};
/** The only main heading of a document is its title. */
function headingOf(doc) {
  const headings = nodes(doc, "h1");
  return headings.length === 1
    ? clean(textOf(headings[0])).replace(/[\s·|–—-]+$/u, "")
    : "";
}

/** Plain text as markup: paragraphs, poems and chapter titles. */
export function textMarkup(text) {
  const lines = text
      .replace(/\r\n?|\u2028/gu, "\n")
      // Emphasis, as plain text writes it.
      .replace(/(?<![\p{L}\p{N}_])_(\S[^_]*?)_(?![\p{L}\p{N}_])/gu, "$1")
      .split(/[\n\f]/u)
      .map((line) => ({
        text: clean(line),
        indent: line.replace(/\t/gu, "    ").search(/\S/u),
      })),
    lengths = lines
      .map((line) => line.text.length)
      .filter(Boolean)
      .sort((a, b) => a - b),
    width = lengths[Math.floor(lengths.length * 0.95)] || 0,
    // Otherwise every line is a paragraph.
    wrapped = width <= 100;
  const blocks = [];
  let gap = 2;
  for (const [i, line] of lines.entries()) {
    if (!line.text) {
      gap++;
      continue;
    }
    const last = lines[i - 1],
      // The next word had room on the line before this one.
      early =
        !gap &&
        last.text.length + 1 + line.text.split(" ")[0].length < width - 1;
    if (
      gap ||
      // Paragraphs that only start with a space.
      (wrapped && line.indent > last.indent && /[.!?…:"”»)]$/u.test(last.text))
    )
      blocks.push({ gap, lines: [], early: 0 });
    const block = blocks.at(-1);
    block.lines.push(line.text);
    if (early) block.early++;
    gap = 0;
  }
  const paragraph = (text) => `<p>${escape(text)}</p>`,
    heading = (text) => `<h2>${escape(text)}</h2>`;
  return blocks
    .map(({ gap, lines, early }) => {
      const [first, ...rest] = lines,
        whole = lines.join(" ");
      if (/^\[Illustration\b/iu.test(first)) return "";
      if (
        lines.length <= 3 &&
        isChapterLine(first) &&
        !rest.some((line) => isChapterLine(line)) &&
        whole.length <= 120
      )
        return heading(
          rest.length && isNumber(first) && !/[.:]$/u.test(first)
            ? `${first}. ${rest.join(" ")}`
            : whole,
        );
      if (
        gap > 1 &&
        lines.length === 1 &&
        blocks.length > 1 &&
        whole.length <= 70 &&
        (/^(?:\d{1,3}|[IVXLC]+)\.?$/u.test(whole) ||
          (/\p{Lu}{3}/u.test(whole) &&
            !/\p{Ll}|^[^\p{L}\p{N}]|[^\p{L}\p{N})]$/u.test(whole)))
      )
        return heading(whole);
      const verse = wrapped
        ? early * 2 > rest.length ||
          (rest.length > 1 &&
            lines.every((line) => /^[^\p{L}]*(?:\p{Lu}|$)/u.test(line)))
        : rest.length > 1 && lines.every((line) => line.length <= 60);
      if (verse)
        return `<p class="verse">${lines.map(escape).join("<br/>")}</p>`;
      return wrapped ? paragraph(whole) : lines.map(paragraph).join("");
    })
    .join("\n");
}

function readText(text) {
  // What Project Gutenberg writes above a book.
  const named = (name) =>
    /project gutenberg/iu.test(text.slice(0, 2000))
      ? text.match(new RegExp(`^${name}: *(\\S.*)$`, "mu"))?.[1].trim()
      : "";
  return {
    doc: page(textMarkup(text)),
    title: named("Title"),
    author: named("Author"),
  };
}

async function readMarkdown(text) {
  const { marked } = await import("marked"),
    [front = ""] = text.match(/^---\n.*?\n(?:---|\.\.\.)\n/su) || [],
    named = (name) =>
      front
        .match(new RegExp(`^${name}: *(.+)$`, "mu"))?.[1]
        .replace(/^(["'])(.*)\1$/u, "$2");
  return {
    doc: page(marked.parse(text.slice(front.length))),
    title: named("title"),
    author: named("author"),
  };
}

function readPage(text) {
  const doc = xhtml(text),
    author = nodes(doc, "meta").find(
      (node) => attribute(node, "name") === "author",
    );
  return {
    doc,
    title: clean(textOf(firstNode(doc, "title"))),
    author: attribute(author, "content"),
  };
}

/** A Word document as markup. Its pictures are named by their place in the file. */
async function readWord(file) {
  let zip;
  try {
    zip = await JSZip.loadAsync(file);
  } catch {
    throw new ReaderError("encryptedOrInvalid");
  }
  const part = async (path) => {
      const source = await zip.file(path)?.async("string");
      return source && xml(source);
    },
    content = await part("word/document.xml");
  if (!content) throw new ReaderError("invalidBook");
  const value = (node, name) =>
      attribute(firstNode(node, name) || null, "w:val"),
    styles = {};
  for (const node of nodes((await part("word/styles.xml")) || content, "style"))
    styles[attribute(node, "w:styleId")] = {
      name: value(node, "name").toLowerCase(),
      level: value(node, "outlinelvl"),
    };
  const targets = {};
  const links = await part("word/_rels/document.xml.rels");
  for (const node of links ? nodes(links, "relationship") : [])
    targets[attribute(node, "Id")] = `word/${attribute(node, "Target")}`;

  const inline = (node) =>
    childElements(node)
      .map((child) => {
        const name = localName(child);
        if (name === "t") return escape(child.textContent);
        if (name === "tab") return " ";
        if (name === "nobreakhyphen") return "-";
        if (name === "br" || name === "cr") return "<br/>";
        if (name === "blip")
          return `<img src="${escape(targets[attribute(child, "r:embed")] || "")}"/>`;
        // Text that was deleted, a second version of a shape, and text boxes.
        return ["del", "movefrom", "fallback", "txbxcontent"].includes(name)
          ? ""
          : inline(child);
      })
      .join("");
  let title = "";
  const blocks = (node) =>
    childElements(node)
      .map((child) => {
        const name = localName(child);
        if (name === "tr")
          return `<p>${[...nodes(child, "tc")].map((cell) => nodes(cell, "p").map(inline).join(" ")).join(" ")}</p>`;
        if (name !== "p") return blocks(child);
        const { name: style = "", level: own = "" } =
            styles[value(child, "pstyle")] || {},
          level = value(child, "outlinelvl") || own,
          text = inline(child);
        // The contents list that Word makes.
        if (/^toc \d/u.test(style)) return "";
        if (style === "title") title ||= clean(text.replace(/<[^>]*>/gu, " "));
        const depth = /^title$/u.test(style)
          ? 1
          : Number(
              style.match(/^heading (\d)/u)?.[1] || (level && +level + 1) || 9,
            );
        return depth <= 4 ? `<h${depth}>${text}</h${depth}>` : `<p>${text}</p>`;
      })
      .join("\n");
  const doc = page(blocks(firstNode(content, "body"))),
    core = await part("docProps/core.xml"),
    about = (name) => (core ? clean(textOf(firstNode(core, name))) : "");
  return {
    doc,
    title: title || about("title"),
    author: about("creator"),
    pictureAt: (_, path, inline) =>
      isPicture(zip, path, inline) ? path : null,
  };
}

/** A text, Markdown, web page or Word file. */
export async function parseDocument(file, language, progress) {
  const [, extension] = file.name.toLowerCase().match(/\.(\w+)$/u),
    format = { markdown: "md", htm: "html" }[extension] || extension,
    text =
      format !== "docx" && decode(new Uint8Array(await file.arrayBuffer()));
  const { doc, author, pictureAt, ...named } =
    format === "docx"
      ? await readWord(file)
      : format === "md"
        ? await readMarkdown(text)
        : format === "html"
          ? readPage(text)
          : readText(text);
  const title = named.title || headingOf(doc) || nameOf(file),
    { chapters, languageDetection } = await readSections({
      resources: ["document"],
      markup: () => doc,
      title,
      language,
      pictureAt,
      progress,
    });
  // What comes before the first heading.
  chapters[0].title ||= title;
  return {
    title,
    author: author || "",
    language: languageDetection.language,
    languageDetection,
    format,
    chapters,
    cover: null,
    warnings: [],
    sourceSize: file.size,
  };
}
