// Maintenance only. The deployed app only GETs the fixed files in the output.
import { writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
// Narration voices: [repository, revision, { local name: path in the repository }].
const phononVoices = {
  hadley: "bXwrkHhURL1VFJdG",
  harper: "4SZHfMpw-p46Ywgs",
  everly: "vjFyp2BcCyTlUmYb",
  easton: "LMDIYE0Oa377Qh6Z",
  trevor: "0zLApsZfVLLNaEGl",
  bryony: "gfP44RlHwr2kEwk7",
  imogen: "gDT1nz7Ie36ZhL-C",
  hugh: "YyKcxPG7iIgS3jsK",
  edwin: "zUCxzrOrugTSis03",
};
const definitions = {
  // Phonon reads English.
  phonon: [
    [
      "gradium/phonon-31m-en",
      "92741c5b07d085ff840e26fea8ce43110b87852f",
      {
        "model.q8.gguf": "model.q8.gguf",
        "tokenizer.json": "tokenizer.json",
        "config.json": "config.json",
      },
    ],
    [
      "gradium/phonon-voices",
      "6eb682034a8b7ddf8b0cc14664975b93f1bcb403",
      Object.fromEntries(
        Object.entries(phononVoices).map(([name, id]) => [
          `${name}.safetensors`,
          `voices/${id}.safetensors`,
        ]),
      ),
    ],
  ],
  // Kokoro and Piper read Spanish.
  kokoro: [
    [
      "onnx-community/Kokoro-82M-v1.0-ONNX",
      "1939ad2a8e416c0acfeecc08a694d14ef25f2231",
      {
        "tokenizer.json": "tokenizer.json",
        "model_quantized.onnx": "onnx/model_quantized.onnx",
        "ef_dora.bin": "voices/ef_dora.bin",
        "em_alex.bin": "voices/em_alex.bin",
      },
    ],
  ],
  sharvard: [
    [
      "rhasspy/piper-voices",
      "c10ece1aade47bb51c153c893d14e5bf8e5b7117",
      {
        "sharvard.onnx": "es/es_ES/sharvard/medium/es_ES-sharvard-medium.onnx",
        "sharvard.onnx.json":
          "es/es_ES/sharvard/medium/es_ES-sharvard-medium.onnx.json",
      },
    ],
  ],
};
const manifest = {};
for (const [name, sources] of Object.entries(definitions)) {
  manifest[name] = { assets: [] };
  for (const [id, revision, files] of sources) {
    const response = await fetch(
      `https://huggingface.co/api/models/${id}/revision/${revision}?blobs=true`,
    );
    if (!response.ok)
      throw Error(`Cannot read pinned metadata: ${id} (${response.status})`);
    const { siblings } = await response.json();
    for (const [path, source] of Object.entries(files)) {
      const f = siblings.find((x) => x.rfilename === source);
      if (!f) throw Error(source);
      const url = `https://huggingface.co/${id}/resolve/${revision}/${source}`;
      let sha256 = f.lfs?.sha256;
      if (!sha256) {
        const r = await fetch(url);
        if (!r.ok) throw Error(`${r.status} ${url}`);
        sha256 = createHash("sha256")
          .update(Buffer.from(await r.arrayBuffer()))
          .digest("hex");
      }
      manifest[name].assets.push({ url, path, size: f.size, sha256 });
    }
  }
}
// Pinned language data packages, Apache-2.0, tessdata_fast (integer LSTM).
manifest.ocr = { assets: [] };
for (const lang of ["eng", "spa"]) {
  const url = `https://cdn.jsdelivr.net/npm/@tesseract.js-data/${lang}@1.0.0/4.0.0_best_int/${lang}.traineddata.gz`;
  const r = await fetch(url);
  if (!r.ok) throw Error(`${r.status} ${url}`);
  const b = Buffer.from(await r.arrayBuffer());
  manifest.ocr.assets.push({
    url,
    path: `${lang}.traineddata.gz`,
    alias: `/language-data/${lang}.traineddata.gz`,
    size: b.length,
    sha256: createHash("sha256").update(b).digest("hex"),
  });
}
await writeFile(
  new URL("../src/offline/model-assets.json", import.meta.url),
  JSON.stringify(manifest, null, 2) + "\n",
);
console.log("Pinned static model URLs, lengths and SHA-256 hashes.");
