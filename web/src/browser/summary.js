import { foldSearchText, queryTerms } from "./search";
import { EVERYDAY } from "./everyday";
import { secondsOf } from "../offline/format";

// A summary is made of the book's own sentences; none is written here. Each one is
// weighed by how much of the text it covers that the sentences before it did not,
// for the time it takes. The result is one order, so a shorter summary is always a
// part of a longer one.

// Openings that point at a sentence which may have been left out.
const POINTING = Object.fromEntries(
  Object.entries({
    en: "he she it they this that these those his her their its but and so or nor then yet for him them such which there",
    es: "el ella ello ellos ellas esto eso este ese esta esa aquel aquella su sus pero y o entonces asi luego tambien tampoco ademas",
    fr: "il elle ils elles ce cela ceci cet cette ces son sa ses leur leurs mais et ou donc alors puis aussi",
    de: "er sie es dies dieser diese dieses sein seine ihr ihre aber und oder also dann da so doch denn",
    it: "egli ella lui lei esso essa essi questo questa quello quella suo sua ma e o allora poi cosi anche pero",
    pt: "ele ela eles elas isto isso este esta esse essa aquele aquela seu sua mas e ou entao assim tambem",
    hi: "वह वे यह ये उस उसने उसके उसकी उन उन्होंने इस लेकिन और या फिर तो पर मगर तब",
    ne: "ऊ उनी उनले उसले उसको यो त्यो ती यी तर अनि र वा त्यसपछि",
  }).map(([language, words]) => [
    language,
    new Set(foldSearchText(words).split(" ")),
  ]),
);
const TOPICS = 6,
  TWO_NAMES = /^\p{Lu}\S* \p{Lu}/u;
