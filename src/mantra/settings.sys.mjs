// Mantra settings: the config's simple values on one card, centred on the
// window. Each change is written to mantra.json straight away. Chords,
// aliases, chains, quickmarks and rules stay in the file; the last row
// opens it. No network code.

import * as Config from "./config.sys.mjs";
import { logError } from "./health.sys.mjs";
import { isLatin, typedKey } from "./keys.sys.mjs";

const CSS_URL = new URL("settings.css", import.meta.url).href;
const HTML = "http://www.w3.org/1999/xhtml";
const MODIFIER_KEYS = new Set(["Shift", "Control", "Alt", "Meta", "OS", "AltGraph", "CapsLock", "Fn"]);

const ON_OFF = [[true, "On"], [false, "Off"]];
const ms = list => list.map(n => [n, n ? `${n} ms` : "None"]);
const minutes = list => list.map(n => [n, n < 60 ? `${n} min` : `${n / 60} h`]);

// A row is a setting (choices or a shortcut), a section title or an action.
const ROWS = [
  { section: "Keys" },
  { name: "vim", label: "Vim layer", choices: ON_OFF,
    about: "Space starts chords, and single keys work when you aren't typing." },
  { name: "space", label: "Space key", choices: [["dual", "Tap or hold"], ["leader", "Always a chord"]],
    about: "Tap or hold: a tap reaches the page, Space held with a key starts a chord. Vim layer only." },
  { name: "spaceFollowMs", label: "Space release window", choices: ms([0, 100, 150, 200, 300]),
    about: "With Tap or hold: how long after you let go of Space a key still starts a chord. Every tap waits this long." },
  { name: "leader", label: "Leader", shortcut: true,
    about: "Starts a chord, also while typing. Needs ⌘, ⌃ or ⌥." },
  { name: "palette", label: "Palette", shortcut: true, canClear: true,
    about: "Opens the palette. While recording, ⌫ turns it off; the chords still open the palette." },
  { name: "menuDelay", label: "Chord menu delay", choices: ms([0, 200, 300, 400, 600, 800, 1000]),
    about: "How long after a key the chord menu appears." },
  { section: "Look" },
  { name: "theme", label: "Theme", choices: [["clean", "Clean"], ["terminal", "Terminal"]],
    about: "The look of the palette, the chord menu and these cards." },
  { name: "tabNumbers", label: "Tab numbers", choices: ON_OFF,
    about: "Relative numbers beside the tabs in sidebar browse mode, for counts like 4j." },
  { name: "browsePreview", label: "Browse preview", choices: ON_OFF,
    about: "A picture of the highlighted tab beside the sidebar in browse mode. Tab turns it on or off there." },
  { name: "tabMemory", label: "Tab memory", choices: ON_OFF,
    about: "The tab's memory under its title when you hover a tab." },
  { name: "transcriptTimes", label: "Transcript times", choices: ON_OFF,
    about: "Times beside the lines of a YouTube transcript, and in the text you copy." },
  { section: "Search shows" },
  ...[
    ["tabs", "Open tabs", "@"],
    ["commands", "Commands", ">"],
    ["workspaces", "Workspaces", ">"],
    ["apps", "Apps", null],
    ["bookmarks", "Bookmarks", "*"],
    ["history", "History", "#"],
    ["closed", "Recently closed", "<"],
  ].map(([entry, label, prefix]) => ({
    name: "search", entry, label, choices: ON_OFF,
    about: prefix
      ? `${label} in the palette's results as you type. When off, start with ${prefix} to search them.`
      : "Popular web apps such as Slack, Gmail and Notion when you type their name. The address you use comes from your history.",
  })),
  { section: "Tabs" },
  { name: "newTab", label: "Address shortcuts", choices: [["mantra", "Mantra palette"], ["zen", "Zen search"]],
    about: "What ⌘L, ⌘T and the new tab button show." },
  { name: "afterClose", label: "After closing a tab", choices: [["zen", "Zen decides"], ["last", "Last used tab"], ["parent", "Tab that opened it"]],
    about: "Which tab Mantra shows after it closes the current one." },
  { name: "duplicates", label: "Duplicate tabs", choices: [["notify", "Notice"], ["reuse", "Reuse open tab"], ["off", "Off"]],
    about: "When a new tab opens a page already open in the same container: show a toast, switch to the open tab and close the new one, or do nothing." },
  { section: "Snapshots" },
  { name: "snapshots", label: "Snapshots kept", choices: [[0, "Off"], [5, "5"], [10, "10"], [20, "20"], [50, "50"]],
    about: "Automatic snapshots of every workspace. Off stops them." },
  { name: "snapshotMinutes", label: "Snapshot every", choices: minutes([5, 15, 30, 60, 120]),
    about: "How often a snapshot is taken. One that matches the last isn't saved." },
  { section: "More" },
  { action: "openConfig", label: "Edit mantra.json", value: "Open",
    about: "Chords, aliases, chains, quickmarks and rules are set in the file." },
  { action: "copyDiagnostics", label: "Diagnostics", value: "Copy",
    about: "Versions, changed settings and recent errors, for a bug report. No addresses or tab titles." },
];

