import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import vm from "node:vm";

const source = readFileSync(new URL("../app/static/order.js", import.meta.url), "utf8");
const site = readFileSync(new URL("../app/static/site.js", import.meta.url), "utf8");
const baseOrder = {id: "order", status: "payment_pending", version: 2, payable_kopecks: 100};
const order = (id) => ({...baseOrder, payment_attempt_id: id});
const attempt = (id, status) => ({
  id, status, confirmation_url: status === "pending" ? "https://yookassa.ru/" + id : undefined,
});

function storefront(responses, {savedOrder} = {}) {
  const elements = new Map();
  const windowEvents = new Map();
  const documentEvents = new Map();
  const element = () => ({
    value: "", dataset: {}, classList: {toggle() {}}, addEventListener() {}, setAttribute() {},
    removeAttribute(name) { delete this[name]; },
    hasAttribute(name) { return Object.hasOwn(this, name); },
    children: [],
    append(...children) { this.children.push(...children); },
    replaceChildren() {},
  });
  const byId = (id) => {
    if (!elements.has(id)) elements.set(id, element());
    return elements.get(id);
  };
  const context = vm.createContext({
    document: {getElementById: byId, createElement: element,
      addEventListener: (name, handler) => documentEvents.set(name, handler),
      querySelector: selector => selector.startsWith("#") ? elements.get(selector.slice(1)) ?? null : {content: "fixture"},
      body: {dataset: {shop: "coffee", order: savedOrder}}},
    navigator: {},
    AbortSignal,
    setTimeout: () => 1,
    clearTimeout() {},
    fetch: async (path) => {
      const [suffix, value] = responses.shift();
      assert.ok(path.endsWith(suffix), path);
      if (value instanceof Error) throw value;
      return {ok: true, json: async () => value};
    },
  });
  for (const id of ["navigation-progress", "activity", "activity-label", "activity-status"]) byId(id).hidden = true;
  context.window = context;
  context.addEventListener = (name, handler) => windowEvents.set(name, handler);
  vm.runInContext(site, context);
  vm.runInContext(source, context);
  if (!savedOrder) vm.runInContext('order = {id: "order"}', context);
  return {evaluate: (code) => vm.runInContext(code, context), byId, windowEvents, documentEvents};
}

test("a second device starts the next payment during refresh", async () => {
  const responses = [
    ["/order", order("first")], ["/first", attempt("first", "succeeded")],
    ["/order", order("next")], ["/next", attempt("next", "pending")],
  ];
  const {evaluate, byId} = storefront(responses);
  await evaluate("refreshOrder()");
  evaluate("render(); schedule()");
  assert.equal(evaluate("attempt.id"), "next");
  assert.equal(evaluate("order.payment_attempt_id"), "next");
  assert.equal(byId("checkout").href, "https://yookassa.ru/next");
  assert.equal(evaluate("timer"), 1);
  assert.equal(responses.length, 0);
});

test("a failed lookup removes the obsolete link and leaves refresh available", async () => {
  const {evaluate, byId} = storefront([
    ["/order", order("first")], ["/first", attempt("first", "pending")],
    ["/order", order("next")], ["/next", new Error("fixture network failure")],
  ]);
  await evaluate("refreshOrder()");
  evaluate("render()");
  await assert.rejects(evaluate("refreshOrder()"), /fixture network failure/);
  evaluate("render(); schedule()");
  assert.equal(evaluate("order.payment_attempt_id"), "next");
  assert.equal(evaluate("attempt"), null);
  assert.equal(byId("checkout").hidden, true);
  assert.equal(byId("checkout").href, undefined);
  assert.equal(byId("check-payment").hidden, false);
  assert.equal(evaluate("timer"), 1);
});

test("a refund on an unfinished checkout lets the buyer start a new order", () => {
  const {evaluate, byId} = storefront([]);
  evaluate(`order = ${JSON.stringify({...baseOrder, refunded_kopecks: 100})}; render()`);
  assert.equal(byId("new-order").hidden, false);
  assert.equal(byId("pay").hidden, true);
});

test("a stale create response cannot reopen a paid installment link", async () => {
  const paid = {...order("first"), checkout: {paid_parts: 1}};
  const responses = [
    ["/order", paid], ["/first", attempt("first", "succeeded")], ["/order", paid],
  ];
  const {evaluate, byId} = storefront(responses);
  const created = {...attempt("first", "pending"), part_number: 1};
  await evaluate(`refreshOrder(${JSON.stringify(created)})`);
  evaluate("render()");
  assert.equal(evaluate("attempt.status"), "succeeded");
  assert.equal(byId("checkout").hidden, true);
  assert.equal(responses.length, 0);
});

test("payment motion confirms only a verified, non-refunded attempt", () => {
  const {evaluate, byId} = storefront([]);
  evaluate('placingPayment = true; render()');
  assert.equal(byId("payment-motion").dataset.state, "working");
  evaluate('placingPayment = false; attempt = {status: "unknown"}; render()');
  assert.equal(byId("payment-motion").hidden, true);
  evaluate('attempt = {status: "succeeded"}; render()');
  assert.equal(byId("payment-motion").dataset.state, "verified");
  evaluate('order.refunded_kopecks = 100; render()');
  assert.equal(byId("payment-motion").hidden, true);
});

test("pageshow leaves the initial saved order refresh visible until it completes", async () => {
  const {byId, windowEvents} = storefront([["/order", baseOrder]], {savedOrder: "order"});
  assert.equal(byId("activity").hidden, false);
  assert.match(byId("activity-status").textContent, /Обновляем заказ/);
  windowEvents.get("pageshow")();
  assert.equal(byId("activity").hidden, false);
  await new Promise(setImmediate);
  assert.equal(byId("activity").hidden, true);
});

test("downloading payment documents does not start navigation progress", () => {
  const {evaluate, byId, documentEvents} = storefront([]);
  const row = evaluate('documentRow({attempt_id: "paid", amount_kopecks: 100, has_receipt: true}, {download: true}, "order")');
  for (const link of row.children[1].children) {
    assert.equal(link.download, "");
    documentEvents.get("click")({button: 0, target: {closest: () => link}});
    assert.equal(byId("activity").hidden, true);
  }
});
