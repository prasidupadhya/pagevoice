import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { writeFile } from "node:fs/promises";
import { fixture, toLibrary, upload } from "./helpers";
const THEME_NAMES = { light: "Light", sepia: "Paper", dark: "Night" };
async function setTheme(page, theme) {
  await page.getByRole("button", { name: "Display", exact: true }).click();
  await page.getByRole("radio", { name: THEME_NAMES[theme] }).check();
  await page.keyboard.press("Escape");
  await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
  // Let the engine restyle before measuring contrast.
  await page.evaluate(
    () =>
      new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
  );
}
test("shelf and reader work at four sizes and three themes with keyboard dialogs", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/app/");
  await expect(page.locator(".empty-room")).toBeVisible();
  const audits = [];
  for (const theme of ["light", "sepia", "dark"]) {
    await setTheme(page, theme);
    for (const width of [360, 375, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.screenshot({
        path: `test-results/artifacts/empty-${theme}-${width}.png`,
        fullPage: true,
      });
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth,
        ),
      ).toBe(false);
      const report = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
        .analyze();
      audits.push({
        screen: "empty",
        theme,
        width,
        violations: report.violations.map((v) => ({
          id: v.id,
          impact: v.impact,
          nodes: v.nodes.map((n) => ({
            target: n.target,
            summary: n.failureSummary,
          })),
        })),
      });
    }
  }
  for (const name of ["sample-epub3.epub", "native-text.pdf"]) {
    await upload(page, fixture(name));
    await toLibrary(page);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({
    path: "test-results/artifacts/shelf-dark-1440.png",
    fullPage: true,
  });
  await page
    .locator(".shelf-book")
    .first()
    .getByRole("button", { name: /Open book/ })
    .click();
  // A hosted lazy chunk can arrive after the click; audit actual reading text.
  await expect(page.locator(".sentence").first()).toBeVisible();
  for (const theme of ["light", "sepia", "dark"]) {
    await setTheme(page, theme);
    for (const width of [360, 375, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.screenshot({
        path: `test-results/artifacts/reader-${theme}-${width}.png`,
        fullPage: true,
      });
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth,
        ),
      ).toBe(false);
      const report = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
        .analyze();
      audits.push({
        screen: "reader",
        theme,
        width,
        violations: report.violations.map((v) => ({
          id: v.id,
          impact: v.impact,
          nodes: v.nodes.map((n) => ({
            target: n.target,
            summary: n.failureSummary,
          })),
        })),
      });
    }
  }
  await page.setViewportSize({ width: 375, height: 900 });
  await page.getByRole("button", { name: "Contents", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Contents" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Contents" })).toHaveCount(0);
  await page.setViewportSize({ width: 1440, height: 900 });
  // Open from the keyboard: focus must return to the trigger on Escape.
  // (Safari does not focus buttons on mouse click, so a click has no trigger.)
  await page
    .getByRole("button", { name: "Keyboard shortcuts", exact: true })
    .focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("button", { name: "Keyboard shortcuts", exact: true }),
  ).toBeFocused();
  // Find in book from the keyboard, then return to reading.
  await page.locator(".sentence-text").first().click();
  await page.keyboard.press("/");
  await expect(
    page.getByRole("searchbox", { name: "Find in book" }),
  ).toBeFocused();
  await page.keyboard.type("lantern");
  await expect(page.locator(".find-count")).toHaveText(/^1 of \d+$/);
  await expect(page.locator(".sentence mark").first()).toHaveText(/lantern/i);
  await page.keyboard.press("Escape");
  await expect(page.locator(".find-bar")).toHaveCount(0);
  await page.getByRole("button", { name: "Display", exact: true }).click();
  await page.getByLabel("Interface language").selectOption("es");
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("button", { name: "Volver a la biblioteca", exact: true }),
  ).toBeVisible();
  await writeFile(
    "test-results/artifacts/accessibility.json",
    JSON.stringify(audits, null, 2),
  );
  expect(audits.flatMap((a) => a.violations)).toEqual([]);
});

test("the public pages are accessible, and the voice sample plays", async ({
  page,
}) => {
  for (const path of ["/", "/404.html", "/licenses/credits.html"])
    for (const width of [360, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(path);
      const { violations } = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
        .analyze();
      expect(violations).toEqual([]);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth,
        ),
      ).toBe(false);
    }
  await page.goto("/");
  await page.getByRole("button", { name: "Play the sample" }).click();
  // The mark moves on when the voice reaches the second sentence.
  await expect(page.locator("blockquote[lang=en] .lit")).toContainText(
    "gilded",
    {
      timeout: 20000,
    },
  );
  const places = () =>
      page
        .locator(".sample blockquote, .sample-bar")
        .evaluateAll((all) =>
          all.map((e) => JSON.stringify(e.getBoundingClientRect())),
        ),
    before = await places();
  expect(before[1]).toBe(before[0]);
  await page.getByRole("button", { name: "Español", exact: true }).click();
  // The passage is typed out and its first sentence marked; nothing moves.
  await expect(page.locator(".sample blockquote[lang=es]")).toBeVisible();
  await expect(page.locator(".sample blockquote[lang=en]")).toBeHidden();
  await expect(page.locator("blockquote[lang=es] .lit")).toContainText(
    "En un lugar de la Mancha",
  );
  await expect(page.locator(".caret")).toBeHidden();
  expect(await places()).toEqual(before);
  await expect(
    page.getByRole("button", { name: "Pause the sample" }),
  ).toBeVisible();
});