// "Cmd+Shift+K" from a key event, or null for a modifier on its own.
function shortcutText(event) {
  if (MODIFIER_KEYS.has(event.key)) return null;
  const parts = [];
  if (event.ctrlKey) parts.push("Ctrl");
  if (event.altKey) parts.push("Alt");
  if (event.shiftKey) parts.push("Shift");
  if (event.metaKey) parts.push("Cmd");
  // Letters as capitals, as macOS menus show them. parseShortcut ignores case.
  // A Russian or Greek letter is saved as the US letter on that key, so the
  // shortcut also works after you switch layouts.
  const key = typedKey(event, isLatin);
  parts.push(key.length === 1 ? key.toUpperCase() : key);
  return parts.join("+");
}

export class Settings {
  #win;
  #doc;
  #host;
  #el = null;
  #rows = []; // { def, node, value } for every row you can pick
  #at = 0;
  #recording = false;
  #busy = false;

  // host: { theme(), pretty(text), toast(text), say(text), openConfig(), copyDiagnostics() }
  constructor(win, host) {
    this.#win = win;
    this.#doc = win.document;
    this.#host = host;
    win.windowUtils.loadSheetUsingURIString(CSS_URL, win.windowUtils.AUTHOR_SHEET);
  }

  get active() {
    return !!this.#el && !this.#el.root.hidden;
  }

  open() {
    this.#build();
    const { root, body } = this.#el;
    root.className = `mantra-${this.#host.theme?.() ?? "clean"}`;
    this.#recording = false;
    this.#at = 0;
    this.#render();
    root.hidden = false;
    body.focus({ preventScroll: true });
  }

  close() {
    if (!this.active) return;
    this.#recording = false;
    this.#el.root.hidden = true;
    this.#win.gBrowser.selectedBrowser?.focus();
  }

