const MAX_EVENTS_PER_TAB = 200;
const queueByTab = new Map();
// In-memory dedup keys per tab, so each incoming event doesn't re-stringify every stored event.
// Rebuilt lazily from storage after a service-worker restart.
const dedupKeysByTab = new Map();

async function isExtensionEnabled() {
  const {extension_enabled} = await chrome.storage.local.get("extension_enabled");
  return extension_enabled !== false;
}

// Content scripts are registered dynamically (not in manifest) so that pausing the
// extension unregisters them and new page loads carry zero injection cost.
const CONTENT_SCRIPTS = [
  {id: "dlpro-relay", js: ["content.js"], world: "ISOLATED"},
  {id: "dlpro-hook", js: ["main-hook.js"], world: "MAIN"}
].map((script) => ({
  ...script,
  matches: ["<all_urls>"],
  runAt: "document_start",
  allFrames: true,
  matchOriginAsFallback: true,
  persistAcrossSessions: true
}));
let contentScriptSync = Promise.resolve();

function syncContentScripts(enabled) {
  contentScriptSync = contentScriptSync.catch(() => {}).then(async () => {
    const ids = CONTENT_SCRIPTS.map((script) => script.id);
    const registered = await chrome.scripting.getRegisteredContentScripts({ids});
    if (!enabled) {
      if (registered.length) await chrome.scripting.unregisterContentScripts({ids: registered.map((s) => s.id)});
      return;
    }
    const registeredIds = new Set(registered.map((s) => s.id));
    const missing = CONTENT_SCRIPTS.filter((script) => !registeredIds.has(script.id));
    if (!missing.length) return;
    try {
      await chrome.scripting.registerContentScripts(missing);
    } catch (_) {
      // Older Chrome without matchOriginAsFallback support
      await chrome.scripting.registerContentScripts(missing.map(({matchOriginAsFallback, ...rest}) => rest));
    }
  });
  return contentScriptSync;
}

isExtensionEnabled().then(syncContentScripts).catch(() => {});

// Shopify checkout (and other strict sites) send a Content-Security-Policy that blocks the GTM snippet and gtm.js.
// For sites with a saved GTM snippet only, the page's CSP headers are dropped so the container loads like in GTM Preview.
const CSP_RULE_ID = 1;
let cspRuleSync = Promise.resolve();
function syncCspRules() {
  cspRuleSync = cspRuleSync.catch(() => {}).then(async () => {
    const [{dlpro_gtm_snippets: snippets = {}}, enabled] = await Promise.all([chrome.storage.local.get("dlpro_gtm_snippets"), isExtensionEnabled()]);
    const hosts = enabled ? Object.keys(snippets).filter((host) => snippets[host]?.code) : [];
    await chrome.declarativeNetRequest.updateDynamicRules({
      removeRuleIds: [CSP_RULE_ID],
      addRules: hosts.length ? [{
        id: CSP_RULE_ID, priority: 1,
        action: {type: "modifyHeaders", responseHeaders: ["content-security-policy", "content-security-policy-report-only"].map((header) => ({header, operation: "remove"}))},
        condition: {requestDomains: hosts, resourceTypes: ["main_frame"]}
      }] : []
    });
  });
  return cspRuleSync;
}
syncCspRules().catch(() => {});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && (changes.dlpro_gtm_snippets || changes.extension_enabled)) syncCspRules().catch(() => {});
});
chrome.runtime.onStartup.addListener(() => {
  isExtensionEnabled().then(syncContentScripts).catch(() => {});
});

const eventKey = (tabId) => `dlpro_events_${tabId}`;
// Saved GTM snippets per site: {[host]: {code, gtmId}}. Host is lowercased without "www."
const SNIPPETS_KEY = "dlpro_gtm_snippets";
const normalizeHost = (host = "") => String(host).toLowerCase().replace(/^www\./, "");
const gtmKey = (tabId) => `dlpro_gtm_${tabId}`;
// Current page load per tab: {id: commit time, url}. Stamped on events so pages stay apart when events persist.
const navKey = (tabId) => `dlpro_nav_${tabId}`;
const isShopifyPixelUrl = (url = "") => /\/sandbox\/modern\/|web-pixels-runtime|web-pixel|shopify-custom-pixel/i.test(url);

