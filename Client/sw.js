const CACHE_NAME = "ict-commerce-mobile-v2";
const ASSETS = [
  "index.html",
  "mobile-login.html",
  "mobile.css",
  "mobile.js",
  "products.css",
  "manifest.webmanifest",
  "assets/mobile-suite.svg",
  "assets/icon.svg"
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)));
});

self.addEventListener("fetch", (event) => {
  event.respondWith(caches.match(event.request).then((cached) => cached || fetch(event.request)));
});
