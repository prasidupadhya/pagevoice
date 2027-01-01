import { beforeEach, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { Blob } from "node:buffer";
import { encodeWav } from "./audio";
import { encodeMp3, id3 } from "./mp3";

vi.mock("wasm-media-encoders/wasm/mp3?url", () => ({
  default: `data:application/wasm;base64,${readFileSync(
    "node_modules/wasm-media-encoders/wasm/mp3.wasm",
  ).toString("base64")}`,
}));
beforeEach(() => vi.stubGlobal("Blob", Blob));

it("writes one MP3 with the book's tags from several sentences", async () => {
  const tone = Float32Array.from(
      { length: 24000 },
      (_, i) => Math.sin(i / 10) / 2,
    ),
    clip = encodeWav(tone, 24000),
    tags = {
      title: "Capítulo 1",
      album: "El Quijote",
      cover: new Blob([Uint8Array.of(255, 216, 255)], { type: "image/jpeg" }),
    },
    file = await encodeMp3([clip, clip, clip], tags),
    bytes = new Uint8Array(await file.arrayBuffer()),
    head = (await id3(tags)).size;
  expect(file.type).toBe("audio/mpeg");
  // The tag's size is written seven bits at a time.
  expect(new TextDecoder().decode(bytes.slice(0, 3))).toBe("ID3");
  expect(bytes.slice(6, 10).reduce((n, b) => n * 128 + b, 0) + 10).toBe(head);
  expect(new TextDecoder("utf-16le").decode(bytes.slice(23, 43))).toBe(
    "Capítulo 1",
  );
  // The audio starts right after it: three seconds at 64 kbps.
  expect([bytes[head], bytes[head + 1] & 0xe0]).toEqual([255, 0xe0]);
  expect((bytes.length - head) / 8000).toBeCloseTo(3, 0);
});

it("does not join sentences of different sample rates", async () => {
  const clip = (rate) => encodeWav(new Float32Array(rate), rate);
  await expect(encodeMp3([clip(24000), clip(22050)], {})).rejects.toThrow(
    "mixedSampleRates",
  );
});
