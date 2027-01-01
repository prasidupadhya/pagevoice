import {
  mkdir,
  copyFile,
  readFile,
  writeFile,
  readdir,
  cp,
  rm,
} from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const groups = {
  ort: [
    "node_modules/onnxruntime-web/dist",
    /^ort-wasm-simd-threaded\.(?:wasm|mjs)$/,
  ],
  // The same runtime for the graphics chip.
  "ort-webgpu": [
    "node_modules/onnxruntime-web/dist",
    /^ort-wasm-simd-threaded\.asyncify\.(?:wasm|mjs)$/,
  ],
  ocr: [
    "node_modules/tesseract.js-core",
    /^tesseract-core-(?:(?:relaxed)?simd-)?lstm\.wasm(?:\.js)?$/,
  ],
  piper: [
    "node_modules/@diffusionstudio/piper-wasm/build",
    /^piper_phonemize\.(?:wasm|data|js)$/,
  ],
  juneli: ["models/juneli", /\.(?:onnx|tsv)$/],
  phonon: [
    "node_modules/phonon-tts/wasm",
    /^phonon_tts(?:\.js|_simd_bg\.wasm)$/,
  ],
};
const pdfjs = resolve(root, "node_modules/pdfjs-dist");
const manifest = {};
// The folder is generated; files of an earlier version must not be served.
await rm(resolve(root, "public/runtime"), { recursive: true, force: true });
for (const [name, [path, pattern]] of Object.entries(groups)) {
  const destination = resolve(root, "public/runtime", name);
  await mkdir(destination, { recursive: true });
  manifest[name] = [];
  for (const file of await readdir(resolve(root, path))) {
    if (!pattern.test(file)) continue;
    const source = resolve(root, path, file);
    let buffer = await readFile(source);
    // The Emscripten phonemizer is a classic script; the voice worker imports it
    // as a module, so it gets a default export.
    if (name === "piper" && file.endsWith(".js"))
      buffer = Buffer.concat([
        buffer,
        Buffer.from("\nexport default createPiperPhonemize;\n"),
      ]);
    await writeFile(resolve(destination, file), buffer);
    manifest[name].push({
      url: `/runtime/${name}/${file}`,
      size: buffer.length,
      sha256: createHash("sha256").update(buffer).digest("hex"),
    });
  }
}
await copyFile(
  resolve(root, "node_modules/tesseract.js/dist/worker.min.js"),
  resolve(root, "public/runtime/ocr/worker.min.js"),
);
const worker = await readFile(
  resolve(root, "public/runtime/ocr/worker.min.js"),
);
manifest.ocr.push({
  url: "/runtime/ocr/worker.min.js",
  size: worker.length,
  sha256: createHash("sha256").update(worker).digest("hex"),
});
// The fonts that PDFs may leave out, and the decoders for scanned pictures.
await mkdir(resolve(root, "public/runtime/pdf"), { recursive: true });
for (const [folder, pattern] of [
  ["standard_fonts", /\.(?:pfb|ttf)$/],
  ["wasm", /^(?:jbig2|openjpeg|qcms_bg)\.wasm$/],
])
  for (const file of await readdir(resolve(pdfjs, folder)))
    if (pattern.test(file))
      await copyFile(
        resolve(pdfjs, folder, file),
        resolve(root, "public/runtime/pdf", file),
      );
await mkdir(resolve(root, "src/offline"), { recursive: true });
await writeFile(
  resolve(root, "src/offline/runtime-assets.json"),
  JSON.stringify(manifest, null, 2) + "\n",
);
console.log(
  "Prepared self-hosted, version-pinned voice, inference and OCR runtimes.",
);
const notices = resolve(root, "public/licenses/notices");
await rm(notices, { recursive: true, force: true });
await cp(resolve(root, "LICENSES"), notices, { recursive: true });
await copyFile(
  resolve(root, "node_modules/phonon-tts/THIRD_PARTY_LICENSES.md"),
  resolve(notices, "phonon-third-party.txt"),
);
for (const [file, name] of [
  ["standard_fonts/LICENSE_FOXIT", "foxit-fonts.txt"],
  ["standard_fonts/LICENSE_LIBERATION", "liberation-fonts.txt"],
  ["wasm/LICENSE_JBIG2", "jbig2.txt"],
  ["wasm/LICENSE_OPENJPEG", "openjpeg.txt"],
  ["wasm/LICENSE_QCMS", "qcms.txt"],
])
  await copyFile(resolve(pdfjs, file), resolve(notices, name));
