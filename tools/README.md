# tools

Helpers for taking screenshots and checking the UI without installing the extension.

- `preview.sh` builds `_preview.html` (the popup + `stub.js` sample data). It is git-ignored.
- `stub.js` fakes `chrome.*` and holds the sample events, cookies and storage keys. The sample store is `example-store.com`.
- `frames.html` shows three side-panel widths (320, 420, 360) next to each other. It needs `_preview.html`.
- `shot.mjs` takes screenshots over the Chrome DevTools protocol. Usage:
  `node tools/shot.mjs '[["file:///abs/path/page.html", 1280, 800, "/abs/out.png"]]'`
  It expects Chrome for Testing at `~/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/` (edit the path at the top if yours differs).

Store art: `tools/store-art/art.html?s=s1` … `s6`, `small`, `marquee` (popup images in `img/` come from `_preview.html`; `&settings=1&gtm=1` gives the GTM Preview Loader with a saved site loaded).

Quick popup screenshot:

```sh
sh tools/preview.sh
"$CHROME" --headless=new --no-sandbox --allow-file-access-from-files --hide-scrollbars \
  --virtual-time-budget=12000 --window-size=800,620 --screenshot=out.png \
  "file://$PWD/_preview.html?theme=dark&pick=kd_page_view"
```

Use a generous `--virtual-time-budget`: a shorter one can capture the page mid-transition.
