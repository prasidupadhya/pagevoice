// Captures the landing-page and social-preview screenshots from the real app.
// It imports a public-domain EPUB, opens the reader and starts narration with the
// real on-device voice, which is fetched from Hugging Face on the first run.
//
//   npm run build && npm run preview   (in another terminal)
//   node scripts/capture-screenshots.mjs [http://127.0.0.1:4173]
import { chromium } from "@playwright/test";
import { fileURLToPath } from "node:url";

const base = process.argv[2] || "http://127.0.0.1:4173";
const book = fileURLToPath(
  new URL("../../rag/eval/books/wilde.epub", import.meta.url),
);
const out = (name) =>
  fileURLToPath(new URL(`../public/${name}`, import.meta.url));

const browser = await chromium.launch({
  args: ["--autoplay-policy=no-user-gesture-required"],
});
const context = await browser.newContext({
  viewport: { width: 1600, height: 1000 },
  deviceScaleFactor: 2,
  colorScheme: "light",
  reducedMotion: "reduce",
  locale: "en-US",
});
const page = await context.newPage();
page.on("pageerror", (e) => console.error("Page error:", e.message));

const theme = async (name) => {
  await page.getByRole("button", { name: "Display" }).click();
  await page.getByRole("radio", { name }).check();
  await page.keyboard.press("Escape");
  await page.evaluate(() => document.activeElement.blur());
  await page.mouse.move(0, 0);
};
const capture = (name, scale, quality) =>
  page.screenshot({
    path: out(`screenshots/${name}.jpg`),
    type: "jpeg",
    quality,
    scale,
  });

await page.goto(`${base}/app/`);
await page.getByLabel("Choose a file", { exact: true }).setInputFiles(book);
await page.getByRole("button", { name: "Open", exact: true }).click();
await page.locator(".sentence").nth(4).click();
await page
  .getByRole("button", { name: "Listen from here · 5", exact: true })
  .click();
await page.locator(".sentence.speaking").waitFor({ timeout: 600000 });
// Hold the picture on one sentence, with some audio ready ahead of it.
await page.getByRole("button", { name: "Pause", exact: true }).click();
await page.waitForTimeout(8000);
await page.mouse.move(0, 0);

for (const [name, suffix] of [
  ["Night", "-dark"],
  ["Light", ""],
]) {
  await page.setViewportSize({ width: 1600, height: 1000 });
  await theme(name);
  await capture(`reader-desktop${suffix}`, "css", 84);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(".player-now").click();
  await page.mouse.move(0, 0);
  await page.evaluate(() => document.activeElement.blur());
  await page.waitForTimeout(400);
  await capture(`reader-mobile${suffix}`, "device", 80);
}
// The social image is the introduction page as a first visitor sees it.
const visitor = await browser.newPage({
  viewport: { width: 1200, height: 630 },
  colorScheme: "light",
  reducedMotion: "reduce",
});
await visitor.goto(base);
await visitor.evaluate(() => document.fonts.ready);
await visitor.screenshot({ path: out("og-image.png") });

// The icons are drawn from favicon.svg.
for (const size of [192, 512]) {
  await page.setViewportSize({ width: size, height: size });
  await page.goto(`${base}/favicon.svg`);
  await page.screenshot({ path: out(`icon-${size}.png`), scale: "css" });
}
await browser.close();
