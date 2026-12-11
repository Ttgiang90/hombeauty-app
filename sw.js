/**
 * HÔM BEAUTY APP
 * Service Worker
 * Version 0.3.2
 */

const CACHE_PREFIX = "hombeauty-app-";

const CACHE_NAME =
  CACHE_PREFIX + "v0.3.2";

const BASE_URL =
  new URL("./", self.location.href);

const HOME_URL =
  new URL("./index.html", BASE_URL).href;

const APP_FILES = [
  "./",
  "./index.html",
  "./manifest.json",

  "./css/base.css",
  "./css/themes.css",
  "./css/components.css",
  "./css/screens.css",

  "./js/config.js",
  "./js/utils.js",
  "./js/db.js",
  "./js/migrations.js",
  "./js/validation.js",

  "./js/services/catalog.js",
  "./js/services/finance.js",
  "./js/services/finance-maintenance.js",
  "./js/services/customers.js",

  "./js/screens/catalog.js",
  "./js/screens/finance.js",
  "./js/screens/ledger.js",
  "./js/screens/customers.js",

  "./js/app.js"
].map(
  path => new URL(path, BASE_URL).href
);

/* INSTALL */

self.addEventListener("install", event => {
  event.waitUntil(
    (async () => {
      const cache =
        await caches.open(CACHE_NAME);

      await cache.addAll(
        APP_FILES.map(url =>
          new Request(url, {
            cache: "reload"
          })
        )
      );
    })()
  );
});

/* ACTIVATE */

self.addEventListener("activate", event => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();

      await Promise.all(
        keys
          .filter(key =>
            key.startsWith(CACHE_PREFIX) &&
            key !== CACHE_NAME
          )
          .map(key => caches.delete(key))
      );

      await self.clients.claim();
    })()
  );
});

/* CONTROLLED UPDATE */

self.addEventListener("message", event => {
  if (event.data?.type === "SKIP_WAITING") {
    event.waitUntil(
      self.skipWaiting()
    );
  }
});

/* FETCH */

self.addEventListener("fetch", event => {
  const request = event.request;

  if (request.method !== "GET") return;

  const url = new URL(request.url);

  if (url.origin !== BASE_URL.origin) {
    return;
  }

  if (
    !url.pathname.startsWith(
      BASE_URL.pathname
    )
  ) return;

  const isHome =
    url.pathname === BASE_URL.pathname ||
    url.pathname === new URL(HOME_URL).pathname;

  if (
    request.mode === "navigate" &&
    isHome
  ) {
    event.respondWith(
      (async () => {
        const cache =
          await caches.open(CACHE_NAME);

        const cached =
          await cache.match(HOME_URL);

        return cached || fetch(request);
      })()
    );

    return;
  }

  if (!APP_FILES.includes(request.url)) {
    return;
  }

  event.respondWith(
    (async () => {
      const cache =
        await caches.open(CACHE_NAME);

      const cached =
        await cache.match(request);

      return cached || fetch(request);
    })()
  );
});

/* END SERVICE WORKER */
