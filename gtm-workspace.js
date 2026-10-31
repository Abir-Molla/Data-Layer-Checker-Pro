// GTM workspace: a type dropdown on the Tags, Triggers and Variables tables, and a copy button for the container ID
(() => {
  const STYLE_ID = "dlpro-workspace-style";
  const CSS = `[data-dlpro-hidden]{display:none!important}
.dlpro-type-filter{box-sizing:border-box;height:40px;margin-right:10px;padding:0 34px 0 14px;border:1px solid #dadce0;border-radius:8px;font:14px Roboto,Arial,sans-serif;color:#3c4043;background-color:#fff;display:flex;align-items:center;appearance:none;-webkit-appearance:none;background-image:url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'12\' height=\'8\' viewBox=\'0 0 12 8\'%3E%3Cpath d=\'M1 1.5 6 6.5 11 1.5\' fill=\'none\' stroke=\'%235f6368\' stroke-width=\'1.8\' stroke-linecap=\'round\' stroke-linejoin=\'round\'/%3E%3C/svg%3E");background-repeat:no-repeat;background-position:right 14px center;cursor:pointer;field-sizing:content;min-width:130px;max-width:min(340px,42vw);text-overflow:ellipsis;outline:none;flex:0 1 auto}
.dlpro-type-filter:focus,.dlpro-type-filter:focus-visible{outline:none}
/* The opened list gets the frosted glass look (browsers with customisable selects; others keep the native menu) */
@supports (appearance: base-select){
.dlpro-type-filter,.dlpro-type-filter::picker(select){appearance:base-select}
.dlpro-type-filter::picker-icon{display:none}
.dlpro-type-filter::picker(select){margin-top:6px;padding:6px;border:1px solid rgba(255,255,255,.75);border-radius:14px;background:rgba(255,255,255,.55);-webkit-backdrop-filter:blur(22px) saturate(180%);backdrop-filter:blur(22px) saturate(180%);box-shadow:0 10px 32px rgba(60,64,67,.28),inset 0 1px 0 rgba(255,255,255,.9)}
.dlpro-type-filter option{padding:8px 12px;border-radius:9px;font:14px Roboto,Arial,sans-serif;color:#202124}
.dlpro-type-filter option:hover{background:rgba(26,115,232,.14)}
.dlpro-type-filter option:checked{background:rgba(26,115,232,.2);color:#1a73e8;font-weight:500}
.dlpro-type-filter option::checkmark{display:none}
}
.dlpro-type-filter.active{border-color:#1a73e8;color:#1a73e8}
@media (max-width:760px){.dlpro-type-filter{height:36px;min-width:96px;max-width:46vw;padding-left:10px;font-size:13px}}
.card--table[data-dlpro-collapsed] .card-title-bar ~ *{display:none!important}
.card--table[data-dlpro-collapsed] .card-actions{visibility:hidden}
.dlpro-showhide{margin-left:14px;color:#1a73e8;cursor:pointer;font-size:inherit;text-decoration:none}
.dlpro-showhide:hover{text-decoration:underline}
.dlpro-showhide:focus{outline:none}
.dlpro-edit-var{display:inline-grid;place-items:center;align-self:stretch;width:40px;margin-left:-1px;padding:0;border:1px solid #dadce0;border-radius:0 4px 4px 0;background:#f8f9fa;color:#5f6368;cursor:pointer}
.dlpro-edit-var:hover{background:#e8f0fe}
.dlpro-edit-var svg{width:18px;height:18px;fill:currentColor}
.dlpro-var-menu{position:absolute;z-index:99999;margin-top:4px;min-width:200px;max-width:360px;padding:6px;border:1px solid #dadce0;border-radius:8px;background:#fff;box-shadow:0 6px 24px rgba(60,64,67,.25)}
.dlpro-var-menu button{display:block;width:100%;padding:8px 10px;border:0;border-radius:6px;background:none;text-align:left;font:13px Roboto,Arial,sans-serif;color:#3c4043;cursor:pointer;overflow-wrap:anywhere}
.dlpro-var-menu button:hover{background:#e8f0fe}
html.dlpro-hide-quality [data-ng-if="::ctrl.isTagHealthEnabled"]{display:none!important}
.dlpro-row-copy{display:inline-grid;place-items:center;width:24px;height:24px;margin-left:6px;padding:0;border:0;border-radius:50%;background:transparent;color:#5f6368;cursor:pointer;vertical-align:middle;opacity:0;outline:none}
tr:hover .dlpro-row-copy,.dlpro-row-copy:focus-visible{opacity:1}
.dlpro-row-copy:hover{background:rgba(60,64,67,.1)}
.dlpro-row-copy svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.dlpro-copy-id{display:inline-grid;place-items:center;width:26px;height:26px;margin:0 2px 0 -4px;padding:0;border:0;border-radius:50%;color:#5f6368;background:transparent;cursor:pointer;vertical-align:middle;outline:none}
.dlpro-copy-id:hover{background:rgba(60,64,67,.1)}
.dlpro-copy-id:focus-visible{background:rgba(60,64,67,.14)}
.dlpro-copy-id svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}`;
  const COPY_SVG = '<svg viewBox="0 0 24 24"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></svg>';
  const CHECK_SVG = '<svg viewBox="0 0 24 24"><path d="m5 12 5 5 9-10"/></svg>';
  const selected = new Map(); // card title -> chosen type, survives GTM re-rendering the table
  const FILTERS_KEY = "dlpro_ws_filters"; // the choices are also kept between pages and reloads
  const filtersReady = chrome.storage.local.get(FILTERS_KEY).then((stored) => { for (const [k, v] of Object.entries(stored[FILTERS_KEY] || {})) selected.set(k, v); }).catch(() => {});
  const saveFilters = () => chrome.storage.local.set({[FILTERS_KEY]: Object.fromEntries([...selected].filter(([, v]) => v))}).catch(() => {});
  let on = true;

  const headRow = (table) => table.querySelector("thead tr, tbody tr.no-hover");
  const typeColumn = (table) => { const head = headRow(table); return head ? [...head.children].findIndex((th) => /^(event )?type$/i.test(th.textContent.trim())) : -1; };
  const dataRows = (table) => [...table.querySelectorAll("tbody tr")].filter((tr) => !tr.matches(".no-hover"));
  const cellText = (tr, col) => (tr.children[col]?.textContent || "").replace(/\s+/g, " ").trim();

  function augment(card) {
    const table = card.querySelector("table.gtm-multiselect-table");
    const actions = card.querySelector(".card-title-bar .card-actions");
    const col = table ? typeColumn(table) : -1;
    if (col < 0 || !actions) return;
    const title = card.querySelector(".card-title")?.firstChild?.textContent.trim() || "list";
    const counts = new Map();
    for (const tr of dataRows(table)) { const t = cellText(tr, col); if (t) counts.set(t, (counts.get(t) || 0) + 1); }
    if (!counts.size) return;

    let select = actions.querySelector(".dlpro-type-filter");
    if (!select) {
      select = document.createElement("select");
      select.className = "dlpro-type-filter";
      select.setAttribute("aria-label", "Filter by type");
      select.addEventListener("change", () => { selected.set(title, select.value); saveFilters(); applyFilter(card); });
      actions.prepend(select);
    }
    const signature = [...counts].sort().join("|");
    if (select.dataset.signature !== signature) {
      const chosen = selected.get(title) || "";
      select.replaceChildren(new Option(`All types (${[...counts.values()].reduce((a, b) => a + b, 0)})`, ""),
        ...[...counts].sort(([a], [b]) => a.localeCompare(b)).map(([type, n]) => new Option(`${type} (${n})`, type)));
      select.value = counts.has(chosen) ? chosen : "";
      select.dataset.signature = signature;
    }
    applyFilter(card);
  }

  function applyFilter(card) {
    const table = card.querySelector("table.gtm-multiselect-table");
    const select = card.querySelector(".dlpro-type-filter");
    if (!table || !select) return;
    const col = typeColumn(table);
    for (const tr of dataRows(table)) {
      const hide = select.value && cellText(tr, col) !== select.value;
      if (hide !== tr.hasAttribute("data-dlpro-hidden")) tr.toggleAttribute("data-dlpro-hidden", hide);
    }
    select.classList.toggle("active", Boolean(select.value));
  }

  function addCopyButton() {
    const id = document.querySelector("a.gtm-container-public-id");
    if (!id || id.previousElementSibling?.classList.contains("dlpro-copy-id")) return;
    const button = document.createElement("button");
    button.className = "dlpro-copy-id";
    button.title = "Copy GTM container ID";
    button.setAttribute("aria-label", "Copy GTM container ID");
    button.innerHTML = COPY_SVG;
    button.addEventListener("click", async (event) => {
      event.preventDefault();
      event.stopPropagation();
      try { await navigator.clipboard.writeText(id.textContent.trim()); } catch (_) { return; }
      button.innerHTML = CHECK_SVG;
      setTimeout(() => { button.innerHTML = COPY_SVG; }, 1200);
    });
    id.before(button);
  }

  // A copy button on every row of the lists: {{name}} on Variables, the plain name on Tags and Triggers
  function addRowCopy() {
    const wrapped = /\/variables$/.test(location.hash);
    for (const link of document.querySelectorAll("table.gtm-multiselect-table tbody tr td a[href]")) {
      if (link.nextElementSibling?.classList.contains("dlpro-row-copy") || !/\/(?:tags|triggers|variables)\/\d+$/.test(link.getAttribute("href") || "")) continue;
      const name = link.textContent.trim();
      const button = document.createElement("button");
      button.type = "button";
      button.className = "dlpro-row-copy";
      button.title = wrapped ? `Copy {{${name}}}` : `Copy "${name}"`;
      button.setAttribute("aria-label", button.title);
      button.innerHTML = COPY_SVG;
      button.addEventListener("click", async (event) => {
        event.preventDefault();
        event.stopPropagation();
        try { await navigator.clipboard.writeText(wrapped ? `{{${name}}}` : name); } catch (_) { return; }
        button.innerHTML = CHECK_SVG;
        setTimeout(() => { button.innerHTML = COPY_SVG; }, 1200);
      });
      link.after(button);
    }
  }

  // Built-in variables stay folded until "Show" is clicked
  let builtInShown = false;
  function foldBuiltIns() {
    for (const card of document.querySelectorAll(".card--table")) {
      const title = card.querySelector(".card-title");
      if (!title || !/^built-?in variables/i.test(title.textContent.trim()) || card.dataset.dlproBound) continue;
      card.dataset.dlproBound = "1";
      const link = document.createElement("a");
      link.className = "dlpro-showhide";
      link.setAttribute("role", "button");
      link.tabIndex = 0;
      const apply = () => { card.toggleAttribute("data-dlpro-collapsed", !builtInShown); link.textContent = builtInShown ? "Hide" : "Show"; };
      const toggle = (event) => { event.preventDefault(); event.stopPropagation(); builtInShown = !builtInShown; apply(); };
      link.addEventListener("click", toggle);
      link.addEventListener("keydown", (event) => { if (event.key === "Enter" || event.key === " ") toggle(event); });
      title.append(link);
      apply();
    }
  }

  // Variable quick edit: a pencil beside any field that holds a {{Variable}}. It opens GTM's own variable picker,
  // finds that variable's row and presses its info button, which opens the variable editor over the tag.
  const PENCIL = '<svg viewBox="0 0 24 24"><path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/></svg>';
  const variableNames = (value) => [...new Set([...(value || "").matchAll(/\{\{([^{}]+)\}\}/g)].map((m) => m[1].trim()))];

  function openVariable(variableButton, name) {
    variableButton.click();
    const started = Date.now();
    const timer = setInterval(() => {
      const row = [...document.querySelectorAll(".gtm-picker__row")].find((r) => r.querySelector(".column-name")?.textContent.trim() === name);
      const info = row?.querySelector(".gtm-info-outline-icon");
      if (info) { clearInterval(timer); info.click(); }
      else if (Date.now() - started > 5000) clearInterval(timer);
    }, 120);
  }

  function chooseVariable(pencil, names, pick) {
    document.querySelector(".dlpro-var-menu")?.remove();
    const menu = document.createElement("div");
    menu.className = "dlpro-var-menu";
    for (const name of names) {
      const item = document.createElement("button");
      item.type = "button";
      item.textContent = name;
      item.addEventListener("click", () => { menu.remove(); pick(name); });
      menu.append(item);
    }
    pencil.after(menu);
    const close = (event) => { if (!menu.contains(event.target)) { menu.remove(); document.removeEventListener("click", close, true); } };
    setTimeout(() => document.addEventListener("click", close, true), 0);
  }

  function addEditButtons() {
    for (const input of document.querySelectorAll("gtm-tag-editor input.wd-text-input, gtm-veditor input.wd-text-input, gtm-veditor textarea")) {
      const btn = input.parentElement?.querySelector(".gtm-text-input__variable-btn");
      const names = variableNames(input.value);
      const existing = input.parentElement?.querySelector(".dlpro-edit-var");
      if (!btn || !names.length) { existing?.remove(); continue; }
      if (existing) { existing.dataset.names = JSON.stringify(names); continue; }
      const pencil = document.createElement("button");
      pencil.type = "button";
      pencil.className = "dlpro-edit-var";
      pencil.dataset.names = JSON.stringify(names);
      pencil.title = "Edit variable";
      pencil.setAttribute("aria-label", "Edit variable");
      pencil.innerHTML = PENCIL;
      pencil.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        const all = JSON.parse(pencil.dataset.names);
        if (all.length === 1) openVariable(btn, all[0]);
        else chooseVariable(pencil, all, (name) => openVariable(btn, name));
      });
      btn.after(pencil);
    }
  }

  function scan() {
    if (!on) return;
    addCopyButton();
    addRowCopy();
    foldBuiltIns();
    addEditButtons();
    document.querySelectorAll(".card--table").forEach(augment);
  }

  function setEnabled(enabled) {
    on = enabled;
    document.getElementById(STYLE_ID)?.remove();
    if (!enabled) {
      document.querySelectorAll(".dlpro-type-filter, .dlpro-copy-id, .dlpro-edit-var, .dlpro-var-menu, .dlpro-row-copy").forEach((el) => el.remove());
      document.querySelectorAll("[data-dlpro-hidden]").forEach((el) => el.removeAttribute("data-dlpro-hidden"));
      document.querySelectorAll(".dlpro-showhide").forEach((el) => el.remove());
      document.querySelectorAll(".card--table[data-dlpro-bound]").forEach((card) => { card.removeAttribute("data-dlpro-collapsed"); delete card.dataset.dlproBound; });
      return;
    }
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = CSS;
    document.head.append(style);
    scan();
  }

  let timer;
  // shortcut: filters the rows GTM has rendered (the current page of a paginated list), not hidden pages
  new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(scan, 200); }).observe(document.body, {childList: true, subtree: true});

  const apply = ({settings, extension_enabled: master}) => {
    document.documentElement.classList.toggle("dlpro-hide-quality", master !== false && settings?.hideQualityWarning === true);
    filtersReady.then(() => setEnabled(master !== false && settings?.workspaceFilter !== false));
  };
  chrome.storage.local.get(["settings", "extension_enabled"]).then(apply);
  chrome.storage.onChanged.addListener(() => chrome.storage.local.get(["settings", "extension_enabled"]).then(apply));
})();
