import { parseDocument } from "./documents";
import { parseEpub } from "./epub";
import { SECTION } from "./languages";
import { STRUCTURE } from "./paragraphs";
import { parsePdf, pdfWorkerLibrary } from "./pdf";
import { ReaderError } from "./prose";

const MAX_FILE_BYTES = 100 * 1024 * 1024;

/** Sections without a heading still need a name in the contents list. */
function finish(book) {
  const word = SECTION[book.language] || SECTION.en;
  for (const [index, chapter] of book.chapters.entries())
    chapter.title ||= `${word} ${index + 1}`;
  return { ...book, structure: STRUCTURE };
}

async function parse(file, language, progress, pdfLoader, options) {
  const extension = file?.name?.match(/\.(\w+)$/u)?.[1].toLowerCase();
  if (/^(?:docx|html?|markdown|md|txt)$/u.test(extension))
    return parseDocument(file, language, progress);
  if (extension === "epub") return parseEpub(file, language, progress);
  if (extension !== "pdf") throw new ReaderError("unsupportedFile");
  const header = new Uint8Array(await file.slice(0, 5).arrayBuffer());
  if (new TextDecoder().decode(header) !== "%PDF-")
    throw new ReaderError("invalidBook");
  return parsePdf(file, language, progress, pdfLoader, options);
}

export async function parseBookFile(
  file,
  language = "auto",
  progress = () => {},
  { pdfLoader = pdfWorkerLibrary, ...options } = {},
) {
  if (file?.size > MAX_FILE_BYTES) throw new ReaderError("fileTooLarge");
  progress({ stage: "reading", current: 0, total: 1 });
  const book = finish(
    await parse(file, language, progress, pdfLoader, options),
  );
  progress({ stage: "structuring", current: 0, total: 1 });
  return book;
}
