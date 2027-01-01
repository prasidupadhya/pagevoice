import { readFile } from "node:fs/promises";
import JSZip from "jszip";
import { test, expect } from "@playwright/test";
import { books, fixture, sentenceTool, toLibrary, upload } from "./helpers";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);
/** The English sample with a cover image. */
async function coveredBook() {
  const zip = await JSZip.loadAsync(
      await readFile(fixture("sample-epub3.epub")),
    ),
    name = Object.keys(zip.files).find((n) => n.endsWith(".opf")),
    source = await zip.file(name).async("string");
  zip.file(
    name,
    source.replace(
      /<\/(\w+:)?manifest>/u,
      '<item id="cover-art" href="cover.png" media-type="image/png" properties="cover-image"/>$&',
    ),
  );
  zip.file(`${name.replace(/[^/]*$/u, "")}cover.png`, PNG);
  return {
    name: "covered.epub",
    mimeType: "application/epub+zip",
    buffer: await zip.generateAsync({ type: "nodebuffer" }),
  };
}
const importBackup = (page, buffer) =>
  page
    .getByLabel("Import backup", { exact: true })
    .and(page.locator("input"))
    .setInputFiles({ name: "b.zip", mimeType: "application/zip", buffer });

test("a library exported in one browser opens in another", async ({
  browser,
  page,
}) => {
  await page.goto("/app/");
  await upload(page, await coveredBook());
  await toLibrary(page);
  await expect(page.locator(".shelf-book")).toHaveCount(1);
  await upload(page, fixture("sample-es.epub"));
  await toLibrary(page);
  await expect(page.locator(".shelf-book")).toHaveCount(2);
  const [english] = (await books(page)).filter((b) => b.language === "en");
  await page
    .getByRole("button", { name: `Open book · ${english.title}` })
    .last()
    .click();
  await sentenceTool(page, "Bookmark this sentence", 2);
  await expect(page.locator(".toast")).toContainText("Bookmark");
  await page.getByRole("button", { name: "Back to library" }).click();
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export library backup" }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(
    /^pagevoice-library-\d{4}-\d\d-\d\d\.zip$/u,
  );
  const backup = await readFile(await download.path());

  // The file holds the library as data and nothing else.
  const zip = await JSZip.loadAsync(backup, { checkCRC32: true });
  for (const [name, entry] of Object.entries(zip.files)) {
    expect(name).toMatch(/^(?:library\.json|(?:covers|sources)\/[\w-]+)$/u);
    const start = (await entry.async("nodebuffer")).subarray(0, 4).toString();
    if (name.startsWith("covers/")) expect(start).toContain("PNG");
    if (name.startsWith("sources/")) expect(start).toMatch(/^PK/u);
  }

  const other = await browser.newContext({ locale: "en-US" }),
    fresh = await other.newPage(),
    errors = [];
  fresh.on("pageerror", (e) => errors.push(e.message));
  await fresh.goto(new URL("/app/", page.url()).href);
  await fresh.locator(".empty-room").waitFor();
  await importBackup(fresh, backup);
  await expect(fresh.locator(".toast")).toContainText("Imported 2 books.");
  await fresh.reload();
  await expect(fresh.locator(".shelf-book")).toHaveCount(2);
  const cover = fresh.locator("img.cover").first();
  await expect
    .poll(() => cover.evaluate((image) => image.naturalWidth))
    .toBeGreaterThan(0);
  const without = ({ id: _id, created: _c, coverBlob: _cover, ...book }) =>
      JSON.parse(JSON.stringify(book)),
    byTitle = (a, b) => a.title.localeCompare(b.title);
  expect((await books(fresh)).sort(byTitle).map(without)).toEqual(
    (await books(page)).sort(byTitle).map(without),
  );
  await fresh
    .getByRole("button", { name: `Open book · ${english.title}` })
    .last()
    .click();
  await expect(fresh.locator(".sentence-saved")).toHaveCount(1);

  // A changed file is refused as a whole.
  const damaged = Buffer.from(backup);
  damaged[damaged.indexOf(PNG) + 20] ^= 1;
  await fresh.getByRole("button", { name: "Back to library" }).click();
  await importBackup(fresh, damaged);
  await expect(fresh.locator(".error-banner")).toContainText(
    "This backup is damaged. Nothing was imported.",
  );
  await expect(fresh.locator(".shelf-book")).toHaveCount(2);
  expect(errors).toEqual([]);
  await other.close();
});
