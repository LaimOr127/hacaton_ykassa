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
  await cache.addAll(OFFLINE_ASSETS.map(path => new Request(assetURL(path), {
    credentials: "omit", cache: "reload", mode: "same-origin", redirect: "error",
  })));
}

async function offlineDocument() {
  try {
    const cached = await caches.match(assetURL(OFFLINE_HTML), {cacheName: CACHE_NAME});
    if (cached) {
      const body = await cached.blob();
      return new Response(body, {status: 200, statusText: "OK", headers: FALLBACK_HEADERS});
    }
  } catch {}
  return Response.error();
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
  const cached = await caches.match(assetURL(path), {cacheName: CACHE_NAME});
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
