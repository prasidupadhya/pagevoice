import { test, expect } from "@playwright/test";
import JSZip from "jszip";
import { toLibrary } from "./helpers";

const escaped = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
async function epub({ title, author, language, sections }) {
  const zip = new JSZip();
  zip.file("mimetype", "application/epub+zip");
  zip.file(
    "META-INF/container.xml",
    '<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container" version="1.0"><rootfiles><rootfile full-path="o.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
  );
  const items = sections.map(
      (_, i) =>
        `<item id="s${i}" href="s${i}.xhtml" media-type="application/xhtml+xml"/>`,
    ),
    spine = sections.map((_, i) => `<itemref idref="s${i}"/>`),
    links = sections.map(
      ([heading], i) =>
        `<li><a href="s${i}.xhtml">${escaped(heading)}</a></li>`,
    );
  zip.file(
    "o.opf",
    `<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="i"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="i">x</dc:identifier><dc:title>${escaped(title)}</dc:title>${author ? `<dc:creator>${escaped(author)}</dc:creator>` : ""}<dc:language>${language}</dc:language></metadata><manifest><item id="n" href="n.xhtml" media-type="application/xhtml+xml" properties="nav"/>${items.join("")}</manifest><spine>${spine.join("")}</spine></package>`,
  );
  zip.file(
    "n.xhtml",
    `<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="toc"><ol>${links.join("")}</ol></nav></body></html>`,
  );
  sections.forEach(([heading, ...paragraphs], i) =>
    zip.file(
      `s${i}.xhtml`,
      `<html xmlns="http://www.w3.org/1999/xhtml"><head><title>${escaped(heading)}</title></head><body><h1>${escaped(heading)}</h1>${paragraphs.map((p) => `<p>${escaped(p)}</p>`).join("")}</body></html>`,
    ),
  );
  return {
    name: `${title.slice(0, 8)}.epub`,
    mimeType: "application/epub+zip",
    buffer: await zip.generateAsync({ type: "nodebuffer" }),
  };
}

const LINE =
  "The ship left the harbour before dawn, and nobody on the quay knew where it was going. Anna counted the lamps until the last one went out. ";
const BOOKS = [
  {
    title:
      "The Strange and Surprising Adventures of Robinson Crusoe, of York, Mariner: Who Lived Eight and Twenty Years, All Alone in an Uninhabited Island on the Coast of America",
    author:
      "Aleksandra Wiśniewska-Kowalczyk, Christopher Alexander Montgomery III and María José de la Cruz y Fernández",
    language: "en",
    sections: [
      [
        "Chapter the First, in Which the Author Relates His Birth, His Parentage, and the Many Reasons His Father Gave Him Not to Go to Sea",
        LINE.repeat(9),
      ],
      [
        "Benachrichtigungseinstellungsübersichtsseite",
        `See https://example.com/workspaces/acme/projects/q3-launch/docs/9f8e7d6c5b4a?tab=comments&filter=unresolved-and-more for more. ${LINE}`,
      ],
    ],
  },
  {
    title: "IMG_20250914_183022_HDR_portrait_edited_edited_final_v12",
    language: "en",
    sections: [["1", LINE]],
  },
  {
    title: "ألف ليلة وليلة",
    author: "نور الهدى عبد الرحمن",
    language: "ar",
    sections: [["الليلة الأولى", "حكي أنه كان فيما مضى ملك من ملوك ساسان. "]],
  },
  {
    title: "Ten Thousand Days",
    author: "Jo",
    language: "en",
    sections: Array.from({ length: 1284 }, (_, i) => [`Day ${i + 1}`, LINE]),
  },
];

/** What sticks out of the page, or lies under something that can be pressed. */
const misplaced = (page) =>
  page.evaluate(() => {
    const wrong = [];
    for (const e of document.querySelectorAll(
      "button, a, h1, h2, p, strong, small, .player-sub > *",
    )) {
      const { width, left, right } = e.getBoundingClientRect();
      if (!width || e.closest(".sr-only, .sentence-tools")) continue;
      if (right > innerWidth + 1 || left < -1) wrong.push(e.textContent);
    }
    const controls = document
      .querySelector(".player-controls")
      ?.getBoundingClientRect();
    for (const e of document.querySelectorAll(".player-title, .player-sub > *"))
      if (e.getBoundingClientRect().right > controls.left)
        wrong.push(e.textContent);
    return wrong;
  });

for (const [width, height] of [
  [320, 640],
  [1280, 800],
])
  test(`books that are hard to fit keep their shape at ${width} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/app/");
    await page
      .getByLabel("Choose a file")
      .first()
      .setInputFiles(await Promise.all(BOOKS.map(epub)));
    const shelf = page.locator(".shelf-grid > *");
    await expect(shelf).toHaveCount(BOOKS.length, { timeout: 30000 });
    expect(await misplaced(page)).toEqual([]);
    for (const { title, language } of BOOKS) {
      await shelf
        .filter({ hasText: title.slice(0, 12) })
        .getByRole("button")
        .first()
        .click();
      await expect(page.locator(".sentence").first()).toBeVisible();
      expect(await misplaced(page)).toEqual([]);
      // Nothing can read Arabic, so nothing offers to.
      const play = page.getByRole("button", { name: "Play", exact: true });
      if (language === "ar") await expect(play).toBeDisabled();
      else await expect(play).toBeEnabled();
      await page.getByRole("tab", { name: "Summary" }).click();
      await expect(page.locator(".summary article")).toHaveAttribute(
        "aria-busy",
        "false",
      );
      expect(await misplaced(page)).toEqual([]);
      await toLibrary(page);
    }
  });
