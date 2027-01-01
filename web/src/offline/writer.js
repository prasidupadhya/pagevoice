// A small language model on the graphics chip of this device. It is given text and
// writes text: it has no tools, no network and no memory of earlier requests.
import * as ort from "onnxruntime-web/webgpu";
import { Tokenizer } from "@huggingface/tokenizers";

const LAYERS = 28,
  SHAPE = [1, 8, 0, 128];
// It may not go round in circles: no run of this many word pieces twice.
const REPEATED = 10;

const int64 = (values, dims) =>
  new ort.Tensor("int64", BigInt64Array.from(values, BigInt), dims);

/** The likeliest id. Half floats are in the order of their bits, apart from the
 * sign, so they need not be converted. */
function likeliest(bits, barred) {
  let best = -1,
    most = -Infinity;
  for (let id = 0; id < bits.length; id++) {
    const value = bits[id] & 0x8000 ? -(bits[id] & 0x7fff) : bits[id];
    if (value > most && !barred?.has(id)) {
      most = value;
      best = id;
    }
  }
  return best;
}

export async function openWriter(files) {
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = "/runtime/ort-webgpu/";
  const file = (end) => fetch(files.find(({ url }) => url.endsWith(end)).url),
    bytes = async (end) =>
      new Uint8Array(await (await file(end)).arrayBuffer());
  const tokenizer = new Tokenizer(
    await (await file("/tokenizer.json")).json(),
    await (await file("/tokenizer_config.json")).json(),
  );
  const session = await ort.InferenceSession.create(await bytes(".onnx"), {
    executionProviders: ["webgpu"],
    // The memory of the text stays on the chip.
    preferredOutputLocation: "gpu-buffer",
    externalData: [
      { path: "model_q2f16.onnx_data", data: await bytes(".onnx_data") },
    ],
  });
  const encode = (text) => tokenizer.encode(text).ids,
    end = encode("<|im_end|>")[0];

  /** Writes the answer to a request, of no more than `most` word pieces. `enough`
   * is shown the text as it grows, and ends it by returning true. */
  async function write(request, most, enough) {
    const ids = encode(
        `<|im_start|>user\n${request}<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n`,
      ),
      said = new Map(),
      answer = [];
    let past = Object.fromEntries(
        Array.from({ length: LAYERS * 2 }, (_, i) => [
          `${i >> 1}.${i % 2 ? "value" : "key"}`,
          new ort.Tensor("float16", new Uint16Array(0), SHAPE),
        ]),
      ),
      seen = 0;
    const read = async (next) => {
      const feeds = {
        input_ids: int64(next, [1, next.length]),
        attention_mask: int64(Array(seen + next.length).fill(1), [
          1,
          seen + next.length,
        ]),
        // Only what comes after the last word is asked for.
        num_logits_to_keep: int64([1], []),
      };
      for (const name in past) feeds[`past_key_values.${name}`] = past[name];
      const { logits, ...present } = await session.run(feeds);
      for (const name in past) {
        past[name].dispose();
        past[name] = present[`present.${name}`];
      }
      seen += next.length;
      return logits;
    };
    try {
      let next = ids,
        text = "";
      while (answer.length < most) {
        const logits = await read(next),
          data = await logits.getData(true);
        const id = likeliest(
          new Uint16Array(data.buffer, data.byteOffset, data.length),
          said.get(answer.slice(1 - REPEATED).join()),
        );
        if (id === end) break;
        answer.push(id);
        next = [id];
        if (answer.length >= REPEATED) {
          const run = answer.slice(-REPEATED, -1).join();
          said.set(run, (said.get(run) || new Set()).add(id));
        }
        text = tokenizer.decode(answer, { skip_special_tokens: true });
        if (enough(text)) break;
      }
      return text;
    } finally {
      for (const name in past) past[name].dispose();
    }
  }
  return { write };
}
