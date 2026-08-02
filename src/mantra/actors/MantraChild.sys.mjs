// Mantra child actor. Runs in the content process for every frame.
//
// It starts chords from keys pressed in a page:
//   - The chord leader (default Cmd+.) always, even while typing.
// It also opens the palette on its shortcut (default Cmd+K), even while typing.
//   - Space, when the vim layer is on and you're not typing. With the
//     default "dual" setting, Space is held back until we know what you
//     meant. Another key pressed while Space is down (or within
//     spaceFollowMs after it comes up) starts a chord. Holding Space starts
//     a chord and shows the menu. A tap on its own is replayed to the page
//     as a real Space when the key comes up, so it still plays and pauses videos, scrolls, and
//     presses buttons. With "leader", Space always starts a chord, except
//     on controls where Space already does something.
// While a chord is pending it forwards every key to the parent and keeps it
// from the page, until the parent says the chord has ended.
// With the vim layer on, Ctrl plus the key that points at the sidebar (h when
// it's on the left, l when it's on the right) focuses the sidebar.
//
// With the vim layer on and nothing being typed, normal-mode keys ("H",
// "x", "<C-o>", "m a") run commands. The table is in keys.sys.mjs plus the
// config's "vimKeys". Esc in a text field leaves the field, after the page
// had its chance to use Esc.
//
// Page commands (scrolling, link hints, visual mode, video speed; see
// pagekeys.sys.mjs) run here without asking the browser window. While a
// mode is on (hints, visual, pass-through) it gets the keys first. A held
// scroll key repeats. What you typed so far ("g", "5") goes to the window,
// which shows the keys that can follow.
//
// It answers the browser window's requests for page data (links, headings,
// text matches, media) and acts on one item when asked. Requests only come
// from the browser window; the page can't send them. See pagedata.sys.mjs.
//
// The old page path ("MantraCommand" event) still works for
// <Space>e and <Space>: while the vim layer is off.

import { setTimeout, clearTimeout } from "resource://gre/modules/Timer.sys.mjs";
import { keyName, NormalMode, vimKeyMap, PAGE_ACTIONS } from "chrome://sine/content/mantra/keys.sys.mjs";
import * as Page from "chrome://sine/content/mantra/pagedata.sys.mjs";
import { PageKeys, REPEATABLE } from "chrome://sine/content/mantra/pagekeys.sys.mjs";

const FROM_PAGE = new Set(["toggle-sidebar", "commands"]);
const TRUSTED_KEY_WINDOW_MS = 500;
// A second Esc in the same text field within this time always leaves it.
const ESC_AGAIN_MS = 1500;
// If the parent never answers (it should), stop swallowing keys after this.
const CHORD_STALE_MS = 60000;
// Shortest hold that counts as holding Space.
const SPACE_HOLD_MIN_MS = 200;

const MODIFIER_KEYS = new Set(["Shift", "Control", "Alt", "Meta", "CapsLock", "Fn", "OS", "AltGraph"]);
const NON_TEXT_INPUTS = new Set([
  "button", "checkbox", "radio", "submit", "reset", "file", "color", "range", "image", "hidden",
]);
const TEXT_ROLES = new Set(["textbox", "searchbox", "combobox", "spinbutton"]);
// Native controls where Space already does something (press, toggle, open).
// Only used with space: "leader". "dual" replays a Space tap to them.
// ARIA roles are not checked: sites put role="slider" or role="button" on
// players and cards (YouTube's progress bar has focus most of the time), and
// Space should still be the leader there.
const SPACE_ELEMENTS = new Set([
  "button", "summary", "select", "video", "audio",
  // XUL and Firefox widgets used on about: pages.
  "menulist", "checkbox", "radio", "toolbarbutton", "richlistitem",
  "moz-button", "moz-toggle", "moz-checkbox", "moz-radio", "moz-select",
]);
const TEXT_ELEMENTS = new Set(["textarea", "search-textbox", "moz-input-search", "moz-input-text"]);

function settings() {
  const shared = Services.appinfo.processType === Services.appinfo.PROCESS_TYPE_DEFAULT
    ? Services.ppmm.sharedData
    : Services.cpmm.sharedData;
  const value = shared.get("mantra:keys");
  return {
    vim: value?.vim === true,
    space: value?.space === "leader" ? "leader" : "dual",
    menuDelay: Number.isFinite(value?.menuDelay) ? value.menuDelay : 400,
    spaceFollowMs: Number.isFinite(value?.spaceFollowMs) ? value.spaceFollowMs : 0,
    leader: value?.leader ?? { key: ".", meta: true, ctrl: false, alt: false, shift: false },
    palette: value ? value.palette ?? null : { key: "k", meta: true, ctrl: false, alt: false, shift: false },
    sidebarRight: shared.get("mantra:sidebarRight") === true,
    vimKeys: value?.vimKeys && typeof value.vimKeys === "object" ? value.vimKeys : vimKeyMap(),
  };
}

