import { it, expect, vi, beforeEach, afterEach } from "vitest";
import { Blob } from "node:buffer";
import { createHash, webcrypto } from "node:crypto";
import {
  AssetManager,
  MODEL_GROUPS,
  removeOldAssets,
  guardInferenceFetch,
  ASSET_CACHE,
  cachedResponse,
} from "./assets";
import models from "./model-assets.json";
beforeEach(() => vi.stubGlobal("Blob", Blob));
afterEach(() => vi.unstubAllGlobals());
function memoryCache() {
  const entries = new Map();
  const cache = {
    match: async (k) => entries.get(k)?.clone(),
    put: async (k, v) => entries.set(k, v.clone()),
    delete: async (k) => entries.delete(k),
  };
  return { entries, cache, open: async () => cache };
}
it("deletes cached files of voices that are no longer used", async () => {
  const kept = models.phonon.assets[0].url,
    keys = [kept, "https://huggingface.co/old/model.onnx"].map((url) => ({
      url,
    })),
    remove = vi.fn();
  await removeOldAssets(
    { open: async () => ({ keys: async () => keys, delete: remove }) },
    {},
  );
  expect(remove.mock.calls).toEqual([
    ["https://huggingface.co/old/model.onnx"],
  ]);
});
it("keeps a file that is too large for Safari in pieces, and deletes them together", async () => {
  vi.stubGlobal("crypto", webcrypto);
  const cache = memoryCache(),
    body = new Uint8Array(100e6 + 5).fill(7),
    url = "https://static.example/large";
  cache.cache.keys = async () =>
    [...cache.entries.keys()].map((url) => ({ url }));
  vi.stubGlobal("caches", cache);
  MODEL_GROUPS.test = {
    files: [
      {
        url,
        size: body.length,
        sha256: createHash("sha256").update(body).digest("hex"),
      },
    ],
  };
  try {
    const manager = new AssetManager({
      fetcher: async () => new Response(body),
      cacheStorage: cache,
      storage: {},
    });
    await manager.install("test");
    expect([...cache.entries.keys()]).toEqual([
      `${url}?piece=0`,
      `${url}?piece=1`,
      url,
    ]);
    expect((await manager.status("test")).ready).toBe(true);
    const whole = await (await cachedResponse(url)).blob();
    expect(whole.size).toBe(body.length);
    await manager.remove("test");
    expect(cache.entries.size).toBe(0);
  } finally {
    delete MODEL_GROUPS.test;
  }
});
it("downloads only fixed GET files, validates size/hash, then uses cache without another download", async () => {
  vi.stubGlobal("crypto", webcrypto);
  const cache = memoryCache(),
    body = new TextEncoder().encode("model");
  const hash = Buffer.from(
    await webcrypto.subtle.digest("SHA-256", body),
  ).toString("hex");
  MODEL_GROUPS.test = {
    files: [{ url: "https://static.example/model", size: 5, sha256: hash }],
  };
  const fetcher = vi.fn(async () => new Response(body));
  try {
    const manager = new AssetManager({
      fetcher,
      cacheStorage: cache,
      storage: {},
    });
    await manager.install("test");
    expect((await manager.status("test")).ready).toBe(true);
    await manager.install("test");
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0][1].method).toBe("GET");
    expect(fetcher.mock.calls[0][1].credentials).toBe("same-origin");
  } finally {
    delete MODEL_GROUPS.test;
    vi.unstubAllGlobals();
  }
});
it("replaces an earlier version's file at the same address", async () => {
  vi.stubGlobal("crypto", webcrypto);
  const url = "https://static.example/runtime.wasm",
    cache = memoryCache(),
    sha256 = createHash("sha256").update("new version").digest("hex");
  cache.entries.set(
    url,
    new Response("old version", {
      headers: { "X-PageVoice-SHA256": "0".repeat(64) },
    }),
  );
  MODEL_GROUPS.test = { files: [{ url, size: 11, sha256 }] };
  try {
    // The service worker answers from the same cache first.
    const fetcher = async () =>
      (await cache.cache.match(url)) || new Response("new version");
    const manager = new AssetManager({
      fetcher,
      cacheStorage: cache,
      storage: {},
    });
    await manager.install("test");
    expect((await manager.status("test")).ready).toBe(true);
    expect(await (await cache.cache.match(url)).text()).toBe("new version");
  } finally {
    delete MODEL_GROUPS.test;
  }
});
it("fetches a damaged download once more before giving up", async () => {
  vi.stubGlobal("crypto", webcrypto);
  const sha256 = createHash("sha256").update("model").digest("hex");
  MODEL_GROUPS.test = {
    files: [{ url: "https://static.example/model", size: 5, sha256 }],
  };
  try {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(new Response("m0del"))
      .mockResolvedValueOnce(new Response("model"));
    const manager = new AssetManager({
      fetcher,
      cacheStorage: memoryCache(),
      storage: {},
    });
    await manager.install("test");
    expect((await manager.status("test")).ready).toBe(true);
  } finally {
    delete MODEL_GROUPS.test;
  }
});
it("rejects corrupt assets and never marks them cached", async () => {
  vi.stubGlobal("crypto", webcrypto);
  const cache = memoryCache();
  MODEL_GROUPS.test = {
    files: [
      { url: "https://static.example/model", size: 5, sha256: "0".repeat(64) },
    ],
  };
  try {
    const manager = new AssetManager({
      fetcher: async () => new Response("wrong"),
      cacheStorage: cache,
      storage: {},
    });
    await expect(manager.install("test")).rejects.toThrow("assetIntegrity");
    expect((await manager.status("test")).ready).toBe(false);
  } finally {
    delete MODEL_GROUPS.test;
    vi.unstubAllGlobals();
  }
});
it("inference never fetches uncached remote data or POSTs book text", async () => {
  const fetcher = vi.fn(),
    cache = memoryCache();
  vi.stubGlobal("fetch", fetcher);
  vi.stubGlobal("caches", cache);
  try {
    guardInferenceFetch();
    await expect(
      fetch("https://somewhere.example", { method: "POST", body: "book text" }),
    ).rejects.toThrow("blockedRequest");
    const r = await fetch(models.phonon.assets[0].url);
    expect(r.status).toBe(404);
    expect(fetcher).not.toHaveBeenCalled();
    expect(await cache.open(ASSET_CACHE)).toBeTruthy();
  } finally {
    vi.unstubAllGlobals();
  }
});
it("pause retains a partial file and resumes by HTTP Range with hash verification", async () => {
  vi.stubGlobal("crypto", webcrypto);
  const body = new TextEncoder().encode("abcdef"),
    cache = memoryCache(),
    files = new Map();
  const sha256 = Buffer.from(
    await webcrypto.subtle.digest("SHA-256", body),
  ).toString("hex");
  MODEL_GROUPS.test = {
    files: [{ url: "https://static.example/resumable", size: 6, sha256 }],
  };
  const dir = {
    getDirectoryHandle: async () => dir,
    removeEntry: async (name) => files.delete(name),
    getFileHandle: async (name) => {
      if (!files.has(name)) files.set(name, new Uint8Array());
      return {
        name,
        getFile: async () => new Blob([files.get(name)]),
        createWritable: async ({ keepExistingData } = {}) => {
          if (!keepExistingData) files.set(name, new Uint8Array());
          let offset = 0;
          return {
            seek: async (p) => (offset = p),
            write: async (value) => {
              const previous = files.get(name),
                next = new Uint8Array(
                  Math.max(previous.length, offset + value.length),
                );
              next.set(previous);
              next.set(value, offset);
              offset += value.length;
              files.set(name, next);
            },
            close: async () => {},
          };
        },
      };
    },
  };
  const fetcher = vi.fn(async (_url, options) => {
    if (fetcher.mock.calls.length === 1)
      return new Response(
        new ReadableStream({
          start(c) {
            c.enqueue(body.slice(0, 3));
            c.enqueue(body.slice(3));
            c.close();
          },
        }),
      );
    expect(options.headers.Range).toBe("bytes=3-");
    return new Response(body.slice(3), { status: 206 });
  });
  try {
    const manager = new AssetManager({
        fetcher,
        cacheStorage: cache,
        storage: { getDirectory: async () => dir },
      }),
      changes = [];
    const unsubscribe = manager.subscribe((value) => changes.push(value.test));
    await expect(
      manager.install("test", (p) => {
        if (p.loaded === 3) manager.pause("test");
      }),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect([...files.values()][0].length).toBe(3);
    expect((await manager.status("test")).ready).toBe(false);
    await manager.install("test");
    expect((await manager.status("test")).ready).toBe(true);
    expect(files.size).toBe(0);
    expect(changes.some((p) => p?.loaded === 3)).toBe(true);
    unsubscribe();
  } finally {
    delete MODEL_GROUPS.test;
  }
});
it("downloads without OPFS when the browser blocks it with a SecurityError", async () => {
  vi.stubGlobal("crypto", webcrypto);
  const body = new TextEncoder().encode("model"),
    sha256 = Buffer.from(
      await webcrypto.subtle.digest("SHA-256", body),
    ).toString("hex");
  MODEL_GROUPS.blocked = {
    files: [{ url: "https://static.example/blocked", size: 5, sha256 }],
  };
  try {
    const manager = new AssetManager({
      fetcher: async () => new Response(body),
      cacheStorage: memoryCache(),
      storage: {
        getDirectory: async () => {
          throw new DOMException(
            "Security error when calling GetDirectory",
            "SecurityError",
          );
        },
      },
    });
    await manager.install("blocked");
    expect((await manager.status("blocked")).ready).toBe(true);
  } finally {
    delete MODEL_GROUPS.blocked;
  }
});
