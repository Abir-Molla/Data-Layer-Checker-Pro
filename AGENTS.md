# Agents guide

Start with [docs/PROJECT.md](docs/PROJECT.md) for the extension, project rules,
testing and release workflow. Keep the extension lightweight and dependency-free.
Preserve tracking behaviour; flag changes that touch GTM, GA4, Meta or Ads.
Do not reuse other extensions' code unless its license permits it.

## File layout

- `manifest.json`: extension configuration.
- `background.js`, `content.js`, `main-hook.js`: capture and background logic.
- `popup.html`, `popup.js`, `popup.css`, `typography.css`, `theme-init.js`: popup and side panel.
- `gtm-preview.js`, `gtm-workspace.js`: Tag Assistant and GTM workspace tools.
- `test/`: network parser and Chrome end-to-end tests.
- `docs/`, `tools/`, `store/`: project guidance, preview tools and store materials.
- `fonts/`, `THIRD_PARTY_NOTICES.md`: bundled fonts and third-party notices; retain their licenses.

## Tests

Run both existing tests:

```sh
node test/network.test.js && node test/e2e/run.mjs
```

For UI changes, check popup width (780px) and side panel widths (320, 360 and
420px) in dark mode, and in light mode when colors change.

## Privacy

The extension has no server, account, analytics or tracking; captured data and
settings stay in the browser. Preserve this local-only design. The GTM Preview
Loader is an explicit user-controlled exception for loading a user-supplied
container from Google on a selected site.
