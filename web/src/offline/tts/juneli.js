import { concatenate } from "../audio";
import { voiceById } from "../engines";
import runtimes from "../runtime-assets.json";
import { spokenNepali } from "./nepali";
import { openModel, runtime, voiceFile } from "./ort";
// Juneli by EigenOrbit LLC (CC BY 4.0) reads Nepali straight from its letters.
// Three networks: letters to rhythm and a first sound picture, a step that
// refines the picture, and the picture to frequencies. scripts/shrink-juneli.py
// made the files.
const RATE = 24000,
  FILES = runtimes.juneli,
  SPEAKERS = { female: 0, male: 1 },
  // One of the 15 manners it learned: reading a book aloud.
  BOOK = 3,
  BANDS = 80,
  MEAN = -4.661985874176025,
  SPREAD = 2.3581976890563965,
  STEPS = 4,
  TEMPERATURE = 0.6,
  // Longer input loses its rhythm.
  LIMIT = 120,
  PAUSES = { "।": 0.22, "?": 0.26, "!": 0.22, ",": 0.1 };

const CONSONANTS = [..."कखगघङचछजझञटठडढणतथदधनपफबभमयरलवशषसहळ"],
  SIGNS = new Map(
    [
      "_",
      ...CONSONANTS,
      ...CONSONANTS.map((letter) => `${letter}\u094D`),
      ..."अआइईउऊऋएऐओऔ\u093E\u093F\u0940\u0941\u0942\u0943\u0947\u0948\u094B\u094C\u0901\u0902\u0903 ,।?!",
    ].map((sign, i) => [sign, i]),
  ),
  // Letters it never learned, and the closest it did.
  RESPELLED = [
    [/\u093C|\u200C|\u200D|\u093D/gu, ""],
    [/ॐ/gu, "ओम्"],
    [/\u0945/gu, "\u094Dया"],
    [/ऑ/gu, "अ"],
    [/\u0949/gu, "\u093E"],
  ];
/** The numbers of the letters. A consonant without its vowel is one sign. */
export function signs(text) {
  const spelled = RESPELLED.reduce(
      (value, [from, to]) => value.replace(from, to),
      text.normalize("NFD"),
    )
      .normalize("NFC")
      .replace(/\s+/gu, " ")
      .trim(),
    space = SIGNS.get(" "),
    ids = [space];
  for (const [sign] of spelled.matchAll(/[क-ह]\u094D|./gu)) {
    const id = SIGNS.get(sign);
    if (id !== undefined) ids.push(id);
    else if (!/[\p{L}\p{M}\p{N}]/u.test(sign) && ids.at(-1) !== space)
      ids.push(space);
  }
  if (!/[।?!]$/u.test(spelled)) ids.push(SIGNS.get("।"));
  return [...ids, space];
}

/** What is said in one breath: a sentence, or a part of a long one. */
export function breaths(text) {
  const parts = [];
  for (let rest of text.match(/[^।?!]+[।?!]*/gu) || []) {
    rest = rest.trim();
    while (rest.length > LIMIT) {
      const start = rest.slice(0, LIMIT),
        cut =
          Math.max(start.lastIndexOf(", ", LIMIT) + 1, 0) ||
          Math.max(
            ...["र", "तर", "अनि", "त्यसैले", "किनभने", "भने", "वा"].map((word) =>
              start.lastIndexOf(` ${word} `),
            ),
          ),
        at = cut > LIMIT / 2 ? cut : start.lastIndexOf(" ");
      if (at <= 0) break;
      parts.push(rest.slice(0, at).trim());
      rest = rest.slice(at).trim();
    }
    if (rest) parts.push(rest);
  }
  return parts;
}

const SIZE = 1920,
  HOP = 480,
  // SIZE as a product: the transform is made in this many passes.
  FACTORS = [2, 2, 2, 2, 2, 2, 2, 3, 5],
  turn = (i) => (2 * Math.PI * i) / SIZE,
  COS = Float64Array.from({ length: SIZE }, (_, i) => Math.cos(turn(i))),
  SIN = Float64Array.from({ length: SIZE }, (_, i) => Math.sin(turn(i)));
