/** Text in the encoding it was saved in, unless it says which one that is. */
export function decode(bytes, named) {
  const [a, b] = bytes;
  if (a === 0xff && b === 0xfe)
    return new TextDecoder("utf-16le").decode(bytes);
  if (a === 0xfe && b === 0xff)
    return new TextDecoder("utf-16be").decode(bytes);
  try {
    return new TextDecoder(named || "utf-8", { fatal: true }).decode(bytes);
  } catch {
    // Older files. Nearly every letter of Cyrillic is in the upper half.
    const upper = bytes.filter((byte) => byte >= 0xc0).length;
    return new TextDecoder(
      upper > bytes.length * 0.3 ? "windows-1251" : "windows-1252",
    ).decode(bytes);
  }
}