function getEventDedupKey(event) {
  if (!event) return null;
  const payload = event.payload;
  const src = event.sourceType || "dataLayer";
  const name = event.eventName || (payload && (payload.event || payload.name)) || "Data Push";
  const page = event.page?.id ?? "";

  if (src === "network") return `network:${event.id}`;

  if (src === "shopify" && payload && typeof payload === "object") {
    const sId = payload.id || payload.clientId || payload.data?.id;
    if (sId) return `shopify:${name}:${sId}`;
    const ts = payload.timestamp || event.timestamp || "";
    let dataStr = "";
    try { dataStr = (JSON.stringify(payload.data || payload) || "").slice(0, 512); } catch (_) { dataStr = String(payload).slice(0, 512); }
    return `shopify:${name}:${ts}_${dataStr}`;
  }

  if (src === "dataLayer" && payload && typeof payload === "object") {
    if (payload["gtm.uniqueEventId"] !== undefined) {
      return `dataLayer:${page}:${name}:${payload["gtm.uniqueEventId"]}`;
    }
    if (payload["gtm.start"] !== undefined) {
      return `dataLayer:${page}:${name}:${payload["gtm.start"]}`;
    }
    const ts = payload.timestamp || event.timestamp || "";
    let dataStr = "";
    try { dataStr = (JSON.stringify(payload) || "").slice(0, 512); } catch (_) { dataStr = String(payload).slice(0, 512); }
    return `dataLayer:${name}:${ts}_${dataStr}`;
  }

  let fallbackStr = "";
  try { fallbackStr = (JSON.stringify(payload || {}) || "").slice(0, 512); } catch (_) { fallbackStr = ""; }
  return `${src}:${name}:${fallbackStr}`;
}


// Inject capture scripts into Shopify pixel sandbox frames as they load
chrome.webNavigation.onDOMContentLoaded.addListener(async (details) => {
  if (!(await isExtensionEnabled())) return;
  // Handle Shopify pixel sandbox frames
  if (details.frameId !== 0 && isShopifyPixelUrl(details.url)) {
    const target = {tabId: details.tabId, frameIds: [details.frameId]};
    chrome.scripting.executeScript({target, files: ["content.js"], world: "ISOLATED"})
      .then(() => chrome.scripting.executeScript({target, files: ["main-hook.js"], world: "MAIN"}))
      .catch(() => {});
  }
});

async function startCapture(tabId) {
  const inject = async (frameId) => {
    const target = {tabId, frameIds: [frameId]};
    await chrome.scripting.executeScript({target, files: ["content.js"], world: "ISOLATED"});
    await chrome.scripting.executeScript({target, files: ["main-hook.js"], world: "MAIN"});
  };
  await inject(0);
  try {
    const frames = await chrome.webNavigation.getAllFrames({tabId});
    for (const frame of frames || []) {
      if (frame.frameId === 0) continue;
      try { await inject(frame.frameId); } catch (_) {}
    }
  } catch (_) {}
}

async function recoverSnapshot(tabId) {
  const tabFrames = await chrome.webNavigation.getAllFrames({tabId});
  const recovered = [];
  const seenKeys = new Set();

  for (const [frameIndex, frameInfo] of (tabFrames || []).entries()) {
    let frames;
    try {
      frames = await chrome.scripting.executeScript({
        target: {tabId, frameIds: [frameInfo.frameId]}, world: "MAIN",
        func: () => {
          if (!Array.isArray(window.dataLayer) || window.dataLayer.length === 0) return null;
          const seen = new WeakSet();
          const clean = (value, depth = 0) => {
            if (depth > 12) return "[Maximum depth]";
            if (value === null || ["string", "number", "boolean"].includes(typeof value)) return value;
            if (typeof value !== "object") return String(value);
            if (value instanceof Node) return `[DOM ${value.nodeName}]`;
            if (seen.has(value)) return "[Circular]";
            seen.add(value);
            if (Array.isArray(value)) return value.slice(0, 500).map((item) => clean(item, depth + 1));
            const result = {};
            for (const key of Object.keys(value).slice(0, 300)) {
              try { result[key] = clean(value[key], depth + 1); } catch (_) { result[key] = "[Unreadable]"; }
            }
            return result;
          };
          return {url: location.href, events: window.dataLayer.slice(-400).map((item) => clean(item))};
        }
      });
    } catch (_) { continue; }
    const result = frames?.[0]?.result;
    if (!result?.events) continue;
    const isShopifyFrame = isShopifyPixelUrl(result.url || frameInfo.url || "");
    
    result.events.filter((payload) => typeof payload?.event === "string").forEach((payload, index) => {
      const eventName = typeof payload?.event === "string" ? payload.event : isShopifyFrame && typeof payload?.name === "string" ? payload.name : "Data Push";
      const candidate = {
        id: `snapshot-${tabId}-${frameIndex}-${index}-${Date.now()}`,
        sequence: index + 1,
        sourceType: isShopifyFrame ? "shopify" : "dataLayer",
        eventName,
        payload,
        url: result.url || frameInfo.url,
        timestamp: Date.now(),
        recovered: true
      };
      const dedupKey = getEventDedupKey(candidate);
      if (dedupKey && !seenKeys.has(dedupKey)) {
        seenKeys.add(dedupKey);
        recovered.push(candidate);
      }
    });
  }
  return recovered.slice(-MAX_EVENTS_PER_TAB);
}

