import models from "./model-assets.json";
import runtimes from "./runtime-assets.json";
import { opfsWritable, removeIfPresent } from "./library";

export const ASSET_CACHE = "pagevoice-models-v1";
// Nothing is bundled with the site's pages. A voice is fetched the first time a
// book in its language is narrated, and OCR the first time a scanned PDF is read.
export const MODEL_GROUPS = {
  phonon: { files: [...models.phonon.assets, ...runtimes.phonon] },
  // These voices also need eSpeak NG, which Piper's runtime carries.
  ...Object.fromEntries(
    ["es", "fr", "de", "it", "pt", "hi"].map((language) => [
      `kitten-${language}`,
      {
        files: [
          ...models[`kitten-${language}`].assets,
          ...runtimes.piper,
          ...runtimes.ort,
        ],
      },
    ]),
  ),
  juneli: { files: [...runtimes.juneli, ...runtimes.ort] },
  ocr: { files: [...models.ocr.assets, ...runtimes.ocr] },
  writer: { files: [...models.bonsai.assets, ...runtimes["ort-webgpu"]] },
};
// Safari refuses to keep a response above about 128 MB, so a larger file is kept
// in pieces. Under its own address is then only how many there are.
const PIECE = 100e6,
  PIECES = "X-PageVoice-Pieces",
  pieceOf = (url, i) => `${url}?piece=${i}`;
export const groupBytes = (id) =>
  MODEL_GROUPS[id].files.reduce((n, a) => n + a.size, 0);
const absolute = (value) =>
  new URL(value, globalThis.location?.origin || "http://localhost").href;
// Named by content, so a new version never continues an old version's download.
const partName = (asset) => `${asset.sha256}.part`;
const sha256 = async (blob) =>
  [
    ...new Uint8Array(
      await crypto.subtle.digest("SHA-256", await blob.arrayBuffer()),
    ),
  ]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
const all = Object.values(MODEL_GROUPS).flatMap((g) => g.files);

export function canonicalAsset(value) {
  const url = absolute(value);
  const direct = all.find(
    (a) => absolute(a.url) === url || (a.alias && absolute(a.alias) === url),
  );
  return direct ? absolute(direct.url) : url;
}

/** Deletes cached files and unfinished downloads that this version no longer
 * uses, such as the voices of an earlier release. */
export async function removeOldAssets(
  cacheStorage = globalThis.caches,
  storage = globalThis.navigator?.storage,
) {
  const cache = await cacheStorage.open(ASSET_CACHE),
    used = new Set(
      all.flatMap((a) => [a.url, a.alias].filter(Boolean).map(absolute)),
    );
  for (const { url } of await cache.keys())
    if (!used.has(url.split("?piece=")[0])) await cache.delete(url);
  const dir = await (
      await storage?.getDirectory?.()
    )?.getDirectoryHandle("pagevoice-downloads", { create: true }),
    parts = new Set(all.map(partName));
  if (dir)
    for await (const name of dir.keys())
      if (!parts.has(name)) await removeIfPresent(dir, name);
}

export async function cachedResponse(url) {
  const canonical = canonicalAsset(url),
    asset = all.find((a) => absolute(a.url) === canonical);
  const cache = await caches.open(ASSET_CACHE),
    response = await cache.match(canonical);
  if (
    !response ||
    (asset && response.headers.get("X-PageVoice-SHA256") !== asset.sha256)
  )
    return;
  const count = Number(response.headers.get(PIECES));
  if (!count) return response;
  const pieces = await Promise.all(
    Array.from({ length: count }, async (_, i) =>
      (await cache.match(pieceOf(canonical, i)))?.blob(),
    ),
  );
  return pieces.every(Boolean) ? new Response(new Blob(pieces)) : undefined;
}

/** Inference workers only read explicit cached artifacts. They never download a
 * model in response to book text, including optional tokenizer-file probes. */
