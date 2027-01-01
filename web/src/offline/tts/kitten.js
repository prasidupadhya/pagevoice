import { boundedSynthesis } from "./bounded";
import { espeak } from "./espeak";
import { openModel, runtime, voiceFile } from "./ort";
import { spokenText } from "./spoken";
import { voiceById } from "../engines";
import models from "../model-assets.json";
// Kitten TTS 2 Nano (Apache-2.0), 15 million parameters, quantized to 8 bits.
// It reads eSpeak NG's phonemes. Each language has its own small model.
const RATE = 24000,
  STYLES = 510,
  STYLE = 256,
  // Longer input loses its rhythm; the sentence is split instead.
  LIMIT = 350;
// What eSpeak NG, as built here, calls each language's voice.
const ESPEAK = {
  es: "es",
  fr: "fr",
  de: "de",
  it: "it",
  pt: "pt-br",
  ru: "ru",
  hi: "hi",
};

// The model writes diphthongs and affricates as one symbol.
const SYMBOLS = {
  aɪ: "I",
  aʊ: "W",
  dʒ: "ʤ",
  eɪ: "A",
  oʊ: "O",
  əʊ: "Q",
  tʃ: "ʧ",
  ɔɪ: "Y",
  dz: "ʣ",
  ts: "ʦ",
};
/** eSpeak NG phonemes in the model's alphabet. */
export const kittenPhonemes = (lines, language) =>
  lines
    .map((line) => (line.phonemes || []).join(""))
    .join(" ")
    .normalize("NFD")
    .replace(/c\u0327/gu, "ç")
    // Russian sounds the model knows by their nearest neighbour.
    .replace(/ɭ/gu, "l")
    .replace(/ɵ/gu, "ø")
    .replace(/aɪ|aʊ|dʒ|eɪ|oʊ|əʊ|tʃ|ɔɪ|dz|ts/gu, (pair) =>
      // French says "trente-six" with two sounds.
      language === "fr" && /[sz]$/u.test(pair) ? pair : SYMBOLS[pair],
    )
    .replace(/[-¿¡«»]/gu, "")
    // eSpeak NG leaves out the space between two sentences.
    .replace(/([.!?;:,…])(?=[^\s.!?;:,…])/gu, "$1 ")
    .trim();

/** The values of an .npy file with 32-bit floats. */
const numbers = (file) =>
  new Float32Array(file.slice(10 + new DataView(file).getUint16(8, true)));

export async function createAdapter() {
  const [ort, phonemize, { default: JSZip }] = await Promise.all([
    runtime(),
    espeak(),
    import("jszip"),
  ]);
  const loaded = new Map();
  const load = (model) => {
    if (!loaded.has(model))
      loaded.set(
        model,
        Promise.all([
          openModel(models[model].assets, ".onnx"),
          voiceFile(models[model].assets, "vocab.json").then((r) => r.json()),
          voiceFile(models[model].assets, ".npz").then(async (r) =>
            JSZip.loadAsync(await r.arrayBuffer()),
          ),
        ]).catch((error) => {
          loaded.delete(model);
          throw error;
        }),
      );
    return loaded.get(model);
  };
  return {
    async synthesize({ text, voice }) {
      const { model, locale } = voiceById(voice),
        language = locale.split("-")[0],
        [session, vocab, voices] = await load(model),
        // A voice has one style for each input length.
        styles = numbers(
          await voices.file(`${voice}.npy`).async("arraybuffer"),
        );
      const samples = await boundedSynthesis(
        spokenText(text, language),
        async (part) => {
          const ids = [
            ...kittenPhonemes(
              await phonemize(part, ESPEAK[language]),
              language,
            ),
          ]
            .map((symbol) => vocab[symbol])
            .filter((id) => id !== undefined);
          if (!ids.length) throw Error("phonemizerFailed");
          if (ids.length > LIMIT) throw Error("tokenLimit");
          const input = BigInt64Array.from([0, ...ids, 10, 0], BigInt),
            style = Math.min(input.length - 1, STYLES - 1) * STYLE;
          const { waveform, durations } = await session.run({
            input_ids: new ort.Tensor("int64", input, [1, input.length]),
            style: new ort.Tensor(
              "float32",
              styles.slice(style, style + STYLE),
              [1, STYLE],
            ),
            speed: new ort.Tensor("float32", Float32Array.of(1), [1]),
          });
          // The last symbol only ends the text, and often sounds like a click.
          const frames = Array.from(durations.data, Number),
            perFrame =
              waveform.data.length / frames.reduce((n, frame) => n + frame, 0),
            tail = Math.max(0, frames.at(-1) - 1) * Math.round(perFrame);
          return Float32Array.from(
            waveform.data.subarray(0, waveform.data.length - tail),
          );
        },
      );
      return { samples, sampleRate: RATE };
    },
    async dispose() {
      for (const parts of loaded.values())
        await parts.then(([session]) => session.release()).catch(() => {});
      loaded.clear();
    },
  };
}
