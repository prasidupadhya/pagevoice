import { expect, test } from "@playwright/test";

const open = async (page) => {
  await page.goto("/app/");
  await page
    .getByRole("button", { name: /Alice’s Adventures/ })
    .last()
    .click();
  await expect(page.locator(".sentence").first()).toBeVisible();
  await page.waitForTimeout(400);
};
const text = (page) => page.locator(".page");
/** The sentence at the top of the page, below the bar. */
const atTop = (page) =>
  text(page).evaluate((el) => {
    const top =
      el.getBoundingClientRect().top +
      parseFloat(getComputedStyle(el).paddingTop) +
      8;
    return [...el.querySelectorAll("[data-sentence]")].find(
      (s) => [...s.getClientRects()].at(-1).bottom > top,
    ).dataset.sentence;
  });

test("the book reads on from one section into the next", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page);
  await page.getByRole("button", { name: /II\. The Pool of Tears/ }).click();
  const second = page.getByRole("heading", { name: /The Pool of Tears/ });
  await expect(second).toBeInViewport();
  const current = page.locator('.contents [aria-current="page"]');
  await expect(current).toContainText("Pool of Tears");
  // Up into the end of the section before, and down again.
  await text(page).hover();
  await page.mouse.wheel(0, -900);
  await expect(current).toContainText("Rabbit-Hole");
  await expect(page.locator(".reader-title")).toContainText("Section 2 of");
  await page.mouse.wheel(0, 900);
  await expect(current).toContainText("Pool of Tears");
  await expect(second).toBeInViewport();
});

test("the place stays when the text is set in another way", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page);
  await page.getByRole("button", { name: /VI\. Pig and Pepper/ }).click();
  await text(page).hover();
  await page.mouse.wheel(0, 2500);
  await page.waitForTimeout(600);
  const place = await atTop(page);
  await page.getByRole("button", { name: "Display" }).click();
  for (const change of ["Larger text", "Larger text", "Larger text"])
    await page.getByRole("button", { name: change }).click();
  await page.getByRole("radio", { name: "Open" }).check();
  await page.getByRole("radio", { name: "Narrow" }).check();
  await expect.poll(() => atTop(page)).toBe(place);
  await page.setViewportSize({ width: 900, height: 700 });
  await expect.poll(() => atTop(page)).toBe(place);
  // It is also where the book opens the next time.
  await page.waitForTimeout(800);
  await page.reload();
  await expect(page.locator(".sentence").first()).toBeVisible();
  await expect.poll(() => atTop(page)).toBe(place);
});

test("on a phone the bars leave while reading on, and come back", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 664 });
  await open(page);
  const bar = page.locator(".reader-bar"),
    play = page.getByRole("button", { name: "Play", exact: true });
  await expect(bar).toBeInViewport();
  // Only what a reader does moves them, not the way to the place.
  await page.waitForTimeout(700);
  await text(page).hover();
  await page.mouse.wheel(0, 500);
  await expect(bar).not.toBeInViewport();
  await expect(play).not.toBeInViewport();
  const before = await atTop(page);
  await page.mouse.wheel(0, -40);
  await expect(bar).toBeInViewport();
  await expect(play).toBeInViewport();
  // The text has not moved by more than the finger did.
  expect(Number(before.split(":")[0])).toBe(
    Number((await atTop(page)).split(":")[0]),
  );
  // Someone with a keyboard gets them by going to them.
  await page.mouse.wheel(0, 500);
  await expect(bar).not.toBeInViewport();
  await page.getByRole("button", { name: "Back to library" }).focus();
  await page.keyboard.press("Tab");
  await expect(bar).toBeInViewport();
});

test("with the keyboard only, the player is a few steps from the text", async ({
  page,
}) => {
  await page.goto("/app/#sample=alice");
  await page.getByRole("button", { name: /II\. The Pool of Tears/ }).click();
  await expect(
    page.getByRole("heading", { name: /The Pool of Tears/, level: 1 }),
  ).toBeInViewport();
  const focused = page.locator(":focus");
  await page.locator(".page").focus();
  await page.keyboard.press("Tab");
  await expect(focused).toHaveAccessibleName(/^Listen from here · 1$/);
  // The arrows go from sentence to sentence, with the same tool.
  await page.keyboard.press("Tab");
  for (let i = 0; i < 12; i++) await page.keyboard.press("ArrowDown");
  await expect(focused).toHaveAccessibleName(/^Bookmark .* · 13$/);
  await expect(focused).toBeInViewport();
  await page.keyboard.press("ArrowUp");
  await expect(focused).toHaveAccessibleName(/ · 12$/);
  let steps = 0;
  while (!(await focused.evaluate((element) => !!element.closest(".player")))) {
    await page.keyboard.press("Tab");
    steps++;
  }
  // With the way back to the last place in between.
  expect(steps).toBeLessThan(5);
});
