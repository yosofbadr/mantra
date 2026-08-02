// Mantra background module. Sine imports this once per browser session.
// It registers the window actor and loads the config file. No network code.

import { ready } from "chrome://sine/content/mantra/config.sys.mjs";

const ACTOR = "Mantra";
const BASE = "chrome://sine/content/mantra/actors/";
const SIDE_PREF = "zen.tabs.vertical.right-side";

// Pages run in other processes and can't rely on reading browser prefs, so
// share the one fact they need: which side the sidebar is on.
function shareSidebarSide() {
  Services.ppmm.sharedData.set("mantra:sidebarRight", Services.prefs.getBoolPref(SIDE_PREF, false));
  Services.ppmm.sharedData.flush();
}

try {
  ChromeUtils.registerWindowActor(ACTOR, {
    parent: { esModuleURI: `${BASE}MantraParent.sys.mjs` },
    child: {
      esModuleURI: `${BASE}MantraChild.sys.mjs`,
      events: {
        // Capture listeners on the frame's chrome event handler. They run
        // before any listener on the page, including extension content scripts.
        keydown: { capture: true },
        // The release of a key we took. Some sites (YouTube) act on keyup.
        keyup: { capture: true },
        // Sent by another extension. Untrusted by design, so the child
        // checks it against an allowlist and a recent trusted keydown.
        MantraCommand: { capture: true, wantUntrusted: true },
      },
    },
    allFrames: true,
    messageManagerGroups: ["browsers"],
    // Firefox only loads actors in web and file processes when they opt in.
    // This is safe here because the parent accepts only fixed command names,
    // single key names and commands bound to normal-mode keys, and only from
    // the selected tab in the focused window. See MantraParent.sys.mjs.
    safeForUntrustedWebProcess: true,
  });
  shareSidebarSide();
  Services.prefs.addObserver(SIDE_PREF, shareSidebarSide);
} catch (error) {
  // Already registered, for example after Sine reloads the module.
  if (error?.name !== "NotSupportedError") console.error("[mantra] registerWindowActor failed", error);
}

ready();
