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
    const book = finish(await parseEpub(file, lang, progress));
    progress({ stage: "structuring", current: 0, total: 1 });
    return book;
  }
  const header = new Uint8Array(await file.slice(0, 5).arrayBuffer());
  if (new TextDecoder().decode(header) !== "%PDF-")
    throw new ReaderError("invalidBook");
  const book = finish(await parsePdf(file, lang, progress, pdfLoader, options));
  progress({ stage: "structuring", current: 0, total: 1 });
  return book;
}
