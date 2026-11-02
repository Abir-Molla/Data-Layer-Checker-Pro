# DataLayer Checker Pro: Chrome Web Store pack

Files in this folder:
- `icon-128.png`: store icon (128 x 128).
- `screenshots/`: upload files 1 to 5, 1280 x 800 (sample data, not a real store). The store takes 5 at most; `6-light-dark-spare.jpg` is a spare to swap in.
- `promo-tile-440x280.png`: small promo tile.
- This file: every text field the store asks for.

## Basics

- **Name:** DataLayer Checker Pro
- **Category:** Developer Tools
- **Language:** English
- **Summary (max 132 characters):**
  Debug GTM faster: dataLayer, cookies, storage, consent and Tag Assistant tools in one light extension.
- **manifest.json description (same text, 102 characters).**

## Description

The store shows plain text only (no markdown), so paste this block as it is.

```
DEBUG GTM WITHOUT OPENING THE CONSOLE

Open the console, type dataLayer, scroll through nested objects, and still wonder whether the purchase fired once or twice. DataLayer Checker Pro puts every push on the page in a table you can actually read.

WHAT YOU GET

• DataLayer events as a table or JSON, grouped by page. GA4 ecommerce events come with a checklist of required and recommended parameters, and a purchase that fires twice gets flagged.
• GTM events (the gtm.* ones) in their own list, so they stop cluttering the rest.
• Shopify Customer Events from the pixel sandbox, forwarded into the page's dataLayer so GTM Preview can see them.
• Setup: the pixel IDs on the page (GTM, GA4, Google Ads, Meta, TikTok and more), Google Consent Mode state, and the UTM and click IDs in the URL.
• Cookies grouped by platform, with value, purpose, expiry and a delete button.
• localStorage and sessionStorage, grouped by the tool that wrote each key.
• Network requests, off by default: the GA4, Meta and Google Ads hits the page really sends.

HIGHLIGHT WHAT MATTERS

Type the parameter names you care about (items, ecommerce, user_data and so on) and they stand out wherever they appear.

IN TAG ASSISTANT AND THE GTM WORKSPACE

• Tag Assistant: every tag card gets a colour bar by platform (GA4 orange, Google Ads green, Meta blue, Google tag and Conversion Linker bright blue, TikTok pink, plus Pinterest, LinkedIn, Snapchat, Microsoft and Klaviyo). Failed tags are red. You can search tags and variables, filter by tag type, and see a label on hits Google flags with issues.
• GTM workspace: a type dropdown on Tags, Triggers and Variables, Built-In Variables tucked away until you need them, a pencil to edit a variable straight from a tag, and a button that copies the container ID.

PREVIEW A CONTAINER ON ANY SITE

Paste a GTM container, pick the site, inject. It works on pages that block scripts, like Shopify checkout. To do that, it removes that site's Content-Security-Policy header in your browser until you press Remove. Only use it on sites you own or are allowed to test.

PRIVATE AND LIGHT

No account, no server, no analytics. Everything stays in your browser. It is a small extension with no dependencies, works as a popup or a side panel, and has light and dark themes.

Made by Abir Molla (abirmolla.com). Not affiliated with Google, Meta or Shopify.
```

## Single purpose (store field)

Inspect and debug web analytics on the current page: the dataLayer, Google Tag Manager events, cookies, storage and consent state.

## Permission justifications (store fields)

| Permission | Justification |
|---|---|
| Host access (`<all_urls>`) | Reads the dataLayer and page data on whichever site the user chooses to debug. A debugging tool cannot know the site in advance. |
| `scripting` | Reads localStorage, sessionStorage and the page's consent state, and loads the GTM container the user pasted. |
| `storage` | Saves the user's settings and the events captured in the current session, locally. |
| `activeTab` | Identifies the tab the user is inspecting. |
| `webNavigation` | Detects page loads so captured events can be grouped per page. |
| `cookies` | Powers the Cookies list and its delete button. |
| `browsingData` | The "Clear cache" button. It clears cached files for the current site only. |
| `clipboardWrite` | Copy buttons for parameter names, JSON and the container ID. |
| `sidePanel` | Lets the user keep the tool open beside the page. |
| `webRequest` | Optional network capture. The listener is attached only while the user turns the setting on (off by default). |
| `declarativeNetRequestWithHostAccess` | On sites where the user saved a GTM container, removes that site's Content-Security-Policy header so the container can load. The rule is removed when the user presses Remove. |

## Remote code (store question)

The extension contains no remotely hosted code. The GTM Preview Loader inserts a script tag for the Google Tag Manager container ID that the user pastes. That script runs in the web page, not in the extension.

## Data usage (store form)

- The extension reads website content, cookies and storage on the page the user inspects, only to display them to the user.
- Nothing is sent to the developer or to any third party. Nothing is sold, used for advertising or used for creditworthiness.
- Tick: "I do not sell or transfer user data to third parties" and "I do not use or transfer user data for purposes unrelated to the item's single purpose".

## Privacy policy (host this text at a public URL, for example abirmolla.com/datalayer-checker-pro/privacy)

**DataLayer Checker Pro: Privacy Policy**
Last updated: 30 October 2026

DataLayer Checker Pro ("the extension") is a developer tool made by Abir Molla.

**What the extension reads.** When you open it on a page, it reads that page's dataLayer, Google Tag Manager events, cookies, localStorage, sessionStorage and Google Consent Mode state. If you switch on network capture, it also reads the GA4, Meta and Google Ads requests the page sends.

**Where the data goes.** Nowhere. Everything the extension reads is shown to you and kept in your browser's extension storage on your own computer. The extension has no server, no account, no analytics and no tracking. It does not send data to the developer or to anyone else.

**What it stores.** Your settings, the events captured in your current session (up to 200 per tab) and, if you use the GTM Preview Loader, the container code you saved for a website. You can clear events with the bin button and remove a saved container with the Remove button. Uninstalling the extension deletes everything it stored.

**GTM Preview Loader.** When you save a Google Tag Manager container for a website, the extension loads that container from Google's servers on that website, and removes that website's Content-Security-Policy header in your browser so the container can load. The header returns when you press Remove.

**Cookies and cache.** The cookie list and delete button, and the clear cache button (current site only), act only when you press them.

**Children.** The extension is not directed at children.

**Changes.** If this policy changes, the date above changes.

**Contact.** https://abirmolla.com

## Things the reviewers may ask about

1. **Why all sites?** Because the user decides which site to debug. Say so in the justification, as above.
2. **CSP removal and GTM injection.** These are the two features most likely to be questioned. They are disclosed in the description's GTM Preview Loader line and in the privacy policy. If the first review rejects them, the safe fallback is to ship without the GTM Preview Loader and add it back later.
3. **Screenshots** use sample data on the real interface. That is fine.
4. **Review time** is usually longer for broad host access. Plan for a few days to a few weeks.
