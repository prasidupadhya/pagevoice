import { test, expect } from "@playwright/test";
import {
  controlledByServiceWorker,
  fixture,
  cachedCDN,
  toLibrary,
  upload,
  books,
} from "./helpers";

test("scanned PDF OCR runs locally and after language data is cached offline", async ({
  page,
  context,
}) => {
  page.on("console", (m) => {
    if (["error", "warning"].includes(m.type()))
      console.log(m.type(), m.text());
  });
  await cachedCDN(page);
  await page.goto("/app/");
  await expect(page.locator(".empty-room")).toBeVisible();
  await upload(page, fixture("scanned-reader.pdf"));
  await expect
    .poll(
      async () => {
        if (await page.locator(".error-banner").count())
          throw Error(await page.locator(".error-banner").innerText());
        return page.locator(".reader").count();
      },
      { timeout: 90000 },
    )
    .toBe(1);
  const [book] = await books(page);
  expect(book.language).toBe("en");
  expect(book.chapters.flatMap((c) => c.sentences).join(" ")).toContain(
    "Maria opened a book",
  );
  await controlledByServiceWorker(page);
  await context.setOffline(true);
  await page.reload();
  await toLibrary(page);
  await expect(page.locator(".shelf-book")).toHaveCount(1);
  await upload(page, fixture("scanned-reader.pdf"));
  await toLibrary(page);
  await expect(page.locator(".shelf-book")).toHaveCount(2);
  expect(
    (await books(page))[1].chapters.flatMap((c) => c.sentences).join(" "),
  ).toContain("birds in the garden");
});

test.describe("before the service worker is running", () => {
  test.use({ serviceWorkers: "block" });

  test("a scanned PDF can be the first book of a new visitor", async ({
    page,
  }) => {
    await cachedCDN(page);
    await page.goto("/app/");
    await upload(page, fixture("scanned-reader.pdf"));
    await expect(page.locator(".error-banner")).toHaveCount(0);
    await expect(page.locator(".reader")).toContainText("Maria opened a book");
  });
});
