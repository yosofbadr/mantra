// NOT Sine. A minimal loader for the Mantra test profile.
// Sine's bootloader (config.js inside the Zen app) imports
// chrome://userscripts/content/sine.sys.mjs from every profile, so this file
// has that name. It loads Mantra the way Sine does, and nothing else.
// No network code, no marketplace, no updates.

const BROWSER_WINDOW = "chrome://browser/content/browser.xhtml";
const MODULE = "chrome://sine/content/mantra/mantra.sys.mjs";
const WINDOW_SCRIPT = "chrome://sine/content/mantra/mantra.uc.js";

function report(what, error) {
  console.error(`[test-loader] ${what} failed`, error);
  dump(`[test-loader] ${what} failed ${error}\n`);
}

try {
  ChromeUtils.importESModule(MODULE);
} catch (error) {
  report("module", error);
}

Services.obs.addObserver({
  observe(subject) {
    subject?.addEventListener("load", event => {
      const win = event.target.defaultView;
      if (win?.location.href !== BROWSER_WINDOW) return;
      try {
        Services.scriptloader.loadSubScriptWithOptions(WINDOW_SCRIPT, { target: win, ignoreCache: true });
      } catch (error) {
        report("window script", error);
      }
    }, { once: true });
  },
}, "chrome-document-global-created");
