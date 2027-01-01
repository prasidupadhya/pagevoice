import { textFile } from "./format";

/** What was shared with the installed app; public/sw-update.js keeps it. */
export async function takeShared() {
  const cache = await caches.open("pagevoice-shared"),
    requests = await cache.keys();
  const files = await Promise.all(
    requests.map(async (request) => {
      const response = await cache.match(request),
        name = decodeURIComponent(response.headers.get("X-Name"));
      await cache.delete(request);
      return name
        ? new File([await response.blob()], name)
        : textFile(await response.text(), "");
    }),
  );
  return files;
}
