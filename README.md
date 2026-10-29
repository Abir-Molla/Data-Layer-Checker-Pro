<div align="center">

<img src="logo/logo-icon-256.png" width="104" alt="DataLayer Checker Pro logo">

# DataLayer Checker Pro

**Debug GTM with one light extension.**
DataLayer, GTM, cookies, storage and Tag Assistant tools, in a single Chrome extension.

![Version](https://img.shields.io/badge/version-1.0.46-34d3c4?style=flat-square)
![Manifest](https://img.shields.io/badge/Chrome-Manifest%20V3-2a6f7a?style=flat-square)
![Size](https://img.shields.io/badge/size-~240%20KB-0b2630?style=flat-square)
![Dependencies](https://img.shields.io/badge/dependencies-none-0b2630?style=flat-square)
![License](https://img.shields.io/badge/license-free%20to%20use%2C%20no%20modification-c0392b?style=flat-square)

<img src="assets/banner.png" alt="DataLayer Checker Pro: one extension instead of several" width="760">

</div>

---

## What it does

| | |
|---|---|
| **DataLayer** | Every `dataLayer.push` as a clean table or JSON, grouped by page. Shopify Customer Events sandbox pushes show up here too. |
| **GA4 checklist** | For ecommerce events (`view_item`, `add_to_cart`, `purchase`, ...) it shows each required and recommended parameter as present or missing, and warns about duplicate purchases. |
| **GTM** | The `gtm.*` events (clicks, history changes, form submits) in their own list. |
| **Setup** | Pixel IDs found on the page (GTM, GA4, Google Ads, Meta, TikTok and more), Google Consent Mode state and UTM or click IDs from the URL. |
| **Cookies** | Every cookie, grouped by platform (Google Analytics, Google Ads, Meta, Shopify and others), with value, purpose, expiry and a delete button. |
| **Storage** | `localStorage` and `sessionStorage`, grouped by the tool that wrote them. Parsed JSON, copy and delete. |
| **Network** *(off by default)* | The GA4, Meta and Google Ads requests a page really sends. The listener is only attached while you switch it on. |
| **GTM Preview Loader** | Load your own GTM container on a site you are testing, including pages that block scripts, such as Shopify checkout. |
| **Tag Assistant tools** | Status bar on every tag card, a header filter (search and tag types), and a label on hits Google flags with issues. |
| **GTM workspace tools** | Type dropdown on Tags, Triggers and Variables, Built-In Variables folded away, a pencil on variable fields to edit that variable in place, and a copy button for the container ID. |
| **Side panel** | Keep it open next to the page while you click through a funnel. |

Dark and light themes. Works from the popup or the side panel.

## Screenshots

*Sample data, not a real store.*

<table>
<tr>
<td><img src="assets/screenshots/datalayer-dark.png" alt="DataLayer events as a table"></td>
<td><img src="assets/screenshots/cookies-dark.png" alt="Cookies grouped by platform"></td>
</tr>
<tr>
<td><img src="assets/screenshots/storage-dark.png" alt="Storage grouped by tool"></td>
<td><img src="assets/screenshots/settings-dark.png" alt="Settings"></td>
</tr>
<tr>
<td colspan="2" align="center"><img src="assets/screenshots/datalayer-light.png" alt="Light theme" width="50%"></td>
</tr>
</table>

## Install

The extension is not in the Chrome Web Store yet. Install it from this repository:

1. Click **Code → Download ZIP** and unzip it.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the unzipped folder (the one that contains `manifest.json`).
4. Pin the extension, open a page, and click the icon.

When you update, download the new ZIP and press the reload button on the extension card.

## Privacy

- **Nothing leaves your browser.** There is no server, no account, no analytics and no tracking in this extension. The source has no `fetch` calls of its own.
- Captured events, cookies and storage values stay on your computer, in the extension's local storage.
- The GTM Preview Loader loads the container **you** paste, from Google's servers, into the site **you** choose. It is off until you save a container.

## Permissions, and why

| Permission | Used for |
|---|---|
| `<all_urls>` host access | Reading the dataLayer and page data on the site you debug. |
| `scripting` | Reading `localStorage`, `sessionStorage` and the page's consent state. Injecting your GTM container. |
| `storage` | Saving settings and captured events locally. |
| `activeTab`, `webNavigation` | Knowing which tab and page you are on, and when a page loads. |
| `cookies` | The Cookies list and delete button. |
| `browsingData` | The "Clear cache" button. It clears cached files for the current site only, not cookies or logins. |
| `clipboardWrite` | Copy buttons. |
| `sidePanel` | The side panel. |
| `webRequest` | Network capture. Attached only while the setting is on. |
| `declarativeNetRequestWithHostAccess` | Removing the security header (CSP) that would block your GTM container, on sites where you saved one. |

> **Heads up:** while a GTM container is saved for a site, this extension removes that site's `Content-Security-Policy` header in **your** browser, so the container can load. Press **Remove** in settings when you finish testing and the header is back.

Use it only on websites you own or are allowed to test.

## Known limits

- The type filter in the GTM workspace works on the rows GTM has drawn, so a long paginated list is filtered one page at a time.
- Tag colours and the issue label use Tag Assistant's current page structure. If Google changes it, they may need an update.
- Platform names for cookies and storage keys come from their names. A key the extension does not know is shown under **Other** or **Unknown platform**.

## License

**Free to use, not open source.**

You may install and use DataLayer Checker Pro for any lawful purpose, personal or commercial, at no cost, and you may read the code.

You may **not** modify it, fork it into a changed copy, redistribute or re-upload it, or use it as a base for another product. You may **not** use AI tools (ChatGPT, Claude, Copilot, Gemini, Cursor or any other) to modify, rewrite, re-implement or create a derivative of it, and you may not use it as AI training data.

Read the full terms in [LICENSE](LICENSE). To ask for permission, contact the author at [abirmolla.com](https://abirmolla.com).

Fonts: Geist and Geist Mono by Vercel, under the SIL Open Font License. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Feedback

Found a bug or a wrong cookie label? Open an [issue](../../issues) with the page type, what you saw and what you expected. Pull requests are not accepted, because of the license above.

---

<div align="center">

Built by **[Abir Molla](https://abirmolla.com)**

</div>
