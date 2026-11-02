// E2E: GTM injection on a CSP-locked checkout + sandbox dataLayer forwarding.
// Run: node test/e2e/run.mjs   (needs Chrome for Testing; CHROME_EXE overrides the path)
import {spawn} from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
import assert from "node:assert";

const here = path.dirname(fileURLToPath(import.meta.url));
const ext = path.resolve(here, "../..");
const EXE = process.env.CHROME_EXE || path.join(os.homedir(), "Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing");
const BASE = "http://localhost:8790";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const server = spawn(process.execPath, [path.join(here, "server.mjs")], {stdio: "inherit"});
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "dlpro-e2e-"));
const chrome = spawn(EXE, [`--user-data-dir=${profile}`, "--headless=new", "--remote-debugging-port=9333", `--disable-extensions-except=${ext}`, `--load-extension=${ext}`, "--no-first-run", "about:blank"], {stdio: "ignore"});

let ws, nextId = 0;
const pending = new Map();
const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
  const id = ++nextId; pending.set(id, {resolve, reject});
  ws.send(JSON.stringify({id, method, params, sessionId}));
});
async function evaluate(sessionId, expression) {
  const r = await send("Runtime.evaluate", {expression, awaitPromise: true, returnByValue: true}, sessionId);
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
}
async function attach(targetId) {
  return (await send("Target.attachToTarget", {targetId, flatten: true})).sessionId;
}

