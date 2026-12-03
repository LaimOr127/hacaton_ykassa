import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
import vm from "node:vm";

const source = readFileSync(new URL("../app/static/navigation-worker.js", import.meta.url), "utf8");
const origin = "https://example.test";

function offlineWorker() {
  const assets = new Map();
  const handlers = new Map();
  const requests = [];
  let network = new Response("upstream error", {status: 503});
  vm.runInNewContext(source, {
    URL, Response, Request,
    self: {
      location: {origin},
      addEventListener: (name, handler) => handlers.set(name, handler),
      skipWaiting: () => {},
    },
    caches: {
      open: async () => ({addAll: async files => {
        requests.push(...files);
        for (const file of files) assets.set(file.url, new Response("game"));
      }}),
      match: async key => assets.get(key)?.clone(),
    },
    fetch: async () => {
      if (network) return network.clone();
      throw new TypeError("network unavailable");
    },
  });
  return {
    requests, assets,
    install: () => new Promise(resolve => handlers.get("install")({waitUntil: resolve})),
    disconnect: () => { network = null; },
    visit: (path, method = "GET") => {
      let response;
      handlers.get("fetch")({
        request: {url: new URL(path, origin).href, mode: "navigate", method},
        respondWith: promise => { response = promise; },
      });
      return response;
    },
  };
}

test("worker only caches the offline game and falls back for eligible public navigation", async () => {
  const worker = offlineWorker();
  await worker.install();
  const files = [...worker.assets.keys()].map(url => new URL(url).pathname).sort();
  assert.deepEqual(files, ["/static/offline.css", "/static/offline.html", "/static/offline.js"]);
  assert.ok(worker.requests.every(request => request.credentials === "omit"));
  assert.equal((await worker.visit("/start")).status, 503);
  worker.disconnect();
  assert.equal(await (await worker.visit("/s/coffee")).text(), "game");
  for (const path of ["/account", "/merchant", "/api/v1/orders", "/s/coffee/orders/123", "https://other.test/demo"]) {
    assert.equal(worker.visit(path), undefined);
  }
  assert.equal(worker.visit("/demo", "POST"), undefined);
});

test("the installed worker stops replacing navigation after the offline files are cleared", async () => {
  const worker = offlineWorker();
  await worker.install();
  worker.disconnect();
  worker.assets.clear();
  assert.equal((await worker.visit("/start")).type, "error");
  assert.equal(worker.assets.size, 0);
});
