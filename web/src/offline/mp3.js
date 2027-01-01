// Saves narration as MP3 with LAME, compiled to WebAssembly. It runs here like
// everything else: the audio is not sent anywhere.
import { createEncoder } from "wasm-media-encoders";
import lame from "wasm-media-encoders/wasm/mp3?url";

const utf16 = (text) => {
  const bytes = new Uint8Array(2 + text.length * 2 + 2),
    view = new DataView(bytes.buffer);
  view.setUint16(0, 0xfffe);
  for (let i = 0; i < text.length; i++)
    view.setUint16(2 + i * 2, text.charCodeAt(i), true);
  return bytes;
};
const ascii = (text) => Uint8Array.from(text, (c) => c.charCodeAt(0));
/** ID3v2.3 tags, which music and audiobook players show. */
export async function id3({ title, album, artist, track, cover }) {
  const frames = [];
  const frame = (name, ...parts) => {
    const size = parts.reduce((n, p) => n + p.length, 0),
      head = new Uint8Array(10);
    head.set(ascii(name));
    new DataView(head.buffer).setUint32(4, size);
    frames.push(head, ...parts);
  };
  for (const [name, text] of [
    ["TIT2", title],
    ["TALB", album],
    ["TPE1", artist],
    ["TRCK", track],
    ["TCON", "Audiobook"],
  ])
    if (text) frame(name, Uint8Array.of(1), utf16(text));
  if (cover)
    frame(
      "APIC",
      // ISO-8859-1, the type, "front cover", and no description.
      Uint8Array.of(0),
      ascii(`${cover.type}\0`),
      Uint8Array.of(3, 0),
      new Uint8Array(await cover.arrayBuffer()),
    );
  const size = frames.reduce((n, p) => n + p.length, 0);
  return new Blob([
    ascii("ID3"),
    Uint8Array.of(3, 0, 0),
    // Seven bits of the size in each byte.
    Uint8Array.of(...[21, 14, 7, 0].map((bits) => (size >> bits) & 127)),
    ...frames,
  ]);
}

/** One MP3 from the WAV files of a section's sentences, in order. */
export async function encodeMp3(clips, tags) {
  const encoder = await createEncoder("audio/mpeg", lame),
    parts = [await id3(tags)];
  let rate;
  for (const clip of clips) {
    const wav = new DataView(await clip.arrayBuffer());
    if (!rate) {
      rate = wav.getUint32(24, true);
      encoder.configure({ sampleRate: rate, channels: 1, bitrate: 64 });
    }
    if (wav.getUint32(24, true) !== rate) throw Error("mixedSampleRates");
    const samples = new Float32Array((wav.byteLength - 44) / 2);
    for (let i = 0; i < samples.length; i++)
      samples[i] = wav.getInt16(44 + i * 2, true) / 32768;
    // The encoder reuses its buffer, so the bytes are copied.
    parts.push(encoder.encode([samples]).slice());
  }
  parts.push(encoder.finalize().slice());
  return new Blob(parts, { type: "audio/mpeg" });
}
