import { test, expect } from "@playwright/test";
import {
  controlledByServiceWorker,
  fixture,
  toLibrary,
  upload,
  books,
} from "./helpers";

test("the front page is not reloaded while the app is stored on a first visit", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await page.evaluate(() => (window.untouched = true));
  const app = await context.newPage();
  await app.goto("/app/");
  await app.evaluate(() => navigator.serviceWorker.ready);
  await app.waitForFunction(async () => {
    const { active } = await navigator.serviceWorker.ready;
    return active.state === "activated";
  });
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => window.untouched)).toBe(true);
});

test("reading, search and saved books work offline and send nothing anywhere", async ({
  page,
  context,
}) => {
  const requests = [];
  const errors = [];
  page.on("request", (r) => {
    const path = new URL(r.url()).pathname;
    if (r.method() !== "GET" || path.startsWith("/api"))
      requests.push(`${r.method()} ${path}`);
  });
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/app/");
  await expect(
    page.getByRole("heading", { name: "Add a book to start reading." }),
  ).toBeVisible();
  for (const name of [
    "sample-epub3.epub",
    "native-text.pdf",
    "sample-es.epub",
  ]) {
    await upload(page, fixture(name));
    await toLibrary(page);
  }
  await expect(page.locator(".shelf-book")).toHaveCount(3);
  const [english] = (await books(page)).filter((b) => b.language === "en");
  await page
    .getByRole("button", { name: `Open book · ${english.title}` })
    .last()
    .click();
  await page.getByRole("tab", { name: "Search", exact: true }).click();
  await page
    .getByPlaceholder("Find a phrase, a place, a character…")
    .fill("lantern");
  await expect(page.locator(".search-hits article").first()).toBeVisible();
  // A reload opens the same book again.
  await page.reload();
  await page.getByRole("button", { name: "Back to library" }).click();
  await expect(page.locator(".shelf-book")).toHaveCount(3);
  // Let the service worker install the shell before going offline.
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForTimeout(1000);
  await controlledByServiceWorker(page);
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator(".shelf-book")).toHaveCount(3);
  await page
    .getByRole("button", { name: `Open book · ${english.title}` })
    .last()
    .click();
  await expect(page.locator(".sentence").first()).toBeVisible();
  await page.getByRole("tab", { name: "Search", exact: true }).click();
  await page
    .getByPlaceholder("Find a phrase, a place, a character…")
    .fill("lantern");
  await expect(page.locator(".search-hits article").first()).toBeVisible();
  expect(requests).toEqual([]);
  expect(errors).toEqual([]);
});

test("the introduction page is never a stale copy, and still opens offline", async ({
  page,
  context,
}) => {
  await page.goto("/app/");
  await controlledByServiceWorker(page);
  await page.goto("/");
  await context.route(
    (url) => url.pathname === "/",
    async (route) => {
      const response = await route.fetch();
      const body = (await response.text()).replace(
        "<h1>Read it, or",
        "<h1>Newer:",
      );
      await route.fulfill({ response, body });
    },
  );
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Newer:");
  await context.unrouteAll();
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Newer:");
});
