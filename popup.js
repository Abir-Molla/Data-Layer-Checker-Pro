let copyNameTimer = null;
let copyJsonTimer = null;

function resetActionButtons() {
  if (typeof copyNameTimer !== "undefined" && copyNameTimer) clearTimeout(copyNameTimer);
  if (typeof copyJsonTimer !== "undefined" && copyJsonTimer) clearTimeout(copyJsonTimer);
  const copyNameBtn = document.getElementById("copyEventNameBtn") || document.getElementById("copyName") || document.querySelector('[data-action="copy-name"]');
  const copyJsonBtn = document.getElementById("copyEventJsonBtn") || document.getElementById("copyJson") || document.querySelector('[data-action="copy-json"]');
  if (copyNameBtn) {
    copyNameBtn.classList.remove("copied");
    const span = copyNameBtn.querySelector("span");
    if (span) {
      span.textContent = "Copy event name";
    } else {
      copyNameBtn.textContent = "Copy event name";
    }
    copyNameBtn.title = "Copy event name";
    copyNameBtn.setAttribute("aria-label", "Copy event name");
  }
  if (copyJsonBtn) {
    copyJsonBtn.classList.remove("copied");
    const span = copyJsonBtn.querySelector("span");
    if (span) {
      span.textContent = "Copy JSON";
    } else {
      copyJsonBtn.textContent = "Copy JSON";
    }
    copyJsonBtn.title = "Copy JSON";
    copyJsonBtn.setAttribute("aria-label", "Copy JSON");
  }
}

