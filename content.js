(() => {
  if (window.__DLPRO_RELAY_INSTALLED__) return;
  window.__DLPRO_RELAY_INSTALLED__ = true;
  const marker = "DL_CHECKER_PRO_V2";
  const seenEventKeys = new Set();
  let extensionEnabled = true;
  let enabledReady;
  try {
    enabledReady = chrome.storage.local.get("extension_enabled").then((res) => {
      if (res && res.extension_enabled === false) {
        extensionEnabled = false;
        window.postMessage({ source: marker, type: "SET_ENABLED", enabled: false }, "*");
      }
    }).catch(() => {});
  } catch (_) { enabledReady = Promise.resolve(); }

  try {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes.extension_enabled) {
        extensionEnabled = changes.extension_enabled.newValue !== false;
        window.postMessage({ source: marker, type: "SET_ENABLED", enabled: extensionEnabled }, "*");
      }
    });
  } catch (_) {}

  function getRelayDedupKey(item) {
    if (!item) return null;
    const payload = item.payload;
    const name = item.eventName || "";
    const src = item.sourceType || "dataLayer";
    if (src === "shopify" && payload && typeof payload === "object") {
      const sId = payload.id || payload.clientId || payload.data?.id;
      if (sId) return `shopify:${name}:${sId}`;
      const ts = payload.timestamp || item.timestamp || "";
      return `shopify:${name}:${ts}_${JSON.stringify(payload.data || payload)}`;
    }
    if (src === "dataLayer" && payload && typeof payload === "object") {
      if (payload["gtm.uniqueEventId"] !== undefined) return `dataLayer:${name}:${payload["gtm.uniqueEventId"]}`;
      if (payload["gtm.start"] !== undefined) return `dataLayer:${name}:${payload["gtm.start"]}`;
    }
    // No stable ID: pass through (each message from main-hook is already a distinct push).
    return null;
  }

  const handleMessage = (event) => {
    if (!extensionEnabled) return;
    if (event.source !== window || (event.origin !== location.origin && event.origin !== "null") || !event.data || event.data.source !== marker) return;
    if (event.data.type === "EVENT" && event.data.payload && typeof event.data.payload === "object") {
      const item = event.data.payload;
      if (typeof item.eventName !== "string" || !["dataLayer", "shopify"].includes(item.sourceType)) return;
      const key = getRelayDedupKey(item);
      if (key) {
        if (seenEventKeys.has(key)) return;
        seenEventKeys.add(key);
        if (seenEventKeys.size > 500) {
          const first = seenEventKeys.values().next().value;
          seenEventKeys.delete(first);
        }
      }
      try { chrome.runtime.sendMessage({type: "DLPRO_EVENT", event: item}); } catch (_) {}
    }
    if (event.data.type === "GTM" && /^GTM-[A-Z0-9]{4,16}$/.test(event.data.gtmId || "")) {
      try { chrome.runtime.sendMessage({type: "DLPRO_GTM_DETECTED", gtmId: event.data.gtmId}); } catch (_) {}
    }
  };

  window.removeEventListener("message", handleMessage);
  window.addEventListener("message", handleMessage);
  // The saved GTM snippet is no longer run from here: a script tag added by a content script sat in the page without
  // running (2026-10-29). background.js runs it in the page itself, the same way the popup does.
})();
