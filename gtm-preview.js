// Tag Assistant (GTM Preview): colour tag cards by status and type, and flag hits Google marks as having issues
(() => {
  const STYLE_ID = "dlpro-tag-style";
  const STATUS_COLOR = {fired: "#22c55e", failed: "#ef4444", warning: "#f59e0b", notfired: "#9ca3af"};
  const TYPE_COLOR = {ads: "#d946ef", ga: "#3b82f6", meta: "#6366f1", tiktok: "#06b6d4", html: "#84cc16", other: "#94a3b8"};
  // Tag cards only: the hit boxes inside a tag's details reuse the same card classes
  const CARD = ".tags-tab__tag.gtm-debug-card:not(.gtag-hit-info)";
  const warned = new Set(); // tag names whose details showed a hit with issues
  let lastOpened = "";

  const typeOf = (text) => /ads|conversion/i.test(text) ? "ads"
    : /analytics|ga4|google tag/i.test(text) ? "ga"
    : /facebook|meta/i.test(text) ? "meta"
    : /tiktok/i.test(text) ? "tiktok"
    : /html/i.test(text) ? "html" : "other";

  const nameOf = (card) => (card.querySelector(".wd-fired-tag-name")?.textContent || "").replace(/\s*(fired|succeeded|failed|exception).*$/i, "").trim();

  function statusOf(card) {
    const word = [...card.querySelectorAll("*")].filter((el) => !el.children.length).map((el) => el.textContent.trim().toLowerCase()).find((t) => /^(fired|succeeded|failed|exception)$/.test(t));
    if (word === "failed" || word === "exception") return "failed";
    if (card.closest(".tags-tab__blocked-tags")) return "notfired";
    return warned.has(nameOf(card)) ? "warning" : "fired";
  }

  function paint() {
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
      card.dataset.dlproStatus = statusOf(card);
      card.dataset.dlproType = typeOf(card.querySelector(".wd-nominated-tag-type")?.textContent || "");
    }
  }

  function setEnabled(on) {
    document.getElementById(STYLE_ID)?.remove();
    document.querySelectorAll(".dlpro-issue-chip").forEach((el) => el.remove());
    document.querySelectorAll(`${CARD}[data-dlpro-status]`).forEach((card) => { delete card.dataset.dlproStatus; delete card.dataset.dlproType; });
    if (!on) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = [
      `${CARD}[data-dlpro-status]{position:relative}`,
      // Pseudo-elements, so other extensions that restyle the card's box-shadow do not hide the colours
      `${CARD}[data-dlpro-status]::before{content:"";position:absolute;left:0;top:0;bottom:0;width:5px;border-radius:4px 0 0 4px;background:var(--s)}`,
      ...Object.entries(STATUS_COLOR).map(([k, c]) => `${CARD}[data-dlpro-status="${k}"]{--s:${c}}`),
      `${CARD}[data-dlpro-type]::after{content:"";position:absolute;top:10px;right:10px;width:9px;height:9px;border-radius:50%;background:var(--t)}`,
      ...Object.entries(TYPE_COLOR).map(([k, c]) => `${CARD}[data-dlpro-type="${k}"]{--t:${c}}`),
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

  const apply = ({settings, extension_enabled: master}) => setEnabled(master !== false && settings?.tagHighlight !== false);
  chrome.storage.local.get(["settings", "extension_enabled"]).then(apply);
  chrome.storage.onChanged.addListener(() => chrome.storage.local.get(["settings", "extension_enabled"]).then(apply));
})();
