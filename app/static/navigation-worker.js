"use strict";

const CACHE_PREFIX = "offline-fallback-";
const CACHE_NAME = CACHE_PREFIX + "v1";
const OFFLINE_HTML = "/static/offline.html";
const OFFLINE_ASSETS = [OFFLINE_HTML, "/static/offline.css", "/static/offline.js"];
const OFFLINE_ASSET_SET = new Set(OFFLINE_ASSETS);
const PUBLIC_PAGES = new Set(["/", "/start", "/demo", "/privacy"]);
const SHOP_PATH = /^\/s\/[a-z][a-z0-9-]{2,31}$/;
const FALLBACK_HEADERS = {
  "Content-Type": "text/html; charset=utf-8",
  "Cache-Control": "no-store",
  "Content-Security-Policy": [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' data:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'self'",
  ].join("; "),
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};
const MINIMAL_FALLBACK = [
  "<!doctype html><html lang=\"ru\"><meta charset=\"utf-8\">",
  "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">",
  "<title>Нет сети</title><body><main><h1>Нет сети</h1>",
  "<p>Страница не загрузилась. Проверьте соединение.</p>",
  "<p><a href=\"\">Повторить</a></p></main></body></html>",
].join("");

function assetURL(path) {
  return new URL(path, self.location.origin).href;
}

function isPublicNavigation(url) {
  let path = url.pathname;
  if (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
  return PUBLIC_PAGES.has(path) || SHOP_PATH.test(path);
}

async function precache() {
  const cache = await caches.open(CACHE_NAME);
  await Promise.all(OFFLINE_ASSETS.map(async (path) => {
    const url = assetURL(path);
    const request = new Request(url, {credentials: "omit", cache: "reload"});
    const response = await fetch(request);
    if (!response.ok || response.type !== "basic") throw new Error("offline precache failed");
    await cache.put(url, response);
  }));
}

async function offlineDocument() {
  try {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(assetURL(OFFLINE_HTML));
    if (cached) {
      const body = await cached.blob();
      return new Response(body, {status: 200, statusText: "OK", headers: FALLBACK_HEADERS});
    }
  } catch {}
  return new Response(MINIMAL_FALLBACK, {status: 200, statusText: "OK", headers: FALLBACK_HEADERS});
}

async function serveNavigation(request) {
  let response;
  try {
    response = await fetch(request);
  } catch (error) {
    if (error && error.name === "AbortError") throw error;
    return offlineDocument();
  }
  return response;
}

async function serveAsset(request, path) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(assetURL(path));
  if (cached) return cached;
  try {
    return await fetch(request);
  } catch {
    return new Response("Offline asset unavailable", {
      status: 504,
      headers: {"Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store"},
    });
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names
      .filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME)
      .map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    if (isPublicNavigation(url)) event.respondWith(serveNavigation(request));
    else if (url.pathname === OFFLINE_HTML) event.respondWith(serveAsset(request, OFFLINE_HTML));
    return;
  }

  if (OFFLINE_ASSET_SET.has(url.pathname)) {
    event.respondWith(serveAsset(request, url.pathname));
  }
});
