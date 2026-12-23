// Key names and key sequences for Mantra's normal mode (the vim layer's
// keys outside text fields, such as "H", "gg" or "<C-o>"). Used by the page
// actor and by the browser window. No network code.
//
// A sequence is written as keys with no separator. A printable key is its
// character ("G", "$", "["). A key with Ctrl, Alt or Cmd is written in angle
// brackets: "<C-o>", "<A-i>", "<M-k>". Named keys too: "<Esc>", "<Enter>".

const MODIFIER_KEYS = new Set(["Shift", "Control", "Alt", "Meta", "CapsLock", "Fn", "OS", "AltGraph"]);
const NAMED = { Escape: "Esc", Enter: "Enter", Backspace: "BS", Tab: "Tab", ArrowUp: "Up", ArrowDown: "Down", ArrowLeft: "Left", ArrowRight: "Right" };

// Section: keyboard layouts
// Mantra's keys are characters on a US keyboard. On another layout the
// character you type counts first. When it does nothing, the character a US
// keyboard has on the same key counts: "л" is k, and "é" on a French
// keyboard is 2.

// Keys other than letters and digits: [plain, with Shift].
const US_KEYS = {
  Backquote: "`~", Minus: "-_", Equal: "=+", BracketLeft: "[{", BracketRight: "]}", Backslash: "\\|",
  Semicolon: ";:", Quote: "'\"", Comma: ",<", Period: ".>", Slash: "/?",
};
const US_SHIFT_DIGITS = ")!@#$%^&*(";

// The character a US keyboard has on this key, or null when the typed one is
// already one that keyboard has. Digit keys also count when they need Shift
// for their digit, as on a French keyboard.
function usKey({ key, code = "", shiftKey }) {
  if (key.length !== 1) return null;
  const digit = /^Digit(\d)$/.exec(code)?.[1];
  if (key.charCodeAt(0) < 128) return digit && !shiftKey && !/\d/.test(key) ? digit : null;
  if (digit) return shiftKey ? US_SHIFT_DIGITS[digit] : digit;
  const letter = /^Key([A-Z])$/.exec(code)?.[1];
  if (letter) return shiftKey ? letter : letter.toLowerCase();
  return US_KEYS[code]?.[shiftKey ? 1 : 0] ?? null;
}

// True for characters of the Latin alphabet, digits, signs and named keys.
export function isLatin(key) {
  return key.length > 1 || key.charCodeAt(0) < 128 || /\p{Script=Latin}/u.test(key);
}

