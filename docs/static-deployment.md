# Static deployment

The current `web/` is a browser-only PWA. It has no API client, authentication,
PocketBase connection, Edge TTS call or serverless function. The Python CLI/API
is optional and separate.

## Vercel

1. Import `prasidupadhya/pagevoice`, repository root directory.
2. Choose Node 22. The root `package.json` declares `22.x`.
3. Keep the checked-in install command `npm ci --prefix web`, build command
   `npm --prefix web run build`, output directory `web/dist`.
4. Do not set any environment variables. Delete the old `VITE_API_BASE_URL` and
   `VITE_POCKETBASE_URL` variables if they exist. They are no longer read.
5. Deploy the branch/PR preview first, and go through the checklist below on it.

`vercel.json` rewrites `/app/*` to the reader. Hashed assets cache for one year; HTML
and `sw.js` revalidate. The content security policy permits only the site's own files,
blob media and workers, WebAssembly, and the hosts the pinned voice and text-recognition
files come from. Fonts are self-hosted. Camera and microphone are disabled.

`Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy:
require-corp` make the page cross-origin isolated, which lets the voices outside English use
several threads (about three times faster). Without them narration still works, on one
thread. Anything embedded from another site must send CORS or CORP headers.

A new version waits until a reader with a book open accepts it. Otherwise it starts at
once, and the introduction page always comes from the network first.

The first visit caches the app for offline use. A voice is fetched the first time
someone listens, and text recognition the first time a scanned PDF is added. Each file is
checked against its SHA-256 before it is kept.

## Verification checklist

- Open a sample book from the front page, in a browser that has never opened the site.
  Open a free book in another language from the library.
- Open an EPUB, a PDF and a Word file, and paste a text. Check the language, the sections,
  the pictures and the paragraphs.
- Listen in English and in Spanish. Pause, change speed, and move to another section.
- Reload. The book, the position and the prepared audio are still there.
- Go offline. Reload, open another book, and listen to a new sentence.
- Add a scanned PDF as the very first book of a new browser profile, and again offline.
- Remove a book. No audio or text of it remains in the browser's storage.
- Check the three themes at 360, 768 and 1440 px, and `/licenses/credits.html`.

A successful local production build does not prove a live Vercel deployment. To
run the real browser suite against a deployed static site after installing its
test models, use the test-only override:

```sh
node web/scripts/cache-e2e-models.mjs
PAGEVOICE_TEST_BASE_URL=https://www.pagevoice.tech npm --prefix web run test:e2e
```

This runs in isolated test browser profiles and does not modify other visitors'
libraries.
