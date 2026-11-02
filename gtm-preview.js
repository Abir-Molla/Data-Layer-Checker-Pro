// Tag Assistant (GTM Preview): colour tag cards by platform (failed, warning and not-fired keep their status colour), flag hits Google marks as having issues, and search tags
(() => {
  const STYLE_ID = "dlpro-tag-style";
  const STATUS_COLOR = {fired: "#22c55e", failed: "#ef4444", warning: "#f59e0b", notfired: "#9ca3af"};
  // A tag that fired (with or without hit issues) gets its platform's colour; failed and not-fired keep the status colour above
  const PLATFORM_COLOR = {ga4: "#f97316", ads: "#43a047", meta: "#0081fb", tiktok: "#ec407a", pinterest: "#f22543", linkedin: "#0288d1", snapchat: "#ffeb3b", microsoft: "#f44f5a", klaviyo: "#000000", gtag: "#2979ff", kitedesk: "#4969d7"};
  const PLATFORM_RULES = [["gtag", /^(google tag|conversion linker)$/], ["kitedesk", /kitedesk/], ["meta", /facebook|meta\b|fbq|capi/], ["tiktok", /tiktok|ttq/], ["pinterest", /pinterest|pintrk/], ["linkedin", /linkedin|licdn/], ["snapchat", /snapchat|snap pixel|snaptr/], ["microsoft", /microsoft|bing ads|\buet\b|clarity/], ["klaviyo", /klaviyo/], ["ga4", /ga4|analytics/], ["ads", /google ads|adwords|remarketing|floodlight/]];
  // shortcut: guessed from the tag type, then the tag name. Unknown tags (Custom HTML, other vendors) keep the status colour. Add a line to PLATFORM_RULES for a new platform.
  function platformOf(card) {
    const type = (card.querySelector(".wd-nominated-tag-type")?.textContent || "").toLowerCase();
    for (const text of [type, nameOf(card).toLowerCase()]) {
      const hit = PLATFORM_RULES.find(([, re]) => re.test(text));
      if (hit) return hit[0];
    }
    return "";
  }

  // Tag cards only: the hit boxes inside a tag's details reuse the same card classes
  const CARD = ".tags-tab__tag.gtm-debug-card:not(.gtag-hit-info)";
  const warned = new Set(); // tag names whose details showed a hit with issues
  let lastOpened = "";

  const nameOf = (card) => (card.querySelector(".wd-fired-tag-name")?.textContent || "").replace(/\s*(fired|succeeded|failed|exception).*$/i, "").trim();

  function statusOf(card) {
    const word = [...card.querySelectorAll("*")].filter((el) => !el.children.length).map((el) => el.textContent.trim().toLowerCase()).find((t) => /^(fired|succeeded|failed|exception)$/.test(t));
    if (word === "failed" || word === "exception") return "failed";
    if (card.closest(".tags-tab__blocked-tags")) return "notfired";
    return warned.has(nameOf(card)) ? "warning" : "fired";
  }

  // Header filter: search and type checkboxes that filter the tag cards in the Tags tab
  const hiddenTypes = new Set();
  let query = "";
  let onlyIssues = false; // show only failed tags and tags whose hit has issues
  const typeOfCard = (card) => (card.querySelector(".wd-nominated-tag-type")?.textContent || "").split(/\s+-\s+/)[0].replace(/\s+/g, " ").trim() || "Other";

  function filterVariables() {
    for (const row of document.querySelectorAll(".gtm-debug-variable-table-row")) {
      const name = (row.querySelector(".gtm-debug-chip")?.textContent || "").toLowerCase();
      const hide = Boolean(query) && !name.includes(query);
      if (hide !== row.hasAttribute("data-dlpro-hidden")) row.toggleAttribute("data-dlpro-hidden", hide);
    }
  }

  function filterTags() {
    filterVariables();
    for (const card of document.querySelectorAll(CARD)) {
      if (card.closest(".tags-tab__settings-tags")) continue;
      const hide = hiddenTypes.has(typeOfCard(card)) || (query && !nameOf(card).toLowerCase().includes(query)) || (onlyIssues && !["failed", "warning"].includes(statusOf(card)));
      if (hide !== card.hasAttribute("data-dlpro-hidden")) card.toggleAttribute("data-dlpro-hidden", hide);
    }
  }

  function typeCounts() {
    const counts = new Map();
    for (const card of document.querySelectorAll(CARD)) {
      if (card.closest(".tags-tab__settings-tags")) continue;
      const type = typeOfCard(card);
      counts.set(type, (counts.get(type) || 0) + 1);
    }
    return [...counts].sort(([a], [b]) => a.localeCompare(b));
  }

  function renderPanel(root) {
    const list = root.querySelector(".dlpro-filter__list");
    const counts = typeCounts();
    const signature = counts.join("|") + "#" + [...hiddenTypes].join("|");
    if (list.dataset.signature !== signature) {
      list.dataset.signature = signature;
      list.replaceChildren(...counts.map(([type, n]) => {
        const row = document.createElement("label");
        const box = document.createElement("input");
        box.type = "checkbox";
        box.checked = !hiddenTypes.has(type);
        box.addEventListener("change", () => { box.checked ? hiddenTypes.delete(type) : hiddenTypes.add(type); update(root); });
        const name = document.createElement("span");
        name.textContent = type;
        const count = document.createElement("b");
        count.textContent = n;
        row.append(box, name, count);
        return row;
      }));
      if (!counts.length) list.textContent = "No tags in this view yet.";
    }
    const total = counts.length;
    const active = hiddenTypes.size + (query ? 1 : 0) + (onlyIssues ? 1 : 0);
    root.querySelector(".dlpro-filter__button span").textContent = active ? `Filter tags · ${Math.max(total - hiddenTypes.size, 0)}/${total}${query ? " + search" : ""}` : "Filter tags";
    root.classList.toggle("is-active", Boolean(active));
  }

  function update(root) { renderPanel(root); filterTags(); }

  // Panel is fixed to the viewport, right-aligned under the button and kept on screen
  let panelOpen = false;
  function setPanelOpen(root, open) {
    panelOpen = open;
    const panel = root.querySelector(".dlpro-filter__panel");
    panel.hidden = !open;
    if (!open) return;
    const box = root.querySelector(".dlpro-filter__button").getBoundingClientRect();
    panel.style.top = `${box.bottom + 6}px`;
    panel.style.right = `${Math.max(8, Math.min(window.innerWidth - box.right, window.innerWidth - panel.offsetWidth - 8))}px`;
    update(root);
  }
  window.addEventListener("resize", () => { const root = document.querySelector(".dlpro-filter"); if (root && panelOpen) setPanelOpen(root, true); });

  function ensureFilter() {
    const header = document.querySelector(".debugger-header");
    if (!header) return;
    let root = header.querySelector(".dlpro-filter");
    if (!root) {
      root = document.createElement("div");
      root.className = "dlpro-filter";
      root.innerHTML = `<button type="button" class="dlpro-filter__button" aria-haspopup="true"><svg viewBox="0 0 24 24"><path d="M3 5h18l-7 8v6l-4 2v-8Z"/></svg><span>Filter tags</span></button>
        <div class="dlpro-filter__panel" hidden>
          <label class="dlpro-filter__label">Search tags and variables<input type="search" class="dlpro-filter__search" placeholder="Search by name…"></label>
          <label class="dlpro-filter__check"><input type="checkbox" class="dlpro-filter__issues"> <span>Only failed or with issues</span></label>
          <div class="dlpro-filter__label">Filter by type</div>
          <div class="dlpro-filter__list"></div>
          <div class="dlpro-filter__actions"><button type="button" data-act="all">Select all</button><button type="button" data-act="none">Clear all</button></div>
        </div>`;
      const panel = root.querySelector(".dlpro-filter__panel");
      root.querySelector(".dlpro-filter__button").addEventListener("click", () => setPanelOpen(root, panel.hidden));
      root.querySelector(".dlpro-filter__search").addEventListener("input", (e) => { query = e.target.value.trim().toLowerCase(); update(root); });
      root.querySelector(".dlpro-filter__issues").addEventListener("change", (e) => { onlyIssues = e.target.checked; update(root); });
      root.querySelector('[data-act="all"]').addEventListener("click", () => { hiddenTypes.clear(); update(root); });
      root.querySelector('[data-act="none"]').addEventListener("click", () => { typeCounts().forEach(([type]) => hiddenTypes.add(type)); update(root); });
      document.addEventListener("click", (e) => { if (root.isConnected && !e.composedPath().includes(root)) setPanelOpen(root, false); });
      document.addEventListener("keydown", (e) => { if (e.key === "Escape") setPanelOpen(root, false); });
      (header.querySelector(".debugger-header__actions") || header).prepend(root);
      root.querySelector(".dlpro-filter__search").value = query;
      root.querySelector(".dlpro-filter__issues").checked = onlyIssues;
      if (panelOpen) setPanelOpen(root, true);
    }
    update(root);
  }

  function paint() {
    ensureFilter();
    // Google marks a hit with issues by adding hit--warning to its box
    if (lastOpened && document.querySelector("tag-details .gtag-hit-info.hit--warning")) warned.add(lastOpened);
    for (const section of document.querySelectorAll(".tag-details__hits-section")) {
      const count = section.querySelectorAll(".gtag-hit-info.hit--warning").length;
      let chip = section.querySelector(".dlpro-issue-chip");
      if (!count) { chip?.remove(); continue; }
      if (!chip) {
        chip = document.createElement("div");
        chip.className = "dlpro-issue-chip";
        section.querySelector(".gtm-debug-pane-header")?.after(chip);
      }
      chip.textContent = `⚠ ${count} hit${count > 1 ? "s" : ""} sent with issues. Open the highlighted hit for the reason.`;
    }
    for (const card of document.querySelectorAll(CARD)) {
      // "Tag Settings" entries are not tags: leave them uncoloured
      if (card.closest(".tags-tab__settings-tags")) { delete card.dataset.dlproStatus; continue; }
      const status = statusOf(card);
      card.dataset.dlproStatus = status;
      const platform = status === "fired" || status === "warning" ? platformOf(card) : "";
      if (platform) card.dataset.dlproPlatform = platform; else delete card.dataset.dlproPlatform;
    }
  }

  function setEnabled(on) {
    panelOpen = false;
    document.getElementById(STYLE_ID)?.remove();
    document.querySelectorAll(".dlpro-issue-chip, .dlpro-filter").forEach((el) => el.remove());
    document.querySelectorAll("[data-dlpro-hidden]").forEach((el) => el.removeAttribute("data-dlpro-hidden"));
    document.querySelectorAll(`${CARD}[data-dlpro-status]`).forEach((card) => { delete card.dataset.dlproStatus; delete card.dataset.dlproPlatform; });
    if (!on) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = [
      `${CARD}[data-dlpro-status]{position:relative}`,
      // Pseudo-elements, so other extensions that restyle the card's box-shadow do not hide the colours
      `${CARD}[data-dlpro-status]::before{content:"";position:absolute;left:0;top:0;bottom:0;width:5px;border-radius:4px 0 0 4px;background:var(--s)}`,
      ...Object.entries(STATUS_COLOR).map(([k, c]) => `${CARD}[data-dlpro-status="${k}"]{--s:${c}}`),
      ...Object.entries(PLATFORM_COLOR).map(([k, c]) => `${CARD}:is([data-dlpro-status="fired"],[data-dlpro-status="warning"])[data-dlpro-platform="${k}"]{--s:${c}}`),
      `[data-dlpro-hidden]{display:none!important}`,
      `.dlpro-filter{position:relative;margin:0 8px 0 auto;align-self:center}`,
      `.dlpro-filter__button{display:inline-flex;align-items:center;gap:8px;height:36px;padding:0 14px;border:1px solid #dadce0;border-radius:3px;background:#fff;color:#3c4043;font:500 13px Roboto,Arial,sans-serif;cursor:pointer;outline:none}`,
      `.dlpro-filter__button svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:2;stroke-linejoin:round}`,
      `.dlpro-filter__button:hover{background:#f1f3f4}`,
      `.dlpro-filter.is-active .dlpro-filter__button{border-color:#1a73e8;color:#1a73e8}`,
      `.dlpro-filter__panel{position:fixed;z-index:99999;box-sizing:border-box;width:min(340px,calc(100vw - 16px));max-height:calc(100vh - 80px);overflow:auto;padding:14px;border:1px solid #dadce0;border-radius:3px;background:#fff;color:#3c4043;font:14px Roboto,Arial,sans-serif;box-shadow:0 6px 24px rgba(60,64,67,.25)}`,
      `.dlpro-filter__panel[hidden]{display:none}`,
      `.dlpro-filter__check{display:flex;align-items:center;gap:8px;margin:0 0 12px;cursor:pointer;font-weight:500}`,
      `.dlpro-filter__label{display:block;margin:0 0 6px;font-weight:500}`,
      `.dlpro-filter__search{box-sizing:border-box;display:block;width:100%;height:38px;margin:6px 0 14px;padding:0 12px;border:1px solid #dadce0;border-radius:3px;font:14px Roboto,Arial,sans-serif;outline:none}`,
      `.dlpro-filter__search:focus{border-color:#1a73e8}`,
      `.dlpro-filter__list{max-height:240px;overflow:auto;border:1px solid #e3e5e8;border-radius:3px}`,
      `.dlpro-filter__list label{display:flex;align-items:center;gap:10px;padding:9px 12px;cursor:pointer}`,
      `.dlpro-filter__list label+label{border-top:1px solid #eef0f2}`,
      `.dlpro-filter__list label:hover{background:#f6f8fa}`,
      `.dlpro-filter__list span{flex:1;min-width:0;overflow-wrap:anywhere}`,
      `.dlpro-filter__list b{padding:1px 8px;border-radius:2px;background:#f1f3f4;font-weight:500;font-size:12px}`,
      `.dlpro-filter__actions{display:flex;gap:8px;margin-top:12px}`,
      `.dlpro-filter__actions button{flex:1;height:34px;border:1px solid #dadce0;border-radius:3px;background:#fff;color:#3c4043;font:500 13px Roboto,Arial,sans-serif;cursor:pointer}`,
      `.dlpro-filter__actions button:hover{background:#f1f3f4}`,
      `.dlpro-issue-chip{margin:6px 0 10px;padding:7px 10px;border-radius:6px;font-size:13px;color:#7a4b00;background:#fff4d6;border:1px solid #f5c26b}`
    ].join("\n");
    document.head.append(style);
    paint();
  }

  document.addEventListener("click", (event) => {
    const card = event.target.closest?.(CARD);
    if (card) lastOpened = nameOf(card);
  }, true);

  let timer;
  new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(() => document.getElementById(STYLE_ID) && paint(), 150); }).observe(document.body, {childList: true, subtree: true});

  // Storage changes all the time (captured events): rebuild only when the on/off value changes, or the open filter panel resets
  let applied;
  const apply = ({settings, extension_enabled: master}) => {
    const on = master !== false && settings?.tagHighlight !== false;
    if (on !== applied) { applied = on; setEnabled(on); }
  };
  chrome.storage.local.get(["settings", "extension_enabled"]).then(apply);
  chrome.storage.onChanged.addListener(() => chrome.storage.local.get(["settings", "extension_enabled"]).then(apply));
})();
