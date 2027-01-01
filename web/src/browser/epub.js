import JSZip from "jszip";
import {
  attribute,
  childElements,
  firstNode,
  localName,
  meaning,
  nodes,
  textOf,
  xhtml,
  xml,
} from "./markup";
import { ReaderError, clean } from "./prose";
import { isPicture, readSections } from "./sections";
import { sectionTitle, titleAfter } from "./titles";

const MAX_ENTRIES = 50_000;
const MAX_EXPANDED_BYTES = 200 * 1024 * 1024;
const MAX_ENTRY_BYTES = 50 * 1024 * 1024;
const folderOf = (path) => path.split("/").slice(0, -1).join("/");

function normalizeEntryPath(base, href) {
  let decoded;
  try {
    decoded = decodeURIComponent(href);
  } catch {
    throw new ReaderError("invalidBook");
  }
  if (
    /^[a-z][a-z0-9+.-]*:/iu.test(decoded) ||
    decoded.startsWith("/") ||
    decoded.includes("\\")
  )
    throw new ReaderError("invalidBook");
  const stack = base ? base.split("/").filter(Boolean) : [];
  for (const part of decoded.split("/").filter(Boolean)) {
    if (part === ".") continue;
    if (part === "..") {
      if (!stack.length) throw new ReaderError("invalidBook");
      stack.pop();
    } else {
      stack.push(part);
    }
  }
  return stack.join("/");
}

function resolveHref(base, href) {
  const [pathname, fragment = ""] = href.split("#", 2);
  const [resource] = pathname.split("?", 1);
  let decodedFragment;
  try {
    decodedFragment = fragment ? decodeURIComponent(fragment) : "";
  } catch {
    throw new ReaderError("invalidBook");
  }
  return {
    path: normalizeEntryPath(base, resource),
    fragment: decodedFragment,
  };
}

function entrySizes(zip) {
  const entries = Object.values(zip.files).filter((entry) => !entry.dir);
  if (entries.length > MAX_ENTRIES) throw new ReaderError("zipLimit");
  let total = 0;
  for (const entry of entries) {
    const size = Number(entry._data?.uncompressedSize || 0);
    if (size > MAX_ENTRY_BYTES) throw new ReaderError("zipLimit");
    total += size;
    if (total > MAX_EXPANDED_BYTES) throw new ReaderError("zipLimit");
  }
  return entries;
}

async function entryText(zip, path) {
  const entry = zip.file(path);
  if (!entry) throw new ReaderError("invalidBook");
  return entry.async("string");
}

/** Contents entries by "path#fragment", as { title, part }. Navigation only names
 * sections, so broken files and links in it are skipped rather than failing the
 * book. */
async function navForEpub(zip, manifest, packageDir, bookTitle) {
  const navigation = new Map();
  for (const item of manifest) {
    const isNav = item.properties.split(/\s+/u).includes("nav");
    if (!isNav && item.mediaType !== "application/x-dtbncx+xml") continue;
    const entries = [];
    let base;
    try {
      const path = normalizeEntryPath(packageDir, item.href);
      base = folderOf(path);
      const doc = xhtml(await entryText(zip, path));
      if (isNav) {
        const navs = nodes(doc, "nav");
        const toc =
          navs.find((node) =>
            /(?:^|\s)(?:toc|doc-toc)(?:\s|$)/u.test(meaning(node)),
          ) || navs[0];
        for (const node of Array.from((toc || doc).getElementsByTagName("*")))
          if (localName(node) === "a")
            entries.push([attribute(node, "href"), textOf(node)]);
          // The name of a group of chapters that is not a link.
          else if (
            localName(node) === "span" &&
            localName(node.parentNode) === "li"
          )
            entries.push(["", textOf(node)]);
      } else
        for (const point of nodes(doc, "navpoint"))
          entries.push([
            attribute(firstNode(point, "content"), "src"),
            textOf(firstNode(point, "text")),
          ]);
    } catch {
      continue;
    }
    const links = new Map();
    let above = null,
      last = "";
    for (const [href, text] of entries) {
      const title = sectionTitle(clean(text));
      if (!title) continue;
      let key = "";
      if (href)
        try {
          const { path, fragment } = resolveHref(base, href);
          key = `${path}#${fragment}`;
        } catch {
          // For example a link to a website.
          continue;
        }
      // Two entries for one place: a part and its first chapter.
      const entry = titleAfter(
        above || (key === last && links.get(key)) || null,
        { title, listed: true },
        bookTitle,
      );
      above = key ? null : entry;
      if (key) links.set(key, entry);
      last = key;
    }
    // An EPUB 3 contents list replaces the older NCX one.
    if (links.size && (isNav || !navigation.size)) {
      navigation.clear();
      for (const [key, entry] of links) navigation.set(key, entry);
      if (isNav) break;
    }
  }
  return navigation;
}