async function setBadge(tabId, count) {
  try {
    await chrome.action.setBadgeBackgroundColor({tabId, color: "#2563eb"});
    await chrome.action.setBadgeText({tabId, text: count ? String(Math.min(count, 999)) : ""});
  } catch (_) {}
}

function enqueue(tabId, operation) {
  const previous = queueByTab.get(tabId) || Promise.resolve();
  const next = previous.catch(() => {}).then(operation).finally(() => {
    if (queueByTab.get(tabId) === next) queueByTab.delete(tabId);
  });
  queueByTab.set(tabId, next);
  return next;
}

chrome.runtime.onInstalled.addListener(async () => {
  isExtensionEnabled().then(syncContentScripts).catch(() => {});
  const {settings} = await chrome.storage.local.get("settings");
  await chrome.storage.local.set({settings: {
      ...(settings || {}),
      // Raw Shopify analytics capture is gone; kept false so old stored values stay inert
      shopifyEnabled: false,
      shopifyDefaultOff: true,
      // Sandbox dataLayer → page GTM is on by default; a user choice made after this version is kept
      shopifyGtmPreview: settings?.sandboxDefaultOn === true ? settings.shopifyGtmPreview !== false : true,
      sandboxDefaultOn: true,
      lastGtmId: settings?.lastGtmId || "",
      highlightKeys: settings?.highlightKeys || ["items", "ecommerce", "user_data", "cart_state"]
    }});
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const tabId = sender.tab?.id ?? message.tabId;
  if (message?.type === "DLPRO_SET_ENABLED") {
    const enabled = message.enabled !== false;
    chrome.storage.local.set({extension_enabled: enabled})
      .then(() => syncContentScripts(enabled).catch(() => {}))
      .then(() => sendResponse({ok: true, enabled}))
      .catch(() => sendResponse({ok: false}));
    return true;
  }

  if (message?.type === "DLPRO_START_CAPTURE" && Number.isInteger(message.tabId)) {
    isExtensionEnabled().then((enabled) => {
      if (!enabled) return sendResponse({ok: true, paused: true});
      return startCapture(message.tabId).then(() => sendResponse({ok: true})).catch(() => sendResponse({ok: false, error: "Capture is unavailable on this browser page. Open a regular website tab."}));
    });
    return true;
  }

  if (message?.type === "DLPRO_EVENT" && Number.isInteger(tabId)) {
    if (message.event?.sourceType === "dataLayer" && (!message.event.eventName || message.event.eventName === "Data Push")) {
      sendResponse({ok: true, ignored: true});
      return false;
    }
    enqueue(tabId, async () => {
      const key = eventKey(tabId);
      const stored = await chrome.storage.local.get(["settings", "extension_enabled", key, navKey(tabId)]);
      if (stored.extension_enabled === false) return;
      const settings = stored.settings || {shopifyGtmPreview: true};
      // Sandbox dataLayer pushes forward to the page's GTM when that toggle is on, and are listed too
      const forwardToPage = message.event?.sourceType === "shopify" && message.event.channel === "dataLayer" && sender.frameId > 0 && settings.shopifyGtmPreview !== false;
      // Raw Shopify analytics events are not captured; only the sandbox's dataLayer pushes, listed as DataLayer
      if (message.event?.sourceType === "shopify") {
        if (!forwardToPage) return;
        message.event.sourceType = "dataLayer";
      }
      message.event.page = stored[navKey(tabId)] || null;

      const events = Array.isArray(stored[key]) ? stored[key] : [];

      let dedupKeys = dedupKeysByTab.get(tabId);
      if (!dedupKeys) {
        dedupKeys = new Set(events.map(getEventDedupKey).filter(Boolean));
        dedupKeysByTab.set(tabId, dedupKeys);
      }
      const incomingDedupKey = getEventDedupKey(message.event);
      if (incomingDedupKey) {
        if (dedupKeys.has(incomingDedupKey)) return; // Ignore duplicate
        dedupKeys.add(incomingDedupKey);
      }

      // Only the pixel's own dataLayer pushes go to the page's GTM. The pixel frame runs its own (published) GTM too, and its
      // gtm.* and tracking_setup_* results forwarded here doubled every event in Preview (2026-10-29).
      // Shopify analytics events (checkout_completed etc.) are not pushed: the pixel's own dataLayer already maps them.
      const forwardedName = String(message.event?.eventName || message.event?.payload?.event || "");
      if (forwardToPage && !/^(gtm\.|tracking_setup_)/.test(forwardedName)) {
        chrome.scripting.executeScript({
          target: {tabId, frameIds: [0]}, world: "MAIN", args: [message.event],
          func: (capturedEvent) => {
            const payload = capturedEvent.payload;
            const eventData = payload && typeof payload === "object" && !Array.isArray(payload) ? {...payload} : {value: payload};
            // The sandbox GTM's own ids would clash with the page's GTM, which assigns fresh ones
            for (const key of Object.keys(eventData)) if (key.startsWith("gtm.")) delete eventData[key];
            if (!eventData.event) eventData.event = capturedEvent.eventName || "shopify_custom_pixel_event";
            window.dataLayer = window.dataLayer || [];
            window.__DLPRO_SUPPRESS_CAPTURE__ = true;
            try { window.dataLayer.push(eventData); } finally { window.__DLPRO_SUPPRESS_CAPTURE__ = false; }
          }
        }).catch(() => {});
      }

      message.event.sequence = events.length + 1;
      events.push(message.event);
      if (events.length > MAX_EVENTS_PER_TAB) {
        events.splice(0, events.length - MAX_EVENTS_PER_TAB);
        for (let i = 0; i < events.length; i++) events[i].sequence = i + 1;
        dedupKeysByTab.set(tabId, new Set(events.map(getEventDedupKey).filter(Boolean)));
      }

      await chrome.storage.local.set({[key]: events});
      await setBadge(tabId, events.length);
    }).then(() => sendResponse({ok: true})).catch(() => sendResponse({ok: false}));
    return true;
  }

  if (message?.type === "DLPRO_GTM_DETECTED" && Number.isInteger(tabId)) {
    chrome.storage.local.set({[gtmKey(tabId)]: message.gtmId}).then(() => sendResponse({ok: true}));
    return true;
  }

  if (message?.type === "DLPRO_GET_STATE" && Number.isInteger(message.tabId)) {
    const target = message.tabId;
    const domain = message.domain || "";
    // Flush any in-flight enqueue operations first, then do a single authoritative read.
    (queueByTab.get(target) || Promise.resolve()).catch(() => {}).then(async () => {
      try {
        // Brief settle wait if storage is still empty (first popup open on a busy page)
        const probe = await chrome.storage.local.get(eventKey(target));
        if (!probe[eventKey(target)]?.length) {
          await new Promise((resolve) => setTimeout(resolve, 100));
          await (queueByTab.get(target) || Promise.resolve()).catch(() => {});
        }

        // Single authoritative read
        const current = await chrome.storage.local.get([eventKey(target), gtmKey(target), "settings", SNIPPETS_KEY, "extension_enabled"]);
        const extensionEnabled = current.extension_enabled !== false;
        const rawEvents = (current[eventKey(target)] || []).filter((event) => event?.eventName && event.eventName !== "Data Push");

        // Strict deduplication of stored events
        const seen = new Set();
        let events = [];
        for (const ev of rawEvents) {
          const k = getEventDedupKey(ev);
          if (!k || !seen.has(k)) {
            if (k) seen.add(k);
            events.push(ev);
          }
        }
        for (let i = 0; i < events.length; i++) {
          events[i].sequence = i + 1;
        }

        if (events.length !== (current[eventKey(target)] || []).length) {
          await chrome.storage.local.set({[eventKey(target)]: events});
          await setBadge(target, events.length);
        }
        if (!events.length && extensionEnabled) {
          try {
            const recovered = await recoverSnapshot(target);
            if (recovered.length) {
              const recSeen = new Set();
              events = [];
              for (const item of recovered) {
                const k = getEventDedupKey(item);
                if (!k || !recSeen.has(k)) {
                  if (k) recSeen.add(k);
                  events.push(item);
                }
              }
              for (let i = 0; i < events.length; i++) {
                events[i].sequence = i + 1;
              }
              await chrome.storage.local.set({[eventKey(target)]: events});
              await setBadge(target, events.length);
            }
          } catch (_) {}
        }

        const snippet = domain ? (current[SNIPPETS_KEY] || {})[normalizeHost(domain)] : null;
        const injectedGtmId = snippet?.gtmId || "";
        const isInjected = Boolean(snippet?.code);
        const effectiveGtmId = current[gtmKey(target)] || injectedGtmId || "";

        sendResponse({
          events,
          gtmId: effectiveGtmId,
          injectedGtmId,
          injectedCode: snippet?.code || "",
          isInjected,
          extensionEnabled,
          settings: current.settings || {shopifyEnabled: false, shopifyGtmPreview: true, highlightKeys: ["items", "ecommerce", "user_data", "cart_state"]}
        });
      } catch (_) {
        sendResponse({events: [], gtmId: "", settings: {shopifyEnabled: false}});
      }
    }).catch(() => sendResponse({events: [], gtmId: "", settings: {shopifyEnabled: false}}));
    return true;
  }


  if (message?.type === "DLPRO_CLEAR" && Number.isInteger(message.tabId)) {
    const target = message.tabId;
    dedupKeysByTab.delete(target);
    chrome.storage.local.remove(eventKey(target)).then(() => setBadge(target, 0)).then(() => sendResponse({ok: true}));
    return true;
  }

  if (message?.type === "DLPRO_SETTINGS") {
    chrome.storage.local.get("settings").then(async ({settings = {}}) => {
      const next = {...settings, ...message.settings};
      await chrome.storage.local.set({settings: next});
      sendResponse({ok: true, settings: next});
    });
    return true;
  }
});


