// Fake Shopify checkout: strict CSP like Shopify's, plus a custom-pixel sandbox iframe that pushes to its own dataLayer
import http from "node:http";
const PORT = Number(process.env.PORT || 8790);
const CSP = "default-src 'self'; script-src 'self' 'nonce-abc123'; frame-src 'self'";
const pages = {
  "/checkouts/cn/abc": [CSP, `<!doctype html><title>Checkout</title><h1>Checkout</h1>
    <iframe sandbox="allow-scripts" src="/wpm@1/custom/web-pixel-1@1/sandbox/modern/checkouts/cn/abc"></iframe>`],
  "/wpm@1/custom/web-pixel-1@1/sandbox/modern/checkouts/cn/abc": ["", `<!doctype html><script>
    window.dataLayer = window.dataLayer || [];
    setTimeout(() => {
      dataLayer.push({event: "gtm.js", "gtm.start": 1});
      dataLayer.push({event: "purchase", "gtm.uniqueEventId": 7, ecommerce: {transaction_id: "T1", currency: "USD", value: 10, items: [{item_id: "A", price: 10, quantity: 1}]}});
    }, 2500);
  </script>`],
  "/gtm.js": ["", `window.google_tag_manager = {"GTM-TEST1": {}}; window.__fakeGtmLoaded = true;
    window.dataLayer = window.dataLayer || []; window.__gtmSeen = [];
    const push = window.dataLayer.push; window.dataLayer.push = function (...items) { window.__gtmSeen.push(...items.map((i) => JSON.stringify(i))); return push.apply(this, items); };`, "application/javascript"]
};
http.createServer((req, res) => {
  const page = pages[new URL(req.url, "http://x").pathname];
  if (!page) { res.writeHead(404); return res.end(); }
  const headers = {"content-type": page[2] || "text/html"};
  if (page[0]) headers["content-security-policy"] = page[0];
  res.writeHead(200, headers); res.end(page[1]);
}).listen(PORT, () => console.log("fixture on", PORT));
