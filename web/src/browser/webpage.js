import { decode } from "./decode";

// What surrounds an article, and the boxes, notes and "edit" links of Wikipedia.
const AROUND =
  "aside, button, dialog, footer, form, iframe, nav, noscript, script, select, style, svg, template, " +
  "#coordinates, [aria-hidden=true], [role=navigation], [role=note], .infobox, .metadata, .mw-editsection, .navbox, .references, .shortdescription";
const KEPT = ["alt", "class", "href", "id", "role", "src"];

/** A saved web page as a well-formed one with only its article. Needs the
 * browser's own parser, which workers do not have. It runs no scripts. */
export async function articleOf(file) {
  const bytes = new Uint8Array(await file.arrayBuffer()),
    start = new TextDecoder("latin1").decode(bytes.slice(0, 2048)),
    charset = start.match(/<meta[^>]+charset=["']?([\w-]+)/iu)?.[1];
  const doc = new DOMParser().parseFromString(
      decode(bytes, charset),
      "text/html",
    ),
    about = (selector) =>
      doc.querySelector(selector)?.getAttribute("content")?.trim(),
    articles = doc.querySelectorAll("article"),
    headings = doc.querySelectorAll("h1"),
    root =
      (articles.length === 1 && articles[0]) ||
      doc.querySelector("#mw-content-text") ||
      doc.querySelector("main, [role=main]") ||
      doc.body;
  const page = document.implementation.createHTMLDocument(
    (headings.length === 1 && headings[0].textContent.trim()) ||
      about('meta[property="og:title"]') ||
      doc.title,
  );
  const author = page.createElement("meta");
  author.name = "author";
  author.content = about("meta[name=author]") || "";
  page.head.append(author);
  page.body.append(...root.childNodes);
  for (const node of page.body.querySelectorAll(AROUND)) node.remove();
  // A list of nothing but links leads to other pages.
  for (const list of page.body.querySelectorAll("ul, ol")) {
    const links = [...list.querySelectorAll("a")],
      length = links.reduce((n, link) => n + link.textContent.length, 0);
    if (links.length > 3 && length > list.textContent.trim().length * 0.8)
      list.remove();
  }
  for (const node of page.body.querySelectorAll("*"))
    for (const { name } of [...node.attributes])
      if (!KEPT.includes(name)) node.removeAttribute(name);
  return new File([new XMLSerializer().serializeToString(page)], file.name);
}
