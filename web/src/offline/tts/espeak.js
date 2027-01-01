// eSpeak NG, as built for Piper (piper-phonemize), with every language's data.
// It turns text into phonemes. The files come from a pinned npm package and are
// served by this site.
let ready;
export function espeak(
  base = new URL("/runtime/piper/", self.location).href,
  load = (script) => import(/* @vite-ignore */ script),
) {
  ready ||= (async () => {
    const file = (name) => fetch(`${base}${name}`).then((r) => r.arrayBuffer()),
      [{ default: create }, code, data] = await Promise.all([
        load(`${base}piper_phonemize.js`),
        file("piper_phonemize.wasm").then((bytes) =>
          WebAssembly.compile(bytes),
        ),
        file("piper_phonemize.data"),
      ]);
    /** One line per sentence: { phonemes: [...], phoneme_ids: [...] }. */
    return async (text, voice) => {
      const lines = [],
        // Each run leaves memory behind, and the memory cannot grow: after some
        // 150 sentences it was full. A new instance takes a few milliseconds.
        module = await create({
          noInitialRun: true,
          getPreloadedPackage: () => data,
          instantiateWasm(imports, done) {
            WebAssembly.instantiate(code, imports).then(done);
            return {};
          },
          print: (line) => lines.push(JSON.parse(line)),
          printErr: () => {},
        });
      module.callMain([
        "-l",
        voice,
        "--input",
        JSON.stringify([{ text }]),
        "--espeak_data",
        "/espeak-ng-data",
      ]);
      return lines;
    };
  })().catch((error) => {
    ready = undefined;
    throw error;
  });
  return ready;
}
