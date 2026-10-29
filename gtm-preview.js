// Tag Assistant (GTM Preview): colour each tag card by its status and by its tag type
(() => {
  const STYLE_ID = "dlpro-tag-style";
  const STATUS_COLOR = {fired: "#22c55e", failed: "#ef4444", notfired: "#9ca3af"};
  const TYPE_COLOR = {ads: "#f59e0b", ga: "#3b82f6", meta: "#6366f1", tiktok: "#ec4899", html: "#14b8a6", other: "#94a3b8"};
  const CARD = ".tags-tab__tag.gtm-debug-card";

  const typeOf = (text) => /ads|conversion/i.test(text) ? "ads"
    : /analytics|ga4|google tag/i.test(text) ? "ga"
    : /facebook|meta/i.test(text) ? "meta"
    : /tiktok/i.test(text) ? "tiktok"
    : /html/i.test(text) ? "html" : "other";

  function statusOf(card) {
    const word = [...card.querySelectorAll("*")].filter((el) => !el.children.length).map((el) => el.textContent.trim().toLowerCase()).find((t) => /^(fired|succeeded|failed|exception)$/.test(t));
    if (word === "failed" || word === "exception") return "failed";
    return card.closest(".tags-tab__blocked-tags") ? "notfired" : "fired";
  }

  function paint() {
    for (const card of document.querySelectorAll(CARD)) {
      card.dataset.dlproStatus = statusOf(card);
      card.dataset.dlproType = typeOf(card.querySelector(".wd-nominated-tag-type")?.textContent || "");
    }
  }

  function setEnabled(on) {
    document.getElementById(STYLE_ID)?.remove();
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
      ...Object.entries(TYPE_COLOR).map(([k, c]) => `${CARD}[data-dlpro-type="${k}"]{--t:${c}}`)
    ].join("\n");
    document.head.append(style);
    paint();
  }

  let timer;
  new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(() => document.getElementById(STYLE_ID) && paint(), 150); }).observe(document.body, {childList: true, subtree: true});

  const apply = ({settings, extension_enabled: master}) => setEnabled(master !== false && settings?.tagHighlight !== false);
  chrome.storage.local.get(["settings", "extension_enabled"]).then(apply);
  chrome.storage.onChanged.addListener(() => chrome.storage.local.get(["settings", "extension_enabled"]).then(apply));
})();