export function guardInferenceFetch() {
  const original = globalThis.fetch.bind(globalThis);
  globalThis.fetch = async (input, options = {}) => {
    const url = canonicalAsset(
      typeof input === "string" || input instanceof URL
        ? String(input)
        : input.url,
    );
    if ((options.method || input.method || "GET") !== "GET")
      throw Error("blockedRequest");
    if (url.startsWith("https://huggingface.co/")) {
      const response = await cachedResponse(url);
      return (
        response || new Response("Model file is not cached", { status: 404 })
      );
    }
    if (all.some((a) => absolute(a.url) === url)) {
      const response = await cachedResponse(url);
      if (response) return response;
      throw Error("modelNotCached");
    }
    const origin = globalThis.location.origin;
    if (new URL(url).origin !== origin && !url.startsWith("blob:"))
      throw Error("blockedRequest");
    return original(input, options);
  };
}

export class AssetManager {
  constructor({
    fetcher = globalThis.fetch.bind(globalThis),
    cacheStorage = globalThis.caches,
    storage = globalThis.navigator?.storage,
  } = {}) {
    this.fetcher = fetcher;
    this.caches = cacheStorage;
    this.storage = storage;
    this.running = new Map();
    this.progress = {};
    this.listeners = new Set();
  }
  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  publish(id, value) {
    this.progress = { ...this.progress, [id]: value };
    for (const listener of this.listeners) listener(this.progress);
  }
  async status(id) {
    const cache = await this.caches.open(ASSET_CACHE);
    let bytes = 0;
    for (const a of MODEL_GROUPS[id].files)
      if (
        (await cache.match(absolute(a.url)))?.headers.get(
          "X-PageVoice-SHA256",
        ) === a.sha256
      )
        bytes += a.size;
    return { ready: bytes === groupBytes(id), bytes, total: groupBytes(id) };
  }
  pause(id) {
    this.running.get(id)?.abort();
  }
  /** Deletes the files of a group that no other group uses. */
  async remove(id) {
    const cache = await this.caches.open(ASSET_CACHE),
      others = new Set(
        Object.entries(MODEL_GROUPS).flatMap(([name, { files }]) =>
          name === id ? [] : files.map((a) => a.url),
        ),
      ),
      gone = new Set(
        MODEL_GROUPS[id].files
          .filter((a) => !others.has(a.url))
          .map((a) => absolute(a.url)),
      );
    for (const { url } of await cache.keys())
      if (gone.has(url.split("?piece=")[0])) await cache.delete(url);
  }
  /** Installs a group unless it is already cached. Concurrent callers share
   * one download and each receives its progress. */
  ensure(id, onProgress = () => {}) {
    this.ensuring ||= new Map();
    if (!this.ensuring.has(id))
      this.ensuring.set(
        id,
        (async () => {
          if (!(await this.status(id)).ready) await this.install(id);
        })().finally(() => this.ensuring.delete(id)),
      );
    const unsubscribe = this.subscribe(
      (progress) => progress[id] && onProgress(progress[id]),
    );
    return this.ensuring.get(id).finally(unsubscribe);
  }
  /** Fetches one file, continuing an interrupted download, and returns it only
   * if its size and SHA-256 are the recorded ones. */
  async download(asset, dir, signal, onProgress) {
    let handle,
      offset = 0,
      response,
      writer;
    const chunks = [];
    if (dir) {
      handle = await dir.getFileHandle(partName(asset), { create: true });
      offset = (await handle.getFile()).size;
      if (offset > asset.size) offset = 0;
    }
    if (offset !== asset.size) {
      response = await this.fetcher(absolute(asset.url), {
        method: "GET",
        cache: "no-store",
        // Cookies go to this site only: a deployment behind a login
        // refuses its own files without them.
        credentials: "same-origin",
        referrerPolicy: "no-referrer",
        signal,
        headers: offset ? { Range: `bytes=${offset}-` } : undefined,
      });
      if (!response.ok || response.type === "opaque")
        throw Error("downloadFailed");
      if (offset && response.status !== 206) offset = 0; // This CDN cannot resume this file; restart it safely.
    }
    if (handle) {
      writer = await handle.createWritable({ keepExistingData: offset > 0 });
      await writer.seek(offset);
    }
    let loaded = offset;
    try {
      if (response?.body) {
        const reader = response.body.getReader();
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          if (signal.aborted) {
            await reader.cancel();
            throw new DOMException("Paused", "AbortError");
          }
          loaded += value.byteLength;
          if (loaded > asset.size) {
            await reader.cancel();
            break;
          }
          if (writer) await writer.write(value);
          else chunks.push(value);
          onProgress(loaded);
        }
      } else if (response) {
        const buffer = await response.arrayBuffer();
        loaded += buffer.byteLength;
        if (writer) await writer.write(buffer);
        else chunks.push(buffer);
      }
    } finally {
      await writer?.close();
    }
    const blob = handle ? await handle.getFile() : new Blob(chunks);
    if (loaded === asset.size && (await sha256(blob)) === asset.sha256)
      return blob;
    await removeIfPresent(dir, partName(asset));
    throw Error("assetIntegrity");
  }
  async install(id, onProgress = () => {}) {
    if (this.running.has(id)) throw Error("downloadBusy");
    const group = MODEL_GROUPS[id];
    if (!group) throw Error("unknownModel");
    const controller = new AbortController();
    this.running.set(id, controller);
    const report = (value) => {
      this.publish(id, value);
      onProgress(value);
    };
    report({ loaded: 0, total: groupBytes(id) });
    let dir;
    try {
      // OPFS can be blocked (SecurityError) in some private or embedded contexts.
      // Downloads then fall back to the in-memory path below.
      try {
        if (this.storage?.getDirectory)
          dir = await (
            await this.storage.getDirectory()
          ).getDirectoryHandle("pagevoice-downloads", { create: true });
        if (dir && !(await opfsWritable(dir))) dir = undefined;
      } catch {
        dir = undefined;
      }
      const cache = await this.caches.open(ASSET_CACHE);
      let completed = 0;
      const total = groupBytes(id);
      for (const asset of group.files) {
        if (controller.signal.aborted)
          throw new DOMException("Paused", "AbortError");
        const url = absolute(asset.url);
        if (
          (await cache.match(url))?.headers.get("X-PageVoice-SHA256") ===
          asset.sha256
        ) {
          completed += asset.size;
          report({
            loaded: completed,
            total,
            file: asset.path || asset.url,
          });
          continue;
        }
        // An earlier version's copy at this address would be served again
        // instead of the new file, by the service worker.
        await cache.delete(url);
        const download = () =>
          this.download(asset, dir, controller.signal, (loaded) =>
            report({
              loaded: completed + loaded,
              total,
              file: asset.path || asset.url,
            }),
          );
        // A damaged download is thrown away and fetched once more from the start.
        const blob = await download().catch((error) => {
          if (error.message !== "assetIntegrity") throw error;
          return download();
        });
        const headers = {
          "X-PageVoice-SHA256": asset.sha256,
          // Lets a cached runtime start its worker threads.
          "Cross-Origin-Embedder-Policy": "require-corp",
          "Content-Type": asset.url.endsWith(".wasm")
            ? "application/wasm"
            : /\.(?:js|mjs)$/u.test(asset.url)
              ? "text/javascript"
              : asset.url.endsWith(".json")
                ? "application/json"
                : "application/octet-stream",
        };
        if (blob.size > PIECE) {
          const count = Math.ceil(blob.size / PIECE);
          for (let i = 0; i < count; i++)
            await cache.put(
              pieceOf(url, i),
              new Response(blob.slice(i * PIECE, (i + 1) * PIECE), { headers }),
            );
          await cache.put(
            url,
            new Response(null, { headers: { ...headers, [PIECES]: count } }),
          );
        } else await cache.put(url, new Response(blob, { headers }));
        if (asset.alias)
          await cache.put(
            absolute(asset.alias),
            new Response(blob, { headers }),
          );
        await removeIfPresent(dir, partName(asset));
        completed += asset.size;
        report({ loaded: completed, total, file: asset.path || asset.url });
      }
      return true;
    } catch (error) {
      // WebKit refuses single cache responses above roughly 128 MB. Say so
      // plainly rather than surfacing the browser's internal message.
      if (/too much data buffered/iu.test(error?.message || ""))
        throw Error("cacheTooLarge", { cause: error });
      throw error;
    } finally {
      this.running.delete(id);
      this.publish(id, null);
    }
  }
}
