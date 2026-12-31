// Mantra palette. One per browser window, drawn in the browser UI.
// Search tabs in every workspace, commands, workspaces, history and
// bookmarks in one list. Enter runs the main action, Cmd+Enter the second,
// Cmd+K (or → at the end of the text) lists every action for the row.
// Two looks: "clean" (a compact bar that grows a one-line-per-row list as
// you type; preview on the right, ⌘Y hides it) and "terminal" (large split view,
// monospace).
// No network code. Text from pages (titles, URLs) only ever goes into
// textContent, never into markup.

import { match } from "./fuzzy.sys.mjs";
import * as Usage from "./usage.sys.mjs";
import * as Sources from "./sources.sys.mjs";
import * as Filters from "./filters.sys.mjs";
import * as Query from "./query.sys.mjs";
import * as Apps from "./apps.sys.mjs";
import * as Address from "./address.sys.mjs";
import * as Ops from "../ops.sys.mjs";
import * as Keys from "../keys.sys.mjs";
import * as Browse from "../browse.sys.mjs";
import * as Undo from "../undo.sys.mjs";
import * as Tidy from "../tidy.sys.mjs";
import { DESCRIPTIONS } from "../descriptions.sys.mjs";
import { logError } from "../health.sys.mjs";
import { setTimeout, clearTimeout } from "resource://gre/modules/Timer.sys.mjs";

const HTML = "http://www.w3.org/1999/xhtml";
const CSS_URL = new URL("palette.css", import.meta.url).href;
const SCOPES = {
  "@": { name: "Tabs", placeholder: "Search open tabs in every workspace…" },
  ">": { name: "Commands", placeholder: "Search commands…" },
  "#": { name: "History", placeholder: "Search history…" },
  "*": { name: "Bookmarks", placeholder: "Search bookmarks…" },
  "<": { name: "Closed", placeholder: "Search recently closed tabs and windows…" },
};
// The quiet word at the right of a row in the clean look.
const TYPE_WORD = { tab: "Tab", folder: "Folder", cmd: "Command", ws: "Workspace", hist: "History", book: "Bookmark", url: "Address", web: "Web search", closed: "Closed", page: "Page", dl: "Download", ext: "Extension", calc: "Calculator", split: "Split view", link: "Quicklink", glance: "Glance", app: "App" };
const KIND_LABEL = { tab: "tab", folder: "folder", cmd: "cmd", ws: "space", hist: "hist", book: "book", url: "url", web: "web", opt: "", do: "do", closed: "closed", page: "page", dl: "dl", ext: "ext", calc: "calc", split: "split", link: "link", glance: "glance", app: "app" };
const GLYPHS = {
  Tabs: "▭", Find: "⌕", Workspaces: "◫", "Split view": "◨", View: "◐", Copy: "⧉",
  "Search with": "⌕", Zen: "✦", Other: "›", Palette: "⌘", Folders: "▸", Glance: "◎", Page: "▤", Window: "▢",
  "Go to": "→", Harpoon: "⇥", Media: "♪", Quickmarks: "◆", Sessions: "▦", Tidy: "≡", Automation: "⟳",
};
// Icon tile colours, by command group or item kind. A coloured tile tells
// rows apart before you read them.
const TONES = {
  Tabs: "#3b82f6", Find: "#f59e0b", Workspaces: "#8b5cf6", "Split view": "#14b8a6", View: "#6366f1", Copy: "#22a55e",
  "Search with": "#0ea5e9", Zen: "#ec4899", Folders: "#eab308", Glance: "#06b6d4", Page: "#10b981", Window: "#64748b",
  tab: "#3b82f6", hist: "#64748b", book: "#eab308", web: "#0ea5e9", url: "#0ea5e9", link: "#0ea5e9", calc: "#f97316", app: "#8b5cf6",
  ws: "#8b5cf6", split: "#14b8a6", glance: "#06b6d4",
  "Go to": "#0284c7", Harpoon: "#ef4444", Media: "#f43f5e", Quickmarks: "#ca8a04", Sessions: "#84cc16", Tidy: "#f97316",
  Automation: "#d946ef",
};
const NEUTRAL_TONE = "#71717a";
// Clean look: the preview pane shows unless you hide it with ⌘Y.
const PREVIEW_PREF = "mantra.palette.preview";
const PLACES_DELAY_MS = 60;
const THUMB_WIDTH = 360;
const MINUTE_MS = 60000;

export function createPalette(win, host) {
  return new Palette(win, host);
}

const ago = Browse.ago;

function shortUrl(url) {
  return url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
}

