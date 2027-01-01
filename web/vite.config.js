import { fileURLToPath } from "node:url";
import { defaultClientConditions, defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
export const browserPolicy = () =>
  [
    "default-src 'self'",
    "script-src 'self' 'wasm-unsafe-eval' blob:",
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self'",
    "img-src 'self' data: blob:",
    "connect-src 'self' blob: https://huggingface.co https://cdn-lfs.huggingface.co https://cdn-lfs-us-1.hf.co https://cdn-lfs-eu-1.hf.co https://cas-bridge.xethub.hf.co https://us.aws.cdn.hf.co https://eu.aws.cdn.hf.co https://cdn.jsdelivr.net",
    "worker-src 'self' blob:",
    "media-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
// What the installed app opens from a folder, and takes when it is shared.
const BOOK_TYPES = {
  "application/pdf": [".pdf"],
  "application/epub+zip": [".epub"],
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [
    ".docx",
  ],
  "text/plain": [".txt"],
  "text/markdown": [".md", ".markdown"],
  "text/html": [".html", ".htm"],
};
// A cross-origin isolated page may use threads, which the voices outside
// English need to keep up with playback. vercel.json sends the same headers.
const isolation = {
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Embedder-Policy": "require-corp",
};
export default defineConfig(({ command }) => ({
  plugins: [
    react(),
    {
      name: "local-runtime-modules",
      configureServer(server) {
        server.middlewares.use((req, _res, next) => {
          if (req.url.startsWith("/runtime/")) req.url = req.url.split("?")[0];
          next();
        });
      },
    },
    VitePWA({
      registerType: "prompt",
      injectRegister: false,
      includeAssets: ["favicon.svg", "icon-192.png", "icon-512.png"],
      manifest: {
        id: "/",
        name: "PageVoice",
        short_name: "PageVoice",
        description:
          "Read, listen to and search books and documents in your browser.",
        lang: "en",
        categories: ["books", "education", "productivity"],
        theme_color: "#fdfdfb",
        background_color: "#fdfdfb",
        display: "standalone",
        start_url: "/app/",
        scope: "/",
        launch_handler: { client_mode: "navigate-existing" },
        file_handlers: [{ action: "/app/", accept: BOOK_TYPES }],
        share_target: {
          action: "/app/share",
          method: "POST",
          enctype: "multipart/form-data",
          params: {
            title: "title",
            text: "text",
            files: [
              {
                name: "files",
                accept: Object.entries(BOOK_TYPES).flat(2),
              },
            ],
          },
        },
        icons: [
          { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
          {
            src: "/icon-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "any maskable",
          },
        ],
      },
      workbox: {
        globPatterns: [
          "**/*.{js,mjs,css,html,svg,woff2,json,png,jpg,webmanifest,txt,xml}",
          "assets/mp3-*.wasm",
        ],
        // Fonts for other alphabets and for PDFs are kept the first time a page
        // needs them.
        // The introduction page comes from the network, so it is never out of date.
        globIgnores: [
          "runtime/**",
          "**/*-{cyrillic,devanagari,greek,vietnamese}*",
          "index.html",
          "og-image.png",
          "screenshots/**",
          "samples/**",
          "sw-update.js",
        ],
        importScripts: ["/sw-update.js"],
        maximumFileSizeToCacheInBytes: 10 * 1024 * 1024,
        // The reader is a single page under /app/; "/" is the static introduction.
        navigateFallback: "/app/index.html",
        navigateFallbackAllowlist: [/^\/app(?:\/|$)/],
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            urlPattern: ({ url }) =>
              url.origin === self.location.origin &&
              /^\/(?:assets\/.+\.woff2$|runtime\/pdf\/)/u.test(url.pathname),
            handler: "CacheFirst",
            options: {
              cacheName: "pagevoice-fonts",
              expiration: { maxEntries: 48 },
            },
          },
          {
            urlPattern: ({ url, request }) =>
              request.mode === "navigate" && url.pathname === "/",
            handler: "NetworkFirst",
            options: {
              cacheName: "pagevoice-introduction",
              networkTimeoutSeconds: 5,
            },
          },
          {
            urlPattern: ({ url }) =>
              url.origin === self.location.origin &&
              url.pathname.startsWith("/runtime/"),
            // The app stores these files itself, once their hash is checked.
            handler: async ({ request }) =>
              (await (
                await caches.open("pagevoice-models-v1")
              ).match(request.url)) || fetch(request),
          },
        ],
      },
    }),
    {
      // The browser shows the app once it is drawn, not an empty page before it.
      name: "draw-before-showing",
      transformIndexHtml: {
        order: "post",
        handler: (html, { path }) =>
          path.startsWith("/app/")
            ? html.replace(
                '<script type="module" crossorigin',
                '$& blocking="render"',
              )
            : html,
      },
    },
    ...(command === "build"
      ? [
          {
            name: "offline-csp",
            transformIndexHtml: () => [
              {
                tag: "meta",
                attrs: {
                  "http-equiv": "Content-Security-Policy",
                  content: browserPolicy(),
                },
                injectTo: "head-prepend",
              },
            ],
          },
        ]
      : []),
  ],
  server: { headers: isolation },
  preview: { headers: isolation },
  // ONNX Runtime loads its WebAssembly from /runtime/ort/; without this condition
  // the build would also bundle a second, unused 15 MB copy.
  resolve: {
    conditions: ["onnxruntime-web-use-extern-wasm", ...defaultClientConditions],
  },
  worker: { format: "es" },
  build: {
    chunkSizeWarningLimit: 1500,
    // The content policy allows fonts from files only, not written into the CSS.
    assetsInlineLimit: (file) => (file.endsWith(".woff2") ? false : undefined),
    rollupOptions: {
      input: {
        home: fileURLToPath(new URL("index.html", import.meta.url)),
        app: fileURLToPath(new URL("app/index.html", import.meta.url)),
        credits: fileURLToPath(
          new URL("licenses/credits.html", import.meta.url),
        ),
        notFound: fileURLToPath(new URL("404.html", import.meta.url)),
      },
    },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test-setup.js"],
    exclude: ["e2e/**", "node_modules/**"],
  },
}));
