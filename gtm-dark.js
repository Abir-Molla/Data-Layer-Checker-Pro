// Runs at document_start so the page is dark from the first paint (no white flash).
// The setting is read from storage and follows the popup switch live, without a reload.
const KEYS = ["settings", "extension_enabled"];
const apply = ({settings, extension_enabled: master}) =>
  document.documentElement.classList.toggle("dlpro-dark", master !== false && settings?.workspaceDark === true);
chrome.storage.local.get(KEYS).then(apply);
chrome.storage.onChanged.addListener(() => chrome.storage.local.get(KEYS).then(apply));
