import { INITIAL, clean } from "./prose";

/** The left edge of a second text column, or null for a single column. Both
 * sides need several wide lines, so page numbers in a contents list and figures
 * in a table do not count as columns. */
function columnEdge(segments) {
  const extent =
      Math.max(...segments.map((s) => s.end)) -
      Math.min(...segments.map((s) => s.x)),
    wide = segments.filter((s) => s.end > s.x && s.end - s.x >= extent / 4);
  let edge = null,
    most = 4;
  for (const x of new Set(wide.map((s) => Math.floor(s.x)))) {
    const left = wide.filter((s) => s.end <= x).length,
      right = wide.filter((s) => s.x >= x).length,
      fewest = Math.min(left, right);
    if (fewest > most && wide.length - left - right <= fewest) {
      edge = x;
      most = fewest;
    }
  }
  return edge;
}

/** Reads each column from top to bottom. A line across both columns, such as a
 * title, ends the columns above it. */
function readingOrder(segments) {
  const edge = columnEdge(segments);
  if (edge === null) return segments;
  const ordered = [];
  let left = [],
    right = [];
  const flush = () => {
    ordered.push(...readingOrder(left), ...readingOrder(right));
    left = [];
    right = [];
  };
  for (const segment of segments)
    if (segment.end <= edge) left.push(segment);
    else if (segment.x >= edge) right.push(segment);
    else {
      flush();
      ordered.push(segment);
    }
  flush();
  return ordered;
}

/** Separates sideways text, such as a stamp in the margin or a chart's axis
 * label, from a page's horizontal text. A page set entirely sideways is kept. */
export function splitSideways(items) {
  const text = items.filter((item) => item.str?.trim()),
    sideways = text.filter(
      ({ transform: m }) => m && Math.abs(m[1]) > Math.abs(m[0]),
    );
  return sideways.length * 2 > text.length
    ? { upright: text, sideways: [] }
    : { upright: text.filter((item) => !sideways.includes(item)), sideways };
}

