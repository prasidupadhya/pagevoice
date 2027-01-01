import { test, expect } from "@playwright/test";
import { books, controlledByServiceWorker, toLibrary } from "./helpers";

test("a sample book opens from the front page, with its pictures", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("link", { name: /Alice/ }).click();
  await expect(
    page.getByRole("heading", { name: /Down the Rabbit-Hole/, level: 1 }),
  ).toBeVisible();
  await expect(page.locator(".page figure img").first()).toBeVisible();
  await expect(page).toHaveURL(/#book=/u);
  await toLibrary(page);
  // The same sample is not added twice.
  await page.goto("/app/#sample=alice");
  await expect(page.locator(".reader")).toBeVisible();
  expect(await books(page)).toHaveLength(1);
});

test("free books are there in other languages, also later on", async ({
  page,
}) => {
  await page.goto("/app/");
  await page.getByRole("radio", { name: "हिन्दी" }).check();
  await page.getByRole("button", { name: /मसाला चाय/u }).click();
  await expect(page.locator(".page figure img").first()).toBeVisible();
  await toLibrary(page);
  await page.getByRole("button", { name: "Add a book" }).click();
  await page.getByRole("button", { name: "Free books" }).click();
  await page.getByRole("radio", { name: "Deutsch" }).check();
  await page.getByRole("button", { name: /Max und Moritz/u }).click();
  await expect(
    page.getByRole("heading", { name: "Das Vorwort", level: 1 }),
  ).toBeVisible();
  expect((await books(page)).map((b) => b.language).sort()).toEqual([
    "de",
    "hi",
  ]);
});

test("the name stays in its place from the front page to the app and back", async ({
  page,
}) => {
  const place = () =>
    page
      .getByRole("link", { name: "PageVoice", exact: true })
      .evaluate((name) => JSON.stringify(name.getBoundingClientRect()));
  for (const width of [360, 820, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    const front = await place();
    await page.locator(".masthead [data-open-app]").click();
    await page.locator(".empty-room").waitFor();
    expect(await place()).toBe(front);
    await page.goto("/licenses/credits.html");
    expect(await place()).toBe(front);
  }
});

test("after adding a book on a phone, the library starts at the top", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await page.goto("/app/");
  await page.getByRole("button", { name: /Peter Rabbit/u }).click();
  await page.locator(".reader").waitFor();
  await toLibrary(page);
  await expect(page.locator(".continue")).toBeVisible();
  await page.waitForTimeout(300); // The browser restores its place late.
  expect(await page.evaluate(() => scrollY)).toBe(0);
});

test("a pasted text becomes a book", async ({ page }) => {
  await page.goto("/app/");
  await page.locator(".empty-room").waitFor();
  await page.evaluate(() => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", "The Sea\n\nIt was blue and deep.");
    document.body.dispatchEvent(
      new ClipboardEvent("paste", { clipboardData, bubbles: true }),
    );
  });
  await expect(page.getByRole("textbox", { name: "Text" })).toHaveValue(
    /It was blue/u,
  );
  await page.getByRole("button", { name: "Add text" }).click();
  await expect(
    page.getByRole("heading", { name: "The Sea", level: 1 }),
  ).toBeVisible();
  await expect(page.locator(".page-text")).toContainText("blue and deep");
});

test("a saved web page opens as its article, and can be read again", async ({
  page,
}) => {
  await page.goto("/app/");
  await page.getByLabel("Choose a file", { exact: true }).setInputFiles({
    name: "page.html",
    mimeType: "text/html",
    buffer: Buffer.from(
      "<title>Tides - A Site</title><nav>Menu</nav><article><h1>Tides</h1><p>They come and go.<script>document.title='no'</script></article>",
    ),
  });
  await expect(
    page.getByRole("heading", { name: "Tides", level: 1 }),
  ).toBeVisible();
  await expect(page.locator(".page-text p")).toHaveText(
    /^\s*They come and go\./u,
  );
  const [book] = await books(page);
  expect(book.chapters).toHaveLength(1);
});

test("files shared with the installed app are added", async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "Only Chromium shares with web apps");
  await page.goto("/app/");
  await controlledByServiceWorker(page);
  await page.evaluate(() => {
    const form = document.createElement("form"),
      input = document.createElement("input"),
      data = new DataTransfer();
    data.items.add(new File(["It was blue."], "the sea.txt"));
    form.action = "/app/share";
    form.method = "POST";
    form.enctype = "multipart/form-data";
    input.type = "file";
    input.name = "files";
    input.files = data.files;
    form.append(input);
    document.body.append(form);
    form.submit();
  });
  await expect(
    page.getByRole("heading", { name: "the sea", level: 1 }),
  ).toBeVisible();
  expect(new URL(page.url()).pathname).toBe("/app/");
});

test("nothing moves while a free book is on its way", async ({ page }) => {
  let arrive;
  const arrived = new Promise((r) => (arrive = r));
  await page.route("**/samples/alice.epub", async (route) => {
    await arrived;
    await route.continue();
  });
  await page.goto("/app/");
  const book = page.getByRole("button", { name: /Lewis Carroll/ }),
    before = await book.boundingBox();
  await book.click();
  await expect(page.getByText(/^Fetching Alice/)).toBeVisible();
  expect(await book.boundingBox()).toEqual(before);
  arrive();
  await expect(page.locator(".sentence").first()).toBeVisible();
  await expect(page.locator("[data-sonner-toast]")).toHaveCount(0);
});

test("a removed book can be brought back, and is gone for good after that", async ({
  page,
}) => {
  await page.goto("/app/#sample=peter-rabbit");
  await expect(page.locator(".sentence").first()).toBeVisible();
  await toLibrary(page);
  const remove = async () => {
    await page.locator(".shelf-grid .icon-button").first().click();
    await page.getByRole("button", { name: "Remove book" }).click();
    await expect(page.locator(".toast")).toContainText("Peter Rabbit");
  };
  await remove();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.locator(".shelf-grid")).toContainText("Peter Rabbit");
  await expect(page.locator(".toast")).toHaveCount(0);
  await remove();
  expect(await books(page)).toHaveLength(1);
  // The offer waits while the pointer rests on it.
  await page.mouse.move(5, 5);
  await expect.poll(() => books(page), { timeout: 15000 }).toHaveLength(0);
});