// GTM Preview Loader: the user pastes their own GTM snippet, we run it in the page as an
// inline script. content.js re-injects saved snippets on every page load.
function injectSnippetInPage(code, gtmId) {
  const ours = document.querySelectorAll('script[data-dlpro-injected="true"]');
  const hadOurs = ours.length > 0;
  ours.forEach((script) => script.remove());
  if (!hadOurs && gtmId) {
    const native = [...document.scripts].some((script) => (script.src || "").includes(`id=${gtmId}`));
    if (native || window.google_tag_manager?.[gtmId]) {
      return {ok: false, error: `${gtmId} is already on this page natively.`};
    }
  }
  // A strict page CSP blocks inline scripts silently, so probe first
  const probe = document.createElement("script");
  probe.textContent = 'document.currentScript.setAttribute("data-dlpro-ran", "1");';
  (document.head || document.documentElement).append(probe);
  const inlineAllowed = probe.getAttribute("data-dlpro-ran") === "1";
  probe.remove();
  if (!inlineAllowed) {
    return {ok: false, csp: true, error: "This site's Content Security Policy blocks injected scripts."};
  }
  const script = document.createElement("script");
  script.setAttribute("data-dlpro-injected", "true");
  script.textContent = code;
  (document.head || document.documentElement).prepend(script);
  return {ok: true};
}

