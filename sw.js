// V0.9.11.1-dev. scripts/build.mjs supplies BUILD_ID and HASHES in dist/sw.js.
const CACHE_PREFIX = "hombeauty-app-";
const CACHE_NAME = CACHE_PREFIX + "v0.9.11.1-dev-d3-" + BUILD_ID;
const BASE_URL = new URL("./", self.location.href);
const HOME_URL = new URL("./index.html", BASE_URL).href;
const FILES = new Map(Object.entries(HASHES).map(([path, hash]) =>
  [new URL(path, BASE_URL).href, hash]));
const TYPES = {
  html: ["text/html"],
  css: ["text/css"],
  js: ["text/javascript", "application/javascript"],
  json: ["application/json", "application/manifest+json"],
  png: ["image/png"]
};

async function fetchAsset(url) {
  const response = await fetch(url, { cache: "no-store", redirect: "error" });
  const extension = url === BASE_URL.href ? "html" : url.split(".").pop();
  const type = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (response.status !== 200 || !TYPES[extension]?.includes(type)) {
    throw Error("Unexpected response for " + url);
  }
  const digest = await crypto.subtle.digest("SHA-256", await response.clone().arrayBuffer());
  const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  if (hash !== FILES.get(url)) throw Error("Build mismatch for " + url);
  return response;
}

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    // Validate the entire shell before writing anything. A failed install
    // leaves the active worker and its separate cache in control.
    const urls = [...FILES.keys()];
    const responses = await Promise.all(urls.map(fetchAsset));
    const cache = await caches.open(CACHE_NAME);
    try {
      for (const [i, url] of urls.entries()) await cache.put(url, responses[i]);
    } catch (error) {
      await caches.delete(CACHE_NAME);
      throw error;
    }
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();

    await Promise.all(
      keys.filter(key =>
        key.startsWith(CACHE_PREFIX) &&
        key !== CACHE_NAME
      ).map(key => caches.delete(key))
    );

    await self.clients.claim();
  })());
});

self.addEventListener("message", event => {
  if (event.data?.type === "SKIP_WAITING") {
    event.waitUntil(self.skipWaiting());
  }
});

self.addEventListener("fetch", event => {
  const request = event.request;

  if (request.method !== "GET") return;

  const url = new URL(request.url);

  if (url.origin !== BASE_URL.origin) return;
  if (!url.pathname.startsWith(BASE_URL.pathname)) return;

  const isHome =
    url.pathname === BASE_URL.pathname ||
    url.pathname === new URL(HOME_URL).pathname;

  const asset = request.mode === "navigate" && isHome ? HOME_URL : request.url;
  if (!FILES.has(asset)) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    // Never fill a gap in the running shell with bytes from a different build.
    return await cache.match(asset) || fetchAsset(asset);
  })());
});
