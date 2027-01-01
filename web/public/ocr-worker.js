// Text recognition reads the files the app has downloaded and checked. The
// service worker does this for every other file, but it is not running yet
// while somebody's first visit is still loading.
const network = self.fetch.bind(self);
self.fetch = async (url, options) =>
  (await (await caches.open("pagevoice-models-v1")).match(url)) ||
  network(url, options);
importScripts("/runtime/ocr/worker.min.js");
