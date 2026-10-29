// GTM workspace: a type dropdown on the Tags, Triggers and Variables tables, and a copy button for the container ID
(() => {
  const STYLE_ID = "dlpro-workspace-style";
  const CSS = `[data-dlpro-hidden]{display:none!important}
.dlpro-type-filter{box-sizing:border-box;height:40px;margin-right:10px;padding:0 34px 0 14px;border:1px solid rgba(255,255,255,.75);border-radius:10px;font:14px Roboto,Arial,sans-serif;color:#3c4043;background-color:rgba(255,255,255,.55);-webkit-backdrop-filter:blur(14px) saturate(170%);backdrop-filter:blur(14px) saturate(170%);box-shadow:0 1px 3px rgba(60,64,67,.22),inset 0 1px 0 rgba(255,255,255,.9);appearance:none;-webkit-appearance:none;background-image:url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'12\' height=\'8\' viewBox=\'0 0 12 8\'%3E%3Cpath d=\'M1 1.5 6 6.5 11 1.5\' fill=\'none\' stroke=\'%235f6368\' stroke-width=\'1.8\' stroke-linecap=\'round\' stroke-linejoin=\'round\'/%3E%3C/svg%3E");background-repeat:no-repeat;background-position:right 14px center;cursor:pointer;field-sizing:content;min-width:130px;max-width:min(340px,42vw);text-overflow:ellipsis;outline:none;flex:0 1 auto}
.dlpro-type-filter:focus,.dlpro-type-filter:focus-visible{outline:none}
.dlpro-type-filter.active{border-color:rgba(26,115,232,.7);color:#1a73e8}
@media (max-width:760px){.dlpro-type-filter{height:36px;min-width:96px;max-width:46vw;padding-left:10px;font-size:13px}}
.card--table[data-dlpro-collapsed] .card-title-bar ~ *{display:none!important}
.card--table[data-dlpro-collapsed] .card-actions{visibility:hidden}
.dlpro-showhide{margin-left:14px;color:#1a73e8;cursor:pointer;font-size:inherit;text-decoration:none}
.dlpro-showhide:hover{text-decoration:underline}
.dlpro-edit-var{display:inline-grid;place-items:center;align-self:stretch;width:40px;margin-left:-1px;padding:0;border:1px solid #dadce0;border-radius:0 4px 4px 0;background:#f8f9fa;color:#5f6368;cursor:pointer}
.dlpro-edit-var:hover{background:#e8eaed;color:#1a73e8}
.dlpro-edit-var svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.dlpro-copy-id{display:inline-grid;place-items:center;width:26px;height:26px;margin:0 2px 0 -4px;padding:0;border:0;border-radius:50%;color:#5f6368;background:transparent;cursor:pointer;vertical-align:middle;outline:none}
.dlpro-copy-id:hover{background:rgba(60,64,67,.1)}
.dlpro-copy-id:focus-visible{background:rgba(60,64,67,.14)}
.dlpro-copy-id svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}`;
  const COPY_SVG = '<svg viewBox="0 0 24 24"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></svg>';
  const CHECK_SVG = '<svg viewBox="0 0 24 24"><path d="m5 12 5 5 9-10"/></svg>';
  const selected = new Map(); // card title -> chosen type, survives GTM re-rendering the table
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
      select.addEventListener("change", () => { selected.set(title, select.value); applyFilter(card); });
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

  // Variable quick edit: a pencil beside any field that holds a {{Variable}}. It opens that variable in a new tab,
  // so the tag you are editing is left untouched.
  const PENCIL = '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16Z"/><path d="m13.5 6.5 4 4"/></svg>';
  const PENDING_KEY = "dlpro_open_variable";
  const variableName = (value) => /\{\{([^{}]+)\}\}/.exec(value || "")?.[1].trim() || "";

  function addEditButtons() {
    for (const input of document.querySelectorAll("gtm-tag-editor input.wd-text-input, gtm-veditor input.wd-text-input, gtm-veditor textarea")) {
      const btn = input.parentElement?.querySelector(".gtm-text-input__variable-btn");
      const name = variableName(input.value);
      const existing = input.parentElement?.querySelector(".dlpro-edit-var");
      if (!btn || !name) { existing?.remove(); continue; }
      if (existing) { existing.dataset.name = name; continue; }
      const pencil = document.createElement("button");
      pencil.type = "button";
      pencil.className = "dlpro-edit-var";
      pencil.dataset.name = name;
      pencil.title = "Open this variable in a new tab";
      pencil.setAttribute("aria-label", "Open this variable in a new tab");
      pencil.innerHTML = PENCIL;
      pencil.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        const url = location.href.replace(/(#\/container\/accounts\/\d+\/containers\/\d+\/workspaces\/\d+).*/, "$1/variables");
        chrome.storage.local.set({[PENDING_KEY]: {name: pencil.dataset.name, at: Date.now()}}).then(() => window.open(url, "_blank"));
      });
      btn.after(pencil);
    }
  }

  // In the tab opened above: open the requested variable once its row is on screen
  async function openPendingVariable() {
    if (!/\/variables$/.test(location.hash)) return;
    const {[PENDING_KEY]: pending} = await chrome.storage.local.get(PENDING_KEY);
    if (!pending) return;
    if (Date.now() - pending.at > 30000) { chrome.storage.local.remove(PENDING_KEY); return; }
    const link = [...document.querySelectorAll("table.gtm-multiselect-table tbody tr a")].find((a) => a.textContent.trim() === pending.name);
    if (!link) return;
    chrome.storage.local.remove(PENDING_KEY);
    link.click();
  }

  function scan() {
    if (!on) return;
    addCopyButton();
    foldBuiltIns();
    addEditButtons();
    openPendingVariable();
    document.querySelectorAll(".card--table").forEach(augment);
  }

  function setEnabled(enabled) {
    on = enabled;
    document.getElementById(STYLE_ID)?.remove();
    if (!enabled) {
      document.querySelectorAll(".dlpro-type-filter, .dlpro-copy-id, .dlpro-edit-var").forEach((el) => el.remove());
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

  const apply = ({settings, extension_enabled: master}) => setEnabled(master !== false && settings?.workspaceFilter !== false);
  chrome.storage.local.get(["settings", "extension_enabled"]).then(apply);
  chrome.storage.onChanged.addListener(() => chrome.storage.local.get(["settings", "extension_enabled"]).then(apply));
})();
