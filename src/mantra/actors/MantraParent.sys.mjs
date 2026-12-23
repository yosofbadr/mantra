// Mantra parent actor. This is the trust boundary. Content processes can
// only ask for the things below, and only for the tab the user is looking at
// in the focused window:
//   Mantra:Run    one of two fixed command names
//   Mantra:Chord  start a chord ("leader", "space", or "space-hold",
//                    which shows the menu right away)
//   Mantra:Key    the next key of a chord the browser window has accepted
//   Mantra:Normal a command bound to a normal-mode key of the vim layer,
//                    with an optional one-letter argument and a count. The
//                    browser window checks it against the current key map.
//   Mantra:Pending the normal-mode keys typed so far, for the key menu
//   Mantra:Notice  a fixed message name (and a number) the window shows as
//                    a toast, such as "speed" after a video speed change
// The parent answers Mantra:ChordEnd so the page gets its keys back.
// The browser window can also hand a running chord to this page with
// continueChord(), when a command switched to this tab while Space is held.

import { logError } from "../health.sys.mjs";

const ALLOWED = new Set(["focus-sidebar", "palette"]);
const SOURCES = new Set(["leader", "space", "space-hold"]);
const MAX_KEY_LENGTH = 20; // Longest named key we care about is "ArrowRight".
const MAX_TYPED_LENGTH = 24;

export class MantraParent extends JSWindowActorParent {
  receiveMessage({ name, data }) {
    const win = this.#window();
    if (name === "Mantra:Run") {
      const command = data?.command;
      if (!win || typeof command !== "string" || !ALLOWED.has(command)) return;
      this.#call(() => win.mantra.run(command));
    } else if (name === "Mantra:Chord") {
      if (!win || !SOURCES.has(data?.source)) return this.#endChord();
      this.#call(() => win.mantra.startChord(data.source, () => this.#endChord()));
    } else if (name === "Mantra:Key") {
      const key = data?.key;
      if (!win || typeof key !== "string" || !key || key.length > MAX_KEY_LENGTH) return this.#endChord();
      const us = typeof data.us === "string" && data.us.length === 1 ? data.us : null;
      if (!win.mantra.chordKey({ key, us, ctrl: !!data.ctrl, alt: !!data.alt, meta: !!data.meta })) this.#endChord();
    } else if (name === "Mantra:Normal") {
      const { command, arg = null, count = 1 } = data ?? {};
      if (!win || typeof command !== "string" || command.length > 60) return;
      if (arg !== null && (typeof arg !== "string" || [...arg].length !== 1)) return;
      const n = Number.isInteger(count) && count >= 1 && count <= 999 ? count : 1;
      this.#call(() => win.mantra.runVimKey(command, arg, n));
    } else if (name === "Mantra:Pending") {
      const typed = data?.typed;
      if (!win || typeof typed !== "string" || typed.length > MAX_TYPED_LENGTH) return;
      this.#call(() => win.mantra.vimPending(typed));
    } else if (name === "Mantra:Notice") {
      const { kind, value = 0 } = data ?? {};
      if (!win || typeof kind !== "string" || kind.length > 20 || !Number.isFinite(value)) return;
      this.#call(() => win.mantra.notice(kind, value));
    }
  }

  // Called by the browser window. Tells the page to forward its keys to the
  // running chord. Returns the function that ends it for this page.
  continueChord() {
    this.sendAsyncMessage("Mantra:ChordContinue");
    return () => this.#endChord();
  }

  // The browser window for this frame, if it is the selected tab of the
  // focused window and Mantra is loaded there.
  #window() {
    // topChromeWindow, not embedderElement.ownerGlobal: the latter is null
    // here for pages in content processes.
    const top = this.browsingContext?.top;
    const win = top?.topChromeWindow ?? top?.embedderElement?.ownerDocument?.defaultView ?? null;
    if (!win || win.closed || !win.gBrowser || !win.mantra) return null;
    if (!top || top !== win.gBrowser.selectedBrowser?.browsingContext) return null;
    if (Services.focus.activeWindow !== win) return null;
    return win;
  }

  #endChord() {
    try {
      this.sendAsyncMessage("Mantra:ChordEnd");
    } catch {
      // The page is gone.
    }
  }

  #call(fn) {
    try {
      fn();
    } catch (error) {
      logError("a key from a page failed", error);
      this.#endChord();
    }
  }
}