// Saved snippets run on every page load of their site: executeScript in the page's own world at document start, the
// same call the popup uses, instead of a script tag added by content.js (that tag stayed in the page and never ran).
chrome.webNavigation.onCommitted.addListener(async (details) => {
  if (details.frameId !== 0 || !/^https?:/.test(details.url)) return;
  try {
    if (!(await isExtensionEnabled())) return;
    const {[SNIPPETS_KEY]: snippets = {}} = await chrome.storage.local.get(SNIPPETS_KEY);
    const snippet = snippets[normalizeHost(new URL(details.url).hostname)];
    if (!snippet?.code) return;
    await chrome.scripting.executeScript({
      target: {tabId: details.tabId, frameIds: [0]}, world: "MAIN", injectImmediately: true,
      args: [snippet.code, snippet.gtmId || ""], func: injectSnippetInPage
    });
    if (snippet.gtmId) await chrome.storage.local.set({[gtmKey(details.tabId)]: snippet.gtmId});
  } catch (_) {}
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "DLPRO_INJECT_GTM") {
    const target = message.tabId;
    const host = normalizeHost(message.domain);
    const code = String(message.code || "");
    const gtmId = String(message.gtmId || "").toUpperCase();
    if (!Number.isInteger(target) || !host || !code.trim()) {
      sendResponse({ok: false, error: "Paste your GTM container code first."});
      return false;
    }
    // The website is typed by the user; inject into the open tab only when it is that site,
    // otherwise just save — content.js injects it the next time that site loads.
    const injectNow = normalizeHost(message.tabDomain) === host;
    isExtensionEnabled().then(async (enabled) => {
      if (!enabled) return sendResponse({ok: false, error: "Extension is paused. Turn it ON to inject."});
      let result = {ok: true, savedOnly: true};
      if (injectNow) {
        const results = await chrome.scripting.executeScript({
          target: {tabId: target, frameIds: [0]}, world: "MAIN", args: [code, gtmId], func: injectSnippetInPage
        });
        result = results?.[0]?.result || {ok: false, error: "Could not inject GTM into this page."};
      }
      // A CSP block on the open page (e.g. Shopify checkout) is fixed by the CSP rule once the snippet is saved: save, then reload
      const blockedByCsp = injectNow && result.csp;
      if (result.ok || blockedByCsp) {
        const {[SNIPPETS_KEY]: snippets = {}} = await chrome.storage.local.get(SNIPPETS_KEY);
        snippets[host] = {code, gtmId};
        await chrome.storage.local.set({[SNIPPETS_KEY]: snippets});
        await syncCspRules();
        if (injectNow && gtmId) await chrome.storage.local.set({[gtmKey(target)]: gtmId});
      }
      if (blockedByCsp) {
        await chrome.tabs.reload(target);
        result = {ok: true, reloaded: true};
      }
      sendResponse(result);
    }).catch(() => sendResponse({ok: false, error: "This page does not allow extension script injection."}));
    return true;
  }

  if (message?.type === "DLPRO_REMOVE_GTM") {
    const target = message.tabId;
    const host = normalizeHost(message.domain);
    (async () => {
      const {[SNIPPETS_KEY]: snippets = {}} = await chrome.storage.local.get(SNIPPETS_KEY);
      const gtmId = snippets[host]?.gtmId || "";
      delete snippets[host];
      await chrome.storage.local.set({[SNIPPETS_KEY]: snippets});
      let remainingGtm;
      if (Number.isInteger(target) && normalizeHost(message.tabDomain) === host) {
        remainingGtm = "";
        try {
          const results = await chrome.scripting.executeScript({
            target: {tabId: target, frameIds: [0]}, world: "MAIN", args: [gtmId],
            func: (id) => {
              document.querySelectorAll('script[data-dlpro-injected="true"]').forEach((s) => s.remove());
              if (id) {
                document.querySelectorAll(`script[src*="id=${id}"]`).forEach((s) => s.remove());
                try { delete window.google_tag_manager[id]; } catch (_) {}
              }
              for (const script of document.scripts) {
                const match = (script.src || "").match(/[?&]id=(GTM-[A-Z0-9]+)/i);
                if (match) return match[1].toUpperCase();
              }
              return "";
            }
          });
          remainingGtm = results?.[0]?.result || "";
        } catch (_) {}
        await chrome.storage.local.set({[gtmKey(target)]: remainingGtm});
      }
      sendResponse({ok: true, remainingGtm});
    })().catch(() => sendResponse({ok: false, error: "Could not remove the saved GTM code."}));
    return true;
  }
  return false;
});

