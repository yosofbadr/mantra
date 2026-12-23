// Mantra cheat sheet: every key on one card, centred on the window.
// The window script builds the sections from the live key maps, so keys
// changed in mantra.json show here too. Type to filter, Esc or ? closes.
// No network code.

import { isLatin, typedKey } from "./keys.sys.mjs";

const CSS_URL = new URL("cheatsheet.css", import.meta.url).href;
const HTML = "http://www.w3.org/1999/xhtml";
const SCROLL_KEYS = { ArrowDown: 40, ArrowUp: -40, PageDown: "page", PageUp: "-page", Home: "top", End: "end" };
// Editing shortcuts that stay with the filter field.
const EDIT_KEYS = new Set(["a", "c", "v", "x", "z", "Backspace", "ArrowLeft", "ArrowRight"]);

export class CheatSheet {
  #win;
  #doc;
  #host;
  #sayTimer = 0;
  #el = null;

  // host: { theme(), say(text), sections() }. sections() returns
  // [{ part, title, prefix: [key], rows: [{ keys: [key], label }] }].
  constructor(win, host) {
    this.#win = win;
    this.#doc = win.document;
    this.#host = host;
    win.windowUtils.loadSheetUsingURIString(CSS_URL, win.windowUtils.AUTHOR_SHEET);
  }

  get active() {
    return !!this.#el && !this.#el.root.hidden;
  }

  toggle() {
    if (this.active) this.close();
    else this.open();
  }

  open() {
    this.#build();
    const { root, input } = this.#el;
    root.className = `mantra-${this.#host.theme?.() ?? "clean"}`;
    this.#fill(this.#host.sections());
    input.value = "";
    this.#filter();
    root.hidden = false;
    input.focus({ preventScroll: true });
  }

  close() {
    if (!this.active) return;
    this.#el.root.hidden = true;
    this.#win.gBrowser.selectedBrowser?.focus();
  }

  // A key while the sheet is open. Returns true when it was used. Other
  // keys type into the filter field.
  handleKey(event) {
    if (!this.active) return false;
    const { key } = event;
    const { input, body } = this.#el;
    if (event.metaKey || event.ctrlKey || event.altKey) {
      if (event.metaKey && !event.ctrlKey && !event.altKey && EDIT_KEYS.has(typedKey(event, isLatin))) return false;
      // Any other shortcut closes the sheet and does its usual job.
      this.close();
      return false;
    }
    if (key === "Escape") {
      if (input.value) {
        input.value = "";
        this.#filter();
      } else this.close();
      return true;
    }
    if (key === "?" && !input.value) {
      this.close();
      return true;
    }
    const scroll = SCROLL_KEYS[key];
    if (scroll !== undefined) {
      const page = body.clientHeight - 40;
      if (scroll === "top") body.scrollTop = 0;
      else if (scroll === "end") body.scrollTop = body.scrollHeight;
      else if (scroll === "page") body.scrollTop += page;
      else if (scroll === "-page") body.scrollTop -= page;
      else body.scrollTop += scroll;
      return true;
    }
    return false;
  }

  #make(tag, className, text) {
    const node = this.#doc.createElementNS(HTML, tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  #keys(keys, className = "zc-keys") {
    const box = this.#make("span", className);
    for (const key of keys) box.append(this.#make("kbd", key === "␣" ? "zc-space" : "", key));
    return box;
  }

  #build() {
    if (this.#el) return;
    const m = (tag, cls, text) => this.#make(tag, cls, text);
    const root = m("div");
    root.id = "mantra-cheat";
    root.hidden = true;
    const back = m("div", "zc-back");
    const card = m("div", "zc-card");
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-label", "Keyboard shortcuts");
    const head = m("div", "zc-head");
    const title = m("span", "zc-title", "Keyboard shortcuts");
    const input = m("input", "zc-input");
    input.placeholder = "Filter…";
    input.setAttribute("aria-label", "Filter shortcuts");
    const hint = m("span", "zc-hint", "esc close");
    head.append(title, input, hint);
    const body = m("div", "zc-body");
    const empty = m("div", "zc-empty", "No shortcuts match");
    card.append(head, body, empty);
    root.append(back, card);
    this.#doc.documentElement.append(root);
    this.#el = { root, input, body, empty };

    back.addEventListener("mousedown", event => {
      event.preventDefault();
      this.close();
    });
    // Clicks on the card keep focus in the filter field, so it stays open.
    card.addEventListener("mousedown", event => {
      if (event.target !== input) event.preventDefault();
    });
    input.addEventListener("input", () => this.#filter());
    root.addEventListener("focusout", event => {
      if (this.active && !root.contains(event.relatedTarget)) this.close();
    });
  }

  #fill(sections) {
    const { body } = this.#el;
    body.replaceChildren();
    let part = null;
    let cols = null;
    for (const section of sections) {
      if (!section.rows.length) continue;
      if (section.part !== part) {
        part = section.part;
        const wrap = this.#make("div", "zc-part");
        wrap.append(this.#make("div", "zc-part-title", part));
        cols = this.#make("div", "zc-cols");
        wrap.append(cols);
        body.append(wrap);
      }
      const box = this.#make("div", "zc-section");
      const head = this.#make("div", "zc-section-title");
      head.append(this.#make("span", "", section.title));
      if (section.prefix?.length) head.append(this.#keys(section.prefix, "zc-prefix"));
      box.append(head);
      const groupText = `${section.title} ${(section.prefix ?? []).join(" ")}`.toLowerCase();
      for (const row of section.rows) {
        const line = this.#make("div", "zc-row");
        line.append(this.#keys(row.keys), this.#make("span", "zc-label", row.label));
        line.dataset.text = `${row.keys.join(" ")} ${row.label}`.toLowerCase();
        line.dataset.group = groupText;
        box.append(line);
      }
      cols.append(box);
    }
    body.scrollTop = 0;
  }

  // Every word must be in the row's keys, label or section title.
  #filter() {
    const { input, body, empty } = this.#el;
    const words = input.value.toLowerCase().split(/\s+/).filter(Boolean);
    let shown = 0;
    for (const part of body.children) {
      let partShown = 0;
      for (const section of part.querySelectorAll(".zc-section")) {
        let sectionShown = 0;
        for (const row of section.querySelectorAll(".zc-row")) {
          const text = `${row.dataset.text} ${row.dataset.group}`;
          const hit = words.every(word => text.includes(word));
          row.hidden = !hit;
          if (hit) sectionShown++;
        }
        section.hidden = !sectionShown;
        partShown += sectionShown;
      }
      part.hidden = !partShown;
      shown += partShown;
    }
    empty.hidden = shown > 0;
    // Waits for a pause in typing.
    this.#win.clearTimeout(this.#sayTimer);
    if (words.length) {
      this.#sayTimer = this.#win.setTimeout(() => this.active && this.#host.say(shown ? `${shown} ${shown === 1 ? "shortcut" : "shortcuts"}` : empty.textContent), 300);
    }
    body.scrollTop = 0;
  }
}
