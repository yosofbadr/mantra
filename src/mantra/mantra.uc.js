// ==UserScript==
// @name           Mantra
// @include        chrome://browser/content/browser.xhtml
// ==/UserScript==

// Starts Mantra in each browser window: runs window.js, and shows a notice
// if that fails, for example after a Zen update. No network code.

(() => {
  if (window.mantra) return;
  // The folder this script was loaded from, so Mantra works wherever its
  // files are inside the mods folder.
  const BASE = Components.stack.filename.replace(/[^/]*$/, "");
  let failed = null;
  try {
    Services.scriptloader.loadSubScriptWithOptions(`${BASE}window.js`, { target: window, ignoreCache: true });
  } catch (error) {
    failed = error;
  }
  try {
    const { startFailed } = ChromeUtils.importESModule(`${BASE}health.sys.mjs`);
    const { showNotices } = ChromeUtils.importESModule(`${BASE}notice.sys.mjs`);
    if (failed) startFailed(failed);
    showNotices(window);
  } catch (error) {
    console.error("[mantra] can't show notices", error);
    if (failed) console.error("[mantra] can't start", failed);
  }
})();
