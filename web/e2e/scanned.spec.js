import { test, expect } from "@playwright/test";
import {
  controlledByServiceWorker,
  fixture,
  cachedCDN,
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
        return page.locator(".shelf-book").count();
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
  await expect(page.locator(".shelf-book")).toHaveCount(1);
  await upload(page, fixture("scanned-reader.pdf"));
  await expect(page.locator(".shelf-book")).toHaveCount(2, { timeout: 90000 });
  expect(
    (await books(page))[1].chapters.flatMap((c) => c.sentences).join(" "),
  ).toContain("birds in the garden");
});
