(() => {
  if (window.__DL_CHECKER_PRO_V2__) return;
  window.__DL_CHECKER_PRO_V2__ = true;
  let sequence = 0;
  const seen = new WeakSet();
  const emittedKeys = new Set();
  const isShopifyPixelFrame = /\/sandbox\/modern\/|web-pixels-runtime|web-pixel|shopify-custom-pixel/i.test(location.href);
  // Toggled by content.js (SET_ENABLED). While paused we skip cloning/posting,
  // stop the GTM DOM observer and stop Shopify polling.
  let enabled = true;

  function clone(value, depth = 0, stack = new WeakSet()) {
    if (depth > 14) return "[Maximum depth]";
    if (value === null || ["string", "number", "boolean"].includes(typeof value)) return value;
    if (typeof value === "undefined") return null;
    if (typeof value === "function") return `[Function${value.name ? `: ${value.name}` : ""}]`;
    if (typeof value === "bigint") return `${value}n`;
    if (typeof value !== "object") return String(value);
    if (value instanceof Node) return `[DOM ${value.nodeName}]`;
    if (stack.has(value)) return "[Circular]";
    stack.add(value);
    if (value instanceof Date) return value.toISOString();
    if (Array.isArray(value)) return value.slice(0, 1000).map((item) => clone(item, depth + 1, stack));
    const result = {};
    for (const key of Object.keys(value).slice(0, 500)) {
      try { result[key] = clone(value[key], depth + 1, stack); } catch (_) { result[key] = "[Unreadable]"; }
    }
    return result;
  }

  function getDedupKey(payload, sourceType, eventName) {
    if (!payload) return null;
    if (sourceType === "shopify" && typeof payload === "object") {
      const shopifyId = payload.id || payload.clientId || payload.data?.id;
      if (shopifyId) return `shopify:${eventName}:${shopifyId}`;
      const ts = payload.timestamp || "";
      let dataStr = "";
      try { dataStr = JSON.stringify(payload.data || payload); } catch (_) { dataStr = String(payload); }
      return `shopify:${eventName}:${ts}_${dataStr}`;
    }
    if (sourceType === "dataLayer" && typeof payload === "object") {
      if (payload["gtm.uniqueEventId"] !== undefined) return `dataLayer:${eventName}:${payload["gtm.uniqueEventId"]}`;
      if (payload["gtm.start"] !== undefined) return `dataLayer:${eventName}:${payload["gtm.start"]}`;
    }
    // No stable ID: don't dedup by content — identical repeated pushes (e.g. two
    // add_to_cart clicks) are real events. Same-object re-pushes are caught by `seen`.
    return null;
  }

  function emit(payload, sourceType = isShopifyPixelFrame ? "shopify" : "dataLayer", name) {
    if (!enabled) return;
    if ((!payload || typeof payload !== "object" || typeof payload.event !== "string") && !name) return;
    let safePayload;
    try { safePayload = clone(payload); } catch (_) { safePayload = "[Unserializable]"; }
    const eventName = name || (safePayload && typeof safePayload === "object" && typeof safePayload.event === "string" ? safePayload.event : "Data Push");
    
    const dedupKey = getDedupKey(safePayload, sourceType, eventName);
    if (dedupKey) {
      if (emittedKeys.has(dedupKey)) return;
      emittedKeys.add(dedupKey);
      if (emittedKeys.size > 500) {
        const first = emittedKeys.values().next().value;
        emittedKeys.delete(first);
      }
    }

    window.postMessage({
      source: "DL_CHECKER_PRO_V2", type: "EVENT",
      // channel: a dataLayer push, or a Shopify analytics event (only pushes are forwarded to the page's GTM)
      payload: {id: `${Date.now()}-${++sequence}`, sequence, sourceType, eventName, channel: name ? "analytics" : "dataLayer", payload: safePayload, url: location.href, timestamp: Date.now()}
    }, "*");
  }

  function patchLayer(layer) {
    if (!Array.isArray(layer) || layer.__dl_checker_pro_v2__) return layer;
    for (const item of layer) {
      if (item && typeof item === "object" && !seen.has(item)) { seen.add(item); emit(item); }
    }
    const originalPush = layer.push;
    Object.defineProperty(layer, "push", {configurable: true, writable: true, value: function (...items) {
      for (const item of items) {
        if (window.__DLPRO_SUPPRESS_CAPTURE__) continue;
        if (item && typeof item === "object") {
          if (seen.has(item)) continue;
          seen.add(item);
        }
        emit(item);
      }
      return originalPush.apply(this, items);
    }});
    Object.defineProperty(layer, "__dl_checker_pro_v2__", {value: true, configurable: true});
    return layer;
  }

  let currentLayer = Array.isArray(window.dataLayer) ? patchLayer(window.dataLayer) : [];
  try {
    Object.defineProperty(window, "dataLayer", {
      configurable: true, enumerable: true,
      get: () => currentLayer,
      set: (value) => { currentLayer = Array.isArray(value) ? patchLayer(value) : value; }
    });
  } catch (_) { window.dataLayer = currentLayer; }

  function detectGtm() {
    if (!enabled) return;
    const ids = new Set();
    for (const script of document.scripts) {
      const match = (script.src || "").match(/[?&]id=(GTM-[A-Z0-9]+)/i);
      if (match) ids.add(match[1].toUpperCase());
    }
    try { Object.keys(window.google_tag_manager || {}).filter((key) => /^GTM-[A-Z0-9]+$/.test(key)).forEach((id) => ids.add(id)); } catch (_) {}
    for (const gtmId of ids) window.postMessage({source: "DL_CHECKER_PRO_V2", type: "GTM", gtmId}, "*");
  }
  detectGtm();

  // Debounced observer — coalesces rapid DOM mutations (SPAs, lazy-loaded scripts)
  // into a single detectGtm call every 150 ms instead of firing on every node addition.
  let gtmDebounceTimer;
  const gtmObserver = new MutationObserver(() => {
    clearTimeout(gtmDebounceTimer);
    gtmDebounceTimer = setTimeout(detectGtm, 150);
  });
  const observeDocument = () => {
    if (document.documentElement) gtmObserver.observe(document.documentElement, {childList: true, subtree: true});
  };
  observeDocument();
  if (!document.documentElement) document.addEventListener("DOMContentLoaded", observeDocument, {once: true});
  window.addEventListener("load", detectGtm, {once: true});

  window.addEventListener("message", (event) => {
    if (event.source !== window || !event.data || event.data.source !== "DL_CHECKER_PRO_V2") return;
    if (event.data.type === "SET_ENABLED") {
      setEnabled(event.data.enabled !== false);
    }
  });

  let shopifySubscribed = false;
  let shopifySubscribePending = false;
  const capturedShopifyEventIds = new Set();

  async function subscribeShopify() {
    if (shopifySubscribed || shopifySubscribePending) return;
    const analytics = window.Shopify?.analytics || window.analytics;
    if (!analytics || typeof analytics.subscribe !== "function") return;
    
    const capture = (event) => {
      if (!event || typeof event !== "object") return;
      const eventId = event.id || event.clientId || (event.data && event.data.id);
      const eventName = event.name || event.type || "Shopify Event";
      const eventKey = eventId
        ? `shopify:${eventName}:${eventId}`
        : `shopify:${eventName}:${event.timestamp || ""}_${JSON.stringify(event.data || {})}`;
      
      if (capturedShopifyEventIds.has(eventKey)) return;
      capturedShopifyEventIds.add(eventKey);
      if (capturedShopifyEventIds.size > 500) {
        const first = capturedShopifyEventIds.values().next().value;
        capturedShopifyEventIds.delete(first);
      }
      emit(event, "shopify", eventName);
    };

    shopifySubscribePending = true;
    try {
      await analytics.subscribe("all_events", capture);
      shopifySubscribed = true;
    } catch (_) {
      let subscribed = 0;
      for (const eventName of ["page_viewed", "product_viewed", "product_added_to_cart", "product_removed_from_cart", "collection_viewed", "cart_viewed", "checkout_started", "checkout_contact_info_submitted", "checkout_address_info_submitted", "checkout_shipping_info_submitted", "checkout_shipping_rate_submitted", "checkout_completed", "payment_info_submitted", "search_submitted"]) {
        try {
          await analytics.subscribe(eventName, (event) => capture({...event, name: eventName}));
          subscribed++;
        } catch (_) {}
      }
      shopifySubscribed = subscribed > 0;
    } finally {
      shopifySubscribePending = false;
    }
  }

  let attempts = 0;
  let timer;
  function startShopifyPolling() {
    clearInterval(timer);
    if (!enabled || shopifySubscribed) return;
    attempts = 0;
    timer = setInterval(() => {
      subscribeShopify();
      if (++attempts >= 120 || shopifySubscribed) clearInterval(timer);
    }, 500);
  }
  startShopifyPolling();

  // SPA navigation guard — if Shopify analytics loads lazily on a subsequent
  // route (after the 60 s cap), reset the counter so we retry on the new page.
  function onSpaNavigate() {
    startShopifyPolling();
  }

  function setEnabled(next) {
    if (next === enabled) return;
    enabled = next;
    if (enabled) {
      observeDocument();
      detectGtm();
      startShopifyPolling();
    } else {
      gtmObserver.disconnect();
      clearTimeout(gtmDebounceTimer);
      clearInterval(timer);
    }
  }
  window.addEventListener("popstate", onSpaNavigate);
  window.addEventListener("hashchange", onSpaNavigate);
})();