chrome.webNavigation.onCommitted.addListener(async ({tabId, frameId, url, timeStamp}) => {
  if (frameId !== 0) return;
  // New page load: clear events unless "Keep events across pages" is on
  const {settings} = await chrome.storage.local.get("settings");
  await enqueue(tabId, async () => {
    dedupKeysByTab.delete(tabId);
    await chrome.storage.local.set({[navKey(tabId)]: {id: Math.round(timeStamp), url}});
    if (settings?.persistEvents === true) return;
    await chrome.storage.local.remove(eventKey(tabId));
    await setBadge(tabId, 0);
  });

  // Preserve GTM badge if this domain has an active injected GTM ID
  try {
    let hostname = "";
    if (url) {
      try { hostname = new URL(url).hostname; } catch (_) {}
    }
    if (!hostname) {
      const tab = await chrome.tabs.get(tabId).catch(() => null);
      if (tab?.url) {
        try { hostname = new URL(tab.url).hostname; } catch (_) {}
      }
    }
    if (hostname) {
      const {[SNIPPETS_KEY]: snippets = {}} = await chrome.storage.local.get(SNIPPETS_KEY);
      const injectedId = snippets[normalizeHost(hostname)]?.gtmId || "";
      if (injectedId) {
        await chrome.storage.local.set({[gtmKey(tabId)]: injectedId});
      } else {
        await chrome.storage.local.remove(gtmKey(tabId));
      }
    } else {
      await chrome.storage.local.remove(gtmKey(tabId));
    }
  } catch (_) {}
});

