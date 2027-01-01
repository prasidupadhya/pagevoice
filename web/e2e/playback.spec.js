import { test, expect } from "@playwright/test";
import { books, fixture, sentenceTool, upload } from "./helpers";

// No voice is downloaded here: the requests for it are held or refused.
async function listen(page) {
  await page.goto("/app/");
  await upload(page, fixture("sample-epub3.epub"));
  const [book] = await books(page);
  await page.getByRole("button", { name: `Open book · ${book.title}` }).click();
  await sentenceTool(page, "Listen from here");
}

test("listening can be paused while the voice is still loading", async ({
  page,
}) => {
  await page.route("https://huggingface.co/**", () => {});
  await listen(page);
  const player = page.getByLabel("Audio player", { exact: true });
  await player.getByRole("button", { name: "Pause", exact: true }).click();
  await expect(player.locator(".player-status")).toHaveText("Paused");
  await expect(
    player.getByRole("button", { name: "Play", exact: true }),
  ).toBeVisible();
});

test("play tries again after the voice could not be fetched", async ({
  page,
}) => {
  let requests = 0;
  await page.route("https://huggingface.co/**", (route) => {
    requests++;
    return route.abort();
  });
  await listen(page);
  await expect(page.locator(".error-banner")).toBeVisible();
  const before = requests;
  expect(before).toBeGreaterThan(0);
  await page
    .getByLabel("Audio player", { exact: true })
    .getByRole("button", { name: "Play", exact: true })
    .click();
  await expect.poll(() => requests).toBeGreaterThan(before);
});

test("the sentence editor says why a sentence could not be read again", async ({
  page,
}) => {
  await page.route("https://huggingface.co/**", (route) => route.abort());
  await page.goto("/app/");
  await upload(page, fixture("sample-epub3.epub"));
  await page.getByRole("button", { name: /^Open book/ }).click();
  await sentenceTool(page, "Edit sentence");
  const editor = page.getByRole("dialog");
  await editor
    .getByRole("button", { name: "Regenerate this sentence", exact: true })
    .click();
  await expect(editor.getByRole("alert")).toBeVisible();
});

test("a book has its own address: reload opens it again and Back leads to the library", async ({
  page,
}) => {
  await page.goto("/app/");
  await upload(page, fixture("sample-epub3.epub"));
  const [book] = await books(page);
  await page.getByRole("button", { name: `Open book · ${book.title}` }).click();
  await expect(page).toHaveTitle(`${book.title} · PageVoice`);
  await page.reload();
  await expect(page.locator(".reader-title strong")).toHaveText(book.title);
  await page.goBack();
  await expect(page.locator(".shelf-book")).toHaveCount(1);
  await expect(page).toHaveTitle("Library · PageVoice");
  await page.goForward();
  await expect(page.locator(".reader")).toBeVisible();
  await page.getByRole("button", { name: "Back to library" }).click();
  await expect(page.locator(".shelf-book")).toHaveCount(1);
});
