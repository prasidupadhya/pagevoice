import models from "../model-assets.json";
import { isWasmAbort } from "../wasm";
import { spokenEnglish } from "./spoken";
// Phonon 31M (Apache-2.0) reads English. Gradium's runtime is a single
// WebAssembly module: it spells out numbers, dates and abbreviations, then
// generates speech in 80 ms frames. It needs no phonemizer.
const file = (path) =>
  models.phonon.assets.find((a) => a.path.endsWith(path)).url;
const bytes = async (url) =>
  new Uint8Array(await (await fetch(url)).arrayBuffer());

// Speech is sampled, so a rare take stops early or rambles. Reading takes
// roughly 0.03–0.2 s per character; a take outside that is recorded again.
export function plausible(text, seconds) {
  const letters = (text.match(/[\p{L}\p{N}]/gu) || []).length;
  return seconds >= letters * 0.03 && seconds <= 2.5 + letters * 0.2;
}

export async function createAdapter() {
  const base = new URL("/runtime/phonon/", self.location.origin).href;
  const wasm = await import(/* @vite-ignore */ `${base}phonon_tts.js`);
  await wasm.default({ module_or_path: `${base}phonon_tts_simd_bg.wasm` });
  const [weights, tokenizer, config] = await Promise.all(
    ["model.q8.gguf", "tokenizer.json", "config.json"].map((name) =>
      bytes(file(name)),
    ),
  );
  const model = await wasm.Model.load(
    weights,
    tokenizer,
    config,
    "q8",
    "en",
    null,
    [],
    "cpu",
  );
  const rate = model.sample_rate(),
    voices = new Map();
  async function speak(text, voice, seed) {
    if (!voices.has(voice))
      voices.set(
        voice,
        model.add_voice(await bytes(file(`${voice}.safetensors`))),
      );
    const frames = [];
    model.start_generation(voices.get(voice), text, 0.3, BigInt(seed));
    while (model.next_chunk() !== undefined)
      for (;;) {
        const frame = await model.generation_step();
        if (frame === undefined) break;
        frames.push(frame);
      }
    const samples = new Float32Array(frames.reduce((n, f) => n + f.length, 0));
    let offset = 0;
    for (const frame of frames) {
      samples.set(frame, offset);
      offset += frame.length;
    }
    return samples;
  }
  return {
    async synthesize({ text: written, voice }) {
      const text = spokenEnglish(written);
      let samples;
      for (let seed = 1; seed <= 3; seed++) {
        samples = await speak(text, voice, seed);
        if (plausible(text, samples.length / rate)) break;
      }
      return { samples, sampleRate: rate };
    },
    async dispose() {
      try {
        model.free();
      } catch (error) {
        if (!isWasmAbort(error)) throw error;
      }
    },
  };
}
