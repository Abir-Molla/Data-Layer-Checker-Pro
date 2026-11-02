# DataLayer Checker Pro: project handoff

Read this first when you come back to the project. Last updated: 2 Nov 2026, version 1.0.56.

## What it is

A Chrome (Manifest V3) extension for debugging Google Tag Manager and web analytics. About 210 KB zipped, no dependencies, nothing leaves the browser. Owner: Abir Molla (abirmolla.com). Written for a non-developer owner who tests in the real browser and answers in Banglish.

- Source: `~/Projects/datalayer-checker-pro` (private GitHub repo `Abir-Molla/Data-Layer-Checker-Pro`, branch `main`).
- Release zips are written to `~/Desktop/Data Layer Checker Pro - Production zip/datalayer-checker-pro-<version>.zip`.
- The plan is to publish on the **Chrome Web Store**. There is **no license file** on purpose (the owner removed it). The repo stays private.

## Features and where they live

| Area | Feature | Files |
|---|---|---|
| Popup / side panel | Source tiles (DataLayer, GTM, Network, Setup, Cookies, Storage) with counts, event list, detail Table/JSON view, GA4 parameter checklist, duplicate-purchase warning, copy buttons (copy icon copies the dataLayer path), theme toggle, settings | `popup.html`, `popup.js`, `popup.css`, `typography.css` (the later CSS wins), `theme-init.js` |
| Capture | dataLayer pushes (page and Shopify pixel sandbox), per-page grouping, 200 events per tab | `main-hook.js` (page world), `content.js`, `background.js` |
| Setup tab | Pixel IDs, Google Consent Mode, UTM and click IDs | `popup.js` (`loadSetup`) |
| Cookies / Storage | Grouped by platform, parsed JSON, delete | `popup.js` (`COOKIE_PLATFORMS`, `STORAGE_PLATFORMS`) |
| Network (off by default) | GA4 / Meta / Google Ads request parser. The `webRequest` listener is attached only while the setting is on | `background.js` (`parseNetworkHit`, `syncNetworkListener`) |
| GTM Preview Loader | Save a GTM snippet per site and inject it, including on CSP-locked pages (Shopify checkout). Removes that site's CSP header with a dynamic rule, reloads the tab. The popup lists every saved site (Edit / Remove) and "+ Add another site" clears the form for the next one | `background.js`, `popup.js` (`renderGtmSites`) |
| Shopify sandbox to GTM | Forwards the pixel sandbox's dataLayer pushes into the page's dataLayer (setting `shopifyGtmPreview`, default on) | `background.js` |
| Tag Assistant tools | Colour bar on tag cards (platform colour when fired cleanly, else status colour; `PLATFORM_COLOR` and `PLATFORM_RULES` in the file; KiteDesk tags also get the KiteDesk mark), issue label for `hit--warning`, header filter (search tags and variables, type checkboxes, "Only failed or with issues" switch) and a "Copy ID" button for the container IDs (GTM, GA4, Ads) | `gtm-preview.js` (runs on tagassistant.google.com) |
| GTM workspace tools | Type dropdown with glass list, Built-In Variables Show/Hide, variable pencil (opens GTM's own picker then the variable editor), container ID copy, optional hide of the container quality notice | `gtm-workspace.js` (runs on tagmanager.google.com) |
| Misc | Clear cache button (current site only), refresh button, GTM code draft kept while the popup is closed | `popup.js`, `background.js` |

Settings keys (in `chrome.storage.local.settings`): `shopifyGtmPreview`, `persistEvents`, `networkEnabled`, `tagHighlight`, `workspaceFilter`, `hideQualityWarning`, `highlightKeys`. Other keys: `dlpro_ws_filters`, `extension_enabled`, `dlpro_events_<tab>`, `dlpro_nav_<tab>`, `dlpro_gtm_snippets`, `dlpro_gtm_draft`, `dlpro_view`, `dlpro_theme`.

Background message types: `DLPRO_EVENT`, `DLPRO_GET_STATE`, `DLPRO_CLEAR`, `DLPRO_SETTINGS`, `DLPRO_SET_ENABLED`, `DLPRO_INJECT_GTM`, `DLPRO_REMOVE_GTM`, `DLPRO_GTM_DETECTED`, `DLPRO_START_CAPTURE`.

## Rules the owner set

- Keep it lightweight. Remove things that are not needed. Do not add dependencies.
- Dark palette: **Deep teal-navy, own shade**. Fonts: bundled Geist and Geist Mono (OFL, keep `fonts/OFL.txt` and `THIRD_PARTY_NOTICES.md`).
- Check every UI change at popup width (780px) and side panel widths (320, 360, 420) in dark, and light when colours changed.
- Do not read or reuse other extensions' code unless its licence allows it (see below). Build our own version of a feature from how it behaves.
- Preserve tracking behaviour (GTM, GA4, Meta, Ads). Say so before changing anything that touches it.

## Other extensions the owner showed (all studied for behaviour only)

- **Insighter Debugger**: its `LICENSE` forbids reverse engineering and AI analysis. **Its code was never opened.** Do not open it.
- **GTM Fixer** (MIT per its README): read for the mechanism of the variable pencil (open GTM's variable picker, press the row's info button) and for selectors (`.gtm-debug-variable-table-row`, `div[data-ng-if="::ctrl.isTagHealthEnabled"]`, `a[href$=<id>]`). No code copied; credited in `THIRD_PARTY_NOTICES.md`.
- **RHR "GTM DataLayer Helper Pro"**: licence unknown. Looked at the manifest and one small function (clear cache) only. Nothing copied.

## Everyday workflow

```sh
cd ~/Projects/datalayer-checker-pro
node test/network.test.js           # parser unit test (Node VM)
node test/e2e/run.mjs               # real Chrome for Testing: loads the extension, fake CSP checkout, popup flows
sh tools/preview.sh                 # popup with sample data, for screenshots (see tools/README.md)
```

Release a change:

1. Edit the code. Add or adjust an e2e check when behaviour changes (it already caught a real init-order bug).
2. Bump `version` in `manifest.json` and the badge in `README.md`.
3. Run both tests.
4. `git add -A && git commit` (end the message with the Co-Authored-By line), then
   `git archive --format=zip -o "$HOME/Desktop/Data Layer Checker Pro - Production zip/datalayer-checker-pro-<version>.zip" HEAD`
   (`.gitattributes` keeps tests, docs, tools, store and screenshots out of the zip).
5. `git push origin main`.
6. Tell the owner to reload the extension in `chrome://extensions` and look at it.

Live checks on Google pages use Claude in Chrome (needs the browser extension connected). Test container: account 6064120612, container 284263611 (GTM-WKDM3XS4), workspace 3. Only read structure; do not save changes in the owner's workspace.

## Chrome Web Store

Everything for the listing is in `store/` (`STORE-LISTING.md` has every text field, permission justifications and the privacy policy text; 5 screenshots at 1280x800, promo tile 440x280, icon 128). The owner still has to: pay the developer fee, host the privacy policy on a public URL (abirmolla.com), and enter developer name and support email.

Review risks: `<all_urls>` host access, removing a site's CSP header, injecting a user-pasted GTM container. If rejected, the fallback is to ship without the GTM Preview Loader and add it back later.

## Known limits

- GTM workspace type filter only sees rows GTM has drawn (paginated lists filter per page).
- Tag Assistant and GTM selectors depend on Google's current markup. If a feature stops working after a Google change, inspect the live DOM and update the selector.
- Platform names for cookies and storage come from key names. Unknown keys fall under "Other" or "Unknown platform".
- The new features added in 1.0.48 (quality-warning hide, variable search) were checked on a fixture page, not on the live GTM or Tag Assistant.
- Failed-tag colouring and the issue label are verified; "double-fired" tags are not detected.
- 1.0.53 Tag Assistant changes (platform colours, KiteDesk mark, fixed-position filter panel that survives re-renders) were checked on a mock of the Tag Assistant markup, not live. The owner checks live after reloading the extension.

## Ideas not done yet

- GTM Fixer extras: GA4 annotations, QA reminders.
- Product ID fix for Google Ads Remarketing (the dataLayer sends `item_id` as the Shopify product ID, Merchant Center expects a different format). This is a GTM change; confirm the feed ID format with the owner first.
- Optional: drop the bundled fonts (115 KB) for a lighter zip.
- `logo/` (old teal logo) is unused since 1.0.55 except as history; the popup and store art use `icons/icon128.png`. Social images in `store/social/` and `assets/banner.png` still show the old logo.

## History

56 releases from 1.0.4 (imported production zip) to 1.0.56. `git log --oneline` has one line for each.