  // A key while the card is open. Returns true when it was used.
  handleKey(event) {
    if (!this.active) return false;
    if (this.#recording) {
      this.#record(event);
      return true;
    }
    const key = typedKey(event, isLatin);
    if (event.metaKey || event.ctrlKey || event.altKey) {
      // Any shortcut closes the card and does its usual job.
      this.close();
      return false;
    }
    if (this.#busy) return true;
    switch (key) {
      case "ArrowDown": case "j": case "Tab": this.#move(event.shiftKey && key === "Tab" ? -1 : 1); break;
      case "ArrowUp": case "k": this.#move(-1); break;
      case "Home": case "g": this.#move(-Infinity); break;
      case "End": case "G": this.#move(Infinity); break;
      case "ArrowRight": case "l": this.#step(1); break;
      case "ArrowLeft": case "h": this.#step(-1); break;
      case "Enter": case " ": this.#activate(); break;
      case "Backspace": case "Delete": this.#reset(); break;
      case "Escape": this.close(); break;
    }
    return true;
  }

  #make(tag, className, text) {
    const node = this.#doc.createElementNS(HTML, tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  #build() {
    if (this.#el) return;
    const m = (tag, cls, text) => this.#make(tag, cls, text);
    const root = m("div");
    root.id = "mantra-settings";
    root.hidden = true;
    const back = m("div", "zs-back");
    const card = m("div", "zs-card");
    card.tabIndex = -1;
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-label", "Mantra settings");
    const head = m("div", "zs-head");
    head.append(m("span", "zs-title", "Settings"), m("span", "zs-hint", "←→ change   ⌫ default   esc close"));
    // The list keeps the focus and points at the current row, so a screen
    // reader reads each row you move to.
    const body = m("div", "zs-body");
    body.tabIndex = -1;
    body.setAttribute("role", "listbox");
    body.setAttribute("aria-label", "Settings");
    const foot = m("div", "zs-foot");
    const about = m("div", "zs-about");
    const fallback = m("div", "zs-default");
    foot.append(about, fallback);
    card.append(head, body, foot);
    root.append(back, card);
    this.#doc.documentElement.append(root);
    this.#el = { root, card, body, about, fallback };
    let section = "";

    for (const def of ROWS) {
      if (def.section) {
        const title = m("div", "zs-section", def.section);
        title.setAttribute("aria-hidden", "true");
        body.append(title);
        section = def.section;
        continue;
      }
      const node = m("div", "zs-row");
      node.dataset.name = def.entry ? `${def.name}.${def.entry}` : def.name ?? def.action;
      const value = m("span", "zs-value");
      node.append(m("span", "zs-label", def.label), value);
      const index = this.#rows.length;
      node.id = `mantra-settings-row-${index}`;
      node.setAttribute("role", "option");
      node.dataset.section = section;
      section = "";
      node.addEventListener("mousedown", event => {
        event.preventDefault();
        if (this.#busy || this.#recording) return;
        this.#at = index;
        this.#activate();
      });
      body.append(node);
      this.#rows.push({ def, node, value });
    }

    back.addEventListener("mousedown", event => {
      event.preventDefault();
      this.close();
    });
    card.addEventListener("mousedown", event => event.preventDefault());
    root.addEventListener("focusout", event => {
      if (this.active && !root.contains(event.relatedTarget)) this.close();
    });
  }

  // The choices for a setting, with the current value added when the file
  // has one that isn't in the list.
  #choices(def) {
    const list = def.choices.slice();
    const value = this.#value(def);
    if (!list.some(([v]) => v === value)) {
      list.push([value, String(value)]);
      if (typeof value === "number") list.sort((a, b) => a[0] - b[0]);
    }
    return list;
  }

  // A row's value. A row with an entry is one switch in a map ("search").
  #value(def, from = Config.getConfig()) {
    if (def.action) return null;
    return def.entry ? from[def.name]?.[def.entry] ?? Config.DEFAULTS[def.name][def.entry] : from[def.name];
  }

