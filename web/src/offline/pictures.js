import { loadZip } from "./backup";

const TYPES = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  svg: "image/svg+xml",
  webp: "image/webp",
};
// The book that is open. Its file is unpacked only as far as its list of contents.
let opened = {};

/** One picture from a book's own EPUB file, or undefined. */
export async function pictureOf(file, path) {
  const type = TYPES[path.split(".").pop().toLowerCase()];
  if (!file || !type) return;
  if (opened.file !== file)
    opened = { file, zip: loadZip().then((JSZip) => JSZip.loadAsync(file)) };
  const bytes = await (await opened.zip).file(path)?.async("arraybuffer");
  return bytes && new Blob([bytes], { type });
}
