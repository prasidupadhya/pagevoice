export const bytes = (n) => {
  if (!n) return "0 B";
  const unit = Math.min(3, Math.floor(Math.log(n) / Math.log(1024)));
  return `${(n / 1024 ** unit).toFixed(unit ? 1 : 0)} ${["B", "KB", "MB", "GB"][unit]}`;
};
/** The message key for an error; a full disk has its own browser error type. */
export const errorCode = (error) =>
  error.name === "QuotaExceededError" ? "quotaExceeded" : error.message;
export const duration = (n) => {
  const v = Math.max(0, Math.round(n || 0)),
    pad = (x) => String(x).padStart(2, "0"),
    hours = Math.floor(v / 3600),
    minutes = Math.floor((v % 3600) / 60);
  return hours
    ? `${hours}:${pad(minutes)}:${pad(v % 60)}`
    : `${minutes}:${pad(v % 60)}`;
};
// Every voice reads about fifteen characters a second at normal speed.
export const secondsOf = (text) => text.length / 15;
export const sectionSeconds = ({ sentences }) =>
  sentences.reduce((n, text) => n + secondsOf(text), 0);
/** "12 min" or "3 h 5 min". */
export function timeText(seconds, t) {
  const minutes = Math.max(1, Math.round(seconds / 60));
  return minutes < 60
    ? t("minutes", { n: minutes })
    : t("hours", { h: Math.floor(minutes / 60), m: minutes % 60 });
}
/** A name every file system accepts. */
export const fileName = (title, extension) =>
  `${title
    .replace(/[\p{Cc}/\\:*?"<>|]+/gu, " ")
    .replace(/\s+/gu, " ")
    .trim()
    .slice(0, 120)
    .replace(/[. ]+$/u, "")}.${extension}`;
export function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
// Progress is measured from the detected start of the content, so skipped front
// matter (title pages, contents) does not make a new book look partly read.
export function progressOf(book) {
  // Saved books carry a section outline; the text itself may not be loaded.
  const lengths = book.outline
      ? book.outline.map((c) => c.length)
      : book.chapters.map((c) => c.sentences.length),
    before = (n) => lengths.slice(0, n).reduce((a, b) => a + b, 0),
    start = before(Math.min(book.startChapter || 0, book.position.chapter)),
    total = before(lengths.length) - start;
  if (total <= 0) return 0;
  const read = before(book.position.chapter) + book.position.sentence - start;
  return Math.min(100, Math.max(0, Math.round((read / total) * 100)));
}
export function relativeTime(timestamp, locale, now = Date.now()) {
  const seconds = Math.round((timestamp - now) / 1000),
    format = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  for (const [unit, size] of [
    ["year", 31536000],
    ["month", 2592000],
    ["week", 604800],
    ["day", 86400],
    ["hour", 3600],
    ["minute", 60],
  ])
    if (Math.abs(seconds) >= size)
      return format.format(Math.round(seconds / size), unit);
  return format.format(0, "minute");
}
