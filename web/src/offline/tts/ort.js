// ONNX Runtime on WebAssembly, for the Kitten and Juneli voices.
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
/** One of a model's cached files, found by the end of its address. */
export const voiceFile = (files, end) =>
  fetch(files.find((file) => file.url.endsWith(end)).url);
export async function openModel(files, end) {
  const ort = await runtime();
  return ort.InferenceSession.create(
    new Uint8Array(await (await voiceFile(files, end)).arrayBuffer()),
    { executionProviders: ["wasm"] },
  );
}