function matchesShortcut(event, shortcut) {
  if (!shortcut) return false;
  if (event.metaKey !== shortcut.meta || event.ctrlKey !== shortcut.ctrl || event.altKey !== shortcut.alt) return false;
  if (shortcut.shift && !event.shiftKey) return false;
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  return key === shortcut.key;
}

export class MantraChild extends JSWindowActorChild {
  #lastTrustedKeyAt = 0;
  #chordAt = 0;
  // Keys whose keydown we took. Their keyup is hidden from the page too.
  #heldKeys = new Set();
  // A Space press we're holding back: { held, timer }. "held" is true until
  // the key comes up.
  #space = null;
  // True while we dispatch a replayed Space, so we let it through.
  #replaying = false;
  #normal = new NormalMode({
    setTimeout,
    clearTimeout,
    run: (command, arg, count) => {
      if (PAGE_ACTIONS.has(command)) this.#runPage(command, count);
      else this.#send("Mantra:Normal", { command, arg, count });
    },
    onPending: typed => this.#send("Mantra:Pending", { typed }),
  });
  #pageKeys = new PageKeys(this, {
    notice: (kind, value = 0) => this.#send("Mantra:Notice", { kind, value }),
    copy: text => {
      try {
        Cc["@mozilla.org/widget/clipboardhelper;1"].getService(Ci.nsIClipboardHelper).copyString(String(text));
      } catch (error) {
        console.error("[mantra] can't copy", error);
      }
    },
  });
  // The key name and page command of the last normal-mode key, so a held
  // scroll key repeats.
  #lastKeyName = null;
  #lastPage = null;

  #runPage(id, count) {
    this.#lastPage = { id, name: this.#lastKeyName };
    this.#pageKeys.run(id, { count });
  }

  handleEvent(event) {
    if (this.#replaying) return;
    if (event.type === "keydown") this.#onKeyDown(event);
    else if (event.type === "keyup") this.#onKeyUp(event);
    else if (event.type === "MantraCommand") this.#onPageCommand(event);
  }

  #elements = new Page.ElementTable();

  receiveMessage({ name, data }) {
    if (name === "Mantra:Page") return this.#page(data ?? {});
    if (name === "Mantra:ChordEnd") {
      this.#chordAt = 0;
    } else if (name === "Mantra:ChordContinue") {
      // A chord moved here from another tab. Space is still down, so hide
      // its keyup from this page too.
      this.#clearSpace();
      this.#heldKeys.add("Space");
      this.#chordAt = Date.now();
    }
  }

  // A request for page data. Returns the answer to the browser window.
  #page({ op, id, text, index, action, value, count }) {
    const doc = this.document;
    if (!doc) return null;
    const num = n => (Number.isInteger(n) && n >= 0 ? n : -1);
    switch (op) {
      case "links": return Page.links(doc, this.#elements);
      case "clickLink": return Page.clickLink(this.#elements, num(id));
      case "headings": return Page.headings(doc, this.#elements);
      case "scrollToHeading": return Page.scrollToHeading(this.#elements, num(id));
      case "findText": return Page.findText(doc, String(text ?? "").slice(0, 200));
      case "revealText": return Page.revealText(doc, String(text ?? "").slice(0, 200), num(index));
      case "media": return Page.media(doc);
      case "mediaDo": return Page.mediaDo(doc, String(action), Number(value));
      // Selected text, for site search. Not text selected inside a field.
      case "selection": return { text: String(this.contentWindow?.getSelection() ?? "").trim().replace(/\s+/g, " ").slice(0, 300) };
      // Find next: was the selection where it was before the search?
      case "markSelection":
        this.#markedRange = this.#selectedRange();
        return { ok: true };
      case "selectionMoved": {
        const before = this.#markedRange;
        const now = this.#selectedRange();
        this.#markedRange = null;
        if (!before || !now) return { moved: true };
        // The same text can have different boundaries (the span, or the
        // text inside it), so check for overlap. Touching ends don't count.
        const starts = (range, node, offset) => range.comparePoint(node, offset) === 0
          && !(range.endContainer === node && range.endOffset === offset);
        try {
          const overlap = starts(before, now.startContainer, now.startOffset) || starts(now, before.startContainer, before.startOffset);
          return { moved: !overlap };
        } catch {
          return { moved: true };
        }
      }
      case "action":
        if (typeof id !== "string" || !PAGE_ACTIONS.has(id)) return null;
        return { ok: this.#pageKeys.run(id, { count: num(count) || 1 }) };
      default: return null;
    }
  }

  #markedRange = null;

  #selectedRange() {
    const selection = this.contentWindow?.getSelection();
    return selection?.rangeCount && !selection.isCollapsed ? selection.getRangeAt(0).cloneRange() : null;
  }

  didDestroy() {
    this.#clearSpace();
    this.#normal.reset();
    this.#pageKeys.exit();
  }

  // Section: commands sent as a page event

  #onPageCommand(event) {
    const detail = event.detail;
    if (typeof detail !== "string" || !FROM_PAGE.has(detail)) return;
    // Only accept it as the direct result of a key press the user just made.
    if (Date.now() - this.#lastTrustedKeyAt > TRUSTED_KEY_WINDOW_MS) return;
    if (!this.document?.hasFocus()) return;
    this.#send("Mantra:Run", { command: detail });
  }

  // Section: keys

  #onKeyDown(event) {
    if (!event.isTrusted) return;
    this.#lastTrustedKeyAt = Date.now();
    if (MODIFIER_KEYS.has(event.key)) return;

    if (this.#chordAt && Date.now() - this.#chordAt > CHORD_STALE_MS) this.#chordAt = 0;
    if (this.#chordAt) {
      this.#consume(event);
      if (!event.repeat) this.#sendKey(event);
      return;
    }

    if (this.#space) {
      this.#consume(event);
      if (event.key === " " && event.repeat) return; // Space is still down.
      // Any other key, or a second Space, makes this a chord.
      this.#clearSpace();
      this.#startChord("space");
      this.#sendKey(event);
      return;
    }

    if (event.isComposing || event.keyCode === 229) return;
    const { vim, space, menuDelay, leader, palette, sidebarRight, vimKeys } = settings();

    // Hints, visual mode and pass-through take the keys first. The leader
    // and the palette shortcut leave the mode and work as usual.
    if (this.#pageKeys.mode) {
      if (matchesShortcut(event, leader) || matchesShortcut(event, palette)) {
        this.#pageKeys.exit();
      } else {
        if (this.#pageKeys.key(event)) this.#consume(event);
        return;
      }
    }

    if (matchesShortcut(event, leader)) {
      this.#consume(event);
      if (!event.repeat) this.#startChord("leader");
      return;
    }
    if (matchesShortcut(event, palette)) {
      this.#consume(event);
      if (!event.repeat) this.#send("Mantra:Run", { command: "palette" });
      return;
    }
    if (!vim) {
      this.#normal.reset();
      return;
    }

    const typing = this.#isTyping();
    const ctrlOnly = event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey;
    if (ctrlOnly && event.code === (sidebarRight ? "KeyL" : "KeyH")) {
      if (typing) return;
      this.#consume(event);
      this.#send("Mantra:Run", { command: "focus-sidebar" });
      return;
    }

    const plain = !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey;
    if (typing) {
      this.#normal.reset();
      if (event.key === "Escape" && plain) this.#leaveFieldAfter(event);
      return;
    }
    if (event.key !== " " || !plain) {
      const name = keyName(event);
      if (event.repeat && !this.#normal.pending) {
        // A held scroll key keeps scrolling. Other held keys go to the page.
        const last = this.#lastPage;
        if (last && name === last.name && REPEATABLE.has(last.id)) {
          this.#consume(event);
          this.#pageKeys.run(last.id, { repeat: true });
        }
        return;
      }
      this.#lastPage = null;
      this.#lastKeyName = name;
      this.#normal.setMap(vimKeys);
      if (name && this.#normal.key(name)) this.#consume(event);
      return;
    }
    this.#normal.reset();
    if (space === "leader") {
      if (this.#spaceHasMeaning()) return;
      this.#consume(event);
      if (!event.repeat) this.#startChord("space");
      return;
    }
    this.#consume(event);
    if (event.repeat) return;
    const timer = setTimeout(() => this.#spaceHeld(), Math.max(SPACE_HOLD_MIN_MS, menuDelay));
    this.#space = { held: true, timer };
  }

  #onKeyUp(event) {
    if (!event.isTrusted) return;
    if (event.key === "Shift" && this.#pageKeys.mode) this.#pageKeys.keyUp(event);
    if (this.#space?.held && event.key === " ") {
      // A tap. Give the page its Space, after spaceFollowMs if set. Even at 0
      // we wait for the next tick, so the replay isn't nested in this event.
      clearTimeout(this.#space.timer);
      this.#space.held = false;
      this.#space.timer = setTimeout(() => this.#spaceTapped(), settings().spaceFollowMs);
    }
    // During a chord, hide every keyup. A key pressed in another tab before
    // a command switched here comes up in this page.
    if (!this.#heldKeys.delete(event.code) && !this.#chordAt) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  // Esc in a text field: if the page didn't use it (closing its own popup),
  // leave the field so normal-mode keys work again. Some pages use every
  // Esc (search boxes with suggestions), so a second Esc in the same field
  // soon after always leaves it.
  #lastEsc = null;
  #leaveFieldAfter(event) {
    const element = this.#activeElement();
    const again = this.#lastEsc?.element === element && Date.now() - this.#lastEsc.at < ESC_AGAIN_MS;
    this.#lastEsc = { element, at: Date.now() };
    setTimeout(() => {
      if (this.#activeElement() !== element) return;
      if (event.defaultPrevented && !again) return;
      this.#lastEsc = null;
      element?.blur?.();
    }, 0);
  }

  // Section: dual-role Space

  #spaceHeld() {
    this.#space = null;
    this.#startChord("space-hold");
  }

  #spaceTapped() {
    this.#space = null;
    this.#replaySpace();
  }

  #clearSpace() {
    if (this.#space) clearTimeout(this.#space.timer);
    this.#space = null;
  }

  // Sends the page a trusted Space keydown, keypress and keyup, the same
  // events a real key press makes, so default actions (scroll, press) run.
  #replaySpace() {
    const win = this.contentWindow;
    if (!win || !this.document?.hasFocus()) return; // You moved on.
    try {
      const tip = Cc["@mozilla.org/text-input-processor;1"].createInstance(Ci.nsITextInputProcessor);
      // The "ForTests" transaction is the one that works from a content
      // process (the plain one fails with NS_ERROR_NOT_AVAILABLE). Marionette
      // uses it too. The events are still trusted real key events.
      if (!tip.beginInputTransactionForTests(win, () => true)) return;
      const key = new win.KeyboardEvent("", { key: " ", code: "Space", keyCode: win.KeyboardEvent.DOM_VK_SPACE });
      this.#replaying = true;
      tip.keydown(key);
      tip.keyup(key);
    } catch (error) {
      console.error("[mantra] can't replay Space", error);
    } finally {
      this.#replaying = false;
    }
  }

  // Section: chords

  #sendKey(event) {
    this.#chordAt = Date.now();
    this.#send("Mantra:Key", {
      key: event.key,
      ctrl: event.ctrlKey,
      alt: event.altKey,
      meta: event.metaKey,
    });
  }

  #startChord(source) {
    this.#chordAt = Date.now();
    this.#send("Mantra:Chord", { source });
  }

  #consume(event) {
    if (event.code) this.#heldKeys.add(event.code);
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  #send(name, data) {
    try {
      this.sendAsyncMessage(name, data);
    } catch {
      // The actor is being destroyed (page unloading).
      this.#chordAt = 0;
    }
  }

  // Section: page checks

  #activeElement() {
    let element = this.document?.activeElement;
    while (element) {
      const root = element.openOrClosedShadowRoot;
      if (!root?.activeElement) break;
      element = root.activeElement;
    }
    return element;
  }

  #isTyping() {
    const doc = this.document;
    if (!doc) return false;
    if (doc.designMode === "on") return true;
    const element = this.#activeElement();
    if (!element || element === doc.body || element === doc.documentElement) return false;
    if (element.isContentEditable) return true;
    const name = element.localName;
    if (TEXT_ELEMENTS.has(name)) return true;
    if (name === "input") return !NON_TEXT_INPUTS.has((element.type || "text").toLowerCase());
    return TEXT_ROLES.has(element.getAttribute?.("role"));
  }

  #spaceHasMeaning() {
    const element = this.#activeElement();
    const doc = this.document;
    if (!element || element === doc?.body || element === doc?.documentElement) return false;
    if (SPACE_ELEMENTS.has(element.localName)) return true;
    return element.localName === "input"; // Checkboxes, radios, buttons.
  }
}