chrome.tabs.onRemoved.addListener((tabId) => {
  chrome.storage.local.remove([eventKey(tabId), gtmKey(tabId), navKey(tabId)]);
  queueByTab.delete(tabId);
  dedupKeysByTab.delete(tabId);
});

// Network hits: the requests GA4, Meta and Google Ads actually send, so a dataLayer push can be
// checked against what reached the platform.
// shortcut: known Google/Meta hosts only; server-side GTM on a custom domain is not caught.
const NETWORK_URLS = [
  "*://*.google-analytics.com/*",
  "*://*.analytics.google.com/*",
  "*://*.facebook.com/tr*",
  "*://*.googleadservices.com/pagead/*",
  "*://*.doubleclick.net/pagead/*"
];

const GA4_ITEM_KEYS = {id: "item_id", nm: "item_name", br: "item_brand", ca: "item_category", va: "item_variant", pr: "price", qt: "quantity", cp: "coupon", ds: "discount", af: "affiliation", lp: "index"};
const numberOr = (value) => (value !== "" && Number.isFinite(Number(value)) ? Number(value) : value);

function parseGa4Item(raw) {
  const item = {};
  for (const part of raw.split("~")) {
    const key = part.slice(0, 2);
    item[GA4_ITEM_KEYS[key] || key] = ["pr", "qt", "ds", "lp"].includes(key) ? numberOr(part.slice(2)) : part.slice(2);
  }
  return item;
}

function parseGa4Hit(params) {
  const hit = {platform: "GA4", event: params.get("en") || "", measurement_id: params.get("tid") || "", params: {}, user_properties: {}, items: [], other: {}};
  for (const [key, value] of params) {
    if (key.startsWith("ep.")) hit.params[key.slice(3)] = value;
    else if (key.startsWith("epn.")) hit.params[key.slice(4)] = numberOr(value);
    else if (key.startsWith("up.")) hit.user_properties[key.slice(3)] = value;
    else if (key.startsWith("upn.")) hit.user_properties[key.slice(4)] = numberOr(value);
    else if (/^pr\d+$/.test(key)) hit.items.push(parseGa4Item(value));
    else if (key === "cu") hit.params.currency = value;
    else if (key === "dl") hit.page_location = value;
    else if (key === "cid") hit.client_id = value;
    else if (!["en", "tid"].includes(key)) hit.other[key] = value;
  }
  if (!hit.items.length) delete hit.items;
  return hit;
}

