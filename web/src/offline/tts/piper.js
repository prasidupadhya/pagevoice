import { boundedSynthesis } from "./bounded";
import { modelFor } from "../engines";
import { espeak } from "./espeak";
import { openModel, runtime, voiceFile } from "./ort";
// Piper (VITS) voices. Text becomes phoneme ids with the eSpeak NG phonemizer
// that Piper itself uses, built for the web.
export async function createAdapter() {
  const [ort, phonemize] = await Promise.all([runtime(), espeak()]);
  const loaded = new Map();
  async function load(name) {
    if (!loaded.has(name))
      loaded.set(name, {
        config: await (await voiceFile(name, ".onnx.json")).json(),
        session: await openModel(name, ".onnx"),
      });
    return loaded.get(name);
  }
  const int64 = (values) =>
    new ort.Tensor("int64", BigInt64Array.from(values, BigInt), [
      1,
      values.length,
    ]);
  return {
    async synthesize({ text, voice }) {
      const speaker = voice.split(":")[1] || "0",
        { config, session } = await load(modelFor(voice));
      const samples = await boundedSynthesis(text, async (part) => {
        const ids = phonemize(part, config.espeak.voice).flatMap(
          (line) => line.phoneme_ids || [],
        );
        if (!ids.length) throw Error("phonemizerFailed");
        // Long inputs make VITS memory grow quickly; split them like Kokoro.
        if (ids.length > 1000) throw Error("tokenLimit");
        const { noise_scale, length_scale, noise_w } = config.inference;
        const feeds = {
          input: int64(ids),
          input_lengths: new ort.Tensor(
            "int64",
            BigInt64Array.of(BigInt(ids.length)),
            [1],
          ),
          scales: new ort.Tensor(
            "float32",
            Float32Array.of(noise_scale, length_scale, noise_w),
            [3],
          ),
        };
        if (config.num_speakers > 1)
          feeds.sid = new ort.Tensor(
            "int64",
            BigInt64Array.of(BigInt(speaker)),
            [1],
          );
        const result = await session.run(feeds);
        return Float32Array.from(result.output.data);
      });
      return { samples, sampleRate: config.audio.sample_rate };
    },
    async dispose() {
      for (const { session } of loaded.values()) await session.release();
      loaded.clear();
    },
  };
}
