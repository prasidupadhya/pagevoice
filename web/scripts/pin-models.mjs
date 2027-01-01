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
  // Kitten TTS 2 Nano reads the other languages, with a model for each.
  ...Object.fromEntries(
    ["es", "fr", "de", "it", "pt", "hi"].map((language) => [
      `kitten-${language}`,
      [
        [
          "KittenML/kitten-tts-2-nano",
          "0843ae614780b04e4260c91b601e374c4b81250d",
          {
            "vocab.json": "vocab.json",
            [`${language}.onnx`]: `kitten_tts_2_nano_${language}.onnx`,
            [`${language}.npz`]: `voices_${language}.npz`,
          },
        ],
      ],
    ]),
  ),
  // Writes summaries: a language model of 1.7 billion weights, each of them -1, 0
  // or 1.
  bonsai: [
    [
      "onnx-community/Ternary-Bonsai-1.7B-ONNX",
      "8beb5ca724ad1489e02c7834d065cfce1a759628",
      {
        "tokenizer.json": "tokenizer.json",
        "tokenizer_config.json": "tokenizer_config.json",
        "model_q2f16.onnx": "onnx/model_q2f16.onnx",
        "model_q2f16.onnx_data": "onnx/model_q2f16.onnx_data",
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