function parseNetworkHit(details) {
  let url;
  try { url = new URL(details.url); } catch (_) { return []; }
  const bytes = details.requestBody?.raw?.[0]?.bytes;
  const body = bytes ? new TextDecoder().decode(bytes) : "";

  if (/\/g\/collect$/.test(url.pathname)) {
    // A batched GA4 request carries one event per body line; URL params are shared
    const lines = body.split("\n").map((line) => line.trim()).filter(Boolean);
    return (lines.length ? lines : [""]).map((line) => {
      const params = new URLSearchParams(url.search);
      for (const [key, value] of new URLSearchParams(line)) params.set(key, value);
      const hit = parseGa4Hit(params);
      return {name: `GA4 · ${hit.event || "hit"}`, payload: hit};
    });
  }

  if (/facebook\.com$/.test(url.hostname) && url.pathname.startsWith("/tr")) {
    const params = new URLSearchParams(url.search);
    for (const [key, values] of Object.entries(details.requestBody?.formData || {})) params.set(key, values[0]);
    const hit = {platform: "Meta", event: params.get("ev") || "", pixel_id: params.get("id") || "", event_id: params.get("eid") || "", custom_data: {}, user_data: {}, other: {}};
    for (const [key, value] of params) {
      const match = key.match(/^(cd|ud)\[(.+)\]$/);
      if (match) (match[1] === "cd" ? hit.custom_data : hit.user_data)[match[2]] = match[1] === "cd" && key !== "cd[content_ids]" ? numberOr(value) : value;
      else if (!["ev", "id", "eid"].includes(key)) hit.other[key] = value;
    }
    return [{name: `Meta · ${hit.event || "hit"}`, payload: hit}];
  }

  const ads = url.pathname.match(/^\/pagead\/(conversion|viewthroughconversion)\/(\d+)/);
  if (ads) {
    const params = Object.fromEntries(url.searchParams);
    const hit = {platform: "Google Ads", event: ads[1] === "conversion" ? "conversion" : "remarketing", conversion_id: `AW-${ads[2]}`, label: params.label || "", value: numberOr(params.value ?? ""), currency_code: params.currency_code || "", transaction_id: params.oid || "", other: params};
    return [{name: `Google Ads · ${hit.event}`, payload: hit}];
  }
  return [];
}

function appendNetworkEvents(tabId, hits) {
  return enqueue(tabId, async () => {
    const key = eventKey(tabId);
    const stored = await chrome.storage.local.get(["settings", "extension_enabled", key, navKey(tabId)]);
    if (stored.extension_enabled === false || stored.settings?.networkEnabled !== true) return;
    const events = Array.isArray(stored[key]) ? stored[key] : [];
    for (const event of hits) {
      event.page = stored[navKey(tabId)] || null;
      event.sequence = events.length + 1;
      events.push(event);
    }
    if (events.length > MAX_EVENTS_PER_TAB) {
      events.splice(0, events.length - MAX_EVENTS_PER_TAB);
      for (let i = 0; i < events.length; i++) events[i].sequence = i + 1;
      dedupKeysByTab.delete(tabId);
    }
    await chrome.storage.local.set({[key]: events});
    await setBadge(tabId, events.length);
  }).catch(() => {});
}

let networkSequence = 0;
function onNetworkRequest(details) {
  if (details.tabId < 0) return;
  const hits = parseNetworkHit(details);
  if (!hits.length) return;
  const timestamp = Math.round(details.timeStamp);
  appendNetworkEvents(details.tabId, hits.map(({name, payload}) => ({
    id: `net-${timestamp}-${++networkSequence}`, sourceType: "network", eventName: name, payload, url: details.initiator || "", timestamp
  })));
}

// Off by default: the listener is attached only while the setting is on, so no request is inspected otherwise
async function syncNetworkListener() {
  const {settings, extension_enabled: master} = await chrome.storage.local.get(["settings", "extension_enabled"]);
  const wanted = master !== false && settings?.networkEnabled === true;
  const attached = chrome.webRequest.onBeforeRequest.hasListener(onNetworkRequest);
  if (wanted && !attached) chrome.webRequest.onBeforeRequest.addListener(onNetworkRequest, {urls: NETWORK_URLS}, ["requestBody"]);
  if (!wanted && attached) chrome.webRequest.onBeforeRequest.removeListener(onNetworkRequest);
}
syncNetworkListener();
chrome.storage.onChanged.addListener((changes) => { if (changes.settings || changes.extension_enabled) syncNetworkListener(); });
