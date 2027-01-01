# PageVoice

PageVoice is an open-source web app for reading and listening to EPUBs, PDFs and documents.
It runs in the browser, reads aloud with a natural voice on your own device, and works
offline after the first listen. Nothing is uploaded.

| | |
| --- | --- |
| Website | <https://www.pagevoice.tech> (app at <https://www.pagevoice.tech/app/>) |
| Status | Open beta |
| Source code | This repository, MIT licensed (see [License](#license)) |

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="web/public/screenshots/reader-desktop-dark.jpg" />
  <img src="web/public/screenshots/reader-desktop.jpg" alt="The PageVoice reader: contents on the left, a page with the spoken sentence highlighted, and the player along the bottom" />
</picture>

## Where to look

- **The product:** [`web/`](web/), a static site and reader app with its own tests.
- **Documentation:** [`docs/`](docs/index.md), with the [voices](docs/voices.md), the
  [design](docs/design.md) and the [roadmap](docs/roadmap.md).
- **Optional Python tool** (command line and local API, not used by the website):
  `pagevoice/`, `rag/`, `tests/`, `pyproject.toml`, `Dockerfile`. Some of these must stay
  at the root for packaging and CI.
- **Archived hosted-backend experiment:** [`legacy/hosted-backend/`](legacy/hosted-backend/README.md).
  Not deployed.

## What PageVoice is

PageVoice turns a book or a document into something you can read and listen to. You import a
file, read it with sections, bookmarks and search, and play it with a local voice
that reads the text aloud, sentence by sentence. The sentence being spoken is
highlighted. The document, the reading position and the generated audio are stored in
your browser on your device.

## Who it is for

- People who want to listen to long documents, or to read and listen at the same time.
- Readers who do not want to upload a book or report to a cloud service to hear it.
- Students and researchers who need to find a passage again, with its section
  citation.
- Developers and reviewers who want to see how a document reader can run entirely in
  the browser.

## The problem

Long documents are tiring to read in one sitting, and listening is often the only
option for people who find reading difficult. Many text-to-speech services need the
whole document uploaded to a remote server. Many reading apps cannot read aloud at all.
PageVoice tries to do both in one place, without sending the document anywhere.

## What works today

- Import EPUB, PDF, Word, Markdown, text files and saved web pages, or paste a text.
  Scanned PDFs work too: text recognition runs in the browser and is fetched
  automatically the first time it is needed.
- Start without a file of your own: 24 free books come with the site, three in each of
  the eight languages.
- Open books with the installed app from a folder, or share them with it on Android.
- See a book the way it was made: its chapters and parts, its pictures and captions, and
  poems line by line. Licence texts, running titles, page numbers and note marks are not
  read aloud.
- Read the whole book as one page that scrolls on, with contents, bookmarks, search
  within the book, focus mode, and a choice of theme, typeface, text size, line width and
  line spacing.
- Sum up a section, the whole book, or the story so far. By default a summary is made of
  the book's own sentences, at the length you choose. On a device with a capable graphics
  chip, a small AI model can write it in new words instead. The model is downloaded only
  when you ask for it, and runs on your device. Either one can be read aloud, and every
  part leads back to its place in the book.
- Listen with 34 voices that run on your device, in English, Spanish, French, German,
  Italian, Portuguese, Hindi and Nepali. Speed from 0.5× to 3×, a sleep timer, and the
  sentence being spoken is highlighted.
- Teach a voice how to say a name, and save a section or the whole book as MP3.
- Search the whole book by keyword. Each result shows its section and sentence.
- Keep a library in the browser, with the listening time left in each book, and back it
  up or restore it as a ZIP file.
- Read, search, open and listen to saved books offline. The voice is fetched once, the
  first time you listen.

## Why local processing matters

PageVoice does most of the work on your device:

- Reading the file, detecting the language and sections, OCR, search, narration and
  storage all run in your browser.
- The website has no server that receives your documents, and no accounts. No API key
  or external speech service is involved.
- The only network requests are fixed files: the voice (fetched the first time you
  listen), the text recognition data (the first time you import a scanned PDF) and, only if
  you ask for it, the model that writes summaries in new words. Each of these is checked
  against a pinned hash. A PDF that leaves out its fonts, or has pictures in a rare format,
  also needs a small file from PageVoice itself. The page's content security policy blocks
  connections to other servers.

What this does not guarantee:

- The website is served by a hosting provider, which can log standard request details
  such as IP address and the pages requested.
- Browser storage can be cleared by the browser or by you. Export a backup to keep a
  copy.

## How it works

1. **Import.** The browser reads the file in a background worker. It extracts the text,
   the sections, the language and the cover.
2. **Store.** The book is saved in the browser's IndexedDB. Generated audio is saved in
   the origin private file system when the browser supports it.
3. **Read and search.** The reader shows the text in sections. Search runs against an
   index built on your device.
4. **Listen.** When you press play, a voice model running in a Web Worker turns each
   sentence into speech. The audio is stored in your browser. The player plays the
   sentences in order and prepares the next ones ahead of you.
5. **Keep.** Positions, bookmarks and audio are saved as you go. You can back up the
   library as a ZIP file.

## Limitations

- **Open beta.** The browser tests, including narration in English and Spanish and
  offline use, pass in Chromium and in WebKit, the engine of Safari. In Firefox, two
  offline checks need the network simulation the test tool lacks there; they were run
  separately and pass. Phones and tablets have not been tested.
- **First listen needs a connection.** The voice is fetched once (about 73 MB for
  English, 53 MB or less for another language), then narration works offline.
- **Speed.** Narration runs on your processor. Recent computers narrate faster than
  playback. A slower device prepares half a minute first, and may still pause.
- **Accuracy.** Language detection, OCR, dialogue attribution and section detection
  can be wrong. The app shows these results so you can correct them.
- **Languages.** Narration reads English, Spanish, French, German, Italian, Portuguese,
  Hindi and Nepali. Books in other languages can be read on the page.
- **Storage.** Books live in one browser on one device. There is no sync and no
  sharing. Export a backup to move your library.
- A backup is a ZIP file of plain data: `library.json`, your original books, covers and
  WAV audio. Importing treats it as untrusted: every entry is measured while it is
  unpacked and compared with its checksum, only known fields are kept, and a file is
  kept only if its first bytes are those of a PDF, EPUB or Word file, an image, a WAV
  or, for a book that was a text, plain text. Nothing in it is
  run ([`backup.js`](web/src/offline/backup.js)).
- **Summaries.** One made of the book's sentences says nothing that is not in the book, but
  it can leave out something important. One in new words can get things wrong, for example
  who did what. PageVoice drops sentences with names or numbers that the passage does not
  have, and links each part to its place, but that does not catch every mistake. It is
  offered for books in English, Spanish, French, German, Italian and Portuguese, in
  browsers with WebGPU and 16-bit shader support. It takes about 6 seconds for each
  passage on a recent laptop.
- **No answers.** Search finds passages. PageVoice does not answer questions yet.

## Roadmap and Claude

PageVoice does not use Claude. There is no Claude API integration, no API key, and no call
to a model on a server. The only language model is the small one for summaries, which runs
in the browser.

Claude is the intended model for a planned analysis layer: source-grounded questions
with citations, better summaries, connecting ideas across long books,
explanations and study help, and better text preparation before narration. That layer
would be optional and off by default. Any text sent to a model would be shown to you
first. The local features would keep working without it. The full plan, including the
privacy rules and the quality bar, is in [docs/roadmap.md](docs/roadmap.md).

---

## Technical documentation

## Repository layout

```
web/                      The product: static site and reader application (React, Vite)
  index.html              Public introduction page
  app/index.html          The reader application
  src/                    Application code (see Architecture)
  e2e/                    Browser tests (Playwright)
pagevoice/, rag/          Optional Python command-line and server tool ("power mode")
tests/                    Tests for the Python package (run by CI)
scripts/                  Setup and maintenance scripts for the Python package
docs/                     Documentation
legacy/hosted-backend/    Archived Docker/PocketBase experiment. Not used by the website.
vercel.json               Static hosting configuration for the website
```

## Feature reference

**Reading**

- Library with covers, author, format, page or section count, reading progress and
  last-opened time; sort, filter and "Continue reading"
- Light, paper and night themes; two typefaces, text size and line width
- Paragraphs as in the book, contents, previous/next section, bookmarks, focus mode
- Find in book (`/` or `Ctrl`/`⌘ F`): case- and accent-insensitive, highlights every
  match, `Enter`/`Shift Enter` to step through results
- Reading position is saved while you scroll or listen

**Listening**

- Nine voices in English, four each in Spanish, German, Italian, Portuguese and Hindi,
  three in French and two in Nepali. Each has a sample to play, each book keeps its own
  choice, and characters can get their own voices. [How they were chosen](docs/voices.md).
- Starts after the first sentence, and reads section titles and the pauses between
  paragraphs
- Pronunciations for names and words, for each book
- Save a section or the whole book as MP3 with chapter tags and the cover, encoded on
  the device
- The sentence being spoken is highlighted and scrolled into view
- Play/pause, previous/next sentence, playback speed 0.5–3×, sleep timer (minutes, or
  the end of the section), media keys, time left
- The voice goes on while the library is open
- The whole book on one line: every section, the listening position, and the audio that
  is ready
- Audio is prepared ahead of the listening position

**Search and structure**

- Keyword search across the book with section citations, "Show in source" and
  "Listen from here"
- Detected sections (chapters, front and back matter) with confidence, reasons and
  manual correction
- Every search result is a passage from the document; no language model takes part

**Accessibility**

- Keyboard operable throughout, with visible focus and documented shortcuts
  (`Space`, `/`, `J`/`K`, `F`, `Esc`, `?`)
- Semantic landmarks, labelled controls, tab/tabpanel semantics and live status
  regions; dialogs use native `<dialog>` with focus return
- The spoken sentence is underlined as well as coloured
- Atkinson Hyperlegible, a typeface drawn for readers with low vision
- `prefers-reduced-motion` and `prefers-color-scheme` are respected
- Interface in English and Spanish, independent of the document's language

## Supported formats

| Format | Notes |
| --- | --- |
| EPUB 2 / 3 | Chapters, parts, pictures, poems, metadata and cover. DRM-protected or encrypted books are rejected. |
| PDF with a text layer | Sections from bookmarks and headings. Two-column pages are read one column at a time, and footnotes after the text. Running titles, page numbers, contents lists and sideways margin text are removed and listed as review notes. |
| Scanned PDF | Read with Tesseract OCR (English + Spanish), fetched automatically the first time. Multi-column or damaged scans may not be reconstructed well. |
| Word (.docx) | Sections from the heading styles, with pictures. Deleted text, notes and the contents list are left out. |
| Markdown, text | Sections from headings or chapter lines. Wrapped lines are joined and poems keep theirs. UTF-8, UTF-16 and the older Windows encodings for Western European languages and Cyrillic. |
| Saved web page | The article, without menus, adverts or scripts. |

Files up to 100 MB. The language is detected automatically and can be corrected in
**Voice & cast**. Languages without a voice can be read, but not listened to.

## Architecture

The reader is a static web application with no server-side code.

```
web/
  index.html          Public introduction page (static HTML)
  app/index.html      The reader application (React)
  404.html            Not-found page
  licenses/           Credits and licenses page
  src/App.jsx         App shell, library, import feedback, dialogs
  src/ui/             Reader, player, library, display menu, find-in-book
  src/browser/        Parsing (pdf.js, xmldom), sentences, language detection,
                      section analysis, keyword search
  src/offline/        Storage, model assets, voice engine, playback, workers
  src/offline/tts/    Phonon, Kitten and Juneli voices; eSpeak NG phonemizer;
                      text rules
  src/styles/         Design tokens shared by the app and the introduction page
```

- **React 19 + Vite 8.** The reader route is code-split; the startup bundle holds the
  library and shell only.
- **Narration.** `engine.worker` runs Phonon (its own WebAssembly runtime), Kitten TTS (ONNX
  Runtime Web with the eSpeak NG phonemizer) or Juneli (ONNX Runtime Web), one sentence
  at a time. Each sentence is stored as a WAV file.
- **Summaries.** `summary.worker` ranks the book's sentences by how much they have in common
  with the rest ([`summary.js`](web/src/browser/summary.js)). `writer.worker` runs Ternary
  Bonsai 1.7B with ONNX Runtime Web on WebGPU, passage by passage
  ([`writer.js`](web/src/offline/writer.js)). What it may say is set in
  [`retell.js`](web/src/browser/retell.js): the instructions it gets, and the check that
  each sentence has to pass.
- **Web Workers** do the heavy local work: `reader.worker` (parsing, OCR, analysis,
  search index), `engine.worker` (narration), `search.worker` and the two for summaries.
- **Storage.** IndexedDB holds documents, analysis, preferences and audio bytes or
  references; audio is stored in the origin private file system (OPFS) when available.
  Voice and document-tool model files are cached after hash verification.
- **PWA.** `vite-plugin-pwa` precaches the app shell, fonts and runtimes, prompts before
  updating, and serves `/app/` offline.

## Privacy and network use

What the implementation does:

- Documents, reading positions, bookmarks and generated audio are stored in this
  browser's storage on this device. Session-only imports are kept in memory.
- The app has no account system and no analytics.
- Narration and summaries run in the browser. No text from a book is sent anywhere.
- The worker with the language model reads the model from the device. Apart from
  PageVoice's own program files, every request it could make is refused
  ([`assets.js`](web/src/offline/assets.js)). It gets the text of one passage at a time,
  and nothing else from the library.
- Voice and document-tool files are fixed, SHA-256-verified files from Hugging Face and
  jsDelivr. Those requests contain no document text.
- The content security policy restricts connections to this site and those download
  hosts.

Browser tests assert that every request is a GET, and that the only requests to other
hosts are for the pinned model files.

## Voices, tools and sizes

The voice for a book's language is fetched automatically the first time you listen, with
its progress shown in the player. Text recognition is fetched the first time you import a
scanned PDF. There is no separate download step for them. Sizes are decimal MB for a cold
cache.

| Model | First fetch | License / limitation |
| --- | ---: | --- |
| English voices (Phonon 31M) | 73 MB | Apache-2.0 |
| Voices for one other language (Kitten TTS 2 Nano) | 53 MB | Apache-2.0; GPL-3.0 phonemizer |
| Each further language | 19 MB | Apache-2.0 |
| Nepali voices (Juneli) | 47 MB | CC BY 4.0. Served by the site itself |
| English + Spanish OCR | 25 MB | Apache-2.0. Needed only for scanned PDFs |
| Summaries in new words (Ternary Bonsai 1.7B) | 485 MB | Apache-2.0. Only when you press its download button; can be deleted again |

Full credits and licenses are in **Privacy & credits** in the app,
[web/LICENSES](web/LICENSES) and `/licenses/credits.html`. The original PageVoice code
is MIT licensed; third-party runtime and model licenses differ.

## Browser requirements

A current Chrome, Edge, Firefox or Safari with WebAssembly, Web Workers, IndexedDB and
ES modules. OPFS is used when available. Service workers and OPFS need HTTPS or
`localhost`. The first listen needs an internet connection to fetch the voice.

## Local development

Node **22.13.1** and npm **10.9.2** are the verified versions (see `.nvmrc`).

```sh
npm ci --prefix web
npm --prefix web run dev
```

- Introduction page: <http://127.0.0.1:5173/>
- App: <http://127.0.0.1:5173/app/>

Nothing needs configuring: there are no API keys or environment variables.

## Production build

```sh
npm --prefix web run build     # outputs web/dist
npm --prefix web run preview   # serves it on http://127.0.0.1:4173
```

The build copies pinned runtimes into static files and does not download model weights.

## Deployment

`vercel.json` deploys the build from the repository root (Node 22, install
`npm ci --prefix web`, build `npm --prefix web run build`, output `web/dist`). It sets security
headers (CSP, HSTS, `nosniff`, frame denial, permissions policy, and the isolation that
lets the voices use several threads), long-term caching
for hashed assets, revalidation for HTML and the service worker, and serves
`404.html` for unknown paths.

The main address is `www.pagevoice.tech`; `pagevoice.tech` redirects to it.
See [static deployment](docs/static-deployment.md).

## Testing

```sh
npm --prefix web test            # unit and component tests (Vitest)
npm --prefix web run lint
npm --prefix web run format:check
npm --prefix web run build
# Browser tests. The first command caches pinned model files (voices included) and
# checks their hashes; files over 20 MB are fetched from Hugging Face during the test.
node web/scripts/cache-e2e-models.mjs
npm --prefix web run test:e2e
# Without voice files, as CI runs them on every push:
npm --prefix web run test:e2e -- offline-reader parser-ui playback scanned ui-a11y
```

`web/scripts/capture-screenshots.mjs` regenerates the introduction-page screenshots and
social image from the real app. The voice measurements are in
[docs/voices.md](docs/voices.md).

## Limits

CPU narration may prepare slower than real time; browsers can suspend background
tabs, and a closed tab stops preparing. Backups are
limited to 512 MB: audio that does not fit is left out and can be generated again.
Optional analysis caps 12,000 passage
windows. OCR, dialogue attribution, language detection and section classification can
need correction. Highlighting follows sentences, not individual words.

## Optional Python power mode

The `pagevoice/` and `rag/` packages are a separate, optional local command-line tool
and API with FFmpeg, Tesseract and explicit-consent online Edge narration. The website
never calls them. They have their own tests, which CI runs. They are not the hosted
service and are not deployed with the website.

```sh
bash scripts/setup.sh
.venv/bin/pagevoice inspect book.epub --language es
.venv/bin/pagevoice convert book.epub --engine edge --language es --allow-network
.venv/bin/python -m pytest -q
```

See [Python power mode](docs/python-power-mode.md).

## License

MIT for the original PageVoice code. See [LICENSE](LICENSE) and the third-party
notices above.
