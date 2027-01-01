import { test, expect } from "@playwright/test";
import { books, cachedCDN } from "./helpers";

async function openSummary(page, title) {
  await page.goto("/app/");
  await page.getByRole("button", { name: title }).click();
  await page.getByRole("tab", { name: "Summary", exact: true }).click();
  await expect(page.locator(".summary-text")).toBeVisible();
}
const slider = (page) => page.getByRole("slider", { name: /^Summary in/ });
const sentences = (page) => page.locator(".summary-text a");

test("a section and the whole book are summed up in the book's own sentences", async ({
  page,
}) => {
  await openSummary(page, /Alice’s Adventures/);
  const [book] = await books(page),
    { chapter } = book.position;
  await expect(slider(page)).toHaveAttribute("aria-valuetext", "2 min");
  await expect(page.locator(".summary-topics")).toContainText("Alice");
  const some = await sentences(page).allInnerTexts();
  for (const text of some)
    expect(book.chapters[chapter].sentences.map((s) => s.trim())).toContain(
      text,
    );
  // A longer summary tells all that the shorter one does, in the same order.
  await slider(page).press("End");
  await expect.poll(() => sentences(page).count()).toBeGreaterThan(some.length);
  const more = await sentences(page).allInnerTexts();
  expect(more.filter((text) => some.includes(text))).toEqual(some);

  await page.getByRole("radio", { name: "Whole book" }).check();
  await expect(
    page.locator(".summary h2", { hasText: "The Queen's Croquet-Ground" }),
  ).toBeVisible();
  // The contents list leads to the summary of a section, not to all of it.
  await page
    .getByRole("navigation", { name: "Contents" })
    .getByRole("button", { name: /Pool of Tears/ })
    .click();
  await expect(page.getByRole("radio", { name: "This section" })).toBeChecked();
  await expect(page.locator(".summary-text")).toContainText("Mouse");
  // And each sentence leads to its place.
  const text = await sentences(page).first().innerText();
  await sentences(page).first().click();
  await expect(
    page.locator(".page .sentence-text", { hasText: text }),
  ).toBeInViewport();
});

test("only the summary is read aloud, and the place in the book stays", async ({
  page,
}) => {
  await cachedCDN(page);
  await openSummary(page, /Peter Rabbit/);
  const [{ position }] = await books(page);
  await slider(page).press("Home");
  const told = await sentences(page).allInnerTexts();
  expect(told.length).toBeGreaterThan(2);
  const player = page.getByLabel("Audio player", { exact: true }),
    spoken = page.locator(".summary .lit");
  await player.getByRole("button", { name: "Play", exact: true }).click();
  await expect(spoken).toHaveText(told[0], { timeout: 300000 });
  await player.getByRole("button", { name: "Next sentence" }).click();
  await expect(spoken).toHaveText(told[1], { timeout: 60000 });
  await player.getByRole("button", { name: "Pause", exact: true }).click();
  const [book] = await books(page);
  expect(book.position).toEqual(position);
});

test("after a long break a book offers what happened so far", async ({
  page,
}) => {
  await page.goto("/app/#sample=alice");
  await expect(page.locator(".sentence").first()).toBeVisible();
  await page.getByRole("button", { name: /III\. A Caucus-Race/ }).click();
  await page.waitForTimeout(1500);
  await expect(page.getByText("What happened so far?")).toHaveCount(0);
  // The book was last open five days ago.
  await page.evaluate(async () => {
    const open = indexedDB.open("pagevoice-offline-v1"),
      db = await new Promise((r) => (open.onsuccess = () => r(open.result))),
      store = db.transaction("books", "readwrite").objectStore("books"),
      all = store.getAll();
    await new Promise((r) => (all.onsuccess = r));
    const [book] = all.result;
    book.lastOpened -= 5 * 24 * 3600 * 1000;
    await new Promise((r) => (store.put(book).onsuccess = r));
    db.close();
  });
  await page.reload();
  await page.getByText("What happened so far?").click();
  await expect(page.getByRole("radio", { name: "So far" })).toBeChecked();
  // It tells nothing that is still to come.
  await expect(page.locator(".summary-text")).toContainText("Alice");
  const titles = await page.locator(".summary-text h2").allInnerTexts();
  expect(titles.length).toBeGreaterThan(0);
  for (const title of titles) expect(title).toMatch(/Chapter I{1,3}\./);
});

test("the offer of a summary in new words says what it does first", async ({
  page,
}) => {
  const asked = [];
  page.on("request", (r) => asked.push(r.url()));
  // A graphics chip that could run the model.
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "gpu", {
      value: {
        requestAdapter: async () => ({ features: new Set(["shader-f16"]) }),
      },
    }),
  );
  await page.goto("/app/#sample=alice");
  await page.getByRole("tab", { name: "Summary" }).click();
  await expect(page.locator(".summary-text p").nth(1)).toBeVisible();
  await page.getByRole("radio", { name: "In new words" }).check();
  await expect(page.getByText(/Your book is not sent anywhere/)).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Download the model/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Play", exact: true }),
  ).toBeDisabled();
  // Nothing is fetched before someone asks for it.
  expect(asked.filter((url) => url.includes("huggingface.co"))).toEqual([]);
  await page.getByRole("radio", { name: "In the book's words" }).check();
  await expect(page.locator(".summary-text p").nth(1)).toBeVisible();
});

test("a device that cannot run the model is not offered it", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "gpu", { value: undefined }),
  );
  await page.goto("/app/#sample=alice");
  await page.getByRole("tab", { name: "Summary" }).click();
  await expect(page.locator(".summary-text p").nth(1)).toBeVisible();
  await expect(page.getByRole("radio", { name: "In new words" })).toHaveCount(
    0,
  );
});
