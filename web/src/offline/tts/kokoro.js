import { boundedSynthesis } from "./bounded";
import { espeak } from "./espeak";
import { openModel, runtime, voiceFile } from "./ort";
// Kokoro-82M (Apache-2.0), quantized to 8 bits, reads Spanish from eSpeak NG's
// phonemes, as it was trained.
const RATE = 24000,
  STYLE = 256,
  LIMIT = 510;

/** eSpeak NG phonemes in Kokoro's alphabet, which writes affricates as one symbol. */
export const kokoroPhonemes = (lines) =>
  lines
    .map((line) => (line.phonemes || []).join(""))
    .join(" ")
    .replace(/tʃ/gu, "ʧ")
    .replace(/dʒ/gu, "ʤ")
    .trim();

export async function createAdapter() {
  const [ort, phonemize, session, vocab] = await Promise.all([
    runtime(),
    espeak(),
    openModel("kokoro", ".onnx"),
    voiceFile("kokoro", "tokenizer.json")
      .then((r) => r.json())
      .then((tokenizer) => tokenizer.model.vocab),
  ]);
  const styles = new Map();
  async function style(voice, tokens) {
    if (!styles.has(voice))
      styles.set(
        voice,
        new Float32Array(
          await (await voiceFile("kokoro", `${voice}.bin`)).arrayBuffer(),
        ),
      );
    // A voice has one style for each input length.
    return styles.get(voice).slice(tokens * STYLE, (tokens + 1) * STYLE);
  }
  return {
    async synthesize({ text, voice }) {
      const samples = await boundedSynthesis(text, async (part) => {
        const ids = [...kokoroPhonemes(phonemize(part, "es"))]
          .map((symbol) => vocab[symbol])
          .filter((id) => id !== undefined);
        if (!ids.length) throw Error("phonemizerFailed");
        // Longer input would be cut short; split the sentence instead.
        if (ids.length >= LIMIT) throw Error("tokenLimit");
        const input = BigInt64Array.from([0, ...ids, 0], BigInt);
        const { waveform } = await session.run({
          input_ids: new ort.Tensor("int64", input, [1, input.length]),
          style: new ort.Tensor("float32", await style(voice, ids.length), [
            1,
            STYLE,
          ]),
          speed: new ort.Tensor("float32", Float32Array.of(1), [1]),
        });
        return Float32Array.from(waveform.data);
      });
      return { samples, sampleRate: RATE };
    },
    dispose: () => session.release(),
  };
}
