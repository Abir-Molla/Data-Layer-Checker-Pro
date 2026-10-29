// Run: node test/network.test.js — checks the GA4 / Meta / Google Ads request parser in background.js
const assert = require("assert");
const fs = require("fs");
const vm = require("vm");
const noop = () => {};
const listener = {addListener: noop, removeListener: noop, hasListener: () => false};
const base = {
  storage: {local: {get: async () => ({}), set: async () => {}, remove: async () => {}}, onChanged: listener},
  scripting: {getRegisteredContentScripts: async () => [], registerContentScripts: async () => {}}
};
const chrome = new Proxy(base, {get: (target, prop) => prop in target ? target[prop] : new Proxy(noop, {get: () => listener, apply: () => Promise.resolve({})})});
const ctx = {chrome, console, URL, URLSearchParams, TextDecoder, TextEncoder, setTimeout};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(__dirname + "/../background.js", "utf8") + ";this.parseNetworkHit = parseNetworkHit;", ctx);
const body = (text) => ({raw: [{bytes: new TextEncoder().encode(text).buffer}]});

// GA4 batched POST: two events in the body share the URL params
let hits = ctx.parseNetworkHit({url: "https://region1.google-analytics.com/g/collect?v=2&tid=G-ABC123&cid=111.222&dl=https%3A%2F%2Fshop.com%2Fp&cu=USD",
  requestBody: body("en=page_view\nen=purchase&epn.value=49.5&ep.transaction_id=T1&pr1=idSKU1~nmShirt~pr49.5~qt1")});
assert.strictEqual(hits.length, 2);
assert.strictEqual(hits[1].name, "GA4 · purchase");
assert.strictEqual(hits[1].payload.measurement_id, "G-ABC123");
assert.strictEqual(hits[1].payload.params.value, 49.5);
assert.strictEqual(hits[1].payload.params.currency, "USD");
assert.deepStrictEqual({...hits[1].payload.items[0]}, {item_id: "SKU1", item_name: "Shirt", price: 49.5, quantity: 1});
assert.strictEqual(hits[0].payload.items, undefined);

// Meta pixel GET
hits = ctx.parseNetworkHit({url: "https://www.facebook.com/tr/?id=999&ev=Purchase&eid=abc&cd[value]=49.5&cd[currency]=USD&cd[content_ids]=123"});
assert.strictEqual(hits[0].name, "Meta · Purchase");
assert.deepStrictEqual({...hits[0].payload.custom_data}, {value: 49.5, currency: "USD", content_ids: "123"});

// Google Ads conversion
hits = ctx.parseNetworkHit({url: "https://www.googleadservices.com/pagead/conversion/123456/?label=AbC&value=10&currency_code=USD&oid=T1"});
assert.strictEqual(hits[0].payload.conversion_id, "AW-123456");
assert.strictEqual(hits[0].payload.transaction_id, "T1");

// Unrelated request on a watched host
assert.strictEqual(ctx.parseNetworkHit({url: "https://www.google-analytics.com/analytics.js"}).length, 0);
console.log("network parser: all checks passed");
