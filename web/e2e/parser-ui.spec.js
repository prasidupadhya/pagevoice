import { test, expect } from "@playwright/test";
import JSZip from "jszip";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
test("native PDF actually parses in the bundled worker", async ({ page }) => {
  page.on("console", (m) => console.log(m.type(), m.text()));
  page.on("pageerror", (e) => console.log("Page error", e.message));
  await page.goto("/app/");
  await expect(page.locator(".empty-room")).toBeVisible();
  await page
    .getByLabel("Choose a file", { exact: true })
    .setInputFiles(
      fileURLToPath(
        new URL("../src/browser/fixtures/native-text.pdf", import.meta.url),
      ),
    );
  await expect(page.locator(".shelf-book")).toHaveCount(1);
  await page.getByRole("button", { name: /Open book/ }).click();
  await expect(
    page.getByRole("heading", { name: "Chapter One: The Lantern", level: 1 }),
  ).toBeVisible();
});

test("an EPUB shows its pictures, and one from an earlier version can be updated", async ({
  page,
}) => {
  const zip = await JSZip.loadAsync(
    await readFile(
      new URL("../src/browser/fixtures/sample-epub3.epub", import.meta.url),
    ),
  );
  zip.file(
    "OPS/text/key.png",
    await readFile(new URL("../public/icon-192.png", import.meta.url)),
  );
  zip.file(
    "OPS/text/chapter.xhtml",
    '<html xmlns="http://www.w3.org/1999/xhtml"><head><title>c</title></head><body><h1 id="one">The Key</h1><p>Mira opened the old door.</p><p><img src="key.png" alt="A brass key"/></p><p>She kept the key.</p></body></html>',
  );
  await page.goto("/app/");
  await page.getByLabel("Choose a file", { exact: true }).setInputFiles({
    name: "key.epub",
    mimeType: "application/epub+zip",
    buffer: await zip.generateAsync({ type: "nodebuffer" }),
  });
  await page.getByRole("button", { name: /^Open book/ }).click();
  const picture = page.getByRole("img", { name: "A brass key" });
  await expect(picture).toBeVisible();
  expect(await picture.evaluate((img) => img.naturalWidth)).toBe(192);
  await expect(page.getByRole("button", { name: "Update book" })).toHaveCount(
    0,
  );

  // As a book that was added before pictures were kept.
  await page.evaluate(async () => {
    const opened = indexedDB.open("pagevoice-offline-v1");
    const db = await new Promise((resolve) => {
      opened.onsuccess = () => resolve(opened.result);
    });
    const tx = db.transaction(["books", "content"], "readwrite");
    for (const store of ["books", "content"])
      tx.objectStore(store).openCursor().onsuccess = ({ target }) => {
        const { structure: _, ...book } = target.result.value;
        for (const chapter of book.chapters || []) delete chapter.images;
        target.result.update(book);
      };
    await new Promise((resolve) => (tx.oncomplete = resolve));
    db.close();
  });
  await page.reload();
  await expect(page.locator(".page-text")).toContainText("She kept the key.");
  await expect(picture).toHaveCount(0);
  await page.getByRole("button", { name: "Update book" }).click();
  await expect(picture).toBeVisible();
  await expect(page.getByRole("button", { name: "Update book" })).toHaveCount(
    0,
  );
});