  #valueText(def, value) {
    if (def.action) return def.value;
    if (def.shortcut) return value ? this.#host.pretty(value) : "Off";
    return def.choices.find(([v]) => v === value)?.[1] ?? String(value);
  }

  #render() {
    const config = Config.getConfig();
    this.#rows.forEach(({ def, node, value }, i) => {
      const current = i === this.#at;
      node.classList.toggle("cur", current);
      node.setAttribute("aria-selected", String(current));
      node.classList.toggle("rec", current && this.#recording);
      value.replaceChildren();
      if (current && this.#recording) {
        value.append(this.#make("span", "zs-rec", def.canClear ? "Press keys · ⌫ off · esc cancel" : "Press keys · esc cancel"));
        return;
      }
      const v = this.#value(def, config);
      const text = this.#valueText(def, v);
      const isSwitch = def.choices && def.choices.length === 2 && def.choices[1][1] === "Off";
      if (isSwitch) {
        const on = v === def.choices[0][0];
        const sw = this.#make("span", on ? "zs-switch on" : "zs-switch");
        sw.setAttribute("aria-label", text);
        value.append(sw);
      } else if (def.shortcut) {
        value.append(this.#make("kbd", "", text));
      } else if (def.choices) {
        value.append(this.#make("span", "zs-arrow", "‹"), this.#make("span", "zs-choice", text), this.#make("span", "zs-arrow", "›"));
      } else {
        value.append(this.#make("span", "zs-choice", text));
      }
      node.dataset.value = def.action ? "" : String(v);
      const name = text ? `${def.label}: ${text}` : def.label;
      node.setAttribute("aria-label", [name, def.about, node.dataset.section].filter(Boolean).join(". "));
    });
    const { def, node } = this.#rows[this.#at];
    this.#el.about.textContent = def.about ?? "";
    this.#el.fallback.textContent = def.name ? `Default: ${this.#valueText(def, this.#value(def, Config.DEFAULTS))}` : "";
    node.scrollIntoView({ block: "nearest" });
    this.#el.body.setAttribute("aria-activedescendant", node.id);
  }

  #move(step) {
    const last = this.#rows.length - 1;
    this.#at = Number.isFinite(step) ? (this.#at + step + this.#rows.length) % this.#rows.length : step < 0 ? 0 : last;
    this.#render();
  }

  #activate() {
    const { def } = this.#rows[this.#at];
    if (def.action) {
      this.close();
      this.#host[def.action]?.();
    } else if (def.shortcut) {
      this.#recording = true;
      this.#render();
      this.#host.say(def.canClear ? "Press keys. Backspace turns it off, Escape cancels." : "Press keys. Escape cancels.");
    } else {
      this.#step(1);
    }
  }

  #step(direction) {
    const { def } = this.#rows[this.#at];
    if (!def.choices) return;
    const list = this.#choices(def);
    const at = list.findIndex(([v]) => v === this.#value(def));
    const next = list[(at + direction + list.length) % list.length][0];
    this.#save(def.name, next, def.entry);
  }

  // Puts back the default by taking the value out of the file.
  #reset() {
    const { def } = this.#rows[this.#at];
    if (def.name) this.#save(def.name, undefined, def.entry);
  }

  #record(event) {
    const def = this.#rows[this.#at].def;
    const plain = !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey;
    if (plain && event.key === "Escape") {
      this.#recording = false;
      this.#render();
      return;
    }
    if (plain && event.key === "Backspace" && def.canClear) {
      this.#recording = false;
      this.#save(def.name, "");
      return;
    }
    const text = shortcutText(event);
    if (!text) return; // A modifier on its own. Wait for the key.
    if (!Config.parseShortcut(text)) {
      this.#host.toast("Use ⌘, ⌃ or ⌥ with a key");
      return;
    }
    const other = def.name === "leader" ? "palette" : "leader";
    const otherValue = Config.getConfig()[other];
    if (otherValue && Config.parseShortcut(otherValue) && JSON.stringify(Config.parseShortcut(otherValue)) === JSON.stringify(Config.parseShortcut(text))) {
      this.#host.toast(`${this.#host.pretty(text)} is the ${other} key`);
      return;
    }
    this.#recording = false;
    this.#save(def.name, text);
  }

  async #save(name, value, entry) {
    this.#busy = true;
    try {
      if (entry) await Config.setConfigEntry(name, entry, value);
      else await Config.setConfigValue(name, value);
    } catch (error) {
      this.#host.toast(error?.toast ? error.message : "Can't save the setting");
      if (!error?.toast) logError("can't save a setting", error, name);
    } finally {
      this.#busy = false;
    }
    if (!this.active) return;
    if (name === "theme") this.#el.root.className = `mantra-${this.#host.theme?.() ?? "clean"}`;
    this.#render();
    const { def } = this.#rows[this.#at];
    this.#host.say(this.#valueText(def, this.#value(def)));
  }
}