try {
  let webSocketDebuggerUrl;
  for (let i = 0; i < 60 && !webSocketDebuggerUrl; i++) {
    try { ({webSocketDebuggerUrl} = await (await fetch("http://127.0.0.1:9333/json/version")).json()); } catch (_) { await sleep(250); }
  }
  ws = new WebSocket(webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener("open", r));
  ws.addEventListener("message", ({data}) => {
    const msg = JSON.parse(data);
    if (msg.id && pending.has(msg.id)) { const p = pending.get(msg.id); pending.delete(msg.id); msg.error ? p.reject(new Error(msg.error.message)) : p.resolve(msg.result); }
  });

  // Find our service worker by manifest name (Chrome for Testing ships its own extensions too)
  let sw, swSession;
  for (let i = 0; i < 40 && !sw; i++) {
    for (const t of (await send("Target.getTargets")).targetInfos.filter((t) => t.type === "service_worker" && t.url.endsWith("/background.js"))) {
      const session = await attach(t.targetId);
      if ((await evaluate(session, "chrome.runtime.getManifest().name").catch(() => "")) === "DataLayer Checker Pro") { sw = t; swSession = session; break; }
    }
    if (!sw) await sleep(250);
  }
  assert(sw, "extension service worker did not start");
  const extId = new URL(sw.url).host;

  // Checkout tab
  const {targetId: pageTarget} = await send("Target.createTarget", {url: `${BASE}/checkouts/cn/abc`});
  const pageSession = await attach(pageTarget);
  await sleep(1500);

  // Extension page drives the extension like the popup does
  // DevTools can't open extension URLs directly, so the service worker opens the page
  await evaluate(swSession, `chrome.tabs.create({url: chrome.runtime.getURL("popup.html"), active: false}).then(() => true)`);
  let extTarget;
  for (let i = 0; i < 20 && !extTarget; i++) {
    extTarget = (await send("Target.getTargets")).targetInfos.find((t) => t.type === "page" && t.url.startsWith(`chrome-extension://${extId}/popup.html`));
    if (!extTarget) await sleep(250);
  }
  const extSession = await attach(extTarget.targetId);
  for (let i = 0; i < 20 && !(await evaluate(extSession, "location.href + ' ' + typeof chrome.tabs").catch(() => "")).endsWith("object"); i++) await sleep(250);
  const tabId = await evaluate(extSession, `chrome.tabs.query({url: "${BASE}/*"}).then((t) => t[0].id)`);

  assert.strictEqual(await evaluate(pageSession, "!!window.__fakeGtmLoaded"), false, "GTM loaded before injection");
  await evaluate(extSession, `chrome.storage.local.set({settings: {shopifyEnabled: false, shopifyGtmPreview: true, sandboxForwardOptIn: true}})`);

  const code = `(function(){var s=document.createElement("script");s.src="${BASE}/gtm.js?id=GTM-TEST1";(document.head||document.documentElement).appendChild(s);})();`;
  const response = await evaluate(extSession, `chrome.runtime.sendMessage({type: "DLPRO_INJECT_GTM", tabId: ${tabId}, tabDomain: "localhost", domain: "localhost", code: ${JSON.stringify(code)}, gtmId: "GTM-TEST1"})`);
  console.log("inject response:", JSON.stringify(response));
  assert.strictEqual(response.ok, true);
  assert.strictEqual(response.reloaded, true, "CSP page should be saved and reloaded");

  await sleep(5000); // reload + sandbox push after 2.5s
  assert.strictEqual(await evaluate(pageSession, "!!window.__fakeGtmLoaded"), true, "GTM did not load on the CSP checkout after reload");
  const parentLayer = await evaluate(pageSession, "JSON.stringify(window.dataLayer)");
  console.log("page dataLayer:", parentLayer);
  const forwarded = JSON.parse(parentLayer).filter((e) => e.event === "purchase");
  assert.strictEqual(forwarded.length, 1, "sandbox purchase should be pushed once into the page dataLayer");
  assert.strictEqual(forwarded[0]["gtm.uniqueEventId"], undefined, "sandbox gtm.* keys must be stripped");
  assert(!JSON.parse(parentLayer).some((e) => e.event === "gtm.js" && e["gtm.start"] === 1), "sandbox gtm.js must not be forwarded");
  const seen = await evaluate(pageSession, "window.__gtmSeen.length");
  assert(seen >= 1, "page GTM did not receive the forwarded push");

  // Listed in the extension as a Shopify event
  const stored = await evaluate(extSession, `chrome.storage.local.get("dlpro_events_${tabId}").then((r) => (r["dlpro_events_${tabId}"] || []).map((e) => e.sourceType + ":" + e.eventName))`);
  console.log("listed events:", stored.join(", "));
  assert(stored.includes("dataLayer:purchase"));

  // Removing the snippet restores the site's CSP
  await evaluate(extSession, `chrome.runtime.sendMessage({type: "DLPRO_REMOVE_GTM", tabId: ${tabId}, tabDomain: "localhost", domain: "localhost"})`);
  await sleep(300);
  const rules = await evaluate(extSession, "chrome.declarativeNetRequest.getDynamicRules().then((r) => r.length)");
  assert.strictEqual(rules, 0, "CSP rule should be gone after Remove");

  // Saved sites: each site keeps its own GTM code; the list shows them and Remove deletes one
  for (const [domain, id] of [["one.example", "GTM-ONE1"], ["two.example", "GTM-TWO2"]]) {
    await evaluate(extSession, `chrome.runtime.sendMessage({type: "DLPRO_INJECT_GTM", tabId: ${tabId}, tabDomain: "localhost", domain: "${domain}", code: "/* ${id} */", gtmId: "${id}"})`);
  }
  await sleep(300);
  const siteRows = () => evaluate(extSession, `[...document.querySelectorAll("#gtmSiteList .gtm-site")].map((r) => r.querySelector(".gtm-site__host").textContent + ":" + r.querySelector(".gtm-site__id").textContent).join(",")`);
  assert.strictEqual(await siteRows(), "one.example:GTM-ONE1,two.example:GTM-TWO2", "saved sites list");
  await evaluate(extSession, `document.querySelector("#gtmSiteList .gtm-site .danger").click()`);
  await sleep(500);
  assert.strictEqual(await siteRows(), "two.example:GTM-TWO2", "Remove in the list deletes that site only");
  await evaluate(extSession, `chrome.runtime.sendMessage({type: "DLPRO_REMOVE_GTM", tabId: ${tabId}, tabDomain: "localhost", domain: "two.example"})`);
  await sleep(300);

  // Unsaved Website / GTM code survive closing and reopening the popup
  await evaluate(extSession, `(() => { for (const [id, v] of [["gtmWebsite", "https://draft.example/"], ["gtmCodeInput", "GTM-DRAFT1 pending"]]) { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event("input", {bubbles: true})); } })()`);
  await sleep(300);
  console.log("stored draft:", JSON.stringify(await evaluate(extSession, "chrome.storage.local.get(\"dlpro_gtm_draft\")")));
  await evaluate(extSession, "location.reload()").catch(() => {});
  await sleep(1500);
  const draftFields = await evaluate(extSession, `document.getElementById("gtmWebsite").value + "|" + document.getElementById("gtmCodeInput").value`);
  assert.strictEqual(draftFields, "https://draft.example/|GTM-DRAFT1 pending", "draft fields should survive a popup reopen");
  // The row copy icon names the dataLayer path it copies
  const copyTitle = await evaluate(extSession, `document.querySelector(".kv-section .kv-row .copy-param")?.title`);
  assert(/^Copy \S+$/.test(copyTitle) && !/^Copy [A-Z]+\./.test(copyTitle), "copy icon should name the plain path: " + copyTitle);
  // Opening the popup when events already exist must render their details (guards against init-order errors)
  const detailsAfterReopen = await evaluate(extSession, `document.querySelectorAll(".event-row").length + "|" + document.querySelectorAll(".kv-section").length`);
  assert(/^[1-9]\d*\|[1-9]\d*$/.test(detailsAfterReopen), "popup should list events and render details on reopen: " + detailsAfterReopen);

  // Cookie Scanner lists the page's cookies with a platform guess, and Delete removes one
  await evaluate(extSession, `chrome.cookies.set({url: "${BASE}/", name: "_fbp", value: "fb.1.123.456", expirationDate: Date.now() / 1000 + 86400 * 90})`);
  await evaluate(extSession, `document.querySelector('.filter[data-filter="cookies"]').click()`);
  await sleep(800);
  const cookieRow = await evaluate(extSession, `document.querySelector(".event-row .event-name")?.textContent + "|" + document.querySelector(".event-row .event-meta")?.textContent`);
  assert.strictEqual(cookieRow, "_fbp|Meta Pixel · Persistent", "cookie list should show _fbp as a persistent Meta Pixel cookie");
  assert((await evaluate(extSession, `document.querySelector(".kv-section h2")?.textContent`)) === "COOKIE", "cookie details should use the COOKIE table");
  await evaluate(extSession, `document.getElementById("deleteCookieBtn").click()`);
  await sleep(800);
  assert.strictEqual(await evaluate(extSession, `chrome.cookies.get({url: "${BASE}/", name: "_fbp"}).then((c) => c === null)`), true, "Delete cookie should remove it");

  // Setup lists consent mode and marketing params; the checklist grades a GA4 purchase push
  await evaluate(extSession, `document.querySelector('.filter[data-filter="setup"]').click()`);
  await sleep(900);
  const setupNames = await evaluate(extSession, `[...document.querySelectorAll(".event-row .event-name")].map((n) => n.textContent).join(",")`);
  assert(/Consent Mode/.test(setupNames) && /Marketing parameters/.test(setupNames), "Setup should list consent mode and marketing parameters: " + setupNames);
  await evaluate(extSession, `document.querySelector('.filter[data-filter="dataLayer"]').click()`);
  await sleep(500);
  await evaluate(extSession, `[...document.querySelectorAll(".event-row")].find((r) => r.textContent.includes("purchase")).click()`);
  await sleep(300);
  const checklist = await evaluate(extSession, `[...document.querySelectorAll(".kv-section")].filter((s) => /CHECKLIST/.test(s.textContent)).map((s) => s.textContent.replace(/\\s+/g, " ")).join("")`);
  assert(/transaction_id✓ present/.test(checklist) && /coupon– not set/.test(checklist), "checklist should grade the purchase: " + checklist);

  // Storage viewer lists localStorage keys (with parsed JSON) and Delete removes one
  await evaluate(pageSession, `localStorage.setItem("cart_state", JSON.stringify({count: 2, ok: true}))`);
  await evaluate(extSession, `document.querySelector('.filter[data-filter="storage"]').click()`);
  await sleep(800);
  assert.strictEqual(await evaluate(extSession, `document.querySelector(".event-row .event-name")?.textContent + "|" + document.querySelector(".event-row .event-meta")?.textContent`), "cart_state|localStorage · 21 chars");
  assert.deepStrictEqual(await evaluate(extSession, `[...document.querySelectorAll(".kv-section h2")].map((h) => h.textContent)`), ["STORAGE", "PARSED"]);
  await evaluate(extSession, `document.getElementById("deleteCookieBtn").click()`);
  await sleep(800);
  assert.strictEqual(await evaluate(pageSession, `localStorage.getItem("cart_state")`), null, "Delete should remove the localStorage key");

  // Clear cache button clears the site's cached files and reports it
  await evaluate(extSession, `document.getElementById("clearCacheButton").click()`);
  await sleep(600);
  assert(/Cache cleared for/.test(await evaluate(extSession, `document.getElementById("toast").textContent`)), "clear cache should confirm in a toast");

  // Network capture is off by default: no request listener until the setting is on
  const hasNet = () => evaluate(swSession, "chrome.webRequest.onBeforeRequest.hasListeners()");
  await evaluate(extSession, `chrome.storage.local.set({settings: {networkEnabled: false}})`); await sleep(400);
  assert.strictEqual(await hasNet(), false, "network listener should be detached while the setting is off");
  await evaluate(extSession, `chrome.storage.local.set({settings: {networkEnabled: true}})`); await sleep(400);
  assert.strictEqual(await hasNet(), true, "network listener should attach when the setting is on");
  await evaluate(extSession, `chrome.storage.local.set({settings: {networkEnabled: false}})`); await sleep(400);
  assert.strictEqual(await hasNet(), false, "network listener should detach again");

  console.log("e2e: all checks passed");
} catch (error) {
  console.error("e2e FAILED:", error.message);
  process.exitCode = 1;
} finally {
  ws?.close(); chrome.kill(); server.kill();
  await sleep(500);
  fs.rmSync(profile, {recursive: true, force: true, maxRetries: 5, retryDelay: 200});
}