const WORDS = /[\p{L}\p{M}]+/gu,
  QUOTES = /["“”„«»]/gu,
  QUESTION = /\?["”»“'’)\s]*$/u,
  // It starts in the middle, or has no end: a title, a greeting, a cut line.
  FRAGMENT = /^[\s"“„«»‘'(—–-]*\p{Ll}|[^.!?…।॥"“”«»'’)\]\s][\s]*$/u,
  // An aside, something that only announces what follows, and verse.
  ASIDE = /^\s*[([]|:\s*$|\S\s*\n\s*\S/u,
  NAME = /[\p{Ll},;] \p{Lu}\p{L}/u;

/** Which sentences someone in the book speaks. A quotation can go on over several
 * sentences, but it starts anew in every paragraph. */
function speechIn({ sentences, paragraphs = [] }) {
  const starts = new Set(paragraphs);
  let open = false,
    line = false;
  return sentences.map((text, s) => {
    if (s === 0 || starts.has(s)) {
      open = false;
      line = /^\s*[‘'—–]/u.test(text);
    }
    const marks = text.match(QUOTES)?.length || 0,
      spoken = open || line || marks > 0;
    if (marks % 2) open = !open;
    return spoken;
  });
}

/** How well a sentence stands on its own, whatever it is about. */
function standing(text, spoken, place, language) {
  let value = spoken ? 0.5 : 1;
  if (text.length < 50) value *= 0.25;
  if (FRAGMENT.test(text)) value *= 0.25;
  if (ASIDE.test(text)) value *= 0.5;
  if (QUESTION.test(text)) value *= 0.7;
  // Every German noun has a capital letter.
  if (language !== "de" && NAME.test(text)) value *= 1.3;
  // Chapters say where they begin, and end on what they were leading to.
  if (place < 0.05) value *= 1.2;
  if (place > 0.93) value *= 1.4;
  return value;
}

// The first letters stand for all the forms of a word.
const stem = (word) => word.slice(0, 6);
const termsOf = (text, language) => [
  ...new Set(
    queryTerms(text, language)
      .filter((word) => !/\d/u.test(word))
      .map(stem),
  ),
];

/** What is still to be covered: a word counts less each time it comes back. */
function coverage(sentences, weightOf) {
  const counts = new Map(),
    used = new Map();
  for (const { terms } of sentences)
    for (const term of terms) counts.set(term, (counts.get(term) || 0) + 1);
  const weights = new Map(
    [...counts].map(([term, n]) => [term, n < 2 ? 0 : n * weightOf(term)]),
  );
  return {
    weights,
    gain: ({ terms }) =>
      terms.reduce((sum, term) => {
        const n = used.get(term) || 0;
        return sum + weights.get(term) * (Math.sqrt(n + 1) - Math.sqrt(n));
      }, 0),
    cover: ({ terms }) =>
      terms.forEach((term) => used.set(term, (used.get(term) || 0) + 1)),
  };
}

/** Puts the sentences of a section in the order in which they are worth reading. */
function rank(sentences, weightOf) {
  const { gain, cover } = coverage(sentences, weightOf),
    left = new Map(sentences.map((s) => [s, Infinity])),
    taken = new Set(),
    order = [];
  while (left.size) {
    let best,
      most = -1;
    // A gain only gets smaller, so one that was too small before still is.
    for (const [s, before] of left) {
      if (before <= most) continue;
      const value = (gain(s) * s.standing) / (s.seconds + 3);
      left.set(s, value);
      const now = s.pointing && !taken.has(s.sentence - 1) ? value / 2 : value;
      if (now > most) [best, most] = [s, now];
    }
    left.delete(best);
    taken.add(best.sentence);
    cover(best);
    order.push(best);
  }
  return order;
}

/** Takes from the sections in turn: what tells most about the book comes first,
 * and every section gets its share of the time. */
function merge(orders, weightOf) {
  const { gain, cover } = coverage(orders.flat(), weightOf),
    queues = orders.map((order, i) => ({
      order,
      at: 0,
      time: 0,
      share:
        Math.sqrt(order.reduce((n, s) => n + s.seconds, 0)) *
        (i === 0 || i === orders.length - 1 ? 1.3 : 1),
    })),
    result = [];
  for (let left = orders.flat().length; left; left--) {
    let best,
      most = -1;
    for (const queue of queues) {
      const s = queue.order[queue.at];
      if (!s) continue;
      const value =
        ((gain(s) * s.standing) / (s.seconds + 6)) *
        (queue.share / (queue.time + 20)) ** 2;
      if (value > most) [best, most] = [queue, value];
    }
    const s = best.order[best.at++];
    best.time += s.seconds;
    cover(s);
    result.push(s);
  }
  return result;
}

/** Weighs the sentences of a book once. The function that comes back sums up one
 * section, or the whole book: its sentences, most telling first, and the words it
 * is mostly about. Nothing is told beyond the place `until`. */
export function summarizer({ language, chapters, analysis }) {
  const everyday = new Set([...(EVERYDAY[language] || [])].map(stem)),
    sections = chapters.map((section, chapter) => {
      const spoken = speechIn(section),
        { sentences } = section;
      return sentences.map((text, sentence) => ({
        chapter,
        sentence,
        seconds: secondsOf(text),
        terms: termsOf(text, language),
        pointing: POINTING[language]?.has(
          foldSearchText(text).match(WORDS)?.[0],
        ),
        standing: standing(
          text,
          spoken[sentence],
          sentence / sentences.length,
          language,
        ),
      }));
    }),
    all = [...sections.keys()],
    content = all.filter(
      (c) =>
        !["front_matter", "back_matter"].includes(analysis?.sections[c]?.kind),
    ),
    spread = new Map();
  for (const sentences of sections)
    for (const term of new Set(sentences.flatMap((s) => s.terms)))
      spread.set(term, (spread.get(term) || 0) + 1);
  const known = (term) => (everyday.has(term) ? 0.3 : 1),
    // Words that few other sections use say what this one is about.
    rare = (term) =>
      known(term) *
      Math.sqrt(Math.log(1 + (sections.length + 1) / spread.get(term)));
  /** The words that carry the most weight, the way they are mostly written. Two
   * that mostly stand together are one name. */
  const topicsOf = (order, weightOf) => {
    const { weights } = coverage(order, weightOf),
      found = new Map(
        [...weights]
          .filter(([term, n]) => n && term.length > 2 && !everyday.has(term))
          .sort((a, b) => b[1] - a[1])
          .slice(0, TOPICS + 2)
          .map(([term]) => [term, { count: 0, forms: new Map() }]),
      ),
      count = (term, form, by) => {
        const topic = found.get(term);
        topic.count += by;
        topic.forms.set(form, (topic.forms.get(form) || 0) + 1);
      },
      pairs = new Map();
    for (const { chapter, sentence } of order) {
      let last;
      for (const word of chapters[chapter].sentences[sentence].match(WORDS) ||
        []) {
        const term = stem(foldSearchText(word)),
          known = found.has(term);
        if (known) count(term, word, 1);
        if (known && last && last !== term) {
          const pair = `${last} ${term}`;
          pairs.set(pair, (pairs.get(pair) || 0) + 1);
        }
        last = known ? term : undefined;
      }
    }
    const written = (term) =>
      [...found.get(term).forms].sort((a, b) => b[1] - a[1])[0][0];
    for (const [pair, together] of [...pairs].sort((a, b) => b[1] - a[1])) {
      const [first, second] = pair.split(" ");
      if (!found.has(first) || !found.has(second)) continue;
      const counts = [found.get(first).count, found.get(second).count],
        name = `${written(first)} ${written(second)}`,
        // Sherlock Holmes is mostly called Holmes.
        of = (TWO_NAMES.test(name) ? Math.min : Math.max)(...counts);
      if (together < 3 || together < of / 2) continue;
      found.get(first).forms = new Map([[name, 1]]);
      found.delete(second);
    }
    return [...found.keys()].slice(0, TOPICS).map(written);
  };
  return ({ chapter, until } = {}) => {
    const orders = (
      chapter !== undefined
        ? [chapter]
        : (content.length ? content : all).filter(
            (c) => !until || c <= until.chapter,
          )
    )
      .map((c) =>
        rank(sections[c], rare).filter(
          (s) => c !== until?.chapter || s.sentence < until.sentence,
        ),
      )
      .filter((order) => order.length);
    if (!orders.length) return { order: [], topics: [] };
    const whole = orders.length > 1,
      order = whole ? merge(orders, known) : orders[0];
    return {
      order: order.map(({ chapter, sentence, seconds }) => ({
        chapter,
        sentence,
        seconds,
      })),
      topics: topicsOf(order, whole ? known : rare),
    };
  };
}