// Some layouts type brackets and other signs with Option, such as Option+5
// for "[" on a German keyboard. On a US keyboard Option never types those.
function typedWithOption(event) {
  return event.altKey && !event.ctrlKey && !event.metaKey && /^[!-/:-@[-`{-~]$/.test(event.key);
}

// The key to act on. uses(key) says whether a typed character does something
// here. Without it, only the character's place on a US keyboard counts.
export function typedKey(event, uses = () => false) {
  return uses(event.key) ? event.key : usKey(event) ?? event.key;
}

// A key for a chord: us is the character to try when key isn't mapped.
export function chordKey(event) {
  return {
    key: event.key,
    us: usKey(event),
    ctrl: event.ctrlKey,
    alt: event.altKey && !typedWithOption(event),
    meta: event.metaKey,
  };
}

// Whether a keydown is this shortcut, as parseShortcut returns it.
export function matchesShortcut(event, shortcut) {
  if (!shortcut) return false;
  if (event.metaKey !== shortcut.meta || event.ctrlKey !== shortcut.ctrl || event.altKey !== shortcut.alt) return false;
  if (shortcut.shift && !event.shiftKey) return false;
  return [event.key, usKey(event)].some(key => key && (key.length === 1 ? key.toLowerCase() : key) === shortcut.key);
}

// The name of a keydown, or null for a lone modifier or a key we don't name.
// uses(name) says whether a name does something here, as in typedKey.
export function keyName(event, uses = () => true) {
  const name = nameOf(event);
  if (!name || uses(name)) return name;
  if (typedWithOption(event)) return event.key;
  const us = usKey(event);
  return us ? nameOf({ key: us, code: event.code, shiftKey: event.shiftKey, ctrlKey: event.ctrlKey, altKey: event.altKey, metaKey: event.metaKey }) : name;
}

function nameOf(event) {
  if (MODIFIER_KEYS.has(event.key)) return null;
  const mods = (event.ctrlKey ? "C-" : "") + (event.altKey ? "A-" : "") + (event.metaKey ? "M-" : "");
  let key = event.key;
  if (key.length === 1) {
    // Alt changes the character on macOS (Alt+i is "ˆ"). Use the key's
    // letter or digit instead.
    if (event.altKey && /^Key[A-Z]$|^Digit\d$/.test(event.code)) {
      key = event.code.slice(-1);
      key = event.shiftKey ? key : key.toLowerCase();
    }
    if (mods) return `<${mods}${key}>`;
    if (key === " ") return "<Space>";
    return key;
  }
  if (!NAMED[key]) return null;
  return `<${mods}${NAMED[key]}>`;
}

// Splits "g$<C-o>" into ["g", "$", "<C-o>"]. "<<" is two "<" keys.
export function splitSequence(sequence) {
  return sequence.match(/<(?:[CAM]-)+[^>]+>|<(?:Esc|Enter|BS|Tab|Up|Down|Left|Right|Space)>|./gu) ?? [];
}

// Matches typed keys against a map of sequence -> value.
//   push(name) returns { run: value } when a sequence is complete,
//   { wait: true } while it may still grow, or null when nothing matches
//   (the key belongs to the page).
// A sequence that is complete but also starts a longer one ("g" when "gg"
// exists) runs after waitMs unless another key extends it. A key that only
// starts longer ones ("g" alone does nothing) waits prefixWaitMs, so the key
// menu stays up while you read it. onTimeout(value) gets that late run, or
// null when the typed keys timed out unfinished.
export class Sequencer {
  #map = new Map();
  #prefixes = new Set();
  #typed = "";
  #timer = null;
  #pending = null;
  #setTimeout;
  #clearTimeout;

  constructor({ setTimeout, clearTimeout, waitMs = 600, prefixWaitMs = 5000, onTimeout = () => {} }) {
    this.#setTimeout = setTimeout;
    this.#clearTimeout = clearTimeout;
    this.waitMs = waitMs;
    this.prefixWaitMs = prefixWaitMs;
    this.onTimeout = onTimeout;
  }

  setMap(map) {
    this.reset();
    this.#map = new Map(Object.entries(map ?? {}).filter(([, value]) => value));
    this.#prefixes = new Set();
    for (const sequence of this.#map.keys()) {
      const keys = splitSequence(sequence);
      for (let i = 1; i < keys.length; i++) this.#prefixes.add(keys.slice(0, i).join(""));
    }
  }

  get typed() {
    return this.#typed;
  }

  // Whether this key would continue or start a sequence.
  accepts(name) {
    return [this.#typed + name, name].some(typed => this.#map.has(typed) || this.#prefixes.has(typed));
  }

  // Sequences that start with what was typed so far, for a key menu.
  next() {
    return [...this.#map].filter(([sequence]) => sequence.startsWith(this.#typed) && sequence !== this.#typed);
  }

  reset() {
    if (this.#timer) this.#clearTimeout(this.#timer);
    this.#timer = null;
    this.#typed = "";
    this.#pending = null;
  }

  push(name) {
    const typed = this.#typed + name;
    const exact = this.#map.get(typed);
    const longer = this.#prefixes.has(typed);
    if (!exact && !longer) {
      // A dead end. Start over from this key, so "gx" with no "gx" tries "x".
      const hadTyped = !!this.#typed;
      this.reset();
      return hadTyped ? this.push(name) : null;
    }
    if (this.#timer) this.#clearTimeout(this.#timer);
    this.#timer = null;
    if (exact && !longer) {
      this.reset();
      return { run: exact };
    }
    this.#typed = typed;
    this.#pending = exact ?? null;
    this.#timer = this.#setTimeout(() => {
      const late = this.#pending;
      this.reset();
      this.onTimeout(late);
    }, exact ? this.waitMs : this.prefixWaitMs);
    return { wait: true };
  }
}

// Normal-mode keys of the vim layer, outside text fields: sequence ->
// command id. The config's "vimKeys" adds to these or removes one (null).
// Commands in PAGE_ACTIONS run inside the page. Every other command runs in
// the browser window, which only accepts commands bound here.
export const DEFAULT_VIM_KEYS = Object.freeze({
  // Tabs
  H: "tab.previous",
  L: "tab.next",
  x: "tab.close",
  X: "tab.reopen",
  "<<": "tab.moveUp",
  ">>": "tab.moveDown",
  g0: "tab.first",
  g$: "tab.lastInList",
  // Page history, like the vim jump list
  "<C-o>": "page.back",
  "<C-i>": "page.forward",
  // Marks: m then a letter marks the tab, ' then the letter goes back to it
  m: "mark.set",
  "'": "mark.jump",
  // Palette and help
  ":": "find.commands",
  ".": "repeat",
  "?": "mantra.cheatsheet",
  // Scrolling, with counts: 5j
  j: "scroll.down",
  k: "scroll.up",
  h: "scroll.left",
  l: "scroll.right",
  gg: "scroll.top",
  G: "scroll.bottom",
  d: "scroll.halfDown",
  u: "scroll.halfUp",
  "<C-d>": "scroll.halfDown",
  "<C-u>": "scroll.halfUp",
  // Link hints: type the letters on a link
  f: "hint.open",
  F: "hint.openTab",
  gf: "hint.openBackground",
  i: "hint.input",
  gi: "page.focusInput",
  // Copy
  yy: "copy.url",
  yl: "copy.title",
  yh: "copy.host",
  ym: "copy.markdown",
  ya: "hint.copyLink",
  // Find in page, select text
  "/": "page.find",
  n: "page.findNext",
  N: "page.findPrevious",
  "*": "page.findSelection",
  v: "visual.start",
  V: "visual.line",
  // Pages
  r: "page.reload",
  "[[": "page.prev",
  "]]": "page.next",
  gu: "page.up",
  gU: "page.root",
  zi: "page.zoomIn",
  zo: "page.zoomOut",
  zr: "page.zoomReset",
  // Let the page have the keys: p until Esc, Alt-i for one key
  p: "page.passThrough",
  "<A-i>": "page.passOne",
  // Video speed
  "-": "media.slower",
  "=": "media.faster",
  _: "media.normalSpeed",
  "+": "media.preferredSpeed",
});

// Commands that read one more key: the mark letter.
export const ARG_COMMANDS = new Set(["mark.set", "mark.jump"]);

// Commands the page runs itself (pagekeys.sys.mjs). A page key runs them
// without asking the browser window. From the palette or a chord, the window
// asks the page.
export const PAGE_ACTIONS = new Set([
  "scroll.down", "scroll.up", "scroll.left", "scroll.right", "scroll.halfDown", "scroll.halfUp",
  "scroll.top", "scroll.bottom",
  "hint.open", "hint.openTab", "hint.openBackground", "hint.copyLink", "hint.input", "page.focusInput",
  "visual.start", "visual.line",
  "page.next", "page.prev", "page.up", "page.root", "page.passThrough", "page.passOne",
  "media.slower", "media.faster", "media.normalSpeed", "media.preferredSpeed",
]);

// Window commands a count repeats (3L goes 3 tabs right), and the most times.
export const COUNTED = new Set(["tab.next", "tab.previous", "tab.moveUp", "tab.moveDown", "page.back", "page.forward", "page.zoomIn", "page.zoomOut"]);
export const MAX_REPEAT = 20;

// The keys in effect: defaults plus the config's changes.
export function vimKeyMap(changes = {}) {
  const map = { ...DEFAULT_VIM_KEYS };
  for (const [sequence, id] of Object.entries(changes ?? {})) {
    if (id === null) delete map[sequence];
    else if (typeof id === "string" && id) map[sequence] = id;
  }
  return map;
}

// How long an argument command (m, ') waits for its letter.
const ARG_WAIT_MS = 5000;

// Normal-mode keys for one place (a page, or the browser UI): matches
// sequences, reads a count typed first (5j), then reads the letter an
// argument command needs.
//   key(name) returns true when the key belongs to Mantra (hide it from the
//   page), false when the page should get it.
// run(id, arg, count) gets each finished command. arg is the letter, or
// null. count is the number typed first, or 1.
// onPending(typed) hears what has been typed so far ("g", "5", or "" when
// the sequence ended), for a key menu.
const MAX_COUNT = 999;

export class NormalMode {
  #sequencer;
  #run;
  #onPending;
  #mapText = "";
  #map = {};
  #argFor = null;
  #argCount = 1;
  #argUntil = 0;
  #count = "";
  #lastTyped = "";

  constructor({ setTimeout, clearTimeout, run, onPending = () => {} }) {
    this.#run = run;
    this.#onPending = onPending;
    this.#sequencer = new Sequencer({ setTimeout, clearTimeout, onTimeout: id => (id ? this.#finish(id) : this.#notePending()) });
  }

  get typed() {
    return this.#count + this.#sequencer.typed;
  }

  // Sequences that continue what was typed: [[sequence, id]].
  next() {
    return this.#sequencer.typed ? this.#sequencer.next() : [];
  }

  #notePending() {
    const typed = this.#argFor ? "" : this.typed;
    if (typed === this.#lastTyped) return;
    this.#lastTyped = typed;
    this.#onPending(typed);
  }

  // Cheap to call on every key: only rebuilds when the map changed.
  setMap(map) {
    const text = JSON.stringify(map ?? {});
    if (text === this.#mapText) return;
    this.#mapText = text;
    this.#map = map ?? {};
    this.#sequencer.setMap(map);
    this.#argFor = null;
    this.#count = "";
  }

  get pending() {
    return !!this.#argFor || !!this.#sequencer.typed || !!this.#count;
  }

  // Whether this key means something now, for keyName.
  expects(name) {
    return this.#argFor ? isLatin(name) : /^[0-9]$/.test(name) || this.#sequencer.accepts(name);
  }

  reset() {
    this.#sequencer.reset();
    this.#argFor = null;
    this.#count = "";
    this.#notePending();
  }

  key(name, now = Date.now()) {
    const handled = this.#key(name, now);
    this.#notePending();
    return handled;
  }

  #key(name, now) {
    if (this.#argFor && now > this.#argUntil) this.#argFor = null;
    if (this.#argFor) {
      const id = this.#argFor;
      this.#argFor = null;
      // A printable key is the argument. Esc or any other named key cancels.
      if ([...name].length === 1) this.#run(id, name, this.#argCount);
      return true;
    }
    // A count: digits before a sequence starts. 0 counts only after another
    // digit. A digit bound to a command (a sequence that starts with it) is
    // that command instead.
    if (!this.#sequencer.typed && /^[0-9]$/.test(name) && (this.#count || name !== "0") && !this.#startsSequence(name)) {
      if (this.#count.length < 3) this.#count += name;
      return true;
    }
    if (name === "<Esc>" && this.#count) {
      this.#count = "";
      return true;
    }
    const hadCount = !!this.#count;
    const result = this.#sequencer.push(name);
    if (!result) {
      // A count followed by an unbound key: drop both.
      this.#count = "";
      return hadCount;
    }
    if (result.run) this.#finish(result.run, now);
    return true;
  }

  #startsSequence(name) {
    return Object.keys(this.#map).some(sequence => this.#map[sequence] && splitSequence(sequence)[0] === name);
  }

  #finish(id, now = Date.now()) {
    const count = Math.min(MAX_COUNT, Number(this.#count) || 1);
    this.#count = "";
    if (ARG_COMMANDS.has(id)) {
      this.#argFor = id;
      this.#argCount = count;
      this.#argUntil = now + ARG_WAIT_MS;
    } else {
      this.#run(id, null, count);
    }
    this.#notePending();
  }
}

// Checks a normal-mode request from a page: the command must be bound in the
// current key map and run in the browser window, and only argument commands
// take an argument, which is one character. fromWindow: the key was pressed
// in the browser UI, so page commands are allowed (the window asks the page).
export function allowedNormal(map, id, arg, { fromWindow = false } = {}) {
  if (typeof id !== "string" || (PAGE_ACTIONS.has(id) && !fromWindow)) return false;
  if (!Object.values(map).includes(id)) return false;
  if (arg === null || arg === undefined) return true;
  return ARG_COMMANDS.has(id) && typeof arg === "string" && [...arg].length === 1;
}
