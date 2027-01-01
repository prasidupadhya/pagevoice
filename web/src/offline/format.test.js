import { expect, it } from "vitest";
import {
  duration,
  fileName,
  progressOf,
  relativeTime,
  sectionSeconds,
  timeText,
} from "./format";

const book = (position, startChapter = 0) => ({
  startChapter,
  position,
  chapters: [
    { sentences: ["a", "b"] },
    { sentences: ["c", "d", "e", "f"] },
    { sentences: ["g", "h", "i", "j"] },
  ],
});

it("treats a new book positioned at its detected start as unread", () => {
  expect(progressOf(book({ chapter: 1, sentence: 0 }, 1))).toBe(0);
});

it("measures progress from the content start", () => {
  expect(progressOf(book({ chapter: 2, sentence: 0 }, 1))).toBe(50);
  expect(progressOf(book({ chapter: 2, sentence: 4 }, 1))).toBe(100);
});

it("counts front matter when the reader goes back to it", () => {
  expect(progressOf(book({ chapter: 0, sentence: 1 }, 1))).toBe(10);
});

it("handles empty books", () => {
  expect(
    progressOf({ position: { chapter: 0, sentence: 0 }, chapters: [] }),
  ).toBe(0);
});

it("formats relative times", () => {
  const now = Date.UTC(2026, 0, 10);
  expect(relativeTime(now - 2 * 86400000, "en", now)).toBe("2 days ago");
  expect(relativeTime(now - 10000, "en", now)).toBe("this minute");
  expect(relativeTime(now - 3 * 3600000, "es", now)).toBe("hace 3 horas");
});

it("formats durations, adding hours when needed", () => {
  expect(duration(0)).toBe("0:00");
  expect(duration(75.4)).toBe("1:15");
  expect(duration(16287)).toBe("4:31:27");
});

it("says how long a section takes to hear", () => {
  const t = (key, { h, m, n }) =>
    key === "hours" ? `${h} h ${m}` : `${n} min`;
  const section = { sentences: ["a".repeat(900), "b".repeat(1800)] };
  expect(sectionSeconds(section)).toBe(180);
  expect(timeText(180, t)).toBe("3 min");
  expect(timeText(2, t)).toBe("1 min");
  expect(timeText(3599, t)).toBe("1 h 0");
  expect(timeText(11100, t)).toBe("3 h 5");
});

it("names files so that every system accepts them", () => {
  expect(fileName('Who? A/B: "the" \n end...', "mp3")).toBe(
    "Who A B the end.mp3",
  );
});
