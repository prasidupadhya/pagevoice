import { DOMParser } from "@xmldom/xmldom";
import { ReaderError } from "./prose";

export const OMIT = new Set(
  "audio head nav noscript script style svg template video".split(" "),
);

export function localName(node) {
  return String(node.localName || node.nodeName || "")
    .split(":")
    .pop()
    .toLowerCase();
}

export function nodes(root, name) {
  const all = root.getElementsByTagName("*");
  return Array.from(all).filter((node) => localName(node) === name);
}

export function firstNode(root, name) {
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

export const xml = (source) =>
  parseMarkup(source, "application/xml", ["warning"]);

/** A content document. The XHTML type knows named entities such as &nbsp;. Books
 * with unclosed tags are read as HTML instead of being refused. */
export function xhtml(source) {
  try {
    return parseMarkup(source, "application/xhtml+xml", ["warning"]);
  } catch {
    return parseMarkup(source, "text/html", ["warning", "error"]);
  }
}

export function childElements(node, name) {
  return Array.from(node?.childNodes || []).filter(
    (child) => child.nodeType === 1 && (!name || localName(child) === name),
  );
}

export function textOf(node) {
  if (!node) return "";
  if (node.nodeType === 3 || node.nodeType === 4) return node.nodeValue || "";
  if (node.nodeType !== 1 && node.nodeType !== 9) return "";
  if (OMIT.has(localName(node))) return "";
  if (node.nodeType === 1 && localName(node) === "br") return " ";
  return Array.from(node.childNodes || [])
    .map(textOf)
    .join("");
}

export const attribute = (node, name) => node?.getAttribute?.(name) || "";
export const meaning = (node) =>
  `${attribute(node, "epub:type")} ${attribute(node, "role")}`.toLowerCase();