/** A letter as tall as two or three lines, which opens a chapter. */
function takeInitial(pieces) {
  const heights = pieces.map((p) => p.height).sort((a, b) => a - b),
    usual = heights[Math.floor(heights.length / 2)],
    initial = pieces.find(
      (p) =>
        /^["“‘'«„]?\p{L}$/u.test(p.text.trim()) &&
        p.height > usual * 1.7 &&
        pieces.filter(
          (q) =>
            q !== p &&
            q.x > p.x &&
            q.x - p.x < p.height * 2 &&
            q.y > p.y - usual * 0.5 &&
            q.y < p.y + p.height,
        ).length > 1,
    );
  if (!initial) return pieces;
  const rest = pieces.filter((p) => p !== initial),
    beside = rest.filter(
      (q) =>
        q.x > initial.x && q.y < initial.y + initial.height && q.text.trim(),
    ),
    top = Math.max(...beside.map((q) => q.y)),
    [first] = beside
      .filter((q) => Math.abs(q.y - top) < usual * 0.5)
      .sort((a, b) => a.x - b.x);
  return rest.map((q) =>
    q === first
      ? { ...q, text: initial.text.trim() + INITIAL + q.text.trimStart() }
      : q,
  );
}

export function lineGroups(items) {
  const rows = [];
  const pieces = items.map((item) => ({
    text: item.str,
    y: Number(item.transform?.[5] || 0),
    x: Number(item.transform?.[4] || 0),
    width: Number(item.width || 0),
    height: Math.abs(Number(item.height || item.transform?.[3] || 0)),
  }));
  const sorted = takeInitial(pieces).sort((a, b) => b.y - a.y || a.x - b.x);
  for (const item of sorted) {
    let row = rows.at(-1);
    // Raised or lowered text, such as a note number, belongs to its line.
    const reach = Math.max(3, 0.5 * Math.max(row?.height || 0, item.height));
    if (!row || Math.abs(row.y - item.y) >= reach) {
      row = { y: item.y, height: 0, parts: [] };
      rows.push(row);
    }
    if (item.height > row.height) {
      row.height = item.height;
      row.y = item.y;
    }
    row.parts.push(item);
  }
  // Pieces of a line are joined by the space between them on the page: a word
  // set in two styles has none, and a column gap starts a new segment.
  const segments = rows.flatMap((row) => {
    const line = [];
    for (const part of row.parts.sort((a, b) => a.x - b.x)) {
      const last = line.at(-1),
        gap = last?.width ? part.x - last.end : null;
      if (!last || gap > row.height)
        line.push({ ...part, row, end: part.x + part.width });
      else {
        last.text +=
          gap === null || gap > part.height * 0.12
            ? ` ${part.text}`
            : part.text;
        last.width = part.width;
        last.end = Math.max(last.end, part.x + part.width);
      }
    }
    return line;
  });
  const lines = [];
  for (const { row, x, text } of readingOrder(segments)) {
    const last = lines.at(-1);
    if (last?.row === row) last.text += ` ${text}`;
    else lines.push({ row, x, text });
  }
  return lines
    .map(({ row, x, text }) => ({
      text: clean(text),
      x,
      y: row.y,
      height: row.height,
    }))
    .filter((line) => line.text);
}

/** A page's running title without its numbers, which change from page to page. */
export const withoutNumbers = (text) =>
  text.toLocaleLowerCase().replace(/\d+/gu, "#").replace(/\s+/gu, " ");
const FOLIO = /^(?:page\s+)?(?:\d+|[ivxlcdm]+)$/iu;

/** Takes running titles and page numbers off the pages and lists them in each
 * page's warnings. */
export function trimMargins(pages, leading) {
  const count = (map, key) => map.set(key, (map.get(key) || 0) + 1);
  // Titles can stand on two lines, with a number below.
  for (let pass = 0; pass < 3; pass++) {
    const repeated = { top: new Map(), bottom: new Map() },
      offsets = new Map();
    const edges = ({ lines }) =>
      lines.length > 2 ? { top: lines[0], bottom: lines.at(-1) } : {};
    const numbers = (text) =>
      [text.match(/^\d+(?=\s)/u), text.match(/(?<=\s)\d+$/u)].flatMap((m) =>
        m ? [Number(m[0])] : [],
      );
    for (const page of pages)
      for (const [edge, { text }] of Object.entries(edges(page))) {
        if (text.length > 100) continue;
        count(repeated[edge], withoutNumbers(text));
        for (const number of numbers(text)) count(offsets, number - page.page);
      }
    const [offset, seen] = [...offsets].sort((a, b) => b[1] - a[1])[0] || [];
    const isMargin = (page, edge) => {
      const { lines } = page,
        line = edge === "top" ? lines[0] : lines.at(-1),
        next = edge === "top" ? lines[1] : lines.at(-2);
      if (!line || line.text.length > 100) return false;
      if (FOLIO.test(line.text)) return true;
      const times = repeated[edge].get(withoutNumbers(line.text)),
        apart =
          !next ||
          Math.abs(next.y - line.y) > leading * 1.25 ||
          Math.abs(next.height - line.height) > line.height * 0.05;
      return (
        times >= Math.max(3, pages.length * 0.6) ||
        (times >= 3 && apart) ||
        (seen >= Math.max(3, pages.length * 0.2) &&
          apart &&
          numbers(line.text).includes(page.page + offset))
      );
    };
    let found = false;
    for (const page of pages)
      for (const edge of ["top", "bottom"])
        if (isMargin(page, edge)) {
          const line = edge === "top" ? page.lines.shift() : page.lines.pop();
          page.warnings.push(line.text);
          found = true;
        }
    if (!found) return;
  }
}

/** Whether a line starts a paragraph: after a finished sentence, it is indented
 * or stands further below the line above it than lines usually do. */
export function startsParagraph(line, last, leading, medianHeight) {
  if (!last) return false;
  // A heading, or the stars between two scenes.
  const isHeading = ({ text, height }) =>
      height > medianHeight * 1.12 &&
      text.length <= 90 &&
      /^[\p{Lu}\p{N}]/u.test(text) &&
      !/[.,;:]$/u.test(text),
    isBreak = ({ text }) => !/[\p{L}\p{N}]/u.test(text);
  if (
    (isHeading(line) !== isHeading(last) && !/^\p{Ll}/u.test(line.text)) ||
    (isBreak(line) && /[.!?]\P{L}*$/u.test(last.text)) ||
    isBreak(last)
  )
    return true;
  if (!/[.!?:…][\p{Pf}\p{Pe}"'\]]*$/u.test(last.text)) return false;
  const gap = last.y - line.y,
    indent = line.x - last.x;
  return (
    (leading > 0 && gap > leading * 1.3) ||
    (gap > 0 && indent > line.height * 0.8 && indent < line.height * 5)
  );
}
