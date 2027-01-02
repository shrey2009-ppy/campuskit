// CampusKit service worker: keeps the app working offline.
const CACHE = "campuskit-v3";
const FILES = [
    "./",
    "index.html",
    "style.css",
    "script.js",
    "chat.js",
    "firebase-config.js",
    "manifest.json",
    "icon.svg",
    "icon-192.png",
    "icon-512.png"
];

self.addEventListener("install", event => {
    event.waitUntil(
        caches.open(CACHE)
            .then(cache => Promise.all(FILES.map(file => cache.add(file).catch(() => {}))))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener("activate", event => {
    event.waitUntil(
        caches.keys()
            .then(names => Promise.all(names.filter(n => n !== CACHE).map(n => caches.delete(n))))
            .then(() => self.clients.claim())
    );
});

// Network first, so updates show up straight away. Cache is used only when offline.
self.addEventListener("fetch", event => {
    const request = event.request;
    if (request.method !== "GET" || new URL(request.url).origin !== location.origin) return;
    event.respondWith(
        fetch(request)
            .then(response => {
                if (response && response.ok) {
                    const copy = response.clone();
                    caches.open(CACHE).then(cache => cache.put(request, copy)).catch(() => {});
                }
                return response;
            })
            .catch(() => caches.match(request).then(hit => hit || caches.match("index.html")))
    );
});