function assetMime(path, declared) {
  if (declared && /^[\w.+-]+\/[\w.+-]+$/u.test(declared)) return declared;
  const extension = path.split(".").pop()?.toLowerCase();
  return (
    {
      jpg: "image/jpeg",
      jpeg: "image/jpeg",
      png: "image/png",
      gif: "image/gif",
      svg: "image/svg+xml",
      webp: "image/webp",
    }[extension] || "application/octet-stream"
  );
}

export async function parseEpub(file, language, progress) {
  let zip;
  try {
    zip = await JSZip.loadAsync(file, {
      checkCRC32: false,
      createFolders: false,
    });
  } catch {
    throw new ReaderError("encryptedOrInvalid");
  }
  const entries = entrySizes(zip);
  const encryption = zip.file("META-INF/encryption.xml");
  if (encryption) {
    const source = await encryption.async("string");
    if (/<(?:\w+:)?EncryptedData\b/iu.test(source))
      throw new ReaderError("encryptedBook");
  }
  const container = xml(await entryText(zip, "META-INF/container.xml"));
  const rootfile = firstNode(container, "rootfile");
  const packagePath = rootfile?.getAttribute("full-path");
  if (!packagePath) throw new ReaderError("invalidBook");
  const safePackagePath = normalizeEntryPath("", packagePath);
  const packageDoc = xml(await entryText(zip, safePackagePath));
  const metadata = firstNode(packageDoc, "metadata");
  const metadataValue = (name, fallback) => {
    const node = nodes(metadata || packageDoc, name)[0];
    return clean(textOf(node)) || fallback;
  };
  const manifest = {};
  for (const item of nodes(packageDoc, "item")) {
    const id = item.getAttribute("id");
    if (!id) continue;
    manifest[id] = {
      href: item.getAttribute("href"),
      mediaType: item.getAttribute("media-type"),
      properties: item.getAttribute("properties") || "",
    };
  }
  const packageDir = folderOf(safePackagePath);
  const named = metadataValue("title", file.name.replace(/\.epub$/iu, "")),
    // Catalogues add who illustrated or translated the book after a slash.
    title = named.length > 60 ? named.split(" / ")[0] : named;

  let cover = null,
    coverPath = "";
  const coverMeta = nodes(metadata || packageDoc, "meta").find(
    (node) => node.getAttribute("name")?.toLowerCase() === "cover",
  );
  const coverId = coverMeta?.getAttribute("content") || "";
  let coverItem = Object.values(manifest).find((item) =>
    item.properties.split(/\s+/u).includes("cover-image"),
  );
  if (coverId && manifest[coverId]) coverItem = manifest[coverId];
  if (coverItem?.href) {
    coverPath = normalizeEntryPath(packageDir, coverItem.href);
    const item = zip.file(coverPath);
    if (item && item._data?.uncompressedSize <= MAX_ENTRY_BYTES) {
      const bytes = await item.async("uint8array");
      cover = new Blob([bytes], {
        type: assetMime(coverPath, coverItem.mediaType),
      });
    }
  }

  const navigation = await navForEpub(
    zip,
    Object.values(manifest),
    packageDir,
    title,
  );
  const spine = childElements(firstNode(packageDoc, "spine"), "itemref");
  if (!spine.length) throw new ReaderError("invalidBook");
  const resources = spine
    .filter((itemref) => itemref.getAttribute("linear") !== "no")
    .map((itemref) => manifest[itemref.getAttribute("idref")])
    .filter(
      (item) =>
        item &&
        !item.properties.split(/\s+/u).includes("nav") &&
        /^(?:application\/xhtml\+xml|text\/html)$/iu.test(item.mediaType),
    )
    .map((item) => normalizeEntryPath(packageDir, item.href));
  // A file the contents list does not name belongs to the section before it,
  // unless the list names too few files to go by.
  const listed = new Set(
      [...navigation.keys()].map((key) => key.split("#")[0]),
    ),
    complete =
      resources.filter((resource) => listed.has(resource)).length * 5 >=
      resources.length;

  const pictureAt = (resource, href, inline) => {
    try {
      const { path } = resolveHref(folderOf(resource), href);
      return path !== coverPath && isPicture(zip, path, inline) ? path : null;
    } catch {
      return null;
    }
  };
  const { chapters, languageDetection } = await readSections({
    resources,
    markup: (resource) => entryText(zip, resource).then(xhtml),
    title,
    declared: metadataValue("language", ""),
    language,
    navigation,
    complete,
    pictureAt,
    headpieces: true,
    progress,
  });
  return {
    title,
    author: metadataValue("creator", ""),
    language: languageDetection.language,
    languageDetection,
    format: "epub",
    chapters,
    cover,
    warnings: [],
    sourceSize: file.size,
    archiveEntries: entries.length,
  };
}
