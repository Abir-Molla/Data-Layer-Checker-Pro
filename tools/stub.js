const q = new URLSearchParams(location.search);
if (q.get("theme")) localStorage.setItem("dlpro_theme", q.get("theme"));
const P1 = {id: 1000000, url: "https://example-store.com/products/magnesium"}, P2 = {id: 1009000, url: "https://example-store.com/checkouts/cn/abc/thank-you"};
const ev = (id, name, payload, page, t, src="dataLayer") => ({id, eventName: name, sourceType: src, payload, page, timestamp: page.id + t, url: page.url});
const item = {item_id: "SKU-1", item_name: "Magnesium Glycinate", price: 49.5, quantity: 1};
window.SAMPLE = [
  ev(9, "kd_page_view", {event: "kd_page_view", event_id: "page_view_sh-88e2a98c", page_location: "https://example-store.com/?kd_debug=1", page_title: "Example Store", user_data: {country: "BD", email: "test@example.com", city: "City", postal_code: "7700"}, kd: {schema_version: 1, pixel_version: "0.1.0", consent: {analytics: true, marketing: false}, valid: true}}, P2, 300),
  ev(1, "gtm.js", {event: "gtm.js", "gtm.start": 1}, P1, 120),
  ev(2, "view_item", {event: "view_item", "gtm.uniqueEventId": 2, ecommerce: {currency: "USD", value: 49.5, items: [item]}}, P1, 840),
  ev(3, "GA4 · view_item", {platform: "GA4", event: "view_item", measurement_id: "G-ABC123", params: {currency: "USD", value: 49.5}, items: [item]}, P1, 910, "network"),
  ev(4, "add_to_cart", {event: "add_to_cart", "gtm.uniqueEventId": 4, ecommerce: {value: "49.50", items: [{item_name: "Magnesium", price: "49.5"}]}}, P1, 4200),
  ev(5, "purchase", {event: "purchase", "gtm.uniqueEventId": 3, ecommerce: {transaction_id: "T1001", currency: "USD", value: 49.5, items: [item]}}, P2, 650),
  ev(6, "Meta · Purchase", {platform: "Meta", event: "Purchase", pixel_id: "999", custom_data: {value: 49.5, currency: "USD"}}, P2, 700, "network"),
  ev(7, "purchase", {event: "purchase", "gtm.uniqueEventId": 9, ecommerce: {transaction_id: "T1001", currency: "USD", value: 49.5, items: [item]}}, P2, 2100)
];
window.chrome = {
  extension: {getViews: () => q.get("side") ? [] : [window]},
  sidePanel: {open: async () => {}},
  windows: {WINDOW_ID_CURRENT: -2},
  tabs: {query: async () => [{id: 1, windowId: 1, url: "https://example-store.com/products/x"}], onActivated: {addListener(){}}, onUpdated: {addListener(){}}, create(){}},
  storage: {onChanged: {addListener(){}}, sync: {get: async () => ({}), set: async () => {}}, local: {get: async () => ({dlpro_gtm_snippets: {"abirmolla.com": {code: "<script async src=\"https://www.googletagmanager.com/gtm.js?id=GTM-WKDM3XS5\"></script>", gtmId: "GTM-WKDM3XS5"}, "novawellco.com": {code: "<script async src=\"https://www.googletagmanager.com/gtm.js?id=GTM-WKDM3XS4\"></script>", gtmId: "GTM-WKDM3XS4"}}}), set: async () => {}, remove: async () => {}}},
  runtime: {sendMessage: async (m) => m.type === "DLPRO_GET_STATE" ? {gtmId: "GTM-PLZDJS49", settings: {shopifyEnabled: false, persistEvents: true}, events: window.SAMPLE} : {ok: true}}
};
window.chrome.cookies = {getAll: async () => [
  {name:"_dcid",value:"dcid.1.1793208048449.646831603",domain:".example-store.com",path:"/",secure:true,httpOnly:false,sameSite:"lax",expirationDate:Date.now()/1000+86400*399},
  {name:"_fbc",value:"fb.1.1793.AbCd",domain:".example-store.com",path:"/",secure:true,httpOnly:false,sameSite:"lax",expirationDate:Date.now()/1000+86400*90},
  {name:"_ga",value:"GA1.1.2.3",domain:".example-store.com",path:"/",secure:false,httpOnly:false,sameSite:"lax",expirationDate:Date.now()/1000+86400*390},
  {name:"cart",value:"abc",domain:"example-store.com",path:"/",secure:true,httpOnly:true,sameSite:"lax",session:true}], remove: async () => {}};
window.chrome.scripting = {executeScript: async () => [{result: [["localStorage","_ga_1WR9LRS7GP","GS2.1.x"],["localStorage","_ga","GA1.1.2"],["localStorage","_fbp","fb.1.2"],["localStorage","wpmLoggedConversion1","1"],["sessionStorage","wpm-ri-abc","123"],["sessionStorage","consentHeader","{\"a\":true}"],["sessionStorage","isPixelHelperSession","1"],["localStorage","History.store","{}"],["localStorage","_shs_state","x"]]}]};
window.addEventListener("load", () => setTimeout(() => {
  if (q.get("storage")) document.querySelector('[data-filter="storage"]').click();
  if (q.get("cookies")) document.querySelector('[data-filter="cookies"]').click();
  if (q.get("json")) document.getElementById("viewJson").click();
  if (q.get("hover")) { const st = document.createElement("style"); st.textContent = ".kv-row:nth-of-type(2) .copy-param,.kv-row:nth-of-type(2){opacity:1} .kv-row:nth-of-type(2){background:var(--bg-hover)}"; document.head.append(st); }
  if (q.get("settings")) document.getElementById("settingsButton").click();
  // &gtm=1: GTM Preview Loader with a saved site loaded into the form (store screenshot)
  if (q.get("gtm")) [...document.querySelectorAll("#gtmSiteList .gtm-site button")].find((b) => b.textContent === "Edit")?.click();
  window.__errs = window.__errs || [];
}, 300));
window.addEventListener("error", (e) => document.title = "ERR " + e.message);
window.addEventListener("load", () => setTimeout(() => {
  if (!q.get("measure")) return;
  const out = [`html ${document.documentElement.clientWidth} body ${document.body.offsetWidth} scroll ${document.documentElement.scrollWidth}`];
  for (const s of [".app", ".topbar", ".top-actions", ".brand", ".workspace", ".sidebar", ".details", ".detail-toolbar", ".json-tree"]) { const e = document.querySelector(s); out.push(`${s} ${e.offsetWidth}/${e.scrollWidth}`); }
  const pre = document.createElement("pre"); pre.id = "measure"; pre.textContent = out.join("\n"); document.body.append(pre);
}, 600));
window.addEventListener("load", () => setTimeout(() => {
  const pick = q.get("pick"); if (pick) [...document.querySelectorAll(".event-row")].find((b) => b.textContent.includes(pick))?.click();
}, 400));
