import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { espeak } from "./espeak";

it("still turns text into phonemes after hundreds of sentences", async () => {
  vi.stubGlobal("fetch", async (file) => ({
    arrayBuffer: async () => new Uint8Array(readFileSync(file)).buffer,
  }));
  const phonemize = await espeak(
    "node_modules/@diffusionstudio/piper-wasm/build/",
    async (script) => ({
      // Without `process`, it takes this for a browser.
      default: Function(
        "process",
        `${readFileSync(script)}; return createPiperPhonemize`,
      )(),
    }),
  );
  for (let i = 0; i < 200; i++) await phonemize("No sé qué decir.", "es");
  const [line] = await phonemize("Capítulo uno", "pt-br");
  expect(line.phonemes.join("")).toBe("kˌapˈitulw ˈunʊ");
});