function usageUrl(url) {
  return url.replace(/#.*$/, "");
}

function siteKeyword(text) {
  const keyword = /^(\S+) $/.exec(text);
  const link = keyword && Query.matchLink(keyword[1])?.link;
  return link?.needsArg ? link : null;
}

const A = (label, run, options = {}) => ({ label, run, ...options });

class Palette {
  #win;
  #doc;
  #host;
  #el = null; // DOM nodes, made on first open
  #views = [];
  #actions = null; // { item, list, query, cursor }
  #results = { sections: [], flat: [] };
  #places = null; // { query, scope, rows }
  #placesTimer = 0;
  #placesToken = 0;
  #thumbs = new WeakMap();
  #thumbToken = 0;
  #highlighted = null;
  #private = false; // a private window: nothing you pick is saved
  #restoreFocus = null;
  #openedAt = 0; // Cmd+Z only undoes changes made after this
  #busy = false; // true while a change may move focus out of the palette
  #busyTimer = null;
  #favCache = null; // { src, set }: favorite keys, rebuilt when the config changes
  #quick = null; // { text, resolved }: what a Quick Split query names
  #quickTimer = 0;
  #tabIds = new WeakMap();
  #nextTabId = 1;
  #preview = Services.prefs.getBoolPref(PREVIEW_PREF, true); // clean look: preview pane shown (⌘Y)

  constructor(win, host) {
    this.#win = win;
    this.#doc = win.document;
    this.#host = host;
    this.#private = Ops.isPrivate(win);
    Usage.load();
    Sources.defaultEngine();
    win.windowUtils.loadSheetUsingURIString(CSS_URL, win.windowUtils.AUTHOR_SHEET);
  }

  get isOpen() {
    return !!this.#el && !this.#el.root.hidden;
  }

  get destination() {
    return this.#view()?.where;
  }

  contains(node) {
    return !!this.#el && this.#el.root.contains(node);
  }

  // scope: null, "@", ">", "#" or "*". first: a step view to open on
  // instead of the search (Esc then closes the palette). engine: a site
  // search link (Query.engineLink) to start in.
  open(scope = null, first = null, { engine = null, where = null } = {}) {
    this.#build();
    this.#view()?.addressSearch?.controller.abort();
    clearTimeout(this.#placesTimer);
    this.#placesToken++;
    if (!this.isOpen) {
      const focused = this.#doc.commandDispatcher.focusedElement;
      this.#restoreFocus = !focused || focused.localName === "browser" ? null : focused;
      this.#openedAt = Date.now();
    }
    // Zen trims gURLBar.value to the host when unfocused; untrimmedValue keeps the full URL.
    const query = where === "current" ? this.#win.gURLBar.untrimmedValue || this.#win.gURLBar.value || "" : "";
    this.#views = [first ? { query: "", cursor: 0, key: null, ...first }
      : { root: true, scope, engine, where, query, cursor: 0, key: null, marked: where ? null : new Map() }];
    // The tab list starts on the tab you're on, like the sidebar.
    if (!first && scope === "@") this.#views[0].key = `tab:${this.#tabId(this.#win.gBrowser.selectedTab)}`;
    this.#actions = null;
    this.#places = null;
    this.#el.root.className = `mantra-${this.#host.theme()}`;
    this.#el.root.hidden = false;
    this.#el.input.value = this.#view().query;
    this.#render();
    this.selectQuery();
    const links = Query.load();
    if (where) {
      this.#view().linkLoad = links;
      if (query.trim()) this.#searchAddress();
      return;
    }
    Sources.defaultEngine();
    links.then(() => this.isOpen && this.#view()?.root && this.#view().query.trim() && this.#render());
    // Which app addresses you use, from local history.
    Apps.detect().then(changed => changed && this.isOpen && this.#view()?.root && this.#view().query.trim() && this.#render());
  }

  selectQuery() {
    if (this.#actions) this.#closeActions();
    this.#el.input.focus();
    this.#el.input.select();
  }

  // Site search with a Firefox engine, from "s <letter>" and "s s". With
  // text (the page's selection) the search runs at once. site: a host for
  // engines that don't know the site ("site:host" goes in front).
  searchWith(engine, { site = null, origin = null, text = "" } = {}) {
    const link = Query.engineLink(engine, site, origin);
    if (text) {
      const filled = Query.fill(link, text);
      if (filled) Sources.openUrl(this.#win, filled.url, "tab", filled.postData);
      return;
    }
    this.open(null, null, { engine: link });
  }

  // A step asked for by a command: pick from a list, type a value, or
  // confirm. Opens the palette if it is closed. See #stepView for the spec.
  step(spec) {
    const view = this.#stepView(spec);
    if (this.isOpen) this.#pushView(view);
    else this.open(null, view);
  }

  // Opens the actions for these tabs, as if you had marked them in the
  // list (sidebar browse mode uses this).
  actionsFor(tabs) {
    this.open(null);
    const marked = this.#view().marked;
    for (const tab of tabs) marked.set(`tab:${this.#tabId(tab)}`, tab);
    this.#renderMarks();
    this.#openActions();
  }

  // Draw the current list again, after an action changed what it shows.
  refresh() {
    if (this.isOpen) this.#render();
  }

  // restore: put focus back where it was before the palette opened.
  close({ restore = true } = {}) {
    if (!this.isOpen) return;
    this.#view()?.addressSearch?.controller.abort();
    clearTimeout(this.#placesTimer);
    this.#placesToken++;
    this.#stopLive();
    this.#el.root.hidden = true;
    this.#actions = null;
    this.#setHighlight(null);
    this.#views = [];
    if (!restore) return;
    const previous = this.#restoreFocus;
    this.#restoreFocus = null;
    if (previous?.isConnected) previous.focus();
    else this.#win.gBrowser.selectedBrowser.focus();
  }

  // Called by window.js for every key while the palette is open.
  // Returns true if the key was used here.
  handleKey(event) {
    // Plain keys are text. With Cmd or Ctrl, any keyboard layout works.
    const key = event.metaKey || event.ctrlKey ? Keys.typedKey(event, Keys.isLatin) : event.key;
    const meta = event.metaKey;
    const ctrl = event.ctrlKey && !event.metaKey && !event.altKey;
    const view = this.#view();
    if (meta && !event.ctrlKey && !event.altKey && key.toLowerCase() === "a") {
      if (!event.shiftKey) {
        (this.#actions ? this.#el.actsInput : this.#el.input).select();
        return true;
      }
      if (view.marked && !this.#actions) {
        if (!event.repeat) this.#markAll();
        return true;
      }
    }
    if (this.#host.isPaletteShortcut(event)) {
      if (!event.repeat) this.#toggleActions();
      return true;
    }
    if (key === "Escape") {
      if (this.#actions) this.#closeActions();
      else this.#back();
      return true;
    }
    // Cmd+Z undoes a change made while the palette is open. Older changes
    // are left to the undo command, so Cmd+Z still undoes typing otherwise.
    if (meta && !event.shiftKey && key.toLowerCase() === "z" && Undo.last(this.#win)?.at >= this.#openedAt) {
      if (!event.repeat) this.#undo();
      return true;
    }
    // Keys a step adds (⌘M in Tasks sorts by memory, for example).
    if (meta && !event.shiftKey && !this.#actions && view.keys?.[key.toLowerCase()]) {
      if (!event.repeat) view.keys[key.toLowerCase()](this.#current());
      this.#render();
      return true;
    }
    const search = view.addressSearch;
    const siteTab = key === "Tab" && !event.shiftKey && !this.#actions;
    if (siteTab) {
      let chip = search?.pending ? null : this.#current()?.chip;
      // An exact keyword can start a site search before address results arrive.
      if (search?.pending && !view.key) {
        const hit = Query.matchLink(view.query);
        if (hit?.link.needsArg && !hit.arg) chip = hit.link;
      }
      if (chip) {
        this.#setEngine(chip);
        return true;
      }
    }
    // Enter picks the latest result, and Tab may start its site search.
    if ((key === "Enter" || siteTab) && search?.pending && !this.#actions) {
      if (!event.repeat) search.pending.then(() => {
        if (this.#view() === view && view.addressSearch === search) this.handleKey(event);
      });
      return true;
    }
    // The bare bar has no row to run.
    if (key === "Enter" && this.#compact()) return true;
    // Ctrl+Enter runs the row (or action) and keeps the palette open.
    if (key === "Enter" && ctrl) {
      if (this.#actions) this.#runKeepOpen(this.#actions.item, this.#actionList()[this.#actions.cursor]);
      else if (this.#current()) this.#runKeepOpen(this.#current(), this.#current().actions()[0]);
      return true;
    }
    if (meta && !event.shiftKey && key.toLowerCase() === "y" && this.#host.theme() === "clean") {
      if (!event.repeat) this.#togglePreview();
      return true;
    }
    if (meta && event.shiftKey && key.toLowerCase() === "c" && view.root && !this.#actions) {
      this.#copyResults();
      return true;
    }
    if (meta && event.shiftKey && key === "Backspace" && !this.#actions) {
      const item = this.#current();
      if (item?.row?.visits && (item.kind === "hist" || item.kind === "book")) this.#deleteHistory(item.row.url);
      return true;
    }
    // Shift+Enter searches the web for the text, whatever row is picked.
    if (key === "Enter" && event.shiftKey && !meta && !this.#actions && view.root && view.query.trim()) {
      const item = view.engine ? this.#results.flat[0] : this.#webItem(view.query.trim());
      if (item) this.#exec(item, item.actions()[0]);
      return true;
    }
    if (key === "Enter") {
      if (this.#actions) this.#runAction(this.#actionList()[this.#actions.cursor]);
      else if (this.#markedTabs().length && !meta) this.#openActions();
      else if (meta) this.#runSecondary();
      else this.#runPrimary();
      return true;
    }
    // Tab marks the row for a bulk action and moves on (Shift+Tab moves back).
    if (view.marked && !this.#actions) {
      if (key === "Tab") {
        this.#toggleMark(this.#current());
        this.#move(event.shiftKey ? -1 : 1);
        return true;
      }
    }
    const down = key === "ArrowDown" || (ctrl && (key === "n" || key === "j")) || (key === "Tab" && !event.shiftKey);
    const up = key === "ArrowUp" || (ctrl && (key === "p" || key === "k")) || (key === "Tab" && event.shiftKey);
    if (down || up) {
      const canOpenWorkspace = view.where === "tab" && !view.scope && !view.query && !view.expanded && !this.#actions;
      if (this.#compact() || (down && canOpenWorkspace)) {
        if (down) {
          view.expanded = true;
          this.#render();
        }
        return true;
      }
      this.#move(down ? 1 : -1);
      return true;
    }
    if (key === "PageDown" || key === "PageUp") {
      this.#move(key === "PageDown" ? 8 : -8, false);
      return true;
    }
    const input = this.#actions ? this.#el.actsInput : this.#el.input;
    const atEnd = input.selectionStart === input.value.length && input.selectionEnd === input.value.length;
    if (key === "ArrowRight" && !this.#actions && atEnd && !meta && !event.shiftKey) {
      this.#openActions();
      return true;
    }
    if (key === "ArrowLeft" && this.#actions && !input.value) {
      this.#closeActions();
      return true;
    }
    if (key === "Backspace" && !this.#actions && !input.value && !meta) {
      if (view.root && view.engine) {
        view.engine = null;
        this.#queryChanged();
        return true;
      }
      if (view.root && view.scope) {
        view.scope = null;
        this.#queryChanged();
        return true;
      }
      if (!view.root) {
        this.#back();
        return true;
      }
    }
    return false;
  }

  // True while a change made here may move focus. window.js then calls
  // takeFocus when focus moves out, and doesn't close the palette.
  get busy() {
    return this.#busy;
  }

  takeFocus() {
    if (this.isOpen && !this.contains(this.#doc.commandDispatcher.focusedElement)) this.#el.input.focus();
  }

  // Keeps the palette open through a change that moves focus. Reopened tabs
  // load and take focus a moment later, and Zen goes to the address bar when
  // the last tab in a workspace closes. Both can take over half a second.
  #holdFocus() {
    this.#busy = true;
    clearTimeout(this.#busyTimer);
    setTimeout(() => this.refresh(), 300);
    this.#busyTimer = setTimeout(() => {
      this.#busy = false;
      this.takeFocus();
    }, 1000);
  }

  async #undo() {
    if (this.#actions) this.#closeActions();
    clearTimeout(this.#busyTimer);
    this.#busy = true;
    try {
      const label = await Undo.undoLast(this.#win);
      if (label) this.#host.toast(`Undone: ${label}`);
    } catch (error) {
      logError("undo failed", error);
      this.#host.toast("Couldn't undo");
    }
    this.#holdFocus();
  }

  #runKeepOpen(item, action) {
    if (action) this.#exec(item, action.flow ? action : { ...action, keep: true });
  }

  // Section: views

  #view() {
    return this.#views.at(-1);
  }

  #pushView(view) {
    this.#views.push({ query: "", cursor: 0, key: null, ...view });
    this.#actions = null;
    this.#el.input.value = this.#view().query;
    this.#render();
    this.#el.input.focus();
    this.#el.input.select();
  }

  // spec.type:
  //   "pick"    { items: () => rows, filter = true } filter: false keeps
  //             the rows in their order while text narrows them. filter:
  //             "words" does too, and shows only rows that have every word
  //             you typed, for rows that are long sentences. A row with
  //             always: true stays, whatever you type.
  //   "ask"     { value, submit(text), label(text) } one row that runs submit.
  //             verb names the row's action ("Save"). flow: true when
  //             submit opens another step.
  //   "confirm" { label(tabs), detail, tabs, run(tabs) } with an optional tab
  //             list you can trim before confirming. note(tab) adds text to
  //             a tab's row. trim: false shows the list without "Leave this
  //             tab out" (a preview, such as a new sort order). There is
  //             nothing to search, so the text field is read-only.
  // A pick can also take:
  //   sections(query) [{ title, rows }] instead of items, with headers.
  //   live { ms, tick } redraws every ms while the step is on top, after
  //             the async tick() fetches new data.
  //   note()    a line of text under the input (totals, for example).
  //   keys      { m: item => {} } ⌘ + letter runs it on the picked row.
  //   hints     [["⌘M", "sort"]], or a function that returns them, shows
  //             keys in the footer.
  // Every type takes crumb, placeholder and empty. A row is
  // { title, sub, glyph, icon, acc, color, tab, key, run, label, keep,
  //   flow, danger, stats, actions: [{ label, run, hint, keep, flow, danger }] }.
  // stats [{ text, cls, bar }] replaces acc with small columns on the right;
  // bar (0 to 1) draws a meter.
  #stepView(spec) {
    const base = { crumb: spec.crumb, placeholder: spec.placeholder, empty: spec.empty ?? "Nothing here." };
    if (spec.type === "ask") {
      return {
        ...base,
        query: spec.value ?? "",
        items: query => {
          const text = query.trim();
          if (!text) return [this.#rowItem({ key: "ask", title: spec.hint ?? "Type, then press Enter", glyph: "✎" })];
          return [this.#rowItem({ key: "ask", title: spec.label ? spec.label(text) : text, glyph: "✎", run: () => spec.submit(text), label: spec.verb ?? "Save", flow: !!spec.flow })];
        },
      };
    }
    if (spec.type === "confirm") {
      const kept = spec.tabs ? [...spec.tabs] : null;
      return {
        ...base,
        noText: true,
        placeholder: spec.placeholder ?? "Enter to confirm, Esc to go back",
        items: () => {
          const tabs = kept ? kept.filter(t => t.isConnected && !t.closing) : null;
          const empty = tabs && !tabs.length;
          const rows = [
            { key: "confirm", title: empty ? "Nothing left to do" : spec.label(tabs), sub: spec.detail ?? "", glyph: "!", kind: "do", danger: !empty, run: empty ? null : () => spec.run(tabs), label: "Confirm" },
            { key: "cancel", title: "Cancel", glyph: "↩", kind: "do", run: () => this.#back(), flow: true, label: "Cancel" },
          ];
          for (const tab of tabs ?? []) {
            const actions = [{ label: "Switch to tab", run: () => Sources.switchToTab(this.#win, tab) }];
            if (spec.trim !== false) actions.unshift({ label: "Leave this tab out", hint: "↵", keep: true, run: () => kept.splice(kept.indexOf(tab), 1) });
            rows.push({ tab, key: `confirm:${rows.length}`, acc: spec.note?.(tab), actions });
          }
          return rows.map(row => this.#rowItem(row));
        },
      };
    }
    const extra = { live: spec.live, note: spec.note, keys: spec.keys, hints: spec.hints };
    if (spec.sections) {
      return {
        ...base,
        ...extra,
        sections: query => spec.sections().map(sec => ({ title: sec.title, items: this.#filter(query, sec.rows.map(row => this.#rowItem(row)), spec.filter) })),
      };
    }
    return {
      ...base,
      ...extra,
      items: query => {
        const rows = spec.items().map(row => this.#rowItem(row));
        return this.#filter(query, rows, spec.filter);
      },
    };
  }

  #rowItem(row) {
    let item;
    if (row.tab) {
      const entry = Sources.tabs(this.#win).find(t => t.tab === row.tab) ?? { tab: row.tab, essential: false, ws: null };
      item = this.#tabItem(entry);
    } else {
      item = { kind: "opt", glyph: "›", actions: () => [] };
    }
    for (const field of ["title", "sub", "subText", "glyph", "icon", "acc", "color", "kind", "danger", "chord", "ws", "pv", "stats", "tag", "always"]) {
      if (row[field] !== undefined) item[field] = row[field];
    }
    if (row.sub !== undefined && row.subText === undefined) delete item.subText;
    item.key = row.key ?? (row.tab ? item.key : `opt:${row.title}`);
    item.usage = row.usage ?? (row.tab ? item.usage : null);
    if (row.actions) {
      const list = row.actions;
      item.actions = () => list.map(a => A(a.label, a.run, a));
    } else if (row.run) {
      item.actions = () => [A(row.label ?? "Choose", row.run, { hint: "↵", keep: row.keep, flow: row.flow, danger: row.danger })];
    }
    return item;
  }

  #back() {
    const view = this.#view();
    if (view.query) {
      view.query = "";
      this.#el.input.value = "";
      this.#queryChanged();
    } else if (view.marked?.size) {
      view.marked.clear();
      this.#render();
    } else if (view.root && view.engine) {
      view.engine = null;
      this.#queryChanged();
    } else if (view.root && view.scope) {
      view.scope = null;
      this.#queryChanged();
    } else if (this.#workspaceOpen(view)) {
      view.expanded = false;
      this.#queryChanged();
    } else if (this.#views.length > 1) {
      this.#views.pop();
      this.#el.input.value = this.#view().query;
      this.#render();
    } else {
      this.close();
    }
  }

  #onInput() {
    const view = this.#view();
    let value = this.#el.input.value;
    const { scope, engine } = view;
    const prefix = value[0];
    const canSetScope = !view.where || (view.where === "tab" && prefix === ">");
    if (view.root && !scope && !engine && canSetScope && SCOPES[prefix]) {
      view.scope = prefix;
      value = value.slice(1).trimStart();
      this.#el.input.value = value;
    }
    const link = view.root && !view.scope && !view.engine && !this.#workspaceOpen(view) && siteKeyword(value);
    if (link) {
      view.engine = link;
      value = "";
      this.#el.input.value = "";
    }
    const keepSelection = (!view.where || !!view.query.trim()) && !!value.trim() && scope === view.scope && engine === view.engine;
    view.query = value;
    this.#queryChanged(keepSelection);
  }

  #queryChanged(keepSelection = false) {
    const view = this.#view();
    if (!keepSelection) {
      view.cursor = 0;
      view.key = null;
    }
    if (view.where && !view.scope && !view.engine && !this.#workspaceOpen(view)) {
      this.#searchAddress();
      return;
    }
    if (view.addressSearch) {
      view.addressSearch.controller.abort();
      view.addressSearch = null;
    }
    this.#render();
  }

  #setEngine(link) {
    const view = this.#view();
    if (!view.root) return;
    view.scope = null;
    view.engine = link;
    this.#setQuery("");
  }

  // Clean look, main search with nothing typed: only the bar shows.
  #compact() {
    const view = this.#view();
    return this.#host.theme() === "clean" && !!view?.root && !view.scope && !view.engine && !view.query && !view.expanded
      && !this.#markedTabs().length && !this.#actions;
  }

  #workspaceOpen(view) {
    return view.where === "tab" && view.expanded && !view.scope;
  }

  #togglePreview() {
    this.#preview = !this.#preview;
    Services.prefs.setBoolPref(PREVIEW_PREF, this.#preview);
    this.#render();
  }

  #previewShown() {
    return this.#host.theme() !== "clean" || this.#preview;
  }

  #typeWord(item) {
    if (item.kind === "tab") {
      if (item.loadState) return item.acc;
      if (item.tab === this.#win.gBrowser.selectedTab) return "Current tab";
      if (item.essential) return "Essential";
      return item.ws && !item.ws.active ? `Tab · ${item.ws.name}` : "Tab";
    }
    if (item.kind === "link") return item.link?.needsArg ? "Site search" : "Quicklink";
    if (item.kind === "ws" && item.ws?.active) return "Current workspace";
    return TYPE_WORD[item.kind] ?? "";
  }

  // Section: results

  #tabId(tab) {
    let id = this.#tabIds.get(tab);
    if (!id) {
      id = this.#nextTabId++;
      this.#tabIds.set(tab, id);
    }
    return id;
  }

  #tabItem({ tab, essential, ws }, extra = {}) {
    const win = this.#win;
    const url = Sources.tabUrl(tab);
    const current = tab === win.gBrowser.selectedTab;
    const folder = tab.group?.isZenFolder ? tab.group.label : "";
    const place = [essential ? "Essentials" : ws?.name ?? "", folder].filter(Boolean).join(" › ");
    return {
      key: `tab:${this.#tabId(tab)}`,
      usage: `tab:${usageUrl(url)}`,
      kind: "tab",
      title: tab.label || url,
      sub: shortUrl(url),
      subText: Sources.siteOf(url),
      icon: Sources.iconForTab(win, tab),
      glyph: "▭",
      acc: current ? `current · ${place}` : place,
      tab,
      ws,
      essential,
      actions: () => this.#tabActions(tab, current),
      ...extra,
    };
  }

  #tabActions(tab, current) {
    const win = this.#win;
    const url = Sources.tabUrl(tab);
    const list = [A("Switch to tab", () => Sources.switchToTab(win, tab), { hint: "↵" })];
    if (!current) {
      list.push(A("Open in split view", () => this.#toastError(Sources.splitWithSelected(win, tab)), { hint: "⌘↵" }));
    }
    if (!tab.hasAttribute("zen-essential") && Sources.workspaces(win).length > 1) {
      list.push(A("Move to workspace…", () => this.#pushView(this.#moveView(tab)), { flow: true }));
    }
    list.push(
      A(tab.pinned ? "Unpin tab" : "Pin tab", () => (tab.pinned ? win.gBrowser.unpinTab(tab) : win.gBrowser.pinTab(tab)), { keep: true }),
      A(tab.muted ? "Unmute tab" : "Mute tab", () => tab.toggleMuteAudio(), { keep: true }),
      A("Copy URL", () => this.#copy(url)),
      A("Copy as Markdown link", () => this.#copy(`[${tab.label}](${url})`)),
      A("Duplicate tab", () => (win.gBrowser.selectedTab = Tidy.allowCopy(win.gBrowser.duplicateTab(tab)))),
      A("Close tab", () => {
        const undo = Undo.beforeClose(win, [tab]);
        win.gBrowser.removeTab(tab, { animate: true });
        Undo.record(win, "Close tab", undo);
      }, { keep: true, danger: true }),
    );
    return list;
  }

  #moveView(tab) {
    const win = this.#win;
    return {
      crumb: `Move "${(tab.label || "tab").slice(0, 24)}"`,
      placeholder: "Pick a workspace…",
      empty: "No other workspace.",
      items: query => this.#filter(query, Sources.workspaces(win)
        .filter(ws => ws.id !== tab.getAttribute("zen-workspace-id"))
        .map(ws => this.#workspaceItem(ws, {
          acc: ws.active ? "current" : "",
          actions: () => [A("Move here", () => {
            this.#undoable([tab], `Move tab to ${ws.name}`, () => Sources.moveTab(win, tab, ws.id));
            this.#host.toast(this.#laterHint(`Moved to ${ws.name}`));
          }, { hint: "↵" })],
        }))),
    };
  }

  #workspaceItem(ws, extra = {}) {
    const win = this.#win;
    const image = ws.icon.includes(":") ? ws.icon : "";
    return {
      key: `ws:${ws.id}`,
      usage: `ws:${ws.id}`,
      kind: "ws",
      title: ws.name,
      sub: "Workspace",
      icon: image,
      glyph: image ? "" : ws.icon || "◫",
      color: ws.color,
      acc: ws.active ? "current" : "",
      ws,
      actions: () => [
        A("Switch to workspace", () => Sources.switchWorkspace(win, ws.id), { hint: "↵" }),
        A("Move current tab here", () => {
          const tab = win.gBrowser.selectedTab;
          this.#undoable([tab], `Move tab to ${ws.name}`, () => Sources.moveTab(win, tab, ws.id));
          this.#host.toast(this.#laterHint(`Moved to ${ws.name}`));
        }, { hint: "⌘↵" }),
      ],
      ...extra,
    };
  }

  #commandItems() {
    const out = [];
    const zenCommands = new Set();
    const aliasOf = new Map(Object.entries(this.#host.config().aliases ?? {}).map(([alias, id]) => [id, alias]));
    for (const command of this.#host.commands()) {
      if (command.hidden || !this.#host.available(command)) continue;
      if (command.zen) zenCommands.add(command.zen);
      out.push({
        key: `cmd:${command.id}`,
        usage: `cmd:${command.id}`,
        kind: "cmd",
        title: command.label,
        sub: command.keywords ? `${command.group} ${command.keywords}` : command.group,
        subText: command.group,
        glyph: GLYPHS[command.group] ?? "›",
        chord: this.#host.chordFor(command.id),
        alias: aliasOf.get(command.id) ?? "",
        command,
        actions: () => [
          A("Run command", () => this.#host.runCommand(command), { hint: "↵", flow: !!command.flow }),
          A("Copy command id", () => this.#copy(command.id)),
        ],
      });
    }
    for (const action of this.#host.zenActions()) {
      if (zenCommands.has(action.commandId)) continue;
      out.push({
        key: `zen:${action.commandId}`,
        usage: `cmd:zen:${action.commandId}`,
        kind: "cmd",
        title: action.label,
        sub: "Zen",
        icon: action.icon || "",
        glyph: "✦",
        actions: () => [A("Run command", () => this.#host.runZenAction(action), { hint: "↵" })],
      });
    }
    return out;
  }

  #placeItem(row) {
    const win = this.#win;
    const kind = row.bookmarked ? "book" : "hist";
    return {
      key: `${kind}:${row.url}`,
      usage: `url:${usageUrl(row.url)}`,
      kind,
      title: row.title || shortUrl(row.url),
      sub: shortUrl(row.url),
      subText: Sources.siteOf(row.url),
      icon: Sources.pageIcon(row.url),
      glyph: row.bookmarked ? "★" : "◷",
      acc: row.bookmarked ? "bookmark" : ago(row.lastVisit),
      row,
      actions: () => [
        ...this.#navigationActions("Open", where => Sources.openUrl(win, row.url, where), {
          url: row.url,
          allowCopy: () => Tidy.allowCopy(Sources.openUrl(win, row.url, "tab", null, { allowCopy: true })),
        }),
        A("Copy URL", () => this.#copy(row.url)),
        A("Copy as Markdown link", () => this.#copy(`[${row.title || row.url}](${row.url})`)),
      ],
    };
  }

  // hit: one result of Apps.find. Adds the tab it switches to, if any, to
  // taken.
  #appItem(hit, taken) {
    const win = this.#win;
    const { app } = hit;
    const current = win.gBrowser.selectedTab;
    const hostOf = url => {
      try {
        return new URL(url).hostname;
      } catch {
        return "";
      }
    };
    const open = Sources.tabs(win)
      .filter(entry => !taken.has(entry.tab) && Apps.owns(app, hostOf(Sources.tabUrl(entry.tab))))
      .sort((a, b) => (a.tab === current) - (b.tab === current) || (b.tab.lastAccessed || 0) - (a.tab.lastAccessed || 0))[0];
    const base = {
      key: `app:${app.name}`,
      usage: `app:${app.name}`,
      kind: "app",
      title: app.name,
      positions: hit.positions,
      glyph: app.name[0],
      acc: "app",
    };
    if (open) {
      taken.add(open.tab);
      const tab = this.#tabItem(open);
      return {
        ...tab,
        ...base,
        sub: `Open tab · ${tab.subText}`,
        subText: `Open tab · ${tab.subText}`,
        pv: { title: app.name, url: Sources.tabUrl(open.tab), meta: [["Tab", open.tab.label], ["Place", tab.acc]] },
      };
    }
    const site = hit.host.replace(/^www\./, "");
    return {
      ...base,
      sub: site,
      subText: site,
      icon: hit.iconUrl ? Sources.pageIcon(hit.iconUrl) : "",
      url: hit.url,
      pv: { title: app.name, url: hit.url, meta: [["Last visit", hit.used ? ago(hit.used) : "Not visited in Zen yet"]] },
      actions: () => [
        A("Open in new tab", () => Sources.openUrl(win, hit.url, "tab"), { hint: "↵" }),
        A("Open in this tab", () => Sources.openUrl(win, hit.url, "current"), { hint: "⌘↵" }),
        A("Open in split view", () => Sources.openUrl(win, hit.url, "split")),
        A("Copy URL", () => this.#copy(hit.url)),
      ],
    };
  }

  #urlItem(url) {
    const win = this.#win;
    return {
      key: "url",
      usage: null,
      kind: "url",
      title: `Open ${shortUrl(url)}`,
      sub: url,
      glyph: "↗",
      acc: "URL",
      url,
      actions: () => [
        ...this.#navigationActions("Open", where => Sources.openUrl(win, url, where), {
          url,
          allowCopy: () => Tidy.allowCopy(Sources.openUrl(win, url, "tab", null, { allowCopy: true })),
        }),
        A("Copy URL", () => this.#copy(url)),
      ],
    };
  }

  #webItem(query) {
    const win = this.#win;
    const engine = Sources.cachedEngine();
    if (!engine) return null;
    return {
      key: "web",
      usage: null,
      kind: "web",
      title: `Search ${engine.name} for "${query}"`,
      sub: engine.name,
      glyph: "⌕",
      acc: "web",
      engineName: engine.name,
      query,
      actions: () => this.#navigationActions("Search", where => Sources.webSearch(win, query, where)),
    };
  }

  #navigationActions(verb, open, { url = null, allowCopy = null } = {}) {
    const openCopy = url && this.#host.config().duplicates === "reuse"
      ? Tidy.bestCopy(this.#win, Tidy.otherCopies(this.#win, null, {
          sameContainer: true,
          url,
          userContextId: this.#win.gBrowser.selectedTab?.userContextId ?? 0,
        }))
      : null;
    if (openCopy) {
      return [
        A("Switch to open tab", () => Sources.switchToTab(this.#win, openCopy), { hint: "↵" }),
        ...(allowCopy ? [A("Open a new copy", allowCopy, { hint: "⌘↵" })] : []),
        A(`${verb} in this tab`, () => open("current"), allowCopy ? {} : { hint: "⌘↵" }),
        A(`${verb} in split view`, () => open("split")),
      ];
    }
    const tab = A(`${verb} in new tab`, () => open("tab"));
    const current = A(`${verb} in this tab`, () => open("current"));
    const actions = this.destination === "current" ? [current, tab] : [tab, current];
    actions[0].hint = "↵";
    actions[1].hint = "⌘↵";
    return [...actions, A(`${verb} in split view`, () => open("split"))];
  }

  #searchAddress() {
    const view = this.#view();
    view.addressSearch?.controller.abort();
    const text = view.query.trim();
    if (!text) {
      view.addressSearch = null;
      this.#render();
      return;
    }
    const controller = new this.#win.AbortController();
    const search = { rows: null, pending: null, controller };
    view.addressSearch = search;
    search.pending = Promise.all([Address.search(this.#win, view.query, controller.signal), view.linkLoad]).then(([rows]) => {
      search.rows = rows;
    }, error => {
      logError("address search failed", error);
    }).then(() => {
      search.pending = null;
      if (this.#view() !== view || view.addressSearch !== search) return;
      const link = siteKeyword(view.query);
      if (link) this.#setEngine(link);
      else this.#render();
    });
  }

  #addressItem(row) {
    const open = where => {
      const { url, postData } = Address.resolve(row.result);
      if (url) Sources.openUrl(this.#win, url, where, postData);
    };
    if (row.kind === "web") {
      return {
        key: `web:${row.engine}`, kind: "web",
        title: `Search ${row.engine} for "${row.query}"`,
        glyph: "⌕", sub: row.engine, engineName: row.engine, query: row.query,
        actions: () => this.#navigationActions("Search", open),
      };
    }
    const { kind, url, title } = row;
    if (kind === "tab") {
      const entry = Sources.tabs(this.#win).find(({ tab }) =>
        Sources.tabUrl(tab) === url && tab.userContextId === this.#win.gBrowser.selectedTab.userContextId);
      if (entry) return this.#tabItem(entry);
    }
    const item = kind === "hist" || kind === "book"
      ? this.#placeItem({ url, title, bookmarked: kind === "book" })
      : { ...this.#urlItem(url), key: `url:${url}`, title: title || shortUrl(url) };
    return {
      ...item,
      actions: () => [
        ...this.#navigationActions("Open", open, {
          url,
          allowCopy: () => {
            const resolved = Address.resolve(row.result);
            if (resolved.url) Tidy.allowCopy(Sources.openUrl(this.#win, resolved.url, "tab", resolved.postData, { allowCopy: true }));
          },
        }),
        A("Copy URL", () => this.#copy(url)),
      ],
    };
  }

  #addressResults(view) {
    const rows = view.addressSearch?.rows;
    const text = view.query.trim();
    if (this.#workspaceOpen(view)) return this.#workspaceResults(text);
    if (!text && view.where === "tab") {
      if (this.#compact()) return { sections: [], empty: "" };
      return this.#workspaceResults();
    }
    if (!text) return { sections: this.#emptyResults(null), empty: "" };
    const url = !rows && Sources.fixupUrl(text);
    let items = rows ? rows.map(row => this.#addressItem(row))
      : [url ? this.#urlItem(url) : this.#webItem(text)].filter(Boolean);
    const hit = Query.matchLink(text);
    const shortcuts = hit?.link.needsArg ? [] : this.#addressShortcuts(text);
    if (hit?.link.needsArg) {
      items.unshift(this.#linkItem(hit));
    } else if (shortcuts.length) {
      items = [...shortcuts, ...items.filter(item => !shortcuts.some(shortcut => shortcut.key === item.key))];
    } else if (!/\s/.test(text)) {
      const links = new Map();
      for (const link of Query.linksStartingWith(text)) {
        if (link.needsArg && !links.has(link.engine ?? link)) links.set(link.engine ?? link, link);
        if (links.size === 3) break;
      }
      items.splice(1, 0, ...[...links.values()].map(link => this.#linkItem({ link, arg: "" })));
    }
    return { sections: [{ title: null, items }], empty: "Nothing matches." };
  }

  #addressShortcuts(text) {
    const phrase = text.toLowerCase().replace(/\s+/g, " ");
    const items = [];
    if (["settings", "preferences", "zen settings", "browser settings"].includes(phrase)) {
      items.push({ ...this.#urlItem("about:preferences"), key: "url:about:preferences", title: "Zen Settings" });
    }
    if (phrase === "settings" || phrase === "mantra settings") {
      const command = this.#commandItems().find(item => item.command?.id === "mantra.settings");
      if (command) items.push({ ...command, title: "Mantra Settings" });
    } else if (/^(?:toggle )?(?:developer|dev) ?mode$/.test(phrase)) {
      const command = this.#commandItems().find(item => item.command?.id === "ui.developerMode");
      if (command) items.push(command);
    }
    return items;
  }

  #workspaceResults(query = "") {
    const win = this.#win;
    const workspace = Sources.workspaces(win).find(ws => ws.active) ?? null;
    const current = Ops.currentTab(win);
    const rows = query ? Ops.visibleTabs(win) : Ops.sidebarRows(win);
    let initialRow = query ? null : current;
    // A collapsed folder can stand in for a current tab it hides.
    while (initialRow && !rows.includes(initialRow)) initialRow = initialRow.group;
    const initialKey = initialRow?.isZenFolder ? `folder:${initialRow.id}`
      : initialRow ? `tab:${this.#tabId(initialRow)}` : null;
    const essentials = { title: "Essentials", items: [] };
    const pinned = { title: "Pinned", items: [] };
    const unpinned = { title: "Unpinned", items: [] };
    for (const row of rows) {
      const found = query ? match(query, row.label, Sources.tabUrl(row)) : null;
      if (query && !found) continue;
      let depth = 0;
      for (let parent = row.group; parent; parent = parent.group) {
        if (parent.isZenFolder) depth++;
      }
      if (row.isZenFolder) {
        pinned.items.push(this.#folderItem(row, depth));
        continue;
      }
      const essential = row.hasAttribute("zen-essential");
      const section = essential ? essentials : row.pinned ? pinned : unpinned;
      const loadState = !row.linkedPanel || row.hasAttribute("pending") ? "Unloaded" : "Loaded";
      const acc = row === current ? `Current · ${loadState}` : loadState;
      const item = this.#tabItem({ tab: row, essential, ws: essential ? null : workspace }, { depth, loadState, acc });
      if (found) {
        const folder = row.parentElement?.closest("zen-folder");
        item.subText = [Ops.folderPath(folder), item.subText].filter(Boolean).join(" · ");
        item.positions = found.positions;
      }
      section.items.push(item);
    }
    const empty = query ? "No matching tabs in this workspace." : "No tabs in this workspace.";
    return { sections: [essentials, pinned, unpinned], initialKey, headers: true, workspaceTree: true, empty };
  }

  #folderItem(folder, depth) {
    const title = folder.label || "Folder";
    const expanded = !folder.collapsed;
    const count = Ops.folderTabs(folder).length;
    const tabs = `${count} tab${count === 1 ? "" : "s"}`;
    return {
      key: `folder:${folder.id}`, kind: "folder", title, depth, expanded,
      glyph: expanded ? "▾" : "▸", subText: tabs, acc: tabs,
      pv: { title, meta: [["Tabs", String(count)], ["State", expanded ? "Expanded" : "Collapsed"]] },
      actions: () => [A(expanded ? "Collapse folder" : "Expand folder", () => {
        folder.collapsed = expanded;
      }, { hint: "↵", keep: true })],
    };
  }

  // Section: query syntax rows (see query.sys.mjs)

  #calcItem(value, expr) {
    const result = Query.formatNumber(value);
    return {
      key: "calc",
      usage: null,
      kind: "calc",
      title: `= ${result}`,
      sub: expr,
      glyph: "=",
      acc: "calc",
      pv: { title: result, meta: [["Sum", expr]] },
      actions: () => [
        A("Copy result", () => this.#copy(result), { hint: "↵" }),
        A("Put result in the search", () => this.#setQuery(result), { hint: "⌘↵", keep: true }),
      ],
    };
  }

  // What each part of a Quick Split names. History lookups are async, so
  // the row shows a first guess and updates when they finish.
  #quickResolved(spec, text) {
    if (this.#quick?.text === text) return this.#quick.resolved;
    this.#quick = { text, resolved: null };
    clearTimeout(this.#quickTimer);
    this.#quickTimer = setTimeout(async () => {
      const resolved = await Query.resolveAll(this.#win, spec);
      if (this.#quick?.text !== text) return;
      this.#quick.resolved = resolved;
      if (this.isOpen) this.#render();
    }, PLACES_DELAY_MS);
    return null;
  }

  #splitItem(spec) {
    const win = this.#win;
    const text = this.#view().query.trim();
    const resolved = this.#quickResolved(spec, text);
    const names = spec.parts.map((part, i) => resolved ? resolved[i]?.title ?? part : Query.resolveNow(win, part)?.title ?? part);
    const all = spec.withCurrent ? [win.gBrowser.selectedTab.label, ...names] : names;
    const layout = Query.layoutFor(spec, all.length);
    const how = { vsep: "side by side", hsep: "one above the other", grid: "in a grid" }[layout];
    const run = async () => {
      const list = resolved ?? (await Query.resolveAll(win, spec));
      this.#toastError(Query.openSplit(win, spec, list, Ops.splitTabs));
    };
    const meta = all.map((name, i) => {
      const found = spec.withCurrent ? (i ? resolved?.[i - 1] : { tab: win.gBrowser.selectedTab }) : resolved?.[i];
      const what = found?.tab ? "open tab" : found?.url ? found.url : "…";
      return [`${i + 1}`, `${name} (${what})`];
    });
    return {
      key: `split:${text}`,
      usage: null,
      kind: "split",
      title: `Split: ${all.join(layout === "hsep" ? " / " : " | ")}`,
      sub: `${all.length} tabs ${how}`,
      glyph: "◨",
      acc: "split",
      pv: { title: `Split view, ${how}`, meta },
      actions: () => [A("Open in split view", run, { hint: "↵" })],
    };
  }

  #glanceItem(term) {
    const win = this.#win;
    const now = Query.resolveNow(win, term, new Set(), { tabs: false });
    const run = async () => {
      const found = await Query.resolve(win, term, new Set(), { tabs: false });
      if (found?.url) this.#toastError(Query.openGlance(win, found.url));
      else this.#host.toast("Nothing to open");
    };
    return {
      key: `glance:${term}`,
      usage: null,
      kind: "glance",
      title: `Glance: ${now?.title ?? term}`,
      sub: now?.url ?? "best history match, or a web search",
      glyph: "◎",
      acc: "glance",
      pv: { title: "Open in Glance", url: now?.url, meta: [["Text", term]] },
      actions: () => [A("Open in Glance", run, { hint: "↵" })],
    };
  }

  // chip: true when the site search is the chip (the row then only asks
  // for text). A site search row without text starts the search: Enter or
  // Tab makes it the chip.
  #linkItem({ link, arg }, chip = false) {
    const win = this.#win;
    const ready = !!arg || !link.needsArg;
    // A chip with no text yet: Enter opens the site's main page.
    const home = chip && !ready ? Query.home(link) : null;
    const title = !ready
      ? chip ? (home ? `Open ${link.name}` : `Type to search ${link.name}`) : `Search ${link.name}`
      : link.needsArg
        ? `Search ${link.name} for "${arg}"`
        : arg ? `${link.name}: ${arg}` : `Open ${link.name}`;
    const open = where => {
      const filled = Query.fill(link, arg);
      if (filled) Sources.openUrl(win, filled.url, where, filled.postData);
    };
    const sub = link.site ? `${link.engine.name}, this site only` : link.kind === "bookmark" ? link.url : link.keyword ? `${link.keyword} then space` : "";
    return {
      key: `link:${link.keyword}:${link.site ?? ""}`,
      usage: link.site ? null : `link:${link.keyword}`,
      kind: "link",
      link,
      chip: !ready && !chip ? link : null,
      title,
      sub: chip ? (home ? "or type to search" : "") : sub,
      glyph: "↗",
      icon: link.kind === "bookmark" && /^https?:/.test(link.url) ? Sources.pageIcon(link.url) : "",
      acc: link.keyword,
      pv: {
        title: link.name,
        url: home ?? (link.kind === "bookmark" ? link.url : ""),
        meta: [["Keyword", link.keyword]],
      },
      actions: () => {
        if (ready) {
          const filled = Query.fill(link, arg);
          return [
            ...this.#navigationActions("Open", open, filled ? {
              url: filled.url,
              allowCopy: () => Tidy.allowCopy(Sources.openUrl(win, filled.url, "tab", filled.postData, { allowCopy: true })),
            } : {}),
            A("Open in Glance", () => {
              if (filled) this.#toastError(Query.openGlance(win, filled.url));
            }),
          ];
        }
        if (home) {
          return this.#navigationActions("Open", where => Sources.openUrl(win, home, where), {
            url: home,
            allowCopy: () => Tidy.allowCopy(Sources.openUrl(win, home, "tab", null, { allowCopy: true })),
          });
        }
        return chip ? [] : [A(`Search ${link.name}`, () => this.#setEngine(link), { hint: "↵", keep: true })];
      },
    };
  }

  // Rows the query syntax adds: { top, sections }. top is the row that
  // goes first, sections hold the rest.
  #queryRows(query) {
    const text = query.trim();
    const value = Query.calc(text);
    if (value !== null) return { top: this.#calcItem(value, text), sections: [] };
    const out = { top: null, sections: [] };
    const spec = Query.parse(text);
    if (spec?.kind === "glance") out.top = this.#glanceItem(spec.term);
    else if (spec?.kind === "split") {
      const item = this.#splitItem(spec);
      if (spec.strong) out.top = item;
      else out.sections.push({ title: "Split view", items: [item] });
    }
    if (spec) return out;
    const links = [];
    const hit = Query.matchLink(text);
    if (hit) {
      const item = this.#linkItem(hit);
      if (hit.link.user && !out.top) out.top = item;
      else links.push(item);
    }
    if (!/\s/.test(text)) {
      for (const link of Query.linksStartingWith(text).slice(0, 3)) links.push(this.#linkItem({ link, arg: "" }));
    }
    if (links.length) out.sections.push({ title: "Quicklinks", items: links });
    return out;
  }

  // mode: the "filter" of a pick step.
  #filter(query, items, mode = true) {
    if (!query.trim()) return items;
    if (mode === "words") return this.#withWords(query, items);
    const found = items
      .map(item => {
        const found = match(query, item.title, item.sub || "");
        return found ? { ...item, positions: found.positions, score: found.score } : null;
      })
      .filter(Boolean);
    return mode === false ? found : found.sort((a, b) => b.score - a.score);
  }

  #withWords(query, items) {
    const plain = text => text.toLowerCase().replaceAll("’", "'");
    const words = plain(query).trim().split(/\s+/);
    return items.flatMap(item => {
      if (item.always) return [item];
      const title = plain(item.title);
      const at = words.map(word => title.indexOf(word));
      if (at.includes(-1)) return [];
      return [{ ...item, positions: at.flatMap((start, i) => Array.from(words[i], (_, n) => start + n)) }];
    });
  }

  #browseCtx() {
    return { win: this.#win, copy: text => this.#copy(text), toast: text => this.#host.toast(text), refresh: () => this.refresh() };
  }

  #closedItems() {
    const ctx = this.#browseCtx();
    return {
      tabs: Browse.closedTabs(this.#win).map(c => this.#rowItem(Browse.closedTabRow(ctx, c))),
      windows: Browse.closedWindows(this.#win).map(c => this.#rowItem(Browse.closedWindowRow(ctx, c))),
    };
  }

  #recency(tab) {
    const minutes = (Date.now() - (tab.lastAccessed || 0)) / MINUTE_MS;
    return minutes < 10 ? 4 : minutes < 60 ? 2 : minutes < 1440 ? 1 : 0;
  }

  #emptyResults(scope) {
    const win = this.#win;
    const allTabs = Sources.tabs(win);
    if (scope === "@") {
      const groups = [{ title: "Essentials", items: allTabs.filter(t => t.essential) }];
      for (const ws of Sources.workspaces(win)) groups.push({ title: ws.name, items: allTabs.filter(t => t.ws?.id === ws.id) });
      // Zen gives no workspace to a tab an extension opens unloaded, or to
      // any tab in a private window.
      groups.push({ title: groups.length > 1 ? "No workspace" : "Tabs", items: allTabs.filter(t => !t.essential && !t.ws) });
      return groups.map(group => ({ title: group.title, items: group.items.map(t => this.#tabItem(t)) }));
    }
    if (scope === ">") {
      const items = this.#commandItems();
      const groupOf = i => i.subText ?? i.sub;
      const groups = [...new Set(items.map(groupOf))];
      return groups.map(title => ({ title, items: items.filter(i => groupOf(i) === title) }));
    }
    if (scope === "<") {
      const closed = this.#closedItems();
      return [{ title: "Closed tabs", items: closed.tabs }, { title: "Closed windows", items: closed.windows }];
    }
    if (scope === "#" || scope === "*") {
      return [{ title: SCOPES[scope].name, items: this.#placesFor("", scope).map(row => this.#placeItem(row)) }];
    }
    const current = win.gBrowser.selectedTab;
    const commands = this.#commandItems();
    const favorites = this.#favoriteItems(commands);
    const shown = new Set(favorites.map(item => item.key));
    const recent = allTabs
      .filter(t => t.tab !== current)
      .sort((a, b) => (b.tab.lastAccessed || 0) - (a.tab.lastAccessed || 0))
      .map(t => this.#tabItem(t))
      .filter(item => !shown.has(item.key))
      .slice(0, 6);
    let suggested = commands.filter(c => !shown.has(c.key) && Usage.count(c.usage) > 0).sort((a, b) => Usage.bonus(b.usage) - Usage.bonus(a.usage));
    if (suggested.length < 5) {
      for (const id of ["tab.reopen", "split.vertical", "copy.url", "ui.compact", "tab.duplicate"]) {
        const item = commands.find(c => c.key === `cmd:${id}`);
        if (item && !shown.has(item.key) && !suggested.includes(item)) suggested.push(item);
      }
    }
    return [
      { title: "Favorites", items: favorites },
      { title: "Recent tabs", items: recent },
      { title: "Suggested commands", items: suggested.slice(0, 5) },
    ];
  }

  #placesFor(query, scope) {
    const places = this.#places;
    if (!places || places.scope !== scope) return [];
    if (places.query === query) return places.rows;
    // While the search for the new text runs, keep the last rows that still
    // match, so the list doesn't empty and refill on every key.
    if (!query.trim() || !places.query.trim()) return [];
    return places.rows.filter(row => match(query, row.title || row.url, row.url));
  }

  // A site search: the search itself first, then pages from that site
  // in history and bookmarks.
  #engineResults(link, query) {
    const text = query.trim();
    const items = [this.#linkItem({ link, arg: text }, true)];
    if (text) {
      for (const row of this.#placesFor(query, `site:${Query.linkHost(link)}`).slice(0, 8)) items.push(this.#placeItem(row));
    }
    return { sections: [{ title: null, items }], empty: "" };
  }

  // One ranked list. Sections only label the lists a scope shows with
  // nothing typed (tabs by workspace, commands by group).
  #rootResults(query, scope) {
    if ((!scope || scope === "@") && Filters.hasFilters(query)) return this.#filteredResults(query);
    if (!query.trim()) return { sections: this.#emptyResults(scope), headers: !!scope, empty: scope ? `No ${SCOPES[scope].name.toLowerCase()} yet.` : "" };
    const win = this.#win;
    // With no prefix, the "Search shows" settings pick the kinds.
    const shows = this.#host.config().search ?? {};
    const SETTING = { tab: "tabs", cmd: "commands", ws: "workspaces", closed: "closed", hist: "history", book: "bookmarks", app: "apps" };
    const want = kind => scope
      ? { "@": ["tab"], ">": ["cmd", "ws"], "#": ["hist", "book"], "*": ["book"], "<": ["closed"] }[scope].includes(kind)
      : shows[SETTING[kind]] !== false;
    const scored = [];
    const openUrls = new Set();
    const favs = this.#favKeys();
    const fav = key => (key && favs.has(key) ? 8 : 0);
    // History rows for pages already open are left out, even with tabs off.
    for (const entry of Sources.tabs(win)) openUrls.add(usageUrl(Sources.tabUrl(entry.tab)));
    // Popular apps by name. An app that is open in a tab switches to it, and
    // that tab isn't listed again.
    const appTabs = new Set();
    if (want("app")) {
      for (const hit of Apps.find(query)) {
        const item = this.#appItem(hit, appTabs);
        scored.push({ group: "Apps", score: hit.score + Usage.bonus(item.usage) + fav(item.usage), item });
      }
    }
    if (want("tab")) {
      const current = win.gBrowser.selectedTab;
      for (const entry of Sources.tabs(win)) {
        if (appTabs.has(entry.tab)) continue;
        const item = this.#tabItem(entry);
        const found = match(query, item.title, `${item.sub} ${item.acc}`);
        if (!found) continue;
        const score = found.score + 8 + this.#recency(entry.tab) + Usage.bonus(item.usage) + fav(item.usage) - (entry.tab === current ? 4 : 0);
        scored.push({ group: "Tabs", score, loose: found.loose, current: entry.tab === current, item: { ...item, positions: found.positions } });
      }
    }
    if (want("cmd")) {
      const firstWord = query.trim().toLowerCase().split(/\s+/)[0];
      const aliasId = this.#host.config().aliases?.[query.trim().toLowerCase()];
      for (const item of this.#commandItems()) {
        // Typing a command's alias puts it first.
        if (aliasId && item.command?.id === aliasId) {
          scored.push({ group: "Commands", score: 1000, item });
          continue;
        }
        const found = match(query, item.title, `${item.sub} ${item.alias}`);
        // A command with a lead word ranks low unless the search starts with it.
        const lead = item.command?.lead;
        const demote = lead && !lead.startsWith(firstWord) ? 10 : 0;
        if (found) scored.push({ group: "Commands", score: found.score + 5 + Usage.bonus(item.usage) + fav(item.usage) - demote, loose: found.loose, item: { ...item, positions: found.positions } });
      }
    }
    if (want("ws")) {
      for (const ws of Sources.workspaces(win)) {
        const item = this.#workspaceItem(ws, { title: `Go to ${ws.name}` });
        const found = match(query, item.title, "workspace space");
        if (found) scored.push({ group: "Workspaces", score: found.score + 4 + Usage.bonus(item.usage) + fav(item.usage), loose: found.loose, item: { ...item, positions: found.positions } });
      }
    }
    if (want("closed")) {
      const closed = this.#closedItems();
      for (const item of [...closed.tabs, ...closed.windows]) {
        const found = match(query, item.title, item.sub || "");
        // In the main search, a closed tab ranks below open tabs and commands.
        if (found) scored.push({ group: "Recently closed", score: found.score + (scope ? 0 : -2), loose: found.loose, place: true, url: item.pv?.url, item: { ...item, positions: found.positions } });
      }
    }
    // "about:pro" lists matching about: pages.
    const about = /^about:(\S*)$/i.exec(query.trim());
    let aboutHits = 0;
    if (!scope && about) {
      const ctx = this.#browseCtx();
      Browse.aboutPages().forEach((page, index) => {
        if (!page.name.startsWith(about[1].toLowerCase())) return;
        aboutHits++;
        // aboutPages() lists the useful pages first; keep that order.
        scored.push({ group: "Pages", score: 30 - index / 100, item: this.#rowItem(Browse.aboutRow(ctx, page)) });
      });
    }
    if (want("hist") || want("book")) {
      for (const row of this.#placesFor(query, scope)) {
        if (openUrls.has(usageUrl(row.url))) continue;
        if (!want(row.bookmarked ? "book" : "hist")) continue;
        // Old search result pages repeat the web search row. A history
        // scope still lists them.
        if (!scope && Sources.isSearchPage(row.url)) continue;
        const item = this.#placeItem(row);
        // Places finds rows our matcher doesn't; those count as loose.
        const found = match(query, item.title, row.url) ?? { score: 1, positions: [], loose: true };
        const score = found.score + Math.log2(row.visits + 1) + (row.bookmarked ? 2 : 0) + Usage.bonus(item.usage) + fav(item.usage);
        scored.push({ group: row.bookmarked ? "Bookmarks" : "History", score, loose: found.loose, place: true, url: row.url, bookmarked: row.bookmarked, item: { ...item, positions: found.positions } });
      }
    }
    scored.sort((a, b) => b.score - a.score);

    const url = scope || aboutHits ? null : Sources.fixupUrl(query);
    const syntax = scope || aboutHits ? { top: null, sections: [] } : this.#queryRows(query);
    const top = syntax.top ? [syntax.top] : url ? [this.#urlItem(url)] : [];
    const web = scope ? null : this.#webItem(query.trim());
    const hits = scored.slice(0, 40);
    // The web search goes above every hit that isn't a sure match, as in
    // Firefox's address bar: what you typed is searched unless it clearly
    // names a place or command.
    // - Never the tab you're on (switching to it does nothing).
    // - Tabs, commands, workspaces: each query term must match contiguous text.
    // - History, bookmarks, closed tabs: one word that starts part of the
    //   site name ("git" for github.com), or for a bookmark, its title.
    const terms = query.trim().toLowerCase().split(/\s+/);
    const words = terms.length;
    const named = hit => {
      if (words > 1) return false;
      const host = Sources.hostOf(hit.url ?? "");
      // Any part of the name but the ending: "slack" names app.slack.com.
      if (host.split(".").slice(0, -1).some(part => part.startsWith(terms[0]))) return true;
      return !!hit.bookmarked && (hit.item.title || "").toLowerCase().startsWith(terms[0]);
    };
    const sure = hit => !hit.current && (hit.place ? named(hit) : !hit.loose);
    let lead = 0;
    while (lead < hits.length && sure(hits[lead])) lead++;
    const items = [...top, ...syntax.sections.flatMap(s => s.items), ...hits.slice(0, lead).map(x => x.item)];
    if (web) items.push(web);
    items.push(...hits.slice(lead).map(x => x.item));
    return { sections: [{ title: null, items }], empty: "Nothing matches." };
  }

  // Tabs only, narrowed by filters (see filters.sys.mjs), then by the text.
  // Every match is listed, so "mark all" and bulk actions see all of them.
  #filteredResults(query) {
    const win = this.#win;
    const parsed = Filters.parse(query);
    const entries = Sources.tabs(win).map(entry => ({ ...entry, url: Sources.tabUrl(entry.tab) }));
    const ctx = { dupUrls: Filters.dupUrls(entries.map(e => e.url)), splitTabs: Ops.splitTabSet(win) };
    const now = Date.now();
    const scored = [];
    for (const entry of entries) {
      if (!Filters.matchesAll(parsed.filters, Filters.tabFacts(entry.tab, entry, ctx), now)) continue;
      const item = this.#tabItem(entry);
      if (!parsed.text) {
        scored.push({ score: entry.tab.lastAccessed || 0, item });
        continue;
      }
      const found = match(parsed.text, item.title, `${item.sub} ${item.acc}`);
      if (found) scored.push({ score: found.score + this.#recency(entry.tab), item: { ...item, positions: found.positions } });
    }
    scored.sort((a, b) => b.score - a.score);
    const sections = [];
    const hints = this.#filterHints(parsed, entries);
    if (hints.length) sections.push({ title: "Filters", items: hints });
    const label = Filters.describe(parsed.filters);
    sections.push({ title: label ? `Tabs · ${label} · ${scored.length}` : "Tabs", items: scored.map(x => x.item) });
    const empty = parsed.errors.length ? parsed.errors.join(". ") : "No tab matches these filters.";
    return { sections, headers: true, empty, boxTitle: label ? `Tabs · ${label}` : "" };
  }

  // Completions for the filter being typed ("is:", "ws:wo", ...). Choosing
  // one puts it in the query.
  #filterHints({ partial }, entries) {
    if (!partial) return [];
    const win = this.#win;
    const { key, value, neg } = partial;
    const squash = text => text.toLowerCase().replace(/\s+/g, "");
    let options = [];
    if (key === "is") options = Object.entries(Filters.IS_VALUES).map(([v, sub]) => [v, sub]);
    else if (key === "age") options = Object.entries(Filters.AGE_EXAMPLES);
    else if (key === "ws") options = Sources.workspaces(win).map(ws => [squash(ws.name), ws.name]);
    else if (key === "in") options = [["folder", "any folder"], ...Ops.folders(win).map(f => [squash(f.label || ""), Ops.folderPath(f)])];
    else if (key === "site") {
      const counts = new Map();
      for (const { url } of entries) {
        try {
          const host = new URL(url).host.replace(/^www\./, "");
          if (host) counts.set(host, (counts.get(host) ?? 0) + 1);
        } catch {}
      }
      options = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([host, n]) => [host, `${n} tab${n === 1 ? "" : "s"}`]);
    }
    const typed = value.toLowerCase();
    if (options.some(([v]) => v === typed)) return [];
    return options
      .filter(([v]) => v && v.startsWith(typed))
      .slice(0, 12)
      .map(([v, sub]) => {
        const token = `${neg ? "-" : ""}${key}:${v}`;
        return {
          key: `filter:${token}`,
          kind: "opt",
          title: token,
          sub,
          glyph: "⌕",
          actions: () => [A("Add filter", () => this.#setQuery(this.#view().query.replace(/\S*$/, `${token} `)), { hint: "↵", keep: true })],
        };
      });
  }

  #setQuery(text) {
    this.#el.input.value = text;
    this.#view().query = text;
    this.#queryChanged();
    this.#el.input.focus();
  }

  #computeResults() {
    const view = this.#view();
    let result;
    if (view.root && view.engine) result = this.#engineResults(view.engine, view.query);
    else if (view.where && !view.scope) result = this.#addressResults(view);
    else if (view.root) result = this.#rootResults(view.query, view.scope);
    else if (view.sections) result = { sections: view.sections(view.query), empty: view.empty, headers: true };
    else result = { sections: [{ title: null, items: view.items(view.query) }], empty: view.empty };
    result.sections = result.sections.filter(s => s.items.length);
    result.flat = result.sections.flatMap(s => s.items);
    // Keep an explicit selection through redraws. On first open, use the
    // list's starting row or the top result.
    const key = view.key ?? result.initialKey;
    if (key) {
      const index = result.flat.findIndex(item => item.key === key);
      view.cursor = Math.max(0, index);
    }
    view.cursor = Math.max(0, Math.min(view.cursor, result.flat.length - 1));
    this.#results = result;
    this.#schedulePlaces();
  }

  #schedulePlaces() {
    const view = this.#view();
    if (!view.root || (view.where && !view.engine) || view.scope === "@" || view.scope === ">") return;
    const text = view.query;
    const query = text.trim();
    const host = view.engine ? Query.linkHost(view.engine) : null;
    // A site search keeps its rows apart with a scope of its own.
    const scope = view.engine ? `site:${host}` : view.scope;
    if (!query && (!scope || view.engine)) return;
    if (view.engine && !host) return;
    // The main search asks only for what the "Search shows" settings keep.
    const shows = this.#host.config().search ?? {};
    let ask = host ? null : scope;
    if (!scope) {
      if (shows.history === false && shows.bookmarks === false) return;
      if (shows.history === false) ask = "*";
    }
    const places = this.#places;
    if (places && places.query === view.query && places.scope === scope) return;
    clearTimeout(this.#placesTimer);
    const token = ++this.#placesToken;
    this.#placesTimer = setTimeout(async () => {
      let rows = [];
      try {
        rows = await Sources.searchPlaces(query, ask, query ? 30 : 40, host);
      } catch (error) {
        logError("history search failed", error);
      }
      if (token !== this.#placesToken || this.#view() !== view || view.query !== text) return;
      this.#places = { query: text, scope, rows };
      this.#render();
    }, PLACES_DELAY_MS);
  }

  // Section: running

  #current() {
    return this.#results.flat[this.#view()?.cursor ?? 0] ?? null;
  }

  #runPrimary() {
    const item = this.#current();
    if (item) this.#exec(item, item.actions()[0]);
  }

  #runSecondary() {
    const item = this.#current();
    if (!item) return;
    const list = item.actions();
    this.#exec(item, list.find(a => a.hint === "⌘↵") ?? list[0]);
  }

  #runAction(action) {
    if (action && this.#actions) this.#exec(this.#actions.item, action);
  }

  #exec(item, action) {
    if (!action) return;
    if (item.usage && !this.#private) Usage.record(item.usage);
    const report = error => {
      logError("palette action failed", error, action.label);
      this.#host.toast(error?.toast ? error.message : `Couldn't ${action.label.toLowerCase()}`);
    };
    const run = () => {
      try {
        const result = action.run();
        return result?.catch ? result.catch(report) : result;
      } catch (error) {
        report(error);
      }
    };
    if (action.flow) {
      // A step command that finished without asking anything closes the
      // palette like any other command. Some load their list first.
      const before = this.#view();
      const finish = () => {
        if (this.isOpen && this.#view() === before) this.close();
      };
      const result = run();
      if (result?.then) result.then(finish);
      else finish();
      return;
    }
    if (action.keep) {
      this.#holdFocus();
      run();
      this.#actions = null;
      // Let Firefox finish closing or pinning before we list tabs again.
      setTimeout(() => this.isOpen && this.#render(), 0);
      this.#render();
      return;
    }
    this.close();
    run();
  }

  #copy(text) {
    Sources.copy(text);
    this.#host.toast("Copied");
  }

  #toastError(message) {
    if (message) this.#host.toast(message);
  }

  #move(step, wrap = true) {
    if (this.#actions) {
      const count = this.#actionList().length;
      if (!count) return;
      this.#actions.cursor = (this.#actions.cursor + step + count) % count;
      this.#renderActions();
      return;
    }
    const count = this.#results.flat.length;
    if (!count) return;
    const view = this.#view();
    let next = view.cursor + step;
    if (wrap) next = (next + count) % count;
    else next = Math.max(0, Math.min(count - 1, next));
    view.cursor = next;
    view.key = this.#results.flat[next].key;
    this.#renderCursor();
  }

  // Section: favorites, aliases, keys, history, copying

  #favKeys() {
    const favorites = this.#host.config().favorites ?? [];
    if (this.#favCache?.src !== favorites) this.#favCache = { src: favorites, set: new Set(favorites.map(f => f.key)) };
    return this.#favCache.set;
  }

  // Rows for the favorites, in the order they were added. A page that is
  // open shows as its tab.
  #favoriteItems(commands) {
    const win = this.#win;
    const tabs = Sources.tabs(win);
    const items = [];
    for (const fav of this.#host.config().favorites ?? []) {
      let item = null;
      if (fav.key.startsWith("cmd:")) item = commands.find(c => c.usage === fav.key);
      else if (fav.key.startsWith("ws:")) {
        const ws = Sources.workspaces(win).find(w => `ws:${w.id}` === fav.key);
        if (ws) item = this.#workspaceItem(ws, { title: `Go to ${ws.name}` });
      } else if (fav.key.startsWith("link:")) {
        const hit = Query.matchLink(fav.key.slice(5));
        if (hit) item = this.#linkItem(hit);
      } else if (fav.url) {
        const entry = tabs.find(t => usageUrl(Sources.tabUrl(t.tab)) === usageUrl(fav.url));
        item = entry ? this.#tabItem(entry) : { ...this.#urlItem(fav.url), key: `fav:${fav.key}`, usage: fav.key, title: fav.title || fav.url };
      }
      if (item) items.push(item);
    }
    return items;
  }

  // Actions every row gets in the actions panel, after its own.
  #extraActions(item) {
    const out = [];
    const command = item.kind === "cmd" ? item.command : null;
    if (command) {
      out.push(A("Assign keys…", () => this.#assignKeys(command), { keep: true }));
      if (this.#host.chordsOf(command.id).length) out.push(A("Remove keys", () => this.#removeKeys(command), { keep: true }));
      out.push(A(item.alias ? `Change alias "${item.alias}"…` : "Set alias…", () => this.#setAlias(command, item.alias), { keep: true }));
      if (item.alias) out.push(A(`Remove alias "${item.alias}"`, () => this.#saveAlias(command, item.alias, null), { keep: true }));
    }
    if ((item.kind === "hist" || item.kind === "book") && item.row?.visits) {
      out.push(A("Delete from history", () => this.#deleteHistory(item.row.url), { keep: true, danger: true, hint: "⌘⇧⌫" }));
    }
    // A command's name is fine to save from a private window, a page isn't.
    if (item.usage && (command || !this.#private)) {
      const isFav = this.#favKeys().has(item.usage);
      out.push(A(isFav ? "Remove from favorites" : "Add to favorites", () => this.#toggleFavorite(item), { keep: true }));
      if (Usage.count(item.usage)) {
        out.push(A("Reset ranking", () => {
          Usage.forget(item.usage);
          this.#host.toast("This row ranks like a new one again");
        }, { keep: true }));
      }
    }
    if (this.#results.flat.length > 1) out.push(A("Copy all results", () => this.#copyResults(), { keep: true, hint: "⌘⇧C" }));
    if (this.#host.theme() === "clean") out.push(A(this.#preview ? "Hide preview" : "Show preview", () => this.#togglePreview(), { keep: true, hint: "⌘Y" }));
    return out;
  }

  async #toggleFavorite(item) {
    const favorites = [...(this.#host.config().favorites ?? [])];
    const at = favorites.findIndex(f => f.key === item.usage);
    if (at >= 0) favorites.splice(at, 1);
    else favorites.push({ key: item.usage, title: item.title, url: this.#itemUrl(item) });
    try {
      await this.#host.setConfigValue("favorites", favorites);
      this.#host.toast(at >= 0 ? "Removed from favorites" : "Added to favorites");
    } catch (error) {
      this.#host.toast(error?.toast ? error.message : "Couldn't save favorites");
    }
    this.refresh();
  }

  #itemUrl(item) {
    return item.url || item.row?.url || (item.tab ? Sources.tabUrl(item.tab) : "") || item.pv?.url || "";
  }

  // Marked tabs, or every row in the list, as a Markdown list.
  #copyResults() {
    const marked = this.#markedTabs();
    const skip = new Set(["opt", "web", "calc", "split", "glance", "do"]);
    const rows = marked.length
      ? marked.map(tab => ({ title: tab.label, url: Sources.tabUrl(tab) }))
      : this.#results.flat.filter(item => !skip.has(item.kind)).map(item => ({ title: item.title, url: this.#itemUrl(item) }));
    if (!rows.length) {
      this.#host.toast("Nothing to copy");
      return;
    }
    const esc = text => String(text).replace(/[[\]]/g, "\\$&");
    Sources.copy(rows.map(r => (r.url ? `- [${esc(r.title || r.url)}](${r.url})` : `- ${r.title}`)).join("\n"));
    this.#host.toast(`Copied ${rows.length} ${rows.length === 1 ? "result" : "results"}`);
  }

  async #deleteHistory(url) {
    try {
      await Sources.deleteHistory(url);
      this.#host.toast("Deleted from history");
    } catch (error) {
      logError("can't delete from history", error);
      this.#host.toast("Couldn't delete from history");
    }
    this.#places = null;
    this.#render();
  }

  // Keys after the leader, as typed ("b x", "Space g") -> ["b", "x"].
  #chordParts(text) {
    const parts = text.trim().split(/\s+/).filter(Boolean).map(k => (k.toLowerCase() === "space" ? " " : k));
    if (!parts.length || parts.length > 4 || parts.some(k => k.length !== 1)) return null;
    return parts;
  }

  #assignKeys(command) {
    const lead = this.#host.leaderLabel();
    const check = text => {
      const parts = this.#chordParts(text);
      if (!parts) return { error: "Type single keys with spaces between, like b x" };
      return { parts, ...this.#host.chordClash(parts) };
    };
    this.step({
      type: "ask",
      crumb: `Keys for ${command.label}`,
      placeholder: "Keys after the leader, like b x",
      hint: `Type the keys that follow ${lead}, with spaces between`,
      label: text => {
        const c = check(text);
        if (c.error) return `Can't use: ${c.error}`;
        const replaces = c.replaces && c.id !== command.id ? ` (replaces ${c.replaces})` : "";
        return `${lead} ${text.trim()} runs ${command.label}${replaces}`;
      },
      submit: async text => {
        const c = check(text);
        if (c.error) {
          this.#host.toast(`Can't use: ${c.error}`);
          return;
        }
        const chord = c.parts.map(k => (k === " " ? "Space" : k)).join(" ");
        await this.#saveConfig(() => this.#host.setConfigEntry("keys", chord, command.id), `${lead} ${chord} runs ${command.label}`);
      },
    });
  }

  async #removeKeys(command) {
    const config = this.#host.config();
    await this.#saveConfig(async () => {
      for (const chord of this.#host.chordsOf(command.id)) {
        if (config.keys?.[chord] === command.id) await this.#host.setConfigEntry("keys", chord, undefined);
      }
      // What is left comes from the defaults: turn those off.
      for (const chord of this.#host.chordsOf(command.id)) await this.#host.setConfigEntry("keys", chord, null);
    }, `${command.label} has no keys now`);
    this.refresh();
  }

  #setAlias(command, current) {
    const aliases = this.#host.config().aliases ?? {};
    const commands = this.#host.commands();
    this.step({
      type: "ask",
      value: current ?? "",
      crumb: `Alias for ${command.label}`,
      placeholder: "A short word, like co",
      hint: "Type a short word. Typing it in the palette puts this command first.",
      label: text => {
        const word = text.trim().toLowerCase();
        if (/\s/.test(word)) return "Can't use: one word, no spaces";
        const owner = aliases[word] && aliases[word] !== command.id ? commands.find(c => c.id === aliases[word]) : null;
        return `"${word}" runs ${command.label}${owner ? ` (takes it from ${owner.label})` : ""}`;
      },
      submit: text => this.#saveAlias(command, current, text.trim().toLowerCase()),
    });
  }

  async #saveAlias(command, old, word) {
    if (word && /\s/.test(word)) {
      this.#host.toast("Can't use: one word, no spaces");
      return;
    }
    await this.#saveConfig(async () => {
      if (old && old !== word) await this.#host.setConfigEntry("aliases", old, undefined);
      if (word) await this.#host.setConfigEntry("aliases", word, command.id);
    }, word ? `"${word}" runs ${command.label}` : `Removed the alias for ${command.label}`);
    this.refresh();
  }

  async #saveConfig(write, done) {
    try {
      await write();
      this.#host.toast(done);
    } catch (error) {
      logError("can't save the config", error);
      this.#host.toast(error?.toast ? error.message : "Couldn't save the config");
    }
  }

  // Section: marks and bulk actions

  #markedTabs() {
    const marked = this.#view()?.marked;
    if (!marked) return [];
    for (const [key, tab] of marked) if (!tab.isConnected || tab.closing) marked.delete(key);
    return [...marked.values()];
  }

  #toggleMark(item) {
    const marked = this.#view().marked;
    if (!marked || item?.kind !== "tab") return;
    if (marked.has(item.key)) marked.delete(item.key);
    else marked.set(item.key, item.tab);
    this.#renderMarks();
  }

  #markAll() {
    const marked = this.#view().marked;
    const tabs = this.#results.flat.filter(item => item.kind === "tab");
    if (tabs.length && tabs.every(item => marked.has(item.key))) marked.clear();
    else for (const item of tabs) marked.set(item.key, item.tab);
    this.#renderMarks();
  }

  #clearMarks() {
    this.#view()?.marked?.clear();
  }

  #renderMarks() {
    const view = this.#view();
    const count = this.#markedTabs().length;
    this.#el.root.toggleAttribute("marking", count > 0);
    this.#el.marks.hidden = !count;
    this.#el.marks.textContent = count ? `${count} marked` : "";
    this.#el.list.querySelectorAll(".zp-row").forEach(row => {
      const item = this.#results.flat[Number(row.dataset.index)];
      // A bare undefined would flip the class instead of clearing it.
      const marked = !!(item && view.marked?.has(item.key));
      row.classList.toggle("marked", marked);
      row.setAttribute("aria-label", marked ? `${row.dataset.name}, marked` : row.dataset.name);
    });
    this.#renderFoot(this.#current());
  }

  // Runs change(), then records how to put the tabs back.
  #undoable(tabs, label, change) {
    const undo = Undo.beforeChange(this.#win, tabs);
    const result = change();
    Undo.record(this.#win, label, () => undo(result?.folders));
    return result;
  }

  // For toasts after the palette closes: names the undo chord.
  #laterHint(text) {
    const keys = this.#host.chordFor("mantra.undo");
    return keys ? `${text}. ${keys.join(" ")} undoes.` : text;
  }

  #bulkItem(tabs) {
    const n = tabs.length;
    const many = (word, count = n) => `${count} ${word}${count === 1 ? "" : "s"}`;
    const win = this.#win;
    const done = text => {
      this.#clearMarks();
      if (text) this.#host.toast(text);
    };
    return {
      key: "bulk",
      kind: "do",
      title: `${many("marked tab")}`,
      actions: () => {
        const list = [];
        const change = (label, run) => this.#undoable(tabs, label, run);
        list.push(A(`Close ${many("tab")}`, () => {
          const undo = Undo.beforeClose(win, tabs);
          const count = Ops.closeTabs(win, tabs);
          if (count) Undo.record(win, `Close ${many("tab", count)}`, undo);
          done(`Closed ${many("tab", count)}. ⌘Z undoes.`);
        }, { hint: "↵", keep: true, danger: true }));
        if (Sources.workspaces(win).length > 1) {
          list.push(A(`Move ${many("tab")} to workspace…`, () => this.#pushView(this.#stepView({
            type: "pick",
            crumb: `Move ${many("tab")}`,
            placeholder: "Pick a workspace…",
            items: () => Sources.workspaces(win).map(ws => ({
              key: `ws:${ws.id}`, kind: "ws", title: ws.name, glyph: ws.icon && !ws.icon.includes(":") ? ws.icon : "◫",
              acc: ws.active ? "current" : "", ws,
              run: async () => {
                const count = await change(`Move ${many("tab")} to ${ws.name}`, () => Ops.moveTabsToWorkspace(win, tabs, ws.id));
                done(this.#laterHint(`Moved ${many("tab", count)} to ${ws.name}`));
              },
            })),
          })), { flow: true }));
        }
        const folders = Ops.folders(win);
        if (folders.length) {
          list.push(A(`Add ${many("tab")} to folder…`, () => this.#pushView(this.#stepView({
            type: "pick",
            crumb: `Add ${many("tab")} to folder`,
            placeholder: "Pick a folder…",
            items: () => Ops.folders(win).map(folder => ({
              key: `folder:${Ops.folderPath(folder)}`, title: Ops.folderPath(folder), glyph: "▸",
              run: () => done(this.#laterHint(`Added ${many("tab", change(`Add ${many("tab")} to ${folder.label}`, () => Ops.addToFolder(win, tabs, folder)))} to ${folder.label}`)),
            })),
          })), { flow: true }));
        }
        list.push(A(`New folder with ${many("tab")}`, () => {
          const { folders } = change("New folder", () => ({ folders: [Ops.newFolder(win, tabs)].filter(Boolean) }));
          done(folders.length ? "" : "Couldn't make a folder");
        }));
        if (n >= 2) {
          list.push(A(n > 4 ? "Open the first 4 in split view" : `Open ${n} in split view`, () => done(Ops.splitTabs(win, tabs)), { hint: "⌘↵" }));
        }
        const allPinned = tabs.every(t => t.pinned);
        list.push(A(`${allPinned ? "Unpin" : "Pin"} ${many("tab")}`, () => (change(`${allPinned ? "Unpin" : "Pin"} ${many("tab")}`, () => Ops.togglePinTabs(win, tabs)), done()), { keep: true }));
        const allMuted = tabs.every(t => t.muted);
        list.push(A(`${allMuted ? "Unmute" : "Mute"} ${many("tab")}`, () => (change(`${allMuted ? "Unmute" : "Mute"} ${many("tab")}`, () => Ops.toggleMuteTabs(win, tabs)), done()), { keep: true }));
        list.push(A(`Unload ${many("tab")}`, async () => {
          await Ops.unloadTabs(win, tabs);
          done(`Unloaded ${many("tab")}`);
        }, { keep: true }));
        if (!this.#private) list.push(A(`Stash ${many("tab")}`, () => {
          const { item } = Tidy.stashAndClose(win, tabs);
          if (!item) return done("Nothing to stash: blank pages aren't saved");
          done(`Stashed ${many("tab", item.tabs.length)} as "${item.name}"`);
        }, { keep: true }));
        list.push(A(`Move ${many("tab")} to a new window`, () => done(Ops.tabsToNewWindow(win, tabs) ? "" : "Couldn't move them")));
        if (win.PlacesCommandHook?.bookmarkTabs) {
          list.push(A(`Bookmark ${many("tab")}…`, () => (win.PlacesCommandHook.bookmarkTabs(tabs), done())));
        }
        list.push(
          A(`Copy ${many("URL")}`, () => (this.#copy(tabs.map(Sources.tabUrl).join("\n")), done())),
          A("Copy as a Markdown list", () => (this.#copy(tabs.map(t => `- [${t.label}](${Sources.tabUrl(t)})`).join("\n")), done())),
          A("Clear marks", () => done(), { keep: true }),
        );
        return list;
      },
    };
  }

  // Section: actions panel

  #toggleActions() {
    if (this.#actions) this.#closeActions();
    else this.#openActions();
  }

  #openActions() {
    if (this.#compact()) return;
    const marked = this.#markedTabs();
    const item = marked.length ? this.#bulkItem(marked) : this.#current();
    if (!item) return;
    const extra = marked.length || !this.#view().root ? [] : this.#extraActions(item);
    this.#actions = { item, list: [...item.actions(), ...extra], query: "", cursor: 0 };
    this.#el.actsInput.value = "";
    this.#renderActions();
    this.#el.actsInput.focus();
  }

  #closeActions() {
    this.#actions = null;
    this.#renderActions();
    this.#el.input.focus();
  }

  #actionList() {
    const actions = this.#actions;
    if (!actions) return [];
    const query = actions.query.trim();
    if (!query) return actions.list;
    return actions.list
      .map(action => ({ action, found: match(query, action.label) }))
      .filter(x => x.found)
      // Best match first. Ties keep the panel's order (sort is stable).
      .sort((a, b) => b.found.score - a.found.score)
      .map(x => ({ ...x.action, positions: x.found.positions }));
  }

  // Section: DOM

  #make(tag, className, text) {
    const node = this.#doc.createElementNS(HTML, tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  #build() {
    if (this.#el) return;
    const m = (tag, cls, text) => this.#make(tag, cls, text);
    const root = m("div");
    root.id = "mantra-pal";
    root.hidden = true;
    const back = m("div", "zp-back");
    const box = m("div", "zp-box");
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-label", "Mantra");
    const head = m("div", "zp-head");
    const SVG = "http://www.w3.org/2000/svg";
    const lens = this.#doc.createElementNS(SVG, "svg");
    lens.setAttribute("class", "zp-lens");
    lens.setAttribute("aria-hidden", "true");
    lens.setAttribute("viewBox", "0 0 16 16");
    const ring = this.#doc.createElementNS(SVG, "circle");
    for (const [name, value] of [["cx", "7"], ["cy", "7"], ["r", "5"]]) ring.setAttribute(name, value);
    const stem = this.#doc.createElementNS(SVG, "path");
    stem.setAttribute("d", "M11 11l3.5 3.5");
    lens.append(ring, stem);
    const crumbs = m("span", "zp-crumbs");
    const scope = m("span", "zp-scope");
    const input = m("input", "zp-input");
    input.setAttribute("spellcheck", "false");
    input.setAttribute("autocomplete", "off");
    const count = m("span", "zp-count");
    const marks = m("span", "zp-marks");
    marks.hidden = true;
    const tip = m("span", "zp-tip");
    head.append(lens, crumbs, scope, input, marks, count, tip);
    const note = m("div", "zp-note");
    note.hidden = true;
    const body = m("div", "zp-body");
    const listBox = m("div", "zp-listbox");
    const list = m("div", "zp-list");
    listBox.append(list);
    const prevBox = m("div", "zp-prevbox");
    prevBox.dataset.title = "Preview";
    const prev = m("div", "zp-prev");
    prevBox.append(prev);
    const acts = m("div", "zp-acts");
    acts.hidden = true;
    const actsTitle = m("div", "zp-acts-title");
    const actsList = m("div", "zp-acts-list");
    const actsInput = m("input", "zp-acts-input");
    actsInput.setAttribute("placeholder", "Search actions…");
    actsInput.setAttribute("spellcheck", "false");
    acts.append(actsTitle, actsList, actsInput);
    this.#listField(input, list, "mantra-pal-list");
    this.#listField(actsInput, actsList, "mantra-pal-actions");
    body.append(listBox, prevBox, acts);
    const foot = m("div", "zp-foot");
    box.append(head, note, body, foot);
    root.append(back, box);
    this.#doc.documentElement.appendChild(root);
    this.#el = { root, box, head, note, crumbs, scope, input, count, marks, tip, listBox, list, prevBox, prev, acts, actsTitle, actsList, actsInput, foot };

    input.addEventListener("input", () => this.#onInput());
    actsInput.addEventListener("input", () => {
      this.#actions.query = actsInput.value;
      this.#actions.cursor = 0;
      this.#renderActions();
    });
    back.addEventListener("mousedown", event => {
      event.preventDefault();
      this.close();
    });
    // Clicks keep focus in the text field.
    for (const node of [list, actsList, foot]) node.addEventListener("mousedown", event => event.preventDefault());
    let pointerX, pointerY;
    root.addEventListener("mousemove", event => {
      // Scrolling can dispatch a mousemove while the pointer stays still.
      if (event.clientX === pointerX && event.clientY === pointerY) return;
      pointerX = event.clientX;
      pointerY = event.clientY;
      const row = event.target.closest?.(".zp-row");
      if (!row || this.#actions) return;
      const index = Number(row.dataset.index);
      if (index === this.#view().cursor) return;
      this.#view().cursor = index;
      this.#view().key = this.#results.flat[index]?.key ?? null;
      this.#renderCursor(false);
    });
    list.addEventListener("click", event => {
      const row = event.target.closest?.(".zp-row");
      if (!row) return;
      this.#view().cursor = Number(row.dataset.index);
      const item = this.#results.flat[this.#view().cursor];
      if (this.#view().marked && item?.kind === "tab" && (event.shiftKey || this.#markedTabs().length)) {
        this.#toggleMark(item);
        this.#renderCursor(false);
        return;
      }
      if (event.metaKey) this.#runSecondary();
      else this.#runPrimary();
    });
    list.addEventListener("contextmenu", event => {
      const row = event.target.closest?.(".zp-row");
      event.preventDefault();
      if (!row) return;
      this.#view().cursor = Number(row.dataset.index);
      this.#renderCursor(false);
      this.#openActions();
    });
    actsList.addEventListener("click", event => {
      const row = event.target.closest?.(".zp-act");
      if (row) this.#runAction(this.#actionList()[Number(row.dataset.index)]);
    });
    foot.addEventListener("click", event => {
      if (event.target.closest?.(".zp-actbtn")) this.#toggleActions();
    });
  }

  #render() {
    if (!this.isOpen) return;
    const theme = this.#host.theme();
    this.#el.root.className = `mantra-${theme}`;
    this.#computeResults();
    const view = this.#view();
    const el = this.#el;
    el.root.toggleAttribute("compact", this.#compact());
    el.root.toggleAttribute("preview", theme === "clean" && this.#preview);
    el.root.toggleAttribute("workspace-tree", !!this.#results.workspaceTree);
    el.tip.textContent = view.where === "tab" ? "↓ workspace tabs · > commands" : "↓ recent";

    el.crumbs.replaceChildren(...this.#views.filter(v => v.crumb).map(v => this.#make("span", "zp-crumb", v.crumb)));
    el.scope.hidden = !view.scope && !view.engine;
    el.scope.textContent = view.engine ? view.engine.name : view.scope ? (theme === "terminal" ? view.scope : SCOPES[view.scope].name) : "";
    const placeholder = view.engine ? `Search ${view.engine.name}…` : view.scope ? SCOPES[view.scope].placeholder
      : this.#workspaceOpen(view) ? "Search tabs in this workspace…"
        : view.where ? "Search or enter an address…" : "Search tabs, commands, history, or type a URL…";
    el.input.setAttribute("placeholder", view.placeholder ?? placeholder);
    const crumbText = this.#views.map(v => v.crumb).filter(Boolean).join(", ");
    el.input.setAttribute("aria-label", [crumbText, view.placeholder ?? placeholder].filter(Boolean).join(": "));
    el.input.readOnly = !!view.noText;
    el.root.toggleAttribute("notext", !!view.noText);
    // A step opened straight from a chord is the only view, so check root.
    el.head.dataset.title = this.#view().root ? "Find" : "Step";
    el.count.textContent = theme === "terminal" && view.query ? `${this.#results.flat.length}` : "";
    el.listBox.dataset.title = this.#results.boxTitle || (view.scope ? SCOPES[view.scope].name : "Results");
    el.list.setAttribute("aria-label", el.listBox.dataset.title);

    const scrollTop = view.key && this.#current()?.key === view.key ? el.list.scrollTop : 0;
    const nodes = [];
    let index = 0;
    for (const section of this.#results.sections) {
      const header = section.title && this.#results.headers && (theme === "clean" || this.#results.workspaceTree);
      if (header) {
        // Only rows may be in a list box. The first row says the section.
        const title = this.#make("div", "zp-sec", section.title);
        title.setAttribute("aria-hidden", "true");
        nodes.push(title);
      }
      section.items.forEach((item, i) => nodes.push(this.#row(item, index++, header && !i ? section.title : "")));
    }
    let empty = "";
    if (!this.#results.flat.length) {
      empty = view.query || !view.root ? this.#results.empty || "Nothing matches." : this.#results.empty;
      if (empty) nodes.push(this.#make("div", "zp-empty", empty));
    }
    this.#fillList(nodes);
    // A step's note: a strip under the input, or the list's title in the
    // terminal theme.
    const note = view.note?.() ?? "";
    el.note.hidden = !note;
    el.note.textContent = note;
    if (note && theme === "terminal") el.listBox.dataset.title = note;
    el.list.scrollTop = scrollTop;
    this.#renderCursor(this.#scrollOnRender);
    this.#renderActions();
    this.#renderMarks();
    this.#syncLive();
    this.#speak(view, note, empty);
  }

  // Section: screen readers
  //
  // The text field keeps the focus and points at the current row
  // (aria-activedescendant), so a screen reader reads each row you move to.

  #rowId = 0;
  #spoken = { view: null, empty: "" };
  #speakTimer = 0;

  #listField(input, list, id) {
    list.id = id;
    list.setAttribute("role", "listbox");
    input.setAttribute("role", "combobox");
    input.setAttribute("aria-autocomplete", "list");
    input.setAttribute("aria-haspopup", "listbox");
    input.setAttribute("aria-controls", id);
  }

  #setActiveRow(input, list, row) {
    for (const old of list.querySelectorAll("[aria-selected]")) if (old !== row) old.removeAttribute("aria-selected");
    row?.setAttribute("aria-selected", "true");
    input.setAttribute("aria-expanded", String(!!list.querySelector("[role=option]")));
    if (!row) input.removeAttribute("aria-activedescendant");
    else if (input.getAttribute("aria-activedescendant") !== row.id) input.setAttribute("aria-activedescendant", row.id);
  }

  // Puts the new rows in the list. If the current row is still there, its
  // element stays, so a list that redraws itself isn't read out each time.
  #fillList(nodes) {
    const list = this.#el.list;
    const key = this.#current()?.key;
    const old = list.querySelector(".zp-row.cur");
    const at = old && old.dataset.key === key ? nodes.findIndex(node => node.dataset.key === key) : -1;
    if (at < 0) {
      list.replaceChildren(...nodes);
      return;
    }
    const fresh = nodes[at];
    for (const { name } of [...old.attributes]) if (name !== "id" && name !== "aria-selected" && !fresh.hasAttribute(name)) old.removeAttribute(name);
    for (const { name, value } of fresh.attributes) if (name !== "id" && old.getAttribute(name) !== value) old.setAttribute(name, value);
    old.replaceChildren(...fresh.childNodes);
    for (const node of [...list.children]) if (node !== old) node.remove();
    old.before(...nodes.slice(0, at));
    old.after(...nodes.slice(at + 1));
  }

  // What a row says: its title, then the facts you'd see beside it.
  #rowName(item, section) {
    const facts = [item.title, item.subText ?? item.sub, item.alias];
    if (item.kind === "folder") facts.push(item.expanded ? "open folder" : "closed folder");
    else if (item.stats) facts.push(item.tag, ...item.stats.map(stat => stat.text));
    else facts.push(this.#view().root ? this.#typeWord(item) : item.acc);
    if (item.usage && this.#favKeys().has(item.usage)) facts.push("favorite");
    facts.push(section);
    return [...new Set(facts.filter(Boolean))].join(", ");
  }

  // Says what no row can: a new step, and that nothing matches. The wait
  // skips a list that is only empty until its results arrive.
  #speak(view, note, empty) {
    const step = view !== this.#spoken.view && !view.root;
    if (!step && empty === this.#spoken.empty) return;
    this.#win.clearTimeout(this.#speakTimer);
    this.#spoken = { view, empty };
    const text = [...(step ? [this.#el.input.getAttribute("aria-label"), note] : []), empty].filter(Boolean).join(". ");
    if (!text) return;
    this.#speakTimer = this.#win.setTimeout(() => {
      if (this.isOpen && this.#view() === view) this.#host.say(text);
    }, 250);
  }

  // Section: live steps (Tasks)

  #live = null; // { view, timer }
  #scrollOnRender = true;

  #syncLive() {
    const view = this.#view();
    if (this.#live?.view === view) return;
    this.#stopLive();
    if (!view?.live) return;
    const live = { view, timer: null, busy: false };
    live.timer = this.#win.setInterval(async () => {
      if (!this.isOpen || this.#view() !== view) return this.#stopLive();
      if (live.busy || this.#actions) return;
      live.busy = true;
      try {
        await view.live.tick();
      } catch (error) {
        logError("live step failed", error);
      }
      live.busy = false;
      if (!this.isOpen || this.#view() !== view || this.#actions) return;
      // A redraw keeps the scroll where you left it.
      const top = this.#el.list.scrollTop;
      this.#scrollOnRender = false;
      this.#render();
      this.#scrollOnRender = true;
      this.#el.list.scrollTop = top;
    }, view.live.ms);
    this.#live = live;
  }

  #stopLive() {
    if (this.#live) this.#win.clearInterval(this.#live.timer);
    this.#live = null;
  }

  #row(item, index, section) {
    const row = this.#make("div", "zp-row");
    row.dataset.index = index;
    row.dataset.key = item.key;
    row.id = `mantra-pal-row-${++this.#rowId}`;
    row.setAttribute("role", "option");
    row.dataset.name = this.#rowName(item, section);
    row.setAttribute("aria-label", row.dataset.name);
    if (item.depth) row.style.setProperty("--zp-indent", `${item.depth * 14}px`);
    if (item.loadState === "Unloaded") row.classList.add("zp-unloaded");
    if (item.kind === "folder") row.dataset.expanded = item.expanded;
    if (item.kind === "tab" && item.tab === this.#win.gBrowser.selectedTab) row.classList.add("zp-current");
    if (item.danger) row.classList.add("danger");
    const kind = this.#make("span", `zp-kind k-${item.kind}`, KIND_LABEL[item.kind] ?? item.kind);
    if (this.#view().marked) {
      row.appendChild(this.#make("span", "zp-mark", item.kind === "tab" ? "✓" : ""));
      if (this.#view().marked.has(item.key)) row.classList.add("marked");
    }
    row.append(kind, this.#icon(item, "zp-icon"), this.#marked(item.title, item.positions, "zp-title"));
    if (item.usage && this.#favKeys().has(item.usage)) row.appendChild(this.#make("span", "zp-fav", "★"));
    const sub = item.subText ?? item.sub;
    if (sub) row.appendChild(this.#make("span", "zp-sub", item.alias ? `${sub} · ${item.alias}` : sub));
    const acc = this.#make("span", "zp-acc");
    if (this.#host.theme() === "clean" && this.#view().root) {
      // A quiet type word. Keys show on the selected row only (CSS).
      acc.appendChild(this.#make("span", "zp-type", this.#typeWord(item)));
      if (item.chord) {
        const keys = this.#make("span", "zp-keys");
        for (const part of item.chord) keys.appendChild(this.#make("kbd", "", part));
        acc.appendChild(keys);
      }
    } else if (item.stats) {
      acc.classList.add("zp-stats");
      if (item.tag) acc.appendChild(this.#make("span", "zp-tag", item.tag));
      for (const stat of item.stats) {
        if (stat.bar === undefined) {
          acc.appendChild(this.#make("span", `zp-stat ${stat.cls ?? ""}`, stat.text));
          continue;
        }
        const bar = this.#make("span", "zp-meter");
        const fill = this.#make("i");
        fill.style.width = `${Math.round(Math.min(1, Math.max(0, stat.bar)) * 100)}%`;
        if (stat.bar >= 0.5) fill.classList.add("hot");
        bar.appendChild(fill);
        acc.appendChild(bar);
      }
    } else if (item.chord) {
      for (const part of item.chord) acc.appendChild(this.#make("kbd", "", part));
    } else if (item.acc) {
      if (item.color) {
        const dot = this.#make("span", "zp-dot");
        dot.style.background = item.color;
        acc.appendChild(dot);
      }
      acc.appendChild(this.#make("span", "", item.acc));
    }
    row.appendChild(acc);
    return row;
  }

  #icon(item, className) {
    const box = this.#make("span", className);
    if (item.icon) {
      const img = this.#make("img");
      img.setAttribute("alt", "");
      img.addEventListener("error", () => {
        img.remove();
        box.textContent = item.glyph || "";
      }, { once: true });
      img.src = item.icon;
      box.appendChild(img);
    } else {
      box.textContent = item.glyph || "";
    }
    if (!item.icon || !["tab", "hist", "book", "link", "app"].includes(item.kind)) {
      // Site icons stand on their own; glyphs and Zen's plain icons get a tile.
      box.setAttribute("toned", "");
      box.style.setProperty("--zp-tone", TONES[item.kind === "cmd" ? item.subText ?? item.sub : item.kind] ?? NEUTRAL_TONE);
    }
    return box;
  }

  #marked(text, positions, className) {
    const node = this.#make("span", className);
    if (!positions?.length) {
      node.textContent = text;
      return node;
    }
    const marks = new Set(positions);
    let run = "";
    let marked = false;
    const flush = () => {
      if (!run) return;
      node.appendChild(marked ? this.#make("b", "", run) : this.#doc.createTextNode(run));
      run = "";
    };
    for (let i = 0; i < text.length; i++) {
      const isMarked = marks.has(i);
      if (isMarked !== marked) {
        flush();
        marked = isMarked;
      }
      run += text[i];
    }
    flush();
    return node;
  }

  #renderCursor(scroll = true) {
    const view = this.#view();
    for (const row of this.#el.list.querySelectorAll(".zp-row.cur")) row.classList.remove("cur");
    const row = this.#el.list.querySelector(`.zp-row[data-index="${view.cursor}"]`);
    if (row) {
      row.classList.add("cur");
      const block = !view.key && this.#results.initialKey ? "center" : "nearest";
      if (scroll) row.scrollIntoView({ block });
    }
    this.#setActiveRow(this.#el.input, this.#el.list, row);
    const item = this.#compact() ? null : this.#current();
    this.#setHighlight(item?.kind === "tab" ? item.tab : null);
    // A broken preview must not stop the palette from opening and taking focus.
    try {
      this.#renderPreview(this.#previewShown() ? item : null);
    } catch (error) {
      logError("preview failed", error, item?.key);
      this.#el.prev.replaceChildren();
    }
    this.#renderFoot(item);
  }

  #setHighlight(tab) {
    if (this.#highlighted === tab) return;
    this.#highlighted?.removeAttribute("mantra-palette-target");
    this.#highlighted = tab;
    tab?.setAttribute("mantra-palette-target", "true");
  }

  #renderFoot(item) {
    const foot = this.#el.foot;
    foot.replaceChildren();
    const m = (tag, cls, text) => this.#make(tag, cls, text);
    const marked = this.#markedTabs().length;
    const list = item ? item.actions() : [];
    let primary = list[0]?.label;
    let secondary = list.find(a => a.hint === "⌘↵")?.label;
    if (marked) {
      primary = `Actions for ${marked} marked`;
      secondary = null;
    }
    if (this.#host.theme() === "terminal") {
      const hint = (keys, text) => {
        const span = m("span");
        span.append(m("b", "", keys), this.#doc.createTextNode(` ${text}`));
        foot.appendChild(span);
      };
      if (primary) hint("↵", primary.toLowerCase());
      if (secondary) hint("⌘↵", secondary.toLowerCase());
      for (const [keys, text] of this.#hints()) hint(keys, text);
      hint("⌘K", "actions");
      hint("esc", "back");
      hint("⌃n ⌃p", "move");
      // Marks and scope prefixes only work in the main search.
      if (this.#view().root && !this.destination) {
        if (!this.#view().scope || this.#view().scope === "@") hint("⇥", "mark");
        hint("@ > # * <", "tabs cmds hist bkm closed");
        hint("is: ws: site: age: in:", "filter");
      }
      return;
    }
    foot.appendChild(m("span", "zp-brand", marked ? "Marked tabs" : (item && this.#view().root && this.#typeWord(item)) || "Mantra"));
    if (primary) {
      const span = m("span", "zp-primary", primary);
      span.appendChild(m("kbd", "", "↵"));
      foot.appendChild(span);
      foot.appendChild(m("span", "zp-vr"));
    }
    for (const [keys, text] of this.#hints()) {
      const span = m("span", "zp-hint", text);
      span.appendChild(m("kbd", "", keys));
      foot.appendChild(span);
    }
    const button = m("span", "zp-actbtn", "Actions");
    button.append(m("kbd", "", "⌘"), m("kbd", "", "K"));
    foot.appendChild(button);
  }

  #hints() {
    const hints = this.#view()?.hints;
    return (typeof hints === "function" ? hints() : hints) ?? [];
  }

  #renderActions() {
    const el = this.#el;
    const actions = this.#actions;
    el.acts.hidden = !actions;
    el.root.toggleAttribute("actions-open", !!actions);
    if (!actions) return;
    el.actsTitle.textContent = actions.item.title;
    el.acts.dataset.title = `Actions · ${actions.item.title}`;
    el.actsList.setAttribute("aria-label", "Actions");
    el.actsInput.setAttribute("aria-label", `Actions for ${actions.item.title}`);
    const list = this.#actionList();
    actions.cursor = Math.max(0, Math.min(actions.cursor, list.length - 1));
    el.actsList.replaceChildren();
    list.forEach((action, index) => {
      const row = this.#make("div", "zp-act");
      row.dataset.index = index;
      row.id = `mantra-pal-row-${++this.#rowId}`;
      row.setAttribute("role", "option");
      row.setAttribute("aria-label", action.label);
      if (index === actions.cursor) row.classList.add("cur");
      if (action.danger) row.classList.add("danger");
      row.appendChild(this.#marked(action.label, action.positions, "zp-act-label"));
      if (action.hint) row.appendChild(this.#make("kbd", "zp-hint", action.hint));
      el.actsList.appendChild(row);
    });
    if (!list.length) el.actsList.appendChild(this.#make("div", "zp-empty", "No action matches."));
    const current = el.actsList.querySelector(".zp-act.cur");
    current?.scrollIntoView({ block: "nearest" });
    this.#setActiveRow(el.actsInput, el.actsList, current);
  }

  // Section: preview

  #renderPreview(item) {
    const prev = this.#el.prev;
    prev.replaceChildren();
    if (!item) return;
    const m = (tag, cls, text) => this.#make(tag, cls, text);
    const pv = m("div", "zp-pv");
    const meta = m("dl", "zp-meta");
    const add = (label, value) => {
      if (!value) return;
      meta.append(m("dt", "", label), typeof value === "string" ? m("dd", "", value) : value);
    };

    if (item.kind === "tab") {
      const tab = item.tab;
      const thumb = m("div", "zp-thumb");
      pv.appendChild(thumb);
      this.#fillThumb(tab, thumb, item);
      pv.append(m("div", "zp-pv-title", item.title), m("div", "zp-pv-url", Sources.tabUrl(tab)));
      const where = m("dd");
      if (item.ws?.color) {
        const dot = m("span", "zp-dot");
        dot.style.background = item.ws.color;
        where.appendChild(dot);
      }
      where.appendChild(this.#doc.createTextNode(item.essential ? "Essentials" : item.ws?.name ?? "This window"));
      add("Workspace", where);
      const state = [
        tab === this.#win.gBrowser.selectedTab && "current tab",
        tab.pinned && !item.essential && "pinned",
        tab.hasAttribute("soundplaying") && "playing sound",
        tab.muted && "muted",
        tab.hasAttribute("pending") && "not loaded",
        tab.splitView && "in split view",
      ].filter(Boolean).join(", ");
      add("State", state);
      add("Last used", tab === this.#win.gBrowser.selectedTab ? "now" : ago(tab.lastAccessed));
    } else if (item.kind === "cmd") {
      // Only what helps you use it: the keys and the alias. The group is
      // already on the row.
      pv.append(this.#icon(item, "zp-bigicon"), m("div", "zp-pv-title", item.title));
      const desc = DESCRIPTIONS[item.command?.id];
      if (desc) pv.appendChild(m("div", "zp-pv-desc", desc));
      if (item.chord) {
        const keys = m("dd");
        for (const part of item.chord) keys.appendChild(m("kbd", "", part));
        add("Keys", keys);
      }
      add("Alias", item.alias);
    } else if (item.kind === "ws" && item.ws) {
      pv.append(this.#icon(item, "zp-bigicon"), m("div", "zp-pv-title", item.ws.name));
      const count = Sources.tabs(this.#win).filter(t => t.ws?.id === item.ws.id).length;
      add("Tabs", String(count));
      if (item.ws.active) add("State", "current workspace");
    } else if (item.kind === "hist" || item.kind === "book") {
      const row = item.row;
      pv.append(this.#icon(item, "zp-bigicon"), m("div", "zp-pv-title", item.title), m("div", "zp-pv-url", row.url));
      add("Kind", row.bookmarked ? "Bookmark" : "History");
      add("Visits", row.visits ? String(row.visits) : "");
      add("Last visit", ago(row.lastVisit));
    } else if (item.kind === "url") {
      pv.append(this.#icon(item, "zp-bigicon"), m("div", "zp-pv-title", "Open address"), m("div", "zp-pv-url", item.url));
    } else if (item.kind === "web") {
      pv.append(this.#icon(item, "zp-bigicon"), m("div", "zp-pv-title", item.query));
      add("Engine", item.engineName);
    } else if (item.pv) {
      pv.append(this.#icon(item, "zp-bigicon"), m("div", "zp-pv-title", item.pv.title ?? item.title));
      if (item.pv.url) pv.appendChild(m("div", "zp-pv-url", item.pv.url));
      for (const [label, value] of item.pv.meta ?? []) add(label, value);
    }
    if (meta.childNodes.length) pv.appendChild(meta);
    prev.appendChild(pv);
  }

  // The preview is rebuilt on every key, so anything we already know is
  // drawn at once: an unloaded tab's icon, or the last picture of the tab
  // (taken again after 5 s and swapped in). Only a tab never pictured waits.
  // The box may not be in the page yet, so a newer preview is detected with
  // a token instead.
  async #fillThumb(tab, box, item) {
    const token = ++this.#thumbToken;
    const none = () => {
      box.classList.add("zp-nothumb");
      box.appendChild(this.#icon(item, "zp-bigicon"));
      if (tab.hasAttribute("pending")) box.appendChild(this.#make("span", "zp-nothumb-text", "Not loaded"));
    };
    const draw = bitmap => {
      const canvas = this.#make("canvas");
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      canvas.getContext("2d").drawImage(bitmap, 0, 0);
      box.replaceChildren(canvas);
      box.classList.remove("zp-nothumb");
    };
    if (!tab.linkedPanel || tab.hasAttribute("pending")) return none();
    const cached = this.#thumbs.get(tab);
    if (cached) draw(cached.bitmap);
    if (cached && Date.now() - cached.at < 5000) return;
    const bitmap = await Sources.snapshot(tab, THUMB_WIDTH);
    if (bitmap) this.#thumbs.set(tab, { bitmap, at: Date.now() });
    if (token !== this.#thumbToken) return;
    if (bitmap) draw(bitmap);
    else if (!cached) none();
  }
}
