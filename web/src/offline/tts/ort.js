import models from "../model-assets.json";
// ONNX Runtime on WebAssembly, shared by the Kokoro and Piper voices.
let ready;
export function runtime() {
  ready ||= import("onnxruntime-web/wasm").then((ort) => {
    // Threads need a cross-origin isolated page; one core stays free for it.
    ort.env.wasm.numThreads = self.crossOriginIsolated
      ? Math.max(1, Math.min(4, navigator.hardwareConcurrency - 1))
      : 1;
    ort.env.wasm.proxy = false;
    ort.env.wasm.wasmPaths = "/runtime/ort/";
    return ort;
  });
  return ready;
}
/** A cached voice file of a model, found by the end of its path. */
export const voiceFile = (model, path) =>
  fetch(models[model].assets.find((a) => a.path.endsWith(path)).url);
export async function openModel(model, path) {
  const ort = await runtime();
  return ort.InferenceSession.create(
    new Uint8Array(await (await voiceFile(model, path)).arrayBuffer()),
    { executionProviders: ["wasm"] },
  );
}