/** The inverse Fourier transform of one frame (Stockham's method). */
function inverseTransform(re, im) {
  let length = SIZE,
    stride = 1;
  for (const factor of FACTORS) {
    const part = length / factor,
      nextRe = new Float64Array(SIZE),
      nextIm = new Float64Array(SIZE);
    for (let k = 0; k < part; k++)
      for (let u = 0; u < factor; u++)
        for (let v = 0; v < factor; v++) {
          const angle = (stride * u * (k + v * part)) % SIZE,
            cos = COS[angle],
            sin = SIN[angle],
            from = stride * (k + part * v),
            to = stride * (factor * k + u);
          for (let j = 0; j < stride; j++) {
            nextRe[to + j] += re[from + j] * cos - im[from + j] * sin;
            nextIm[to + j] += re[from + j] * sin + im[from + j] * cos;
          }
        }
    [re, im] = [nextRe, nextIm];
    length = part;
    stride *= factor;
  }
  return re;
}
/** Frequencies, frame by frame, to sound: overlapping frames are added up. */
export function soundOf(real, imaginary) {
  const bins = SIZE / 2 + 1,
    frames = real.length / bins,
    sound = new Float32Array(SIZE + HOP * (frames - 1)),
    weight = new Float32Array(sound.length);
  for (let frame = 0; frame < frames; frame++) {
    const re = new Float64Array(SIZE),
      im = new Float64Array(SIZE);
    for (let k = 0; k < bins; k++) {
      re[k] = real[frame * bins + k];
      if (k === 0 || k === SIZE / 2) continue;
      im[k] = imaginary[frame * bins + k];
      re[SIZE - k] = re[k];
      im[SIZE - k] = -im[k];
    }
    const wave = inverseTransform(re, im);
    for (let i = 0; i < SIZE; i++) {
      const hann = (1 - COS[i]) / 2;
      sound[frame * HOP + i] += (wave[i] / SIZE) * hann;
      weight[frame * HOP + i] += hann * hann;
    }
  }
  const edge = (SIZE - HOP) / 2,
    fade = RATE / 100;
  return sound
    .subarray(edge, sound.length - edge)
    .map(
      (value, i, all) =>
        (value / Math.max(weight[edge + i], 1e-3)) *
        Math.min(1, i / fade, (all.length - 1 - i) / fade),
    );
}

/** Random numbers that are the same each time, so a sentence always sounds the
 * same. Mulberry32, shaped into a normal distribution by Box and Muller. */
function noise(length, seed) {
  const random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return Float32Array.from(
    { length },
    () =>
      TEMPERATURE *
      Math.sqrt(-2 * Math.log(1 - random())) *
      Math.cos(2 * Math.PI * random()),
  );
}

export async function createAdapter() {
  const [ort, letters, step, wave, words] = await Promise.all([
      runtime(),
      ...["letters.onnx", "step.onnx", "wave.onnx"].map((name) =>
        openModel(FILES, name),
      ),
      voiceFile(FILES, "words.tsv")
        .then((file) => file.text())
        .then((text) => new Map(text.split("\n").map((l) => l.split("\t")))),
    ]),
    int = (...values) =>
      new ort.Tensor("int64", BigInt64Array.from(values, BigInt), [
        1,
        values.length,
      ]),
    one = (value) =>
      new ort.Tensor("int64", BigInt64Array.of(BigInt(value)), [1]);

  async function say(text, speaker, seed) {
    const { h, mu, ld, c } = await letters.run({
        ids: int(...signs(text)),
        spk: one(speaker),
        sty: one(BOOK),
      }),
      // Each letter's picture lasts as many frames as the letter.
      lengths = Array.from(ld.data, (value) =>
        Math.max(1, Math.round(Math.exp(value) - 1)),
      ),
      frames = lengths.reduce((sum, length) => sum + length, 0),
      stretched = ({ data, dims }) => {
        const width = dims[2],
          out = new Float32Array(frames * width);
        let at = 0;
        lengths.forEach((length, i) => {
          for (let n = 0; n < length; n++, at += width)
            out.set(data.subarray(i * width, (i + 1) * width), at);
        });
        return new ort.Tensor("float32", out, [1, frames, width]);
      },
      hidden = stretched(h),
      mean = stretched(mu),
      picture = noise(frames * BANDS, seed);
    for (let i = 0; i < STEPS; i++) {
      const { v } = await step.run({
        y: new ort.Tensor("float32", picture.slice(), [1, frames, BANDS]),
        t: new ort.Tensor("float32", Float32Array.of(i / STEPS), [1]),
        mu: mean,
        h: hidden,
        c,
      });
      for (let n = 0; n < picture.length; n++) picture[n] += v.data[n] / STEPS;
    }
    const mel = new Float32Array(picture.length);
    for (let frame = 0; frame < frames; frame++)
      for (let band = 0; band < BANDS; band++)
        mel[band * frames + frame] =
          picture[frame * BANDS + band] * SPREAD + MEAN;
    const { re, im } = await wave.run({
      mel: new ort.Tensor("float32", mel, [1, BANDS, frames]),
    });
    return soundOf(re.data, im.data);
  }

  return {
    async synthesize({ text, voice }) {
      const parts = breaths(spokenNepali(text, words)),
        sounds = [];
      for (const [i, part] of parts.entries()) {
        if (i)
          sounds.push(
            new Float32Array(RATE * (PAUSES[parts[i - 1].at(-1)] || 0.08)),
          );
        sounds.push(await say(part, SPEAKERS[voiceById(voice).gender], i + 1));
      }
      return { samples: concatenate(sounds, RATE), sampleRate: RATE };
    },
    async dispose() {
      await Promise.all([letters, step, wave].map((model) => model.release()));
    },
  };
}
