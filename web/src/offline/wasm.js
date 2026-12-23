// Emscripten engines (Piper, ONNX Runtime) abort with "Aborted(...)", and Rust
// ones (Phonon) stop at an "unreachable" instruction, when their WebAssembly instance fails, for example when memory cannot grow.
// After an abort the instance is unusable and must be discarded.
export const isWasmAbort = (error) =>
  /aborted|out of memory|OOM|unreachable/iu.test(error?.message || "");
