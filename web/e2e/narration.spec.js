import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import models from "../src/offline/model-assets.json" with { type: "json" };
import {
  cachedCDN,
  controlledByServiceWorker,
  fixture,
  sentenceTool,
  upload,
  books,
  stats,
  waitPrepared,
} from "./helpers";

const pinned = new Set(
  Object.values(models).flatMap((m) => m.assets.map((a) => a.url)),
);

test("narration runs in the browser: the voice is fetched once, nothing is uploaded, audio is kept", async ({
  page,
  context,
}) => {
  await cachedCDN(page);
  const requests = [],
    errors = [];
  page.on("request", (r) => requests.push(r));
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/app/");
  await upload(page, fixture("sample-epub3.epub"));
  const [book] = await books(page);
  const sentences = book.chapters.flatMap((c) => c.sentences);
  expect(book.settings).toMatchObject({ engine: "local", voice: "hadley" });
  await page.getByRole("button", { name: `Open book · ${book.title}` }).click();
  await sentenceTool(page, "Listen from here");
  await expect(page.locator(".sentence.speaking")).toHaveCount(1, {
    timeout: 180000,
  });
  await waitPrepared(page, sentences.length);
  const records = await stats(page);
  expect(records.length).toBe(sentences.length);
  expect(records.every((r) => r.duration > 0.2)).toBe(true);
  // The only requests that leave this site are GETs for the pinned voice files.
  for (const r of requests) {
    const url = new URL(r.url());
    if (url.protocol === "blob:" || url.protocol === "data:") continue;
    expect(r.method()).toBe("GET");
    // Large files are redirected to the host's own download servers.
    let first = r;
    while (first.redirectedFrom()) first = first.redirectedFrom();
    if (url.origin !== new URL(page.url()).origin)
      expect(pinned.has(first.url())).toBe(true);
  }
  // A section is saved as an MP3 that any player opens.
  await page.getByRole("button", { name: "Show audio options" }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save this section as MP3" }).click();
  const mp3 = await readFile(await (await download).path());
  expect((await download).suggestedFilename()).toMatch(/^\d{3} .+\.mp3$/u);
  expect(mp3.subarray(0, 3).toString()).toBe("ID3");
  expect(mp3.length).toBeGreaterThan(8000);
  // Prepared audio survives a reload, so narration does not start over.
  await page.reload();
  await expect(page.locator(".reader")).toBeVisible();
  expect(Object.keys((await books(page))[0].prepared).length).toBe(
    sentences.length,
  );
  // Once fetched, the voice works offline: a new sentence can be narrated.
  await controlledByServiceWorker(page);
  await sentenceTool(page, "Edit sentence");
  await context.setOffline(true);
  await page
    .getByLabel("Sentence text")
    .fill("A new first line, read offline.");
  await page
    .getByRole("button", { name: "Regenerate this sentence", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0, { timeout: 120000 });
  await expect(page.locator(".error-banner")).toHaveCount(0);
  // The open section's first sentence was replaced and narrated again.
  const edited = (await books(page))[0],
    chapter = edited.chapters.findIndex(
      (c) => c.sentences[0] === "A new first line, read offline.",
    );
  expect(chapter).toBeGreaterThanOrEqual(0);
  expect(edited.prepared[`${chapter}:0`]).toBeTruthy();
  expect(errors).toEqual([]);
});

test("the voice tab offers only voices in the book's language", async ({
  page,
}) => {
  await page.goto("/app/");
  await upload(page, fixture("sample-es.epub"));
  const [book] = await books(page);
  expect(book.settings.voice).toBe("ef_dora");
  await page.getByRole("button", { name: `Open book · ${book.title}` }).click();
  await page.getByRole("tab", { name: "Voice & cast", exact: true }).click();
  const voices = page.locator(".voices li");
  await expect(voices).toHaveCount(3);
  await expect(voices).toContainText(["Dora", "Alex", "Sharvard"]);
  for (const text of await voices.allTextContents())
    expect(text).toContain("European Spanish");
  await expect(page.getByRole("radio", { name: /^Dora/ })).toBeChecked();
});

test("a Spanish book is narrated by Dora, its default Kokoro voice", async ({
  page,
}) => {
  await cachedCDN(page);
  const errors = [],
    logs = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => logs.push(m.text()));
  await page.goto("/app/");
  await upload(page, fixture("sample-es.epub"));
  const [book] = await books(page);
  const sentences = book.chapters.flatMap((c) => c.sentences);
  await page.getByRole("button", { name: `Open book · ${book.title}` }).click();
  await sentenceTool(page, "Listen from here");
  await waitPrepared(page, sentences.length);
  const records = await stats(page);
  // Each sentence is real speech: roughly 0.2–1.5 s per word.
  for (const r of records) {
    const [ch, s] = r.row.split(":").map(Number),
      words = book.chapters[ch].sentences[s].split(/\s+/u).length;
    expect(r.duration).toBeGreaterThan(words * 0.2);
    expect(r.duration).toBeLessThan(words * 1.5 + 1);
  }
  expect((await books(page))[0].settings.voice).toBe("ef_dora");
  expect(logs.filter((l) => /Narration failed|skipped/u.test(l))).toEqual([]);
  expect(errors).toEqual([]);
});
