// Key names and key sequences for Mantra's normal mode (the vim layer's
// keys outside text fields, such as "H", "gg" or "<C-o>"). Used by the page
// actor and by the browser window. No network code.
//
// A sequence is written as keys with no separator. A printable key is its
// character ("G", "$", "["). A key with Ctrl, Alt or Cmd is written in angle
// brackets: "<C-o>", "<A-i>", "<M-k>". Named keys too: "<Esc>", "<Enter>".

const MODIFIER_KEYS = new Set(["Shift", "Control", "Alt", "Meta", "CapsLock", "Fn", "OS", "AltGraph"]);
const NAMED = { Escape: "Esc", Enter: "Enter", Backspace: "BS", Tab: "Tab", ArrowUp: "Up", ArrowDown: "Down", ArrowLeft: "Left", ArrowRight: "Right" };

// The name of a keydown, or null for a lone modifier or a key we don't name.
export function keyName(event) {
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
// exists) runs after waitMs unless another key extends it. onTimeout(value)
// gets that late run.
export class Sequencer {
  #map = new Map();
  #prefixes = new Set();
  #typed = "";
  #timer = null;
  #pending = null;
  #setTimeout;
  #clearTimeout;

  constructor({ setTimeout, clearTimeout, waitMs = 600, onTimeout = () => {} }) {
    this.#setTimeout = setTimeout;
    this.#clearTimeout = clearTimeout;
    this.waitMs = waitMs;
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
      if (late) this.onTimeout(late);
    }, exact ? this.waitMs : this.waitMs * 2);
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
  "?": "mantra.keymaps",
});

// Commands that read one more key: the mark letter.
export const ARG_COMMANDS = new Set(["mark.set", "mark.jump"]);

// Commands the page runs itself (scrolling, hints).
export const PAGE_ACTIONS = new Set([]);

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
// sequences, then reads the letter an argument command needs.
//   key(name) returns true when the key belongs to Mantra (hide it from the
//   page), false when the page should get it.
// run(id, arg) gets each finished command. arg is the letter, or null.
export class NormalMode {
  #sequencer;
  #run;
  #mapText = "";
  #argFor = null;
  #argUntil = 0;

  constructor({ setTimeout, clearTimeout, run }) {
    this.#run = run;
    this.#sequencer = new Sequencer({ setTimeout, clearTimeout, onTimeout: id => this.#finish(id) });
  }

  // Cheap to call on every key: only rebuilds when the map changed.
  setMap(map) {
    const text = JSON.stringify(map ?? {});
    if (text === this.#mapText) return;
    this.#mapText = text;
    this.#sequencer.setMap(map);
    this.#argFor = null;
  }

  get pending() {
    return !!this.#argFor || !!this.#sequencer.typed;
  }

  reset() {
    this.#sequencer.reset();
    this.#argFor = null;
  }

  key(name, now = Date.now()) {
    if (this.#argFor && now > this.#argUntil) this.#argFor = null;
    if (this.#argFor) {
      const id = this.#argFor;
      this.#argFor = null;
      // A printable key is the argument. Esc or any other named key cancels.
      if ([...name].length === 1) this.#run(id, name);
      return true;
    }
    const result = this.#sequencer.push(name);
    if (!result) return false;
    if (result.run) this.#finish(result.run, now);
    return true;
  }

  #finish(id, now = Date.now()) {
    if (ARG_COMMANDS.has(id)) {
      this.#argFor = id;
      this.#argUntil = now + ARG_WAIT_MS;
    } else {
      this.#run(id, null);
    }
  }
}

// Checks a normal-mode request from a page: the command must be bound in the
// current key map and run in the browser window, and only argument commands
// take an argument, which is one character.
export function allowedNormal(map, id, arg) {
  if (typeof id !== "string" || PAGE_ACTIONS.has(id)) return false;
  if (!Object.values(map).includes(id)) return false;
  if (arg === null || arg === undefined) return true;
  return ARG_COMMANDS.has(id) && typeof arg === "string" && [...arg].length === 1;
}