document.addEventListener("DOMContentLoaded", async () => {
  const $ = (selector) => document.querySelector(selector);
  // Same page runs as the toolbar popup and as the Chrome side panel
  const isSidePanel = !chrome.extension?.getViews?.({type: "popup"}).includes(window);
  document.documentElement.classList.toggle("side-panel", isSidePanel);
  const eventsList = $("#eventsList");
  const tree = $("#jsonTree");
  const state = {
    tabId: null,
    domain: "",
    events: [],
    gtmId: "",
    injectedGtmId: "",
    injectedCode: "",
    isInjected: false,
    extensionEnabled: true,
    settings: {},
    selectedId: null,
    filter: "dataLayer",
    cookies: [],
    storage: [],
    setup: [],
    view: (() => { try { return localStorage.getItem("dlpro_view") === "json" ? "json" : "table"; } catch (_) { return "table"; } })(),
    query: "",
    collapsed: new Set(),
    copied: new Set()
  };

  function updateMasterToggleUI(enabled) {
    const masterToggle = $("#masterToggle");
    const masterToggleLabel = $("#masterToggleLabel");
    const masterToggleWrap = $("#masterToggleWrap");
    const disabledBanner = $("#disabledBanner");
    const app = $(".app");

    if (masterToggle) masterToggle.checked = enabled;
    if (masterToggleLabel) masterToggleLabel.textContent = enabled ? "ON" : "OFF";
    if (masterToggleWrap) {
      masterToggleWrap.classList.toggle("is-off", !enabled);
      masterToggleWrap.title = enabled ? "Extension is active (ON). Click to pause." : "Extension is paused (OFF). Click to resume.";
    }
    if (disabledBanner) disabledBanner.hidden = enabled;
    if (app) app.classList.toggle("extension-paused", !enabled);
  }

  let toastTimer;
  let gtmCopyTimer;

  const COPY_ICON_SVG = '<svg viewBox="0 0 20 20"><rect x="7" y="7" width="10" height="11" rx="1.5"/><path d="M13 5V3.5A1.5 1.5 0 0 0 11.5 2h-8A1.5 1.5 0 0 0 2 3.5v9A1.5 1.5 0 0 0 3.5 14H5"/></svg>';
  const CHECK_ICON_SVG = '<svg viewBox="0 0 20 20"><path d="m4 10 4 4 8-8"/></svg>';

  const friendlyName = (name = "Data Push") => ({
    "gtm.js": "Container Loaded",
    "gtm.dom": "DOM Ready",
    "gtm.load": "Window Loaded",
    "gtm.click": "Click",
    "gtm.linkClick": "Link Click",
    "gtm.formSubmit": "Form Submit",
    "gtm.historyChange": "History Change",
    "gtm.scrollDepth": "Scroll Depth"
  })[name] || name;

  const isGtm = (event) => /^gtm\./.test(event?.eventName || event?.name || event?.event || "");
  
  const safeStringify = (value) => {
    try {
      return JSON.stringify(value);
    } catch (_) {
      return String(value);
    }
  };

  function getEventDedupKey(event) {
    if (!event) return null;
    const payload = event.payload !== undefined ? event.payload : (event.data !== undefined ? event.data : event);
    const src = event.sourceType || "dataLayer";
    const name = event.eventName || event.name || event.event || (payload && (payload.event || payload.name)) || "Data Push";
    const page = event.page?.id ?? "";

    if (src === "network") return `network:${event.id}`;

    if (src === "shopify" && payload && typeof payload === "object") {
      const sId = payload.id || payload.clientId || payload.data?.id;
      if (sId) return `shopify:${name}:${sId}`;
      const ts = payload.timestamp || event.timestamp || "";
      const dataStr = safeStringify(payload.data || payload);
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
      return `dataLayer:${name}:${ts}_${safeStringify(payload)}`;
    }

    return `${src}:${name}:${safeStringify(payload || {})}`;
  }

  function deduplicateAndSequence(eventsArray = []) {
    const valid = (eventsArray || []).filter((e) => e && (e.eventName || e.name || e.event));
    const seen = new Set();
    const unique = [];
    for (const ev of valid) {
      const key = getEventDedupKey(ev);
      if (!key || !seen.has(key)) {
        if (key) seen.add(key);
        unique.push(ev);
      }
    }
    for (let i = 0; i < unique.length; i++) {
      unique[i].sequence = i + 1;
    }
    return unique;
  }

  async function send(message) {
    try {
      return await chrome.runtime.sendMessage(message);
    } catch (_) {
      return null;
    }
  }

  function toast(message) {
    const element = $("#toast");
    if (!element) return;
    element.textContent = message;
    element.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => element.classList.remove("show"), 1700);
  }

  async function copyTextToClipboard(text) {
    if (typeof text !== "string") {
      text = safeStringify(text);
    }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (_) {}

    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.cssText = "position:fixed;left:-9999px;top:0;opacity:0";
    document.body.append(textarea);
    textarea.select();
    const copied = document.execCommand("copy");
    textarea.remove();
    if (!copied) throw new Error("Clipboard write failed");
    return true;
  }

  async function copyText(text, button, key) {
    try {
      await copyTextToClipboard(text);
      if (key) {
        state.copied.add(key);
        // LRU cap: evict oldest entry once the Set exceeds 200 tracked paths
        if (state.copied.size > 200) {
          state.copied.delete(state.copied.values().next().value);
        }
      }
      if (button) {
        button.classList.add("copied");
        const icon = button.querySelector("svg");
        if (icon) icon.outerHTML = CHECK_ICON_SVG;
        button.setAttribute("aria-label", "Copied");
      }
      toast("Copied to clipboard");
    } catch (_) {
      toast("Could not copy. Check clipboard permission.");
    }
  }


  function selectedEvent() {
    if (state.selectedId === null || state.selectedId === undefined) return null;
    return [...state.events, ...state.cookies, ...state.storage, ...state.setup].find((event) => String(event.id) === String(state.selectedId)) || null;
  }

  function filteredEvents() {
    const query = state.query.toLowerCase();
    return (state.filter === "cookies" ? state.cookies : state.filter === "storage" ? state.storage : state.filter === "setup" ? state.setup : state.events).filter((event) => {
      if (state.filter === "dataLayer" && (event.sourceType !== "dataLayer" || isGtm(event))) return false;
      if (state.filter === "gtm" && !isGtm(event)) return false;
      if (state.filter === "network" && event.sourceType !== "network") return false;
      if (!query) return true;
      const rawName = event.eventName || event.name || event.event || "";
      const payload = event.payload !== undefined ? event.payload : (event.data !== undefined ? event.data : event);
      return rawName.toLowerCase().includes(query) || safeStringify(payload).toLowerCase().includes(query);
    });
  }


  const sourceLabel = (event) => event.sourceType === "setup" ? event.meta
    : event.sourceType === "storage" ? `${event.payload.Storage} · ${event.payload.Size}`
    : event.sourceType === "cookie" ? `${event.payload.Platform} · ${event.payload.Expires === "Session" ? "Session" : "Persistent"}`
    : event.sourceType === "network" ? (event.payload?.platform || "Network")
    : isGtm(event) ? "GTM" : "DataLayer";

  // Seconds since this event's page load (or the first event of that page when the load time is unknown)
  function relativeTime(event) {
    if (event.recovered || !event.timestamp) return "";
    const pageId = event.page?.id;
    const base = pageId || state.events.find((item) => (item.page?.id ?? null) === (pageId ?? null) && item.timestamp)?.timestamp;
    const seconds = (event.timestamp - base) / 1000;
    return base && seconds >= 0 ? `+${seconds.toFixed(2)}s` : "";
  }

  // Page dataLayer pushes and the Shopify pixel sandbox's own dataLayer pushes
  const isDataLayerPush = (event) => event.sourceType === "dataLayer" || event.channel === "dataLayer";
  const GA4_ECOMMERCE = new Set(["view_item", "view_item_list", "select_item", "add_to_cart", "remove_from_cart", "view_cart", "begin_checkout", "add_shipping_info", "add_payment_info", "purchase", "refund", "add_to_wishlist", "view_promotion", "select_promotion"]);
  const NO_VALUE_EVENTS = new Set(["view_item_list", "select_item", "view_promotion", "select_promotion"]);
  // Parameter checklist: required / recommended GA4 ecommerce parameters against what the push carries
  const GA4_PARAMS = (() => {
    const base = ["currency", "value", "items"];
    return {
      view_item_list: {req: ["items"], rec: ["item_list_id", "item_list_name"]},
      select_item: {req: ["items"], rec: ["item_list_id", "item_list_name"]},
      view_item: {req: base, rec: []},
      add_to_cart: {req: base, rec: []},
      remove_from_cart: {req: base, rec: []},
      view_cart: {req: base, rec: []},
      begin_checkout: {req: base, rec: ["coupon"]},
      add_shipping_info: {req: base, rec: ["coupon", "shipping_tier"]},
      add_payment_info: {req: base, rec: ["coupon", "payment_type"]},
      purchase: {req: ["transaction_id", ...base], rec: ["coupon", "shipping", "tax"]},
      refund: {req: ["transaction_id", "currency", "value"], rec: ["items"]}
    };
  })();

  // GA4 ecommerce checks on dataLayer pushes: the fields GA4 and the ad platforms need
  function validateEvent(event) {
    const payload = event.payload;
    if (!isDataLayerPush(event) || !payload || !GA4_ECOMMERCE.has(payload.event)) return [];
    const name = payload.event;
    const ecommerce = payload.ecommerce;
    if (!ecommerce || typeof ecommerce !== "object") return ["ecommerce object is missing"];
    const issues = [];
    if (!name.includes("promotion")) {
      if (!Array.isArray(ecommerce.items) || !ecommerce.items.length) {
        issues.push("ecommerce.items is missing or empty");
      } else {
        ecommerce.items.forEach((item, index) => {
          if (!item || (item.item_id == null && item.item_name == null)) issues.push(`items[${index}] needs item_id or item_name`);
          for (const field of ["price", "quantity"]) {
            if (item && item[field] !== undefined && typeof item[field] !== "number") issues.push(`items[${index}].${field} should be a number, not ${typeof item[field]}`);
          }
        });
      }
    }
    if (!NO_VALUE_EVENTS.has(name)) {
      if (ecommerce.value === undefined) issues.push("ecommerce.value is missing");
      else if (typeof ecommerce.value !== "number") issues.push(`ecommerce.value should be a number, not ${typeof ecommerce.value}`);
      if (!ecommerce.currency) issues.push("ecommerce.currency is missing");
    }
    if ((name === "purchase" || name === "refund") && !ecommerce.transaction_id) issues.push("ecommerce.transaction_id is missing");
    return issues.slice(0, 8);
  }

  // Issues per event id: validation plus duplicates (same purchase transaction_id anywhere,
  // or the same ecommerce push twice on one page)
  function computeIssues() {
    const issues = new Map();
    const transactions = new Map();
    const signatures = new Map();
    for (const event of state.events) {
      const list = validateEvent(event);
      const payload = event.payload;
      if (isDataLayerPush(event) && payload && GA4_ECOMMERCE.has(payload.event)) {
        const transactionId = payload.event === "purchase" && payload.ecommerce?.transaction_id;
        if (transactionId) {
          if (transactions.has(transactionId)) list.push(`Duplicate purchase: transaction_id ${transactionId} already fired in #${transactions.get(transactionId)}`);
          else transactions.set(transactionId, event.sequence);
        } else {
          const data = Object.fromEntries(Object.entries(payload).filter(([key]) => !key.startsWith("gtm.")));
          const signature = `${event.page?.id ?? ""}|${safeStringify(data)}`;
          if (signatures.has(signature)) list.push(`Duplicate: same data as #${signatures.get(signature)} on this page`);
          else signatures.set(signature, event.sequence);
        }
      }
      if (list.length) issues.set(String(event.id), list);
    }
    return issues;
  }
  let eventIssues = new Map();

  function pagePath(event) {
    try {
      const url = new URL(event.page?.url || event.url);
      return url.pathname + url.search;
    } catch (_) {
      return "Page";
    }
  }

  function setInjectButtonMode(isInjected) {
    state.isInjected = Boolean(isInjected);
    const button = $("#injectButton");
    const removeButton = $("#removeGtmButton");
    if (removeButton) removeButton.hidden = !state.isInjected;
    if (!button) return;
    button.textContent = state.isInjected ? "Update" : "Save & Inject";
    button.title = state.isInjected ? "Save changes and re-inject GTM code" : "Save GTM code for this site and inject it";
  }

  // Accepts "example.com", "www.example.com" or a full URL; returns the host without "www."
  function parseWebsite(raw = "") {
    const value = raw.trim();
    if (!value) return "";
    try {
      const host = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`).hostname;
      return /^(localhost|[a-z0-9-]+(\.[a-z0-9-]+)+)$/i.test(host) ? host.toLowerCase().replace(/^www\./, "") : "";
    } catch (_) {
      return "";
    }
  }
  const currentHost = () => (state.domain || "").toLowerCase().replace(/^www\./, "");

  // Accepts the snippet from GTM → Admin → Install Google Tag Manager (with or without
  // <script> tags / HTML comments) and returns the plain JS plus its container ID.
  // GTM's newer snippet loads gtm.js with <script async src="…?id=GTM-…">: that tag has no inline
  // code, so it becomes a small loader that adds the same script (2026-10-29).
  function parseGtmSnippet(raw = "") {
    const text = raw.replace(/<!--[\s\S]*?-->/g, "").replace(/<noscript[\s\S]*?<\/noscript>/gi, "");
    const blocks = [...text.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)].map(([, attrs, body]) => {
      const src = (attrs.match(/\bsrc\s*=\s*["']([^"']+)["']/i) || [])[1];
      if (src && /^https:\/\//i.test(src)) {
        return `(function(){var s=document.createElement("script");s.async=true;s.src=${JSON.stringify(src)};(document.head||document.documentElement).appendChild(s);})();`;
      }
      return body.trim();
    }).filter(Boolean);
    if (!blocks.length && /<[a-z!\/]/i.test(text)) return {error: "Paste the GTM <script> code from your container's install page."};
    const code = (blocks.length ? blocks.join("\n") : text).trim();
    if (!code) return {error: "Paste your GTM container code first."};
    const gtmId = (code.match(/GTM-[A-Z0-9]{4,16}/i) || [""])[0].toUpperCase();
    if (!gtmId) return {error: "Couldn't find a GTM container ID (GTM-XXXXXX) in this code."};
    if (!/gtm\.js/.test(code)) return {error: "Paste the full GTM code snippet, not just the container ID."};
    return {code, gtmId};
  }

  function updateCounts() {
    const counts = {
      dataLayer: state.events.filter((e) => e.sourceType === "dataLayer" && !isGtm(e)).length,
      gtm: state.events.filter(isGtm).length,
      network: state.events.filter((e) => e.sourceType === "network").length,
      cookies: state.cookies.length
    };
    document.querySelectorAll("[data-count]").forEach((el) => {
      const n = counts[el.dataset.count] || 0;
      el.textContent = String(n);
      el.hidden = !n;
    });
  }

  function renderEvents() {
    updateCounts();
    state.events = deduplicateAndSequence(state.events);
    eventIssues = computeIssues();
    const grouped = state.filter === "cookies" || state.filter === "storage";
    const visible = grouped ? filteredEvents() : filteredEvents().slice().reverse();
    const pageCount = new Set(state.events.map((event) => event.page?.id ?? null)).size;
    eventsList.replaceChildren();
    $("#eventCount").textContent = String(state.events.length);

    if (!visible.length) {
      const empty = document.createElement("div");
      empty.className = "no-events";
      empty.textContent = state.filter === "network" ? (state.settings.networkEnabled === true ? "No network hits yet. Reload the page." : "Network capture is off. Turn it on in Settings, then reload the page.") : state.filter === "cookies" ? "No cookies found for this page." : state.filter === "storage" ? "Nothing stored in this page's localStorage or sessionStorage." : state.filter === "setup" ? "Nothing detected on this page yet." : state.events.length ? "No events match this search or filter." : "No events yet. Interact with the page to start capturing.";
      eventsList.append(empty);
      if (state.selectedId && !state.events.some((event) => String(event.id) === String(state.selectedId))) {
        state.selectedId = null;
      }
      renderDetails();
      return;
    }

    if (!state.selectedId || !visible.some((event) => String(event.id) === String(state.selectedId))) {
      state.selectedId = visible[0].id;
    }

    let lastPage;
    let lastGroup;
    for (const event of visible) {
      if (grouped && event.payload.Platform !== lastGroup) {
        lastGroup = event.payload.Platform;
        const divider = document.createElement("div");
        divider.className = "page-divider group-divider";
        divider.textContent = `${lastGroup} · ${visible.filter((item) => item.payload.Platform === lastGroup).length}`;
        eventsList.append(divider);
      }
      const pageId = event.page?.id ?? null;
      if (pageCount > 1 && pageId !== lastPage && !["cookies", "storage", "setup"].includes(state.filter)) {
        const divider = document.createElement("div");
        divider.className = "page-divider";
        divider.textContent = pagePath(event);
        divider.title = event.page?.url || event.url || "";
        eventsList.append(divider);
      }
      lastPage = pageId;
      const isSelected = String(event.id) === String(state.selectedId);
      const button = document.createElement("button");
      button.className = `event-row${isSelected ? " selected" : ""}`;
      button.setAttribute("role", "option");
      button.setAttribute("aria-selected", String(isSelected));

      const index = document.createElement("span");
      index.className = "event-index";
      index.textContent = String(event.sequence || (state.events.indexOf(event) + 1));

      const rawName = event.eventName || event.name || event.event || "Data Push";
      const name = document.createElement("span");
      name.className = "event-name";
      name.textContent = friendlyName(rawName);
      name.title = rawName;

      const meta = document.createElement("span");
      meta.className = "event-meta";
      meta.textContent = [sourceLabel(event), relativeTime(event)].filter(Boolean).join(" · ");

      const text = document.createElement("span");
      text.className = "event-text";
      text.append(name, meta);
      button.append(index, text);

      const issues = eventIssues.get(String(event.id));
      if (issues) {
        const warn = document.createElement("span");
        warn.className = "event-warn";
        warn.textContent = "!";
        warn.title = issues.join("\n");
        warn.setAttribute("aria-label", `${issues.length} issue${issues.length > 1 ? "s" : ""}`);
        button.append(warn);
      }
      button.addEventListener("click", () => {
        state.selectedId = event.id;
        renderEvents();
      });
      eventsList.append(button);
    }
    renderDetails();
  }

  function copyButton(path, copiedKey) {
    const button = document.createElement("button");
    button.className = "copy-param";
    button.title = "Copy parameter path";
    button.setAttribute("aria-label", "Copy parameter path");
    button.innerHTML = COPY_ICON_SVG;
    if (state.copied.has(copiedKey)) {
      button.classList.add("copied");
      button.innerHTML = CHECK_ICON_SVG;
    }
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      copyText(path, button, copiedKey);
    });
    return button;
  }

  function addValue(row, value) {
    const span = document.createElement("span");
    if (value === null) {
      span.className = "json-value null";
      span.textContent = "null";
    } else if (value === undefined) {
      span.className = "json-value null";
      span.textContent = "undefined";
    } else if (typeof value === "string") {
      span.className = "json-value string";
      span.textContent = JSON.stringify(value);
    } else if (typeof value === "number") {
      span.className = "json-value number";
      span.textContent = Number.isFinite(value) ? String(value) : "null";
    } else if (typeof value === "boolean") {
      span.className = "json-value boolean";
      span.textContent = String(value);
    } else {
      span.className = "json-value";
      span.textContent = String(value);
    }
    row.append(span);
  }

  let importantKeys = new Set();

  function makeTreeNode(key, value, path, depth, isLast, eventId) {
    try {
      const isObject = value !== null && typeof value === "object";
      const isString = typeof value === "string";
      const isLongValue = isString && (value.length > 35 || value.startsWith("http://") || value.startsWith("https://") || value.includes("\n"));

      const row = document.createElement("div");
      row.className = "json-row json-kv-row";
      const isHighlighted = importantKeys.has(String(key).toLowerCase());
      if (isHighlighted) row.classList.add("key-highlight");

      const trailingComma = isLast ? "" : ",";

      if (!isObject) {
        const spacer = document.createElement("span");
        spacer.className = "tree-toggle-spacer";
        row.append(spacer);

        if (isLongValue) {
          row.classList.add("long-val-row");

          const keySpan = document.createElement("span");
          keySpan.className = `json-key${isHighlighted ? " important" : ""}`;
          keySpan.textContent = `${JSON.stringify(String(key))}:`;
          row.append(keySpan);

          row.append(copyButton(path, `${eventId}:${path}`));

          const valWrap = document.createElement("div");
          valWrap.className = "json-value-multiline json-value-long";
          const valSpan = document.createElement("span");
          valSpan.className = "json-value string";
          valSpan.textContent = JSON.stringify(value);
          valWrap.append(valSpan);

          if (trailingComma) {
            const comma = document.createElement("span");
            comma.className = "json-comma";
            comma.textContent = trailingComma;
            valWrap.append(comma);
          }

          row.append(valWrap);
        } else {
          const keySpan = document.createElement("span");
          keySpan.className = `json-key${isHighlighted ? " important" : ""}`;
          keySpan.textContent = `${JSON.stringify(String(key))}: `;
          row.append(keySpan);

          addValue(row, value);

          if (trailingComma) {
            const comma = document.createElement("span");
            comma.className = "json-comma";
            comma.textContent = trailingComma;
            row.append(comma);
          }

          row.append(copyButton(path, `${eventId}:${path}`));
        }

        return row;
      }

      const isArray = Array.isArray(value);
      const opening = isArray ? "[" : "{";
      const closing = isArray ? "]" : "}";
      const entries = isArray ? value.map((item, index) => [index, item]) : Object.entries(value);

      const toggle = document.createElement("button");
      toggle.className = "tree-toggle";
      toggle.title = "Collapse parameter";
      toggle.setAttribute("aria-label", "Collapse parameter");
      toggle.innerHTML = '<svg viewBox="0 0 16 16"><path d="m3 6 5 5 5-5"/></svg>';
      row.append(toggle);

      const keySpan = document.createElement("span");
      keySpan.className = `json-key${isHighlighted ? " important" : ""}`;
      keySpan.textContent = `${JSON.stringify(String(key))}: `;
      row.append(keySpan);

      const openBracketSpan = document.createElement("span");
      openBracketSpan.className = "json-bracket";
      openBracketSpan.textContent = opening;

      const collapsedPreview = document.createElement("span");
      collapsedPreview.className = "json-collapsed-preview";
      collapsedPreview.hidden = true;
      collapsedPreview.innerHTML = `<span class="json-bracket">${opening}</span><span class="json-collapsed-dots">....</span><span class="json-bracket">${closing}</span><span class="json-comma">${trailingComma}</span>`;

      row.append(openBracketSpan, collapsedPreview);
      row.append(copyButton(path, `${eventId}:${path}`));

      const childWrap = document.createElement("div");
      childWrap.className = "json-object";

      const closedRow = document.createElement("div");
      closedRow.className = "json-row json-bracket-row";
      const closedSpacer = document.createElement("span");
      closedSpacer.className = "tree-toggle-spacer";
      const closingBracketSpan = document.createElement("span");
      closingBracketSpan.className = "json-bracket";
      closingBracketSpan.textContent = closing;
      closedRow.append(closedSpacer, closingBracketSpan);
      if (trailingComma) {
        const closingComma = document.createElement("span");
        closingComma.className = "json-comma";
        closingComma.textContent = trailingComma;
        closedRow.append(closingComma);
      }

      if (depth >= 14) {
        const limit = document.createElement("div");
        limit.className = "json-row json-value null";
        limit.textContent = "[Maximum display depth]";
        childWrap.append(limit);
      } else {
        for (let i = 0; i < entries.length; i++) {
          const [childKey, childValue] = entries[i];
          const childPath = `${path}.${childKey}`;
          const isChildLast = (i === entries.length - 1);
          childWrap.append(makeTreeNode(childKey, childValue, childPath, depth + 1, isChildLast, eventId));
        }
      }

      function updateCollapseState(isCollapsed) {
        toggle.classList.toggle("collapsed", isCollapsed);
        childWrap.hidden = isCollapsed;
        closedRow.hidden = isCollapsed;
        openBracketSpan.hidden = isCollapsed;
        collapsedPreview.hidden = !isCollapsed;
        toggle.title = isCollapsed ? "Expand parameter" : "Collapse parameter";
        toggle.setAttribute("aria-label", isCollapsed ? "Expand parameter" : "Collapse parameter");
      }

      toggle.addEventListener("click", () => {
        const willCollapse = !toggle.classList.contains("collapsed");
        updateCollapseState(willCollapse);
        if (willCollapse) state.collapsed.add(path);
        else state.collapsed.delete(path);
      });

      if (state.collapsed.has(path)) {
        updateCollapseState(true);
      }

      const fragment = document.createDocumentFragment();
      fragment.append(row, childWrap, closedRow);
      return fragment;
    } catch (err) {
      console.error("Error rendering tree node:", err);
      const fallback = document.createElement("div");
      fallback.className = "json-row";
      fallback.textContent = `${String(key)}: ${String(value)}`;
      return fallback;
    }
  }

  function getAllExpandablePaths(obj, prefix = "") {
    const paths = [];
    if (obj !== null && typeof obj === "object") {
      const entries = Array.isArray(obj) ? obj.map((item, index) => [index, item]) : Object.entries(obj);
      for (const [k, v] of entries) {
        const p = prefix ? `${prefix}.${k}` : String(k);
        if (v !== null && typeof v === "object") {
          paths.push(p);
          paths.push(...getAllExpandablePaths(v, p));
        }
      }
    }
    return paths;
  }

  // Table view: scalars under EVENT, every other object/array as its own section of dotted key / value rows
  const SECTION_LABELS = {user_data: "CUSTOMER", ecommerce: "ECOMMERCE", items: "ITEMS"};
  function flattenRows(value, prefix, rows) {
    if (value !== null && typeof value === "object") {
      const entries = Array.isArray(value) ? value.map((v, i) => [i, v]) : Object.entries(value);
      if (!entries.length) rows.push([prefix, Array.isArray(value) ? "[]" : "{}"]);
      for (const [key, child] of entries) flattenRows(child, prefix ? `${prefix}.${key}` : String(key), rows);
    } else rows.push([prefix, value]);
    return rows;
  }
  function buildTable(payload, firstLabel = "EVENT", extra = []) {
    const sections = new Map();
    const add = (label, rows) => { if (rows.length) sections.set(label, [...(sections.get(label) || []), ...rows]); };
    const top = Object.entries(payload).sort(([a], [b]) => (a === "event" ? -1 : b === "event" ? 1 : 0));
    add(firstLabel, top.filter(([key, value]) => (value === null || typeof value !== "object") && !key.startsWith("gtm.")));
    add("GTM", top.filter(([key]) => key.startsWith("gtm.")).map(([key, value]) => [key, value !== null && typeof value === "object" ? JSON.stringify(value) : value]));
    for (const [key, value] of top) {
      if (value === null || typeof value !== "object" || key.startsWith("gtm.")) continue;
      const label = SECTION_LABELS[key] ? `${SECTION_LABELS[key]} · ${key}` : key.toUpperCase();
      add(label, flattenRows(value, key, []));
    }
    for (const [label, rows] of extra) add(label, rows);
    const wrap = document.createElement("div");
    wrap.className = "kv-sections";
    for (const [label, rows] of sections) {
      const section = document.createElement("section");
      section.className = "kv-section";
      const head = document.createElement("h2");
      head.textContent = label;
      const table = document.createElement("div");
      table.className = "kv-table";
      for (const [key, value] of rows) {
        const row = document.createElement("div");
        row.className = "kv-row";
        const k = document.createElement("span");
        k.className = "kv-key";
        k.textContent = key;
        const v = document.createElement("span");
        const type = value === null ? "null" : typeof value;
        v.className = `kv-value ${type}${/^✓/.test(String(value)) ? " ok" : /^✗/.test(String(value)) ? " bad" : ""}`;
        const text = value === null ? "null" : String(value);
        if (type === "string" && /^https?:\/\//.test(text)) {
          const link = document.createElement("a");
          link.href = text; link.target = "_blank"; link.rel = "noopener noreferrer"; link.textContent = text;
          link.addEventListener("click", (e) => e.stopPropagation());
          v.append(link);
        } else v.textContent = text;
        const copy = document.createElement("button");
        copy.className = "copy-param";
        // The full dataLayer path, for example user_data.email: it pastes straight into a Data Layer Variable
        const copied = key;
        copy.title = `Copy ${copied}`;
        copy.setAttribute("aria-label", `Copy ${copied}`);
        copy.innerHTML = COPY_ICON_SVG;
        copy.addEventListener("click", () => copyText(copied, copy));
        row.append(k, v, copy);
        table.append(row);
      }
      section.append(head, table);
      wrap.append(section);
    }
    return wrap;
  }

  function renderDetails() {
    try {
      resetActionButtons();
      importantKeys = new Set((state.settings.highlightKeys || ["items", "ecommerce", "user_data", "cart_state"]).map((item) => String(item).toLowerCase()));
      const event = selectedEvent();
      const title = $("#selectedName");
      const copyName = $("#copyEventNameBtn") || $("#copyName") || $('[data-action="copy-name"]');
      const copyJson = $("#copyEventJsonBtn") || $("#copyJson") || $('[data-action="copy-json"]');
      tree.replaceChildren();

      if (!event) {
        $("#detailMeta").textContent = "Event parameters";
        $("#deleteCookieBtn").hidden = true;
        if (title) title.textContent = "Waiting for events";
        if (copyName) copyName.disabled = true;
        if (copyJson) copyJson.disabled = true;
        const empty = document.createElement("div");
        empty.className = "empty-state";
        empty.innerHTML = '<div class="empty-symbol">{ }</div><b>No events captured yet</b><span>Interact with the page to see dataLayer and Shopify events here.</span>';
        tree.append(empty);
        return;
      }

      const rawName = event.eventName || event.name || event.event || (typeof event.payload === "object" && event.payload?.event) || "Data Push";
      if (title) {
        title.textContent = friendlyName(rawName);
        title.title = rawName;
      }
      if (copyName) copyName.disabled = false;
      if (copyJson) copyJson.disabled = false;
      $("#deleteCookieBtn").hidden = event.sourceType !== "cookie" && event.sourceType !== "storage";

      const clock = event.timestamp ? new Date(event.timestamp).toLocaleTimeString([], {hour12: false}) + `.${String(event.timestamp % 1000).padStart(3, "0")}` : "";
      $("#detailMeta").textContent = [sourceLabel(event), clock, relativeTime(event)].filter(Boolean).join(" · ");

      const issues = eventIssues.get(String(event.id));
      if (issues) {
        const box = document.createElement("div");
        box.className = "issue-box";
        const heading = document.createElement("b");
        heading.textContent = `${issues.length} issue${issues.length > 1 ? "s" : ""} found`;
        const list = document.createElement("ul");
        for (const issue of issues) {
          const item = document.createElement("li");
          item.textContent = issue;
          list.append(item);
        }
        box.append(heading, list);
        tree.append(box);
      }

      const payload = event.payload !== undefined ? event.payload : (event.data !== undefined ? event.data : event);

      if (payload === null || typeof payload !== "object") {
        const row = document.createElement("div");
        row.className = "json-row json-kv-row";
        addValue(row, payload);
        tree.append(row);
        return;
      }

      if (state.view === "table" && !Array.isArray(payload) && Object.keys(payload).length) {
        tree.append(buildTable(payload, event.group || (event.sourceType === "cookie" ? "COOKIE" : event.sourceType === "storage" ? "STORAGE" : "EVENT"), paramChecklist(event)));
        return;
      }

      const isArray = Array.isArray(payload);
      const opening = isArray ? "[" : "{";
      const closing = isArray ? "]" : "}";
      let entries = isArray ? payload.map((item, index) => [index, item]) : Object.entries(payload);
      if (!isArray) entries = entries.sort(([a], [b]) => (a === "event" ? -1 : b === "event" ? 1 : 0));

      if (!entries.length) {
        const line = document.createElement("div");
        line.className = "json-row json-bracket";
        line.textContent = `${opening} ${closing}`;
        tree.append(line);
        return;
      }

      const rootRow = document.createElement("div");
      rootRow.className = "json-row root-row json-kv-row";

      const rootToggle = document.createElement("button");
      rootToggle.className = "tree-toggle root-toggle";
      rootToggle.title = "Collapse root object";
      rootToggle.setAttribute("aria-label", "Collapse root object");
      rootToggle.innerHTML = '<svg viewBox="0 0 16 16"><path d="m3 6 5 5 5-5"/></svg>';
      rootRow.append(rootToggle);

      const rootOpenBracket = document.createElement("span");
      rootOpenBracket.className = "json-bracket";
      rootOpenBracket.textContent = opening;

      const rootCollapsedPreview = document.createElement("span");
      rootCollapsedPreview.className = "json-collapsed-preview";
      rootCollapsedPreview.hidden = true;
      rootCollapsedPreview.innerHTML = `<span class="json-bracket">${opening}</span><span class="json-collapsed-dots">....</span><span class="json-bracket">${closing}</span>`;

      rootRow.append(rootOpenBracket, rootCollapsedPreview);
      rootRow.append(copyButton("", `${event.id}:root`));

      const rootChildWrap = document.createElement("div");
      rootChildWrap.className = "json-object root-object";

      for (let i = 0; i < entries.length; i++) {
        const [key, value] = entries[i];
        const isLast = (i === entries.length - 1);
        rootChildWrap.append(makeTreeNode(key, value, String(key), 0, isLast, event.id));
      }

      const rootClosingRow = document.createElement("div");
      rootClosingRow.className = "json-row json-bracket-row root-closing";
      const rootClosingBracket = document.createElement("span");
      rootClosingBracket.className = "json-bracket";
      rootClosingBracket.textContent = closing;
      rootClosingRow.append(rootClosingBracket);

      function updateRootCollapse(isCollapsed) {
        rootToggle.classList.toggle("collapsed", isCollapsed);
        rootChildWrap.hidden = isCollapsed;
        rootClosingRow.hidden = isCollapsed;
        rootOpenBracket.hidden = isCollapsed;
        rootCollapsedPreview.hidden = !isCollapsed;
        rootToggle.title = isCollapsed ? "Expand root object" : "Collapse root object";
        rootToggle.setAttribute("aria-label", isCollapsed ? "Expand root object" : "Collapse root object");
      }

      rootToggle.addEventListener("click", () => {
        const willCollapse = !rootToggle.classList.contains("collapsed");
        updateRootCollapse(willCollapse);
        if (willCollapse) state.collapsed.add("__root__");
        else state.collapsed.delete("__root__");
      });

      if (state.collapsed.has("__root__")) {
        updateRootCollapse(true);
      }

      tree.append(rootRow, rootChildWrap, rootClosingRow);
    } catch (err) {
      console.error("Error in renderDetails:", err);
    }
  }

  // [selector, setting, default, toast when on, toast when off]
  const SETTING_TOGGLES = [
    ["#persistToggle", "persistEvents", false, "Events now kept across pages", "Events clear on each page load"],
    ["#networkToggle", "networkEnabled", false, "Network capture on. Reload the page to record its hits", "Network capture off"],
    ["#tagHighlightToggle", "tagHighlight", true, "Tags in GTM Preview will be coloured", "Tag colouring turned off"],
    ["#workspaceFilterToggle", "workspaceFilter", true, "GTM workspace type filter on", "GTM workspace type filter off"],
    ["#qualityToggle", "hideQualityWarning", false, "Quality warning hidden. Reload GTM", "Quality warning shown"],
    ["#sandboxToggle", "shopifyGtmPreview", true, "Sandbox dataLayer now pushed to the page's GTM", "Sandbox dataLayer no longer pushed"]
  ];
  function syncSettingToggles() {
    for (const [selector, setting, fallback] of SETTING_TOGGLES) {
      const toggle = $(selector);
      if (toggle) toggle.checked = typeof state.settings[setting] === "boolean" ? state.settings[setting] : fallback;
    }
  }

  function applyState(response) {
    state.events = deduplicateAndSequence(response?.events || []);
    state.gtmId = response?.gtmId || "";
    state.injectedGtmId = response?.injectedGtmId || "";
    state.injectedCode = response?.injectedCode || "";
    state.isInjected = Boolean(response?.isInjected);
    state.extensionEnabled = response?.extensionEnabled !== false;
    state.settings = response?.settings || {};
    updateMasterToggleUI(state.extensionEnabled);

    const badge = $("#gtmBadge");
    const detected = Boolean(state.gtmId);
    if (badge) {
      badge.classList.toggle("detected", detected);
      badge.title = detected ? "Click to copy GTM ID" : "GTM not detected";
      badge.setAttribute("aria-label", detected ? `GTM container ${state.gtmId}. Click to copy GTM ID` : "GTM not detected");
    }
    const gtmText = $("#gtmText");
    if (gtmText) gtmText.textContent = state.gtmId || "GTM not detected";

    syncSettingToggles();

    // Website is filled only when this site already has saved GTM code (no auto-detect)
    const gtmWebsite = $("#gtmWebsite");
    if (gtmWebsite && state.isInjected && !gtmWebsite.value) gtmWebsite.value = currentHost();
    const gtmCodeInput = $("#gtmCodeInput");
    if (gtmCodeInput && state.isInjected && !gtmCodeInput.value) gtmCodeInput.value = state.injectedCode;
    setInjectButtonMode(state.isInjected);

    const highlightInput = $("#highlightInput");
    if (highlightInput) highlightInput.value = (state.settings.highlightKeys || ["items", "ecommerce", "user_data", "cart_state"]).join(", ");
    renderEvents();
  }

  const THEME_STORAGE_KEY = "dlpro_theme";

  async function getStoredTheme() {
    try {
      const data = await chrome.storage.sync.get(THEME_STORAGE_KEY);
      if (data && data[THEME_STORAGE_KEY]) return data[THEME_STORAGE_KEY];
    } catch (_) {}
    try {
      const local = await chrome.storage.local.get(THEME_STORAGE_KEY);
      if (local && local[THEME_STORAGE_KEY]) return local[THEME_STORAGE_KEY];
    } catch (_) {}
    try {
      return localStorage.getItem(THEME_STORAGE_KEY) || null;
    } catch (_) {
      return null;
    }
  }

  async function setStoredTheme(theme) {
    try { await chrome.storage.sync.set({ [THEME_STORAGE_KEY]: theme }); } catch (_) {}
    try { await chrome.storage.local.set({ [THEME_STORAGE_KEY]: theme }); } catch (_) {}
    try { localStorage.setItem(THEME_STORAGE_KEY, theme); } catch (_) {}
  }

  function applyTheme(theme) {
    const root = document.documentElement;
    const body = document.body;
    const isDark = theme === "dark";
    root.classList.toggle("dark", isDark);
    root.classList.toggle("light", !isDark);
    if (body) {
      body.classList.toggle("dark", isDark);
      body.classList.toggle("light", !isDark);
    }
    const themeBtn = $("#themeButton");
    if (themeBtn) {
      const label = isDark ? "Switch to light mode" : "Switch to dark mode";
      themeBtn.setAttribute("title", label);
      themeBtn.setAttribute("aria-label", label);
    }
  }

  async function initTheme() {
    const saved = await getStoredTheme();
    if (saved === "dark" || saved === "light") {
      applyTheme(saved);
    } else {
      const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
      applyTheme(prefersDark ? "dark" : "light");
    }
    if (window.matchMedia) {
      window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", async (e) => {
        const stored = await getStoredTheme();
        if (!stored) {
          applyTheme(e.matches ? "dark" : "light");
        }
      });
    }
  }

  await initTheme();

  const themeButton = $("#themeButton");
  if (themeButton) {
    themeButton.addEventListener("click", async () => {
      const isDark = document.documentElement.classList.contains("dark") ||
        (!document.documentElement.classList.contains("light") && window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);
      const nextTheme = isDark ? "light" : "dark";
      await setStoredTheme(nextTheme);
      applyTheme(nextTheme);
    });
  }

  let tabs = [];
  try {
    tabs = await chrome.tabs.query({active: true, currentWindow: true});
  } catch (_) {}
  const activeTab = tabs[0];
  state.tabId = activeTab?.id ?? null;
  const RESTRICTED_SCHEMES = ["chrome://", "chrome-extension://", "edge://", "about:", "data:"];
  const isRestrictedTab = (url = "") => RESTRICTED_SCHEMES.some((s) => url.startsWith(s))
    || url.includes("chrome.google.com/webstore");

  if (activeTab?.url) {
    try {
      const u = new URL(activeTab.url);
      state.domain = u.hostname || "";
      const pageHost = $("#pageHost");
      if (pageHost) pageHost.textContent = state.domain || "Current tab";
    } catch (_) {}
  }

  // Disable all action controls on restricted pages (chrome://, Web Store, etc.)
  if (isRestrictedTab(activeTab?.url || "")) {
    const injectButton = $("#injectButton");
    if (injectButton) injectButton.disabled = true;
    const removeGtmButton = $("#removeGtmButton");
    if (removeGtmButton) removeGtmButton.disabled = true;
    const clearButton = $("#clearButton");
    if (clearButton) clearButton.disabled = true;
    toast("Extension cannot capture events on this browser page");
  }

  if (state.tabId !== null) {
    const capture = await send({type: "DLPRO_START_CAPTURE", tabId: state.tabId});
    if (capture && !capture.ok) toast(capture.error || "Could not start capture on this page");
  }
  if (state.tabId !== null) {
    applyState(await send({type: "DLPRO_GET_STATE", tabId: state.tabId, domain: state.domain}) || {});
  }

  const masterToggle = $("#masterToggle");
  if (masterToggle) {
    masterToggle.addEventListener("change", async () => {
      const enabled = masterToggle.checked;
      masterToggle.disabled = true;
      const response = await send({type: "DLPRO_SET_ENABLED", enabled});
      masterToggle.disabled = false;
      if (!response?.ok) {
        updateMasterToggleUI(state.extensionEnabled);
        toast("Could not change extension state");
        return;
      }
      state.extensionEnabled = enabled;
      updateMasterToggleUI(enabled);
      if (enabled && state.tabId !== null && !isRestrictedTab(activeTab?.url || "")) {
        await send({type: "DLPRO_START_CAPTURE", tabId: state.tabId});
        applyState(await send({type: "DLPRO_GET_STATE", tabId: state.tabId, domain: state.domain}) || {});
      }
      toast(enabled ? "Extension turned ON" : "Extension paused (OFF)");
    });
  }


  const sidePanelButton = $("#sidePanelButton");
  if (sidePanelButton) {
    sidePanelButton.hidden = isSidePanel || !chrome.sidePanel?.open;
    sidePanelButton.addEventListener("click", () => {
      // Called straight from the click: sidePanel.open needs the user gesture
      chrome.sidePanel.open({windowId: activeTab?.windowId ?? chrome.windows.WINDOW_ID_CURRENT})
        .then(() => window.close())
        .catch(() => toast("Could not open the sidebar"));
    });
  }

  // The side panel stays open across tabs, so follow the active tab and its site
  if (isSidePanel) {
    chrome.tabs.onActivated.addListener(({windowId}) => {
      if (windowId === activeTab?.windowId) location.reload();
    });
    chrome.tabs.onUpdated.addListener((tabId, info) => {
      if (tabId !== state.tabId || !info.url) return;
      try {
        if (new URL(info.url).hostname !== state.domain) location.reload();
      } catch (_) {}
    });
  }

  const settingsButton = $("#settingsButton");
  if (settingsButton) {
    settingsButton.addEventListener("click", () => {
      const panel = $("#settingsPanel");
      if (!panel) return;
      panel.hidden = !panel.hidden;
      settingsButton.classList.toggle("active", !panel.hidden);
      const statusbar = $(".statusbar");
      if (statusbar) statusbar.style.display = panel.hidden ? "" : "none";
    });
  }

  const gtmBadge = $("#gtmBadge");
  if (gtmBadge) {
    gtmBadge.addEventListener("click", async () => {
      const cleanId = (state.gtmId || "").trim();
      if (!cleanId) {
        toast("No GTM container detected to copy");
        return;
      }
      try {
        await copyTextToClipboard(cleanId);
        gtmBadge.classList.add("copied");
        gtmBadge.title = "Copied!";
        clearTimeout(gtmCopyTimer);
        gtmCopyTimer = setTimeout(() => {
          gtmBadge.classList.remove("copied");
          gtmBadge.title = "Click to copy GTM ID";
        }, 1500);

        toast("Copied GTM ID");
      } catch (_) {
        toast("Could not copy GTM ID");
      }
    });
  }

  for (const [selector, setting, , onText, offText] of SETTING_TOGGLES) {
    $(selector)?.addEventListener("change", async (event) => {
      const response = await send({type: "DLPRO_SETTINGS", settings: {[setting]: event.target.checked}});
      if (response?.settings) state.settings = response.settings;
      toast(event.target.checked ? onText : offText);
    });
  }

  const saveSettings = $("#saveSettingsBtn") || $("#saveSettings");
  if (saveSettings) {
    saveSettings.addEventListener("click", async () => {
      const keys = ($("#highlightInput")?.value || "").split(",").map((key) => key.trim()).filter(Boolean).slice(0, 30);
      const response = await send({type: "DLPRO_SETTINGS", settings: {highlightKeys: keys}});
      if (response?.settings) {
        state.settings = response.settings;
        const panel = $("#settingsPanel");
        if (panel) panel.hidden = true;
        $("#settingsButton")?.classList.remove("active");
        const statusbar = $(".statusbar");
        if (statusbar) statusbar.style.display = "";
      }
      renderDetails();
      toast("Highlight settings saved");
    });
  }

  const authorLink = $("#authorLink");
  if (authorLink) {
    authorLink.addEventListener("click", (event) => {
      event.preventDefault();
      const url = authorLink.getAttribute("href") || "https://abirmolla.com";
      if (typeof chrome !== "undefined" && chrome.tabs && chrome.tabs.create) {
        chrome.tabs.create({ url });
      } else {
        window.open(url, "_blank", "noopener,noreferrer");
      }
    });
  }

  function renderGtmBadge() {
    const gtmText = $("#gtmText");
    if (gtmText) gtmText.textContent = state.gtmId || "GTM not detected";
    const badge = $("#gtmBadge");
    const detected = Boolean(state.gtmId);
    if (badge) {
      badge.classList.toggle("detected", detected);
      badge.title = detected ? "Click to copy GTM ID" : "GTM not detected";
      badge.setAttribute("aria-label", detected ? `GTM container ${state.gtmId}. Click to copy GTM ID` : "GTM not detected");
    }
  }

  const injectButton = $("#injectButton");
  if (injectButton) {
    injectButton.addEventListener("click", async () => {
      if (!state.extensionEnabled) {
        toast("Extension is paused. Turn it ON to inject.");
        return;
      }
      const site = parseWebsite($("#gtmWebsite")?.value || "");
      if (!site) {
        toast("Enter a valid website (e.g. https://example.com)");
        return;
      }
      const parsed = parseGtmSnippet($("#gtmCodeInput")?.value || "");
      if (parsed.error) {
        toast(parsed.error);
        return;
      }
      const label = injectButton.textContent;
      injectButton.disabled = true;
      injectButton.textContent = "Injecting…";
      const response = await send({type: "DLPRO_INJECT_GTM", tabId: state.tabId, tabDomain: state.domain, domain: site, code: parsed.code, gtmId: parsed.gtmId});
      injectButton.disabled = false;
      injectButton.textContent = label;
      if (response?.ok) {
        clearGtmDraft();
        $("#gtmWebsite").value = site;
        setInjectButtonMode(true);
        if (response.reloaded) {
          toast(`${parsed.gtmId} saved. Reloading the page so GTM can load past its security policy.`);
          return;
        }
        if (response.savedOnly) {
          toast(`${parsed.gtmId} saved for ${site}. It loads when you open that site.`);
          return;
        }
        state.injectedGtmId = parsed.gtmId;
        state.injectedCode = parsed.code;
        state.gtmId = parsed.gtmId;
        renderGtmBadge();
        toast(`${parsed.gtmId} saved & injected for ${site}`);
      } else {
        toast(response?.error || "GTM injection failed");
      }
    });
  }

  // Unsaved Website / GTM code survive closing the popup; cleared once saved or removed
  const GTM_DRAFT_KEY = "dlpro_gtm_draft";
  const saveGtmDraft = () => chrome.storage.local.set({[GTM_DRAFT_KEY]: {website: $("#gtmWebsite")?.value || "", code: $("#gtmCodeInput")?.value || ""}}).catch(() => {});
  const clearGtmDraft = () => chrome.storage.local.remove(GTM_DRAFT_KEY).catch(() => {});
  $("#gtmWebsite")?.addEventListener("input", saveGtmDraft);
  $("#gtmCodeInput")?.addEventListener("input", saveGtmDraft);
  chrome.storage.local.get(GTM_DRAFT_KEY).then((stored) => {
    const draft = stored[GTM_DRAFT_KEY];
    if (draft?.website) $("#gtmWebsite").value = draft.website;
    if (draft?.code) $("#gtmCodeInput").value = draft.code;
  }).catch(() => {});

  async function removeGtmSite(site) {
    const response = await send({type: "DLPRO_REMOVE_GTM", tabId: state.tabId, tabDomain: state.domain, domain: site});
    if (!response?.ok) {
      toast(response?.error || "Could not remove GTM code");
      return;
    }
    if ((parseWebsite($("#gtmWebsite")?.value || "") || currentHost()) === site) {
      $("#gtmWebsite").value = "";
      $("#gtmCodeInput").value = "";
      clearGtmDraft();
      setInjectButtonMode(false);
    }
    if (typeof response.remainingGtm !== "string") {
      toast(`GTM code removed for ${site}`);
      return;
    }
    state.injectedGtmId = "";
    state.injectedCode = "";
    state.gtmId = response.remainingGtm;
    renderGtmBadge();
    toast("GTM code removed. Reload the page to fully unload it.");
  }

  const removeGtmButton = $("#removeGtmButton");
  if (removeGtmButton) {
    removeGtmButton.addEventListener("click", async () => {
      removeGtmButton.disabled = true;
      removeGtmButton.textContent = "Removing…";
      await removeGtmSite(parseWebsite($("#gtmWebsite")?.value || "") || currentHost());
      removeGtmButton.disabled = false;
      removeGtmButton.textContent = "Remove";
    });
  }

  // Saved sites: every website with GTM code. Edit loads it into the form, Remove deletes it
  let gtmSnippets = {};
  function renderGtmSites(snippets = gtmSnippets) {
    gtmSnippets = snippets;
    const list = $("#gtmSiteList");
    if (!list) return;
    const hosts = Object.keys(snippets).filter((host) => snippets[host]?.code).sort();
    const fieldHost = parseWebsite($("#gtmWebsite")?.value || "");
    list.hidden = !hosts.length;
    list.replaceChildren(...hosts.map((host) => {
      const row = document.createElement("div");
      row.className = `gtm-site${host === fieldHost ? " is-current" : ""}`;
      const name = document.createElement("span");
      name.className = "gtm-site__host";
      name.textContent = name.title = host;
      const id = document.createElement("span");
      id.className = "gtm-site__id";
      id.textContent = snippets[host].gtmId || "";
      const edit = document.createElement("button");
      edit.type = "button";
      edit.textContent = "Edit";
      edit.addEventListener("click", () => {
        $("#gtmWebsite").value = host;
        $("#gtmCodeInput").value = snippets[host].code;
        clearGtmDraft();
        setInjectButtonMode(true);
        renderGtmSites();
      });
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "danger";
      remove.textContent = "Remove";
      remove.addEventListener("click", () => { remove.disabled = true; removeGtmSite(host).finally(() => { remove.disabled = false; }); });
      row.append(name, id, edit, remove);
      return row;
    }));
  }
  chrome.storage.local.get("dlpro_gtm_snippets").then((stored) => renderGtmSites(stored.dlpro_gtm_snippets || {})).catch(() => {});
  $("#gtmWebsite")?.addEventListener("input", () => {
    const host = parseWebsite($("#gtmWebsite").value);
    if (host) setInjectButtonMode(Boolean(gtmSnippets[host]?.code));
    renderGtmSites();
  });

  $("#addGtmSiteButton")?.addEventListener("click", () => {
    $("#gtmWebsite").value = "";
    $("#gtmCodeInput").value = "";
    clearGtmDraft();
    setInjectButtonMode(false);
    renderGtmSites();
    $("#gtmWebsite").focus();
  });

  // Cookie Scanner: the page's cookies shown as list items, platform guessed from the cookie name
  const COOKIE_PLATFORMS = [
    [/^_ga(_|$)/, "Google Analytics", "Identifies a browser for GA4 / Universal Analytics"],
    [/^_gid$/, "Google Analytics", "Identifies a browser for 24 hours"],
    [/^_gcl_|^_gac_|^_gaexp/, "Google Ads", "Stores ad click and conversion linking data"],
    [/^(IDE|test_cookie|_dcid)$/, "Google DoubleClick", "Ad targeting and conversion measurement"],
    [/^_fb[pc]$/, "Meta Pixel", "Browser id (_fbp) or ad click id (_fbc) for Meta matching"],
    [/^_tt[pq]$|^ttclid/, "TikTok Pixel", "TikTok browser or click identifier"],
    [/^_pin_|^_pinterest/, "Pinterest", "Pinterest tag identifier"],
    [/^_scid|^sc_at/, "Snapchat", "Snap Pixel identifier"],
    [/^_cl[ck]|^_clsk/, "Microsoft Clarity", "Session recording identifier"],
    [/^_hj/, "Hotjar", "Session and recording state"],
    [/^_gtmeec$/, "Google Tag Manager", "Enhanced conversions data kept by GTM"],
    [/^FPAU$/, "Google Ads", "First-party Ads user id set by the server container"],
    [/^FPID$|^FPLC$|^FPGSID$/, "Server-side GTM", "First-party id set by the server container"],
    [/^_shopify_|^_orig_referrer|^_landing_page|^cart|^secure_customer_sig|^localization|^_tracking_consent|^_cmp_a|^keep_alive/, "Shopify", "Shopify storefront session or cart state"],
    [/^__kla_id|^_klaviyo/, "Klaviyo", "Klaviyo visitor identifier"]
  ];
  const COOKIE_GROUP_ORDER = ["Google Analytics", "Google Ads", "Google DoubleClick", "Google Tag Manager", "Server-side GTM", "Meta Pixel", "TikTok Pixel", "Pinterest", "Snapchat", "Microsoft Clarity", "Hotjar", "Klaviyo", "Shopify", "Unknown platform"];
  // Cookies grouped by platform, so it is clear which tool each one belongs to
  function buildCookieList(cookies) {
    const items = cookies.map((cookie, index) => cookieEvent(cookie, index));
    const rank = (platform) => { const i = COOKIE_GROUP_ORDER.indexOf(platform); return i < 0 ? COOKIE_GROUP_ORDER.length : i; };
    items.sort((a, b) => rank(a.payload.Platform) - rank(b.payload.Platform) || a.eventName.localeCompare(b.eventName));
    items.forEach((item, index) => { item.sequence = index + 1; });
    return items;
  }
  function cookieEvent(cookie, index) {
    const [, platform = "Unknown platform", purpose = "Unknown / site-specific"] = COOKIE_PLATFORMS.find(([re]) => re.test(cookie.name)) || [];
    const expires = cookie.session || !cookie.expirationDate ? "Session"
      : `${new Date(cookie.expirationDate * 1000).toLocaleString()} (${Math.max(0, Math.round((cookie.expirationDate * 1000 - Date.now()) / 86400000))} days left)`;
    return {
      id: `cookie:${cookie.name}:${cookie.domain}:${cookie.path}`,
      sequence: index + 1,
      sourceType: "cookie",
      eventName: cookie.name,
      cookieRef: {name: cookie.name, domain: cookie.domain, path: cookie.path, secure: cookie.secure, storeId: cookie.storeId},
      payload: {Platform: platform, Value: cookie.value, Purpose: purpose, Domain: cookie.domain, Path: cookie.path, Expires: expires,
        Secure: cookie.secure ? "Yes" : "No", HttpOnly: cookie.httpOnly ? "Yes" : "No", SameSite: cookie.sameSite || "unspecified"}
    };
  }
  async function loadCookies() {
    try {
      const cookies = await chrome.cookies.getAll({url: activeTab?.url});
      state.cookies = buildCookieList(cookies);
    } catch (_) {
      state.cookies = [];
      toast("Could not read cookies for this page");
    }
    renderEvents();
  }
  function paramChecklist(event) {
    const payload = event.payload;
    const spec = isDataLayerPush(event) && payload && GA4_PARAMS[payload.event];
    if (!spec) return [];
    const data = payload.ecommerce && typeof payload.ecommerce === "object" ? payload.ecommerce : payload;
    const has = (key) => data[key] !== undefined && data[key] !== null && data[key] !== "";
    const rows = [...spec.req.map((key) => [key, has(key) ? "✓ present" : "✗ missing (required)"]),
      ...spec.rec.map((key) => [key, has(key) ? "✓ present" : "– not set (recommended)"])];
    return [[`CHECKLIST · GA4 ${payload.event}`, rows]];
  }

  // Setup: pixels, Google consent mode and marketing parameters read from the page
  const CLICK_IDS = ["gclid", "gbraid", "wbraid", "fbclid", "ttclid", "msclkid", "li_fat_id", "twclid", "epik", "ScCid"];
  async function loadSetup() {
    const items = [];
    const add = (group, name, meta, payload) => items.push({id: `setup:${name}`, sequence: items.length + 1, sourceType: "setup", group, eventName: name, meta, payload});
    try {
      const [{result: page}] = await chrome.scripting.executeScript({
        target: {tabId: state.tabId}, world: "MAIN",
        func: () => {
          const gtm = Object.keys(window.google_tag_manager || {});
          const ics = window.google_tag_data?.ics?.entries || {};
          const consentValue = (v) => (v === true || v === "granted" ? "granted" : v === false || v === "denied" ? "denied" : "not set");
          const scripts = [...document.scripts].map((s) => s.src).filter(Boolean);
          const seen = (re) => scripts.some((src) => re.test(src));
          return {
            gtm: gtm.filter((id) => /^GTM-/.test(id)),
            ga4: gtm.filter((id) => /^G-/.test(id)),
            ads: gtm.filter((id) => /^AW-/.test(id)),
            meta: (window.fbq?.getState?.().pixels || []).map((p) => p.id),
            tiktok: Object.keys(window.ttq?._i || {}),
            others: [["Microsoft Clarity", /clarity\.ms/], ["Hotjar", /hotjar\.com/], ["LinkedIn Insight", /snap\.licdn\.com/], ["Snap Pixel", /sc-static\.net/], ["Pinterest Tag", /pintrk|ct\.pinterest\.com/], ["Klaviyo", /klaviyo\.com/]].filter(([, re]) => seen(re)).map(([name]) => name),
            consent: Object.fromEntries(Object.entries(ics).map(([k, v]) => [k, consentValue(v.update !== undefined ? v.update : v.default)])),
            consentSource: Object.values(ics).some((v) => v.update !== undefined) ? "updated by the site" : "default"
          };
        }
      });
      for (const [name, ids] of [["Google Tag Manager", page.gtm], ["Google Analytics 4", page.ga4], ["Google Ads", page.ads], ["Meta Pixel", page.meta], ["TikTok Pixel", page.tiktok]]) {
        if (ids.length) add("PIXEL", name, `${ids.length} ID${ids.length > 1 ? "s" : ""}`, {IDs: ids.join(", ")});
      }
      for (const name of page.others) add("PIXEL", name, "script loaded", {Status: "Script found on the page"});
      const consent = Object.entries(page.consent);
      add("CONSENT MODE", "Consent Mode", consent.length ? page.consentSource : "not detected",
        consent.length ? Object.fromEntries(consent) : {Status: "No Google consent mode found on this page"});
    } catch (_) {
      toast("Could not read this page");
    }
    const query = (() => { try { return new URL(activeTab?.url).searchParams; } catch (_) { return new URLSearchParams(); } })();
    const marketing = [...query.entries()].filter(([key]) => /^utm_/i.test(key) || CLICK_IDS.includes(key));
    add("MARKETING PARAMETERS", "Marketing parameters", marketing.length ? `${marketing.length} in the URL` : "none in the URL",
      marketing.length ? Object.fromEntries(marketing) : {Status: "No UTM or click IDs in the current URL"});
    state.setup = items;
    renderEvents();
  }
  // Storage keys grouped by the tool that most likely wrote them
  const STORAGE_PLATFORMS = [
    ["Google", /^_ga|^_gcl|^_gid|^gtm|^google|^_dcid|^FP(ID|LC)/i],
    ["Meta", /^_fb|^fbq|^fbp|^fbevents/i],
    ["TikTok", /^ttq|^_tt|tiktok/i],
    ["Klaviyo", /klaviyo|^__kla/i],
    ["Pinterest / Snapchat / LinkedIn", /^_pin|pintrk|^_scid|^li_|linkedin/i],
    ["Clarity / Hotjar", /^_cl[ck]|^_clsk|^_hj/i],
    ["Consent", /consent|cmp|cookiebanner|cookie_notice/i],
    ["Shopify pixels", /^wpm|^ri-|^trackedSourceId|^web-?pixel|^customerPrivacy/i],
    ["Shopify", /shopify|^_shs|^_?_?shop|^cart|^checkout|^localization/i],
    ["Debug tools", /pixel.?helper|^debug|^insighter|^stape/i]
  ];
  const STORAGE_GROUP_ORDER = ["Google", "Meta", "TikTok", "Klaviyo", "Pinterest / Snapchat / LinkedIn", "Clarity / Hotjar", "Consent", "Shopify pixels", "Shopify", "Debug tools", "Other"];
  const storagePlatform = (key) => STORAGE_PLATFORMS.find(([, re]) => re.test(key))?.[0] || "Other";

  // Storage viewer: the page's localStorage and sessionStorage as list items, read from the top frame
  async function loadStorage() {
    try {
      const [{result}] = await chrome.scripting.executeScript({
        target: {tabId: state.tabId},
        func: () => ["localStorage", "sessionStorage"].flatMap((area) => Object.keys(window[area]).map((key) => [area, key, window[area].getItem(key)]))
      });
      const rank = (key) => STORAGE_GROUP_ORDER.indexOf(storagePlatform(key));
      state.storage = result.sort((a, b) => rank(a[1]) - rank(b[1]) || a[0].localeCompare(b[0]) || a[1].localeCompare(b[1])).map(([area, key, value], index) => {
        let parsed;
        try { const json = JSON.parse(value); if (json && typeof json === "object") parsed = json; } catch (_) {}
        return {
          id: `storage:${area}:${key}`,
          sequence: index + 1,
          sourceType: "storage",
          eventName: key,
          storageRef: {area, key},
          payload: {Platform: storagePlatform(key), Storage: area, Size: `${value.length} chars`, Value: value, ...(parsed ? {Parsed: parsed} : {})}
        };
      });
    } catch (_) {
      state.storage = [];
      toast("Could not read storage for this page");
    }
    renderEvents();
  }
  chrome.cookies?.getAll({url: activeTab?.url}).then((list) => { if (!state.cookies.length) { state.cookies = buildCookieList(list); updateCounts(); } }).catch(() => {});
  $("#deleteCookieBtn")?.addEventListener("click", async () => {
    const event = selectedEvent();
    if (event?.sourceType === "storage") {
      const {area, key} = event.storageRef;
      await chrome.scripting.executeScript({target: {tabId: state.tabId}, args: [area, key], func: (a, k) => window[a].removeItem(k)}).catch(() => {});
      toast(`Deleted ${key}`);
      await loadStorage();
      return;
    }
    if (event?.sourceType !== "cookie") return;
    const {name, domain, path, secure, storeId} = event.cookieRef;
    await chrome.cookies.remove({url: `${secure ? "https" : "http"}://${domain.replace(/^\./, "")}${path}`, name, storeId}).catch(() => {});
    toast(`Deleted ${name}`);
    await loadCookies();
  });
  // Clears only cached files (not cookies or logins) for the current site
  $("#clearCacheButton")?.addEventListener("click", async () => {
    try {
      const origin = new URL(activeTab?.url || "").origin;
      await chrome.browsingData.removeCache({origins: [origin], since: 0});
      toast(`Cache cleared for ${new URL(origin).hostname}. Reload the page to fetch fresh files.`);
    } catch (_) {
      toast("Could not clear the cache for this page");
    }
  });
  $("#refreshButton")?.addEventListener("click", () => {
    if (state.tabId) chrome.tabs.reload(state.tabId);
    if (state.filter === "cookies") setTimeout(loadCookies, 1500);
    if (state.filter === "storage") setTimeout(loadStorage, 1500);
    if (state.filter === "setup") setTimeout(loadSetup, 2500);
  });

  const clearButton = $("#clearButton");
  if (clearButton) {
    clearButton.addEventListener("click", async () => {
      if (!state.tabId) return;
      await send({type: "DLPRO_CLEAR", tabId: state.tabId});
      state.events = [];
      state.selectedId = null;
      state.copied.clear();
      renderEvents();
      toast("Events cleared");
    });
  }

  const searchInput = $("#searchInput");
  if (searchInput) {
    searchInput.addEventListener("input", (event) => {
      state.query = event.target.value.trim();
      renderEvents();
    });
  }

  document.querySelectorAll(".filter").forEach((button) => button.addEventListener("click", () => {
    document.querySelectorAll(".filter").forEach((filter) => filter.classList.toggle("active", filter === button));
    state.filter = button.dataset.filter;
    if (state.filter === "cookies") { loadCookies(); return; }
    if (state.filter === "storage") { loadStorage(); return; }
    if (state.filter === "setup") { loadSetup(); return; }
    renderEvents();
  }));

  const copyNameBtn = $("#copyEventNameBtn") || $("#copyName") || $('[data-action="copy-name"]');
  if (copyNameBtn) {
    copyNameBtn.addEventListener("click", async () => {
      const event = selectedEvent();
      if (!event) return;
      const rawName = event.eventName || event.name || event.event || "Data Push";
      try {
        await copyTextToClipboard(rawName);
        copyNameBtn.classList.add("copied");
        copyNameBtn.innerHTML = `${CHECK_ICON_SVG}<span>Copied!</span>`;
        copyNameBtn.title = "Copied!";
        copyNameBtn.setAttribute("aria-label", "Copied");
        clearTimeout(copyNameTimer);
        copyNameTimer = setTimeout(() => {
          copyNameBtn.classList.remove("copied");
          copyNameBtn.innerHTML = `${COPY_ICON_SVG}<span>Copy event name</span>`;
          copyNameBtn.title = "Copy event name";
          copyNameBtn.setAttribute("aria-label", "Copy event name");
        }, 1500);
        toast(`Copied ${rawName}`);
      } catch (_) {
        toast("Could not copy event name");
      }
    });
  }

  const copyJsonBtn = $("#copyEventJsonBtn") || $("#copyJson") || $('[data-action="copy-json"]');
  if (copyJsonBtn) {
    copyJsonBtn.addEventListener("click", async () => {
      const event = selectedEvent();
      if (!event) return;
      const payload = event.payload !== undefined ? event.payload : (event.data !== undefined ? event.data : event);
      const jsonToCopy = typeof payload === "string" ? payload : JSON.stringify(payload, null, 2);
      try {
        await copyTextToClipboard(jsonToCopy);
        copyJsonBtn.classList.add("copied");
        copyJsonBtn.innerHTML = `${CHECK_ICON_SVG}<span>Copied!</span>`;
        copyJsonBtn.title = "Copied!";
        copyJsonBtn.setAttribute("aria-label", "Copied");
        clearTimeout(copyJsonTimer);
        copyJsonTimer = setTimeout(() => {
          copyJsonBtn.classList.remove("copied");
          copyJsonBtn.innerHTML = `${COPY_ICON_SVG}<span>Copy JSON</span>`;
          copyJsonBtn.title = "Copy JSON";
          copyJsonBtn.setAttribute("aria-label", "Copy JSON");
        }, 1500);
        toast("Copied JSON data");
      } catch (_) {
        toast("Could not copy JSON");
      }
    });
  }

  const detailsPane = $(".details");
  function applyView() {
    detailsPane.dataset.view = state.view;
    document.querySelectorAll(".view-toggle button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.view === state.view)));
  }
  document.querySelectorAll(".view-toggle button").forEach((b) => b.addEventListener("click", () => {
    state.view = b.dataset.view;
    try { localStorage.setItem("dlpro_view", state.view); } catch (_) {}
    applyView();
    renderDetails();
  }));
  applyView();

  const expandAllBtn = $("#expandAll");
  if (expandAllBtn) {
    expandAllBtn.addEventListener("click", () => {
      state.collapsed.clear();
      renderDetails();
    });
  }

  const collapseAllBtn = $("#collapseAll");
  if (collapseAllBtn) {
    collapseAllBtn.addEventListener("click", () => {
      const event = selectedEvent();
      if (event) {
        const payload = event.payload !== undefined ? event.payload : (event.data !== undefined ? event.data : event);
        if (payload && typeof payload === "object") {
          state.collapsed.delete("__root__");
          const paths = getAllExpandablePaths(payload);
          paths.forEach((p) => state.collapsed.add(p));
          renderDetails();
        }
      }
    });
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || state.tabId === null) return;
    const eventChange = changes[`dlpro_events_${state.tabId}`];
    if (eventChange) {
      state.events = deduplicateAndSequence(eventChange.newValue || []);
      renderEvents();
    }
    const gtmChange = changes[`dlpro_gtm_${state.tabId}`];
    if (gtmChange) {
      state.gtmId = gtmChange.newValue || "";
      const detected = Boolean(state.gtmId);
      const gtmText = $("#gtmText");
      if (gtmText) gtmText.textContent = state.gtmId || "GTM not detected";
      const badge = $("#gtmBadge");
      if (badge) {
        badge.classList.toggle("detected", detected);
        badge.title = detected ? "Click to copy GTM ID" : "GTM not detected";
        badge.setAttribute("aria-label", detected ? `GTM container ${state.gtmId}. Click to copy GTM ID` : "GTM not detected");
      }
    }
    const snippetChange = changes.dlpro_gtm_snippets;
    if (snippetChange) {
      const snippets = snippetChange.newValue || {};
      const current = snippets[currentHost()];
      state.injectedGtmId = current?.gtmId || "";
      state.injectedCode = current?.code || "";
      // Button state follows whichever site is typed in the Website field
      const fieldHost = parseWebsite($("#gtmWebsite")?.value || "") || currentHost();
      setInjectButtonMode(Boolean(snippets[fieldHost]?.code));
      renderGtmSites(snippets);
    }
    if (changes.extension_enabled) {
      state.extensionEnabled = changes.extension_enabled.newValue !== false;
      updateMasterToggleUI(state.extensionEnabled);
    }
    if (changes.settings) {
      state.settings = changes.settings.newValue || state.settings;
      syncSettingToggles();
      const highlightInput = $("#highlightInput");
      if (highlightInput) highlightInput.value = (state.settings.highlightKeys || []).join(", ");
      renderDetails();
    }
  });
});
