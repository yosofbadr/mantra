// Mantra sidebar browse mode: move through the sidebar's tabs and folders
// with keys, like a file tree. j and k move a highlight (counts
// work as in vim: 4j), relative numbers show how far each row is, and keys
// act on the highlighted row or on the rows you selected. Enter opens the
// tab, r loads it without leaving, Esc goes back to the tab you started on.
// No network code.

import * as Ops from "./ops.sys.mjs";
import * as Undo from "./undo.sys.mjs";
import * as Move from "./movement.sys.mjs";
import * as Keys from "./keys.sys.mjs";
import * as Sources from "./palette/sources.sys.mjs";
import { ago } from "./browse.sys.mjs";

const HTML = "http://www.w3.org/1999/xhtml";
// Attributes Mantra puts on rows while browsing. Removed on leave.
const HL = "mantra-hl";
const SEL = "mantra-sel";
const YANK = "mantra-yank";
const REL = "mantra-rel";
// Folder attributes that change which rows are shown.
const ROW_ATTRS = ["collapsed", "folder-active", "collapsedpinnedtabs"];

function live(el) {
  return !!el && el.isConnected && !el.closing;
}

function isFolder(el) {
  return el?.localName === "zen-folder";
}

function isTab(el) {
  return el?.localName === "tab";
}

// The element that shows a row's number: the tab's content box, or the
// folder's label.
function numberBox(el) {
  if (isTab(el)) return el.querySelector(".tab-content");
  if (isFolder(el)) return el.querySelector(":scope > .tab-group-label-container");
  return null;
}

function folderOf(tab) {
  return tab?.group?.isZenFolder ? tab.group : null;
}

// Keys that act on the highlighted row, so they do nothing in an empty
// workspace.
// Every plain key handleKey uses, for other keyboard layouts.
const BROWSE_KEYS = "jkJKGgzm'olhHLvxrypPau/?MRc0123456789";
const NEEDS_ROW = new Set(["<Enter>", "o", "l", "<Right>", "h", "<Left>", "J", "K", "v", "x", "r", "y", "a"]);

export class BrowseMode {
  #win;
  #doc;
  #host;
  #active = false;
  #rows = [];
  #switchedAt = 0; // when H or L last changed the workspace
  #at = null; // the highlighted row (an element, so it follows moves)
  #index = 0; // its index, for when it disappears
  #selected = new Set();
  #yanked = [];
  #count = "";
  #pending = null; // "g", "z", "m" or "'"
  #original = null;
  #showedSidebar = null;
  #touched = new Set();
  #numbered = new Set();
  #hud = null;
  #spoken = null; // what screen readers heard last: { row, state }
  #hudTimer = 0;
  #help = false;
  #frame = 0;
  #observer = null;
  #listeners = null;
  #preview = null; // the card beside the highlighted tab
  #previewTimer = 0;
  #previewToken = 0;
  #previewRow = null; // the row the card shows
  #thumbs = new WeakMap(); // tab -> { bitmap, at }
  #confirm = null; // the folder x asked to delete
  #confirmAt = 0; // the picked choice on its card
  #confirmCard = null;

  // host: { toast(text), say(text), run(id), openActions(tabs), keysFor(id), numbers(),
  //         preview(), togglePreview() }
  constructor(win, host) {
    this.#win = win;
    this.#doc = win.document;
    this.#host = host;
  }

  get active() {
    return this.#active;
  }

  // Section: enter and leave

  enter() {
    if (this.#active) return;
    const win = this.#win;
    this.#active = true;
    this.#original = Ops.currentTab(win);
    this.#selected.clear();
    this.#count = "";
    this.#pending = null;
    this.#switchedAt = 0;
    this.#help = false;
    this.#rows = this.#computeRows();
    this.#at = this.#rowFor(this.#original) ?? this.#firstLoose();
    this.#showSidebar();
    this.#doc.documentElement.setAttribute("mantra-browse", "");
    this.#holdFocus();
    this.#listen();
    this.#render();
  }

  // restore: go back to the tab you started on. focusPage: give the keys
  // back to the page.
  leave({ restore = false, focusPage = true } = {}) {
    if (!this.#active) return;
    this.#active = false;
    const win = this.#win;
    this.#unlisten();
    win.cancelAnimationFrame(this.#frame);
    for (const el of this.#touched) {
      el.removeAttribute(HL);
      el.removeAttribute(SEL);
      el.removeAttribute(YANK);
    }
    for (const box of this.#numbered) box.removeAttribute(REL);
    this.#touched.clear();
    this.#numbered.clear();
    this.#selected.clear();
    this.#yanked = [];
    this.#rows = [];
    this.#at = null;
    this.#spoken = null;
    this.#doc.documentElement.removeAttribute("mantra-browse");
    if (this.#hud) this.#hud.hidden = true;
    this.#hidePreview();
    this.#closeConfirm();
    if (this.#showedSidebar) {
      this.#showedSidebar.removeAttribute("zen-user-show");
      this.#showedSidebar = null;
    }
    const original = this.#original;
    this.#original = null;
    if (restore && live(original) && original !== win.gBrowser.selectedTab) {
      Sources.switchToTab(win, original).finally(() => focusPage && win.gBrowser.selectedBrowser.focus());
      return;
    }
    if (focusPage) win.gBrowser.selectedBrowser.focus();
  }

  // In compact mode the sidebar may be hidden. Show it while browsing.
  #showSidebar() {
    const root = this.#doc.documentElement;
    if (root.getAttribute("zen-compact-mode") !== "true") return;
    const sidebar = this.#win.gZenCompactModeManager?.sidebar ?? this.#doc.getElementById("navigator-toolbox");
    if (!sidebar || sidebar.hasAttribute("zen-user-show")) return;
    sidebar.setAttribute("zen-user-show", "true");
    this.#showedSidebar = sidebar;
  }

  // Keys go to the browser window, not the page, while browsing.
  #holdFocus() {
    const { gBrowser } = this.#win;
    gBrowser.selectedBrowser.blur();
    const focused = this.#doc.commandDispatcher.focusedElement;
    if (focused?.localName === "browser") focused.blur();
    else if (focused?.closest?.("#urlbar")) this.#win.gURLBar.blur();
  }

  #listen() {
    const win = this.#win;
    const box = win.gBrowser.tabContainer;
    const later = () => this.#schedule();
    const onSelect = () => {
      this.#holdFocus();
      this.#schedule();
    };
    // Leave on a click outside the help box: a click on a tab then selects
    // it as usual, a click on the page gives it the keys. Leave when focus
    // goes to a text field. Switching tabs focuses the new page, so focus on
    // a page is taken back instead. So is focus on the address bar right
    // after H or L: Zen puts it there when the workspace is empty.
    const onMouseDown = event => {
      const t = event.originalTarget;
      if (!this.#hud?.contains(t) && !this.#confirmCard?.contains(t)) this.leave({ focusPage: false });
    };
    const onFocus = event => {
      const t = event.originalTarget;
      const zenMovedIt = t?.closest?.("#urlbar") && Date.now() - this.#switchedAt < 1000;
      if (t?.localName === "browser" || zenMovedIt) {
        win.setTimeout(() => this.#active && this.#holdFocus(), 0);
      } else if (t?.localName === "input" || t?.localName === "textarea" || t?.isContentEditable || t?.closest?.("#urlbar")) {
        this.leave({ focusPage: false });
      }
    };
    const onDeactivate = () => this.leave({ focusPage: false });
    this.#listeners = [
      [box, "TabOpen", later], [box, "TabClose", later], [box, "TabMove", later],
      [box, "TabGroupMoved", later], [box, "TabSelect", onSelect], [box, "TabPinned", later], [box, "TabUnpinned", later],
      [win, "mousedown", onMouseDown, true], [win, "focusin", onFocus, true], [win, "deactivate", onDeactivate],
    ];
    for (const [target, type, fn, capture] of this.#listeners) target.addEventListener(type, fn, !!capture);
    this.#observer = new win.MutationObserver(later);
    this.#observer.observe(box, { subtree: true, attributes: true, attributeFilter: ROW_ATTRS });
    this.#workspaceListener = later;
    try {
      win.gZenWorkspaces?.addChangeListeners?.(later);
    } catch {}
  }

  #workspaceListener = null;

  #unlisten() {
    for (const [target, type, fn, capture] of this.#listeners ?? []) target.removeEventListener(type, fn, !!capture);
    this.#listeners = null;
    this.#observer?.disconnect();
    this.#observer = null;
    try {
      if (this.#workspaceListener) this.#win.gZenWorkspaces?.removeChangeListeners?.(this.#workspaceListener);
    } catch {}
    this.#workspaceListener = null;
  }

  // One update per frame, however many tabs changed.
  #schedule() {
    if (!this.#active) return;
    this.#win.cancelAnimationFrame(this.#frame);
    this.#frame = this.#win.requestAnimationFrame(() => this.#refresh());
  }

  // Draw again, after a setting changed.
  redraw() {
    this.#schedule();
  }

  #refresh() {
    if (!this.#active) return;
    this.#rows = this.#computeRows();
    if (!this.#rows.length) {
      // H and L can pass through an empty workspace.
      this.#at = null;
      if (this.#switchedAt) this.#render();
      else this.leave({ focusPage: true });
      return;
    }
    if (!this.#rows.includes(this.#at)) {
      this.#at = this.#rows[Math.min(this.#index, this.#rows.length - 1)];
    }
    for (const el of this.#selected) if (!live(el)) this.#selected.delete(el);
    this.#yanked = this.#yanked.filter(live);
    this.#render();
  }

  // Section: rows

  // Tabs and folders of the workspace on screen, in sidebar order:
  // essentials, pinned tabs and folders, then the other tabs. Tabs inside a
  // collapsed folder are left out, except the one Zen keeps showing.
  #computeRows() {
    return Ops.sidebarRows(this.#win);
  }

  // The row for a tab: the tab, or the collapsed folder it is in.
  #rowFor(tab) {
    if (!tab) return null;
    if (this.#rows.includes(tab)) return tab;
    for (let f = folderOf(tab); f; f = folderOf(f)) if (this.#rows.includes(f)) return f;
    return null;
  }

  #firstLoose() {
    return this.#rows.find(r => isTab(r) && !r.pinned && !r.hasAttribute("zen-essential")) ?? this.#rows[0] ?? null;
  }

  #hiIndex() {
    const i = this.#rows.indexOf(this.#at);
    return i < 0 ? 0 : i;
  }

  #go(index) {
    if (!this.#rows.length) return;
    this.#at = this.#rows[Math.max(0, Math.min(this.#rows.length - 1, index))];
  }

  // The rows a key acts on: the selected ones, else `count` rows from the
  // highlight down.
  #targets(count = 1) {
    if (this.#selected.size) return this.#rows.filter(r => this.#selected.has(r));
    const i = this.#hiIndex();
    return this.#rows.slice(i, i + count);
  }

  // Section: drawing

  #render() {
    const hi = this.#hiIndex();
    this.#index = hi;
    const keep = new Set();
    const numbered = new Set();
    const numbers = this.#host.numbers?.() ?? true;
    this.#rows.forEach((row, i) => {
      keep.add(row);
      this.#touched.add(row);
      this.#flag(row, HL, i === hi);
      this.#flag(row, SEL, this.#selected.has(row));
      this.#flag(row, YANK, this.#yanked.includes(row));
      const box = numbers ? numberBox(row) : null;
      if (box) {
        const text = i === hi ? String(i + 1) : String(Math.abs(i - hi));
        if (box.getAttribute(REL) !== text) box.setAttribute(REL, text);
        numbered.add(box);
      }
    });
    // Rows that left the list (a folder collapsed, a tab moved away).
    for (const el of this.#touched) {
      if (keep.has(el)) continue;
      el.removeAttribute(HL);
      el.removeAttribute(SEL);
      el.removeAttribute(YANK);
      this.#touched.delete(el);
    }
    for (const box of this.#numbered) if (!numbered.has(box)) box.removeAttribute(REL);
    this.#numbered = numbered;
    this.#scrollTo(this.#at);
    this.#drawHud();
    this.#schedulePreview();
    this.#speak();
  }

  // Says the row you moved to, or what changed about it. The list redraws
  // often (pages load, titles change), so it stays quiet otherwise.
  #speak() {
    const row = this.#at;
    if (this.#confirm) return;
    const facts = [];
    if (row && isFolder(row)) facts.push(row.collapsed ? "closed folder" : "open folder", `${Ops.folderTabs(row).length} tabs`);
    else if (row?.hasAttribute("pending")) facts.push("not loaded");
    if (this.#selected.has(row)) facts.push("selected");
    if (this.#yanked.includes(row)) facts.push("to move");
    const state = facts.join(", ");
    if (this.#spoken && this.#spoken.row === row && this.#spoken.state === state) return;
    const start = this.#spoken ? "" : "Browse tabs: ";
    this.#spoken = { row, state };
    this.#host.say(start + (row ? [row.label || "Folder", state].filter(Boolean).join(", ") : "no tabs here"));
  }

  // Only writes when the value changes: every write restyles the tab.
  #flag(el, name, on) {
    if (el.hasAttribute(name) !== on) el.toggleAttribute(name, on);
  }

  #scrollTo(el) {
    if (!el) return;
    const scroller = el.closest("arrowscrollbox");
    try {
      if (scroller?.ensureElementIsVisible) scroller.ensureElementIsVisible(el, true);
      else el.scrollIntoView({ block: "nearest" });
    } catch {}
  }

  #drawHud() {
    if (!this.#hud) {
      this.#hud = this.#doc.createElementNS(HTML, "div");
      this.#hud.id = "mantra-browse";
      this.#doc.documentElement.appendChild(this.#hud);
      // Follow the sidebar when it finishes sliding in or out.
      this.#doc.getElementById("navigator-toolbox")?.addEventListener("transitionend", () => {
        if (!this.#hud.hidden) this.#placeHud();
      });
    }
    const hud = this.#hud;
    hud.className = `mantra-${this.#host.theme()}`;
    const row = this.#at;
    const parts = [row ? `Browse ${this.#hiIndex() + 1}/${this.#rows.length}` : "Browse · no tabs here"];
    if (row && isFolder(row)) parts.push(`folder, ${Ops.folderTabs(row).length} tabs`);
    if (this.#selected.size) parts.push(`${this.#selected.size} selected`);
    if (this.#yanked.length) parts.push(`${this.#yanked.length} to move, p puts them here`);
    if (this.#count) parts.push(this.#count);
    if (this.#pending) parts.push({ g: "g…", z: "z…", m: "mark: type a letter", "'": "go to mark: type a letter" }[this.#pending]);
    const hints = this.#help
      ? ["j k move, 4j moves 4", "gg G first and last", "↵ open", "l open folder or show tab", "h close folder or go to it",
        "H L workspace", "v select, J K select while moving", "x close, on a folder delete it", "r load or reload, stay here", "y p P move tabs", "a actions",
        "u undo", "m ' marks", "zM zR close or open all folders", "/ search tabs", "⇥ preview", "Esc back"]
      : ["j k move", "↵ open", "v select", "x close", "y p move", "a actions", "⇥ preview", "? keys", "Esc back"];
    hud.textContent = "";
    const head = this.#doc.createElementNS(HTML, "div");
    head.className = "mantra-browse-head";
    head.textContent = parts.join(" · ");
    const keys = this.#doc.createElementNS(HTML, "div");
    keys.className = "mantra-browse-keys";
    // One piece per hint, so a line never breaks inside one.
    for (const hint of hints) {
      const piece = this.#doc.createElementNS(HTML, "span");
      piece.textContent = hint;
      keys.append(piece);
    }
    hud.append(head, keys);
    this.#placeHud();
    hud.hidden = false;
    // The sidebar may still be sliding in when browse mode starts.
    this.#win.clearTimeout(this.#hudTimer);
    this.#hudTimer = this.#doc.defaultView.setTimeout(() => this.#placeHud(), 350);
  }

  // At the bottom of the sidebar, lined up with the tab rows.
  #placeHud() {
    const hud = this.#hud;
    if (!hud) return;
    const list = this.#doc.getElementById("tabbrowser-tabs") ?? this.#doc.getElementById("navigator-toolbox");
    const rect = list?.getBoundingClientRect();
    const fits = rect && rect.width >= 160;
    hud.style.width = `${fits ? Math.min(320, rect.width) : 220}px`;
    hud.style.left = `${fits ? Math.max(0, rect.left) : 8}px`;
    // The preview follows the sidebar too.
    if (this.#preview?.hidden === false && live(this.#previewRow)) this.#placePreview(this.#previewRow);
  }

  // Section: preview

  // Waits for the highlight to settle, so holding j doesn't draw every row.
  #schedulePreview() {
    const win = this.#win;
    win.clearTimeout(this.#previewTimer);
    if (!this.#active || this.#confirm || !(this.#host.preview?.() ?? true) || !this.#at) {
      this.#hidePreview();
      return;
    }
    this.#doc.documentElement.setAttribute("mantra-browse-preview", "");
    // Same row (a redraw for another reason): only follow it if it moved.
    if (this.#at === this.#previewRow && this.#preview?.hidden === false) {
      this.#placePreview(this.#at);
      return;
    }
    this.#previewTimer = win.setTimeout(() => this.#drawPreview(), this.#preview?.hidden === false ? 60 : 0);
  }

  #hidePreview() {
    this.#win.clearTimeout(this.#previewTimer);
    this.#previewToken++;
    this.#previewRow = null;
    this.#doc.documentElement.removeAttribute("mantra-browse-preview");
    if (this.#preview) this.#preview.hidden = true;
  }

  async #drawPreview() {
    const row = this.#at;
    if (!this.#active || !live(row)) return;
    const make = this.#make;
    if (!this.#preview) {
      this.#preview = make("div");
      this.#preview.id = "mantra-browse-preview";
      this.#doc.documentElement.appendChild(this.#preview);
    }
    const card = this.#preview;
    const token = ++this.#previewToken;
    card.className = `mantra-${this.#host.theme()}`;
    const head = make("div", "mantra-bp-head");
    const body = make("div", "mantra-bp-body");
    const meta = make("div", "mantra-bp-meta");
    const wsName = this.#workspaceName(row);
    if (isFolder(row)) {
      const tabs = Ops.folderTabs(row);
      head.append(make("span", "mantra-bp-icon mantra-bp-folder"), make("div", "mantra-bp-title", row.label || "Folder"), make("div", "mantra-bp-site", "Folder"));
      const list = make("div", "mantra-bp-list");
      for (const tab of tabs.slice(0, 8)) {
        const item = make("div", "mantra-bp-item");
        item.append(this.#icon(tab), make("span", "", tab.label));
        list.append(item);
      }
      if (tabs.length > 8) list.append(make("div", "mantra-bp-more", `and ${tabs.length - 8} more`));
      if (!tabs.length) list.append(make("div", "mantra-bp-more", "Empty"));
      meta.append(make("span", "", wsName), make("span", "", `${tabs.length} ${tabs.length === 1 ? "tab" : "tabs"}`));
      body.append(list, meta);
    } else {
      const url = Sources.tabUrl(row);
      head.append(this.#icon(row), make("div", "mantra-bp-title", row.label || url), make("div", "mantra-bp-site", Sources.siteOf(url) || ""));
      const thumb = make("div", "mantra-bp-thumb");
      const when = row.selected ? "Current tab" : row.lastAccessed ? `used ${ago(row.lastAccessed)}` : "";
      meta.append(make("span", "", wsName), make("span", "", when));
      body.append(thumb, meta);
      const bitmap = await this.#thumb(row);
      if (token !== this.#previewToken || !this.#active) return;
      if (bitmap) {
        const canvas = make("canvas");
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        canvas.getContext("2d").drawImage(bitmap, 0, 0);
        thumb.append(canvas);
      } else {
        thumb.append(make("span", "mantra-bp-none", row.hasAttribute("pending") ? "Not loaded" : "No preview"));
      }
    }
    card.replaceChildren(head, body);
    card.hidden = false;
    this.#previewRow = row;
    this.#placePreview(row);
  }

  #make = (tag, cls, text) => {
    const node = this.#doc.createElementNS(HTML, tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  // The tab's own icon, already loaded by the sidebar.
  #icon(tab) {
    const src = tab.getAttribute("image");
    if (!src) return this.#make("span", "mantra-bp-icon mantra-bp-blank");
    const img = this.#make("img", "mantra-bp-icon");
    img.src = src;
    return img;
  }

  // Shown only when there is more than one workspace.
  #workspaceName(row) {
    const list = Sources.workspaces(this.#win);
    if (list.length < 2) return "";
    return list.find(ws => ws.id === row.getAttribute("zen-workspace-id"))?.name ?? "";
  }

  async #thumb(tab) {
    const cached = this.#thumbs.get(tab);
    if (cached && Date.now() - cached.at < 5000) return cached.bitmap;
    const bitmap = await Sources.snapshot(tab, 320);
    if (bitmap) this.#thumbs.set(tab, { bitmap, at: Date.now() });
    return bitmap;
  }

  // Beside the sidebar, on the page side, level with the row.
  #placePreview(row) {
    this.#placeCard(this.#preview, row);
  }

  #placeCard(card, row) {
    const win = this.#win;
    const list = this.#doc.getElementById("tabbrowser-tabs") ?? this.#doc.getElementById("navigator-toolbox");
    const side = list?.getBoundingClientRect();
    const box = (isTab(row) ? row : numberBox(row) ?? row).getBoundingClientRect();
    const width = card.offsetWidth || 320;
    const height = card.offsetHeight || 200;
    const right = Services.prefs.getBoolPref("zen.tabs.vertical.right-side", false);
    let left = right ? (side?.left ?? win.innerWidth) - width - 10 : (side?.right ?? 0) + 10;
    left = Math.max(8, Math.min(left, win.innerWidth - width - 8));
    let top = box.top + box.height / 2 - height / 2;
    top = Math.max(8, Math.min(top, win.innerHeight - height - 8));
    card.style.left = `${Math.round(left)}px`;
    card.style.top = `${Math.round(top)}px`;
  }

  // Section: keys

  // Whether a typed character does something now. If not, handleKey takes the
  // one a US keyboard has there.
  #uses(name) {
    if (this.#pending === "m" || this.#pending === "'") return Keys.isLatin(name);
    return name.startsWith("<") || BROWSE_KEYS.includes(name);
  }

  // Takes every key while browsing, so nothing reaches the page.
  handleKey(event) {
    const name = Keys.keyName(event, typed => this.#uses(typed));
    if (!name) return true;
    if (event.repeat && !["j", "k", "<Down>", "<Up>", "J", "K"].includes(name)) return true;
    if (this.#confirm) {
      this.#confirmKey(name);
      return true;
    }
    const pending = this.#pending;
    this.#pending = null;
    if (pending === "m" || pending === "'") {
      if ([...name].length === 1 && Move.isMarkKey(name)) this.#mark(pending, name);
      this.#drawHud();
      return true;
    }
    if (pending === "g") {
      if (name === "g") this.#move(-Infinity);
      this.#count = "";
      this.#render();
      return true;
    }
    if (pending === "z") {
      this.#count = "";
      if (name === "M" || name === "R") this.#allFolders(name === "M");
      else if (name === "a" || name === "c" || name === "o") this.#fold(name);
      this.#render();
      return true;
    }
    if (/^[0-9]$/.test(name) && (this.#count || name !== "0")) {
      this.#count = (this.#count + name).slice(0, 4);
      this.#drawHud();
      return true;
    }
    const count = Number(this.#count) || 1;
    const counted = !!this.#count;
    this.#count = "";
    const side = Services.prefs.getBoolPref("zen.tabs.vertical.right-side", false);
    if (!this.#rows.length && NEEDS_ROW.has(name)) return true;
    switch (name) {
      case "j": case "<Down>": this.#move(count); break;
      case "k": case "<Up>": this.#move(-count); break;
      case "J": this.#extend(count); break;
      case "K": this.#extend(-count); break;
      case "G": counted ? this.#go(count - 1) : this.#move(Infinity); break;
      case "g": case "z": case "m": case "'": this.#pending = name; break;
      case "<Enter>": case "o": this.#open(); return true;
      case "l": case "<Right>": this.#right(); break;
      case "h": case "<Left>": this.#left(); break;
      case "H": this.#workspace(-1); return true;
      case "L": this.#workspace(1); return true;
      case "v": this.#toggleSelect(); break;
      case "x": this.#close(count); return true;
      case "r": this.#load(count); break;
      case "y": this.#yank(); break;
      case "p": this.#paste("after"); return true;
      case "P": this.#paste("before"); return true;
      case "a": this.#actions(); return true;
      case "u": this.#host.run("mantra.undo"); break;
      case "/": this.leave({ focusPage: false }); this.#host.run("find.tabs"); return true;
      case "?": this.#help = !this.#help; break;
      case "<Tab>": this.#host.togglePreview?.(); return true;
      case "<Esc>": this.#escape(); return true;
      // Ctrl and the key that points away from the sidebar: back to the page.
      case "<C-l>": if (!side) this.leave({ focusPage: true }); return true;
      case "<C-h>": if (side) this.leave({ focusPage: true }); return true;
      default: return true;
    }
    if (this.#active) this.#render();
    return true;
  }

  // Esc clears a count, selection or tabs to move first. Then it leaves
  // and goes back to the tab you started on.
  #escape() {
    if (this.#selected.size || this.#yanked.length) {
      this.#selected.clear();
      this.#yanked = [];
      this.#render();
      return;
    }
    this.leave({ restore: true, focusPage: true });
  }

  #move(step) {
    if (!Number.isFinite(step)) this.#go(step < 0 ? 0 : this.#rows.length - 1);
    else this.#go(this.#hiIndex() + step);
  }

  // Shift+j/k: select rows while moving. Going back over a selected row
  // unselects the row you left.
  #extend(step) {
    const dir = Math.sign(step);
    for (let n = 0; n < Math.abs(step); n++) {
      const from = this.#hiIndex();
      const to = from + dir;
      if (to < 0 || to >= this.#rows.length) break;
      const next = this.#rows[to];
      if (this.#selected.has(next) && this.#selected.has(this.#at)) this.#selected.delete(this.#at);
      else {
        this.#selected.add(this.#at);
        this.#selected.add(next);
      }
      this.#at = next;
    }
  }

  #toggleSelect() {
    if (!this.#at) return;
    if (this.#selected.has(this.#at)) this.#selected.delete(this.#at);
    else this.#selected.add(this.#at);
  }

  // Enter: open the tab and give the keys to the page. On a folder, open
  // or close it.
  #open() {
    const row = this.#at;
    if (isFolder(row)) {
      row.collapsed = !row.collapsed;
      this.#schedule();
      return;
    }
    if (!isTab(row)) return;
    this.leave({ focusPage: false });
    Sources.switchToTab(this.#win, row).then(() => this.#win.gBrowser.selectedBrowser.focus());
  }

  // l: open a closed folder, step into an open one, or show the tab and
  // keep browsing.
  #right() {
    const row = this.#at;
    if (isFolder(row)) {
      if (row.collapsed) {
        row.collapsed = false;
        this.#schedule();
      } else {
        const i = this.#hiIndex();
        if (folderOf(this.#rows[i + 1]) === row) this.#go(i + 1);
      }
      return;
    }
    if (isTab(row) && row !== this.#win.gBrowser.selectedTab) {
      this.#win.gBrowser.selectedTab = row;
      this.#holdFocus();
    }
  }

  // h: close an open folder, or go to the folder this row is in.
  #left() {
    const row = this.#at;
    if (isFolder(row) && !row.collapsed) {
      row.collapsed = true;
      this.#schedule();
      return;
    }
    const parent = folderOf(row);
    if (parent && this.#rows.includes(parent)) this.#at = parent;
  }

  #fold(key) {
    const folder = isFolder(this.#at) ? this.#at : folderOf(this.#at);
    if (!folder) return;
    folder.collapsed = key === "a" ? !folder.collapsed : key === "c";
    if (folder.collapsed && this.#at !== folder) this.#at = folder;
    this.#schedule();
  }

  #allFolders(collapse) {
    for (const f of Ops.folders(this.#win)) f.collapsed = collapse;
    if (collapse) {
      let top = this.#at;
      for (let f = folderOf(top); f; f = folderOf(f)) top = f;
      this.#at = top;
    }
    this.#schedule();
  }

  async #workspace(step) {
    const win = this.#win;
    const zw = win.gZenWorkspaces;
    const list = Ops.workspaceList(win);
    if (!zw || list.length < 2) return;
    const i = list.findIndex(w => w.uuid === zw.activeWorkspace);
    const next = list[(i + step + list.length) % list.length];
    this.#switchedAt = Date.now();
    await zw.changeWorkspaceWithID(next.uuid);
    if (!this.#active) return;
    this.#switchedAt = Date.now();
    this.#holdFocus();
    this.#rows = this.#computeRows();
    this.#at = this.#rowFor(Ops.currentTab(win)) ?? this.#firstLoose();
    // Selected rows were in the other workspace; tabs to move stay.
    this.#selected.clear();
    this.#render();
  }

  // x: close the selected tabs, or `count` tabs from the highlight down.
  // Folders are skipped. u (or the undo chord) brings them back.
  // r: load the tabs in the background and keep browsing. A tab that is
  // already loaded reloads. A folder loads the tabs in it.
  #load(count) {
    const tabs = this.#targets(count).flatMap(row => (isFolder(row) ? Ops.folderTabs(row) : isTab(row) ? [row] : []));
    if (!tabs.length) return;
    const { gBrowser } = this.#win;
    for (const tab of tabs) {
      this.#thumbs.delete(tab);
      gBrowser.reloadTab(tab);
    }
    this.#selected.clear();
    this.#refreshWhenLoaded(tabs);
  }

  // Redraws the preview once the highlighted tab has finished loading.
  #refreshWhenLoaded(tabs) {
    const win = this.#win;
    const started = Date.now();
    const check = () => {
      if (!this.#active || !tabs.includes(this.#at)) return;
      const tab = this.#at;
      if (live(tab) && (tab.hasAttribute("busy") || tab.hasAttribute("pending")) && Date.now() - started < 8000) {
        win.setTimeout(check, 300);
        return;
      }
      this.#thumbs.delete(tab);
      this.#previewRow = null;
      this.#schedulePreview();
    };
    win.setTimeout(check, 300);
  }

  // x on a folder: a card beside it asks what happens to its tabs.
  // 1 closes them with the folder, 2 keeps them. j k and Enter pick from
  // the list, Esc cancels.
  #askDelete(folder) {
    this.#confirm = folder;
    this.#confirmAt = 0;
    this.#hidePreview();
    if (!this.#confirmCard) {
      this.#confirmCard = this.#make("div");
      this.#confirmCard.id = "mantra-browse-confirm";
      this.#doc.documentElement.appendChild(this.#confirmCard);
    }
    this.#drawConfirm();
    this.#drawHud();
  }

  #confirmChoices(folder) {
    return [
      { key: "1", text: "Delete folder and close tabs", danger: true, run: () => this.#deleteFolder(folder, true) },
      { key: "2", text: "Delete folder, keep tabs", run: () => this.#deleteFolder(folder, false) },
      { key: "esc", text: "Cancel", run: () => this.#closeConfirm() },
    ];
  }

  #drawConfirm() {
    const folder = this.#confirm;
    const make = this.#make;
    const card = this.#confirmCard;
    card.className = `mantra-${this.#host.theme()}`;
    const count = Ops.folderTabs(folder).length;
    const head = make("div", "mantra-bp-head");
    head.append(make("div", "mantra-bp-title", `Delete "${folder.label || "Folder"}"`), make("div", "mantra-bp-site", `${count} ${count === 1 ? "tab" : "tabs"}`));
    const list = make("div", "mantra-bc-list");
    this.#confirmChoices(folder).forEach((choice, i) => {
      const row = make("div", `mantra-bc-opt${choice.danger ? " danger" : ""}${i === this.#confirmAt ? " cur" : ""}`);
      row.append(make("span", "", choice.text), make("kbd", "", choice.key));
      row.addEventListener("mouseenter", () => {
        this.#confirmAt = i;
        this.#drawConfirm();
      });
      row.addEventListener("click", () => {
        choice.run();
        this.#render();
      });
      list.append(row);
    });
    const foot = make("div", "mantra-bc-foot");
    foot.append(make("span", "", "↵ choose"), make("span", "", "u undoes"));
    card.replaceChildren(head, list, foot);
    card.hidden = false;
    this.#placeCard(card, folder);
    this.#host.say(`${card.querySelector(".mantra-bp-title").textContent}: ${this.#confirmChoices(folder)[this.#confirmAt].text}`);
  }

  #confirmKey(name) {
    const choices = this.#confirmChoices(this.#confirm);
    const move = { j: 1, "<Down>": 1, k: -1, "<Up>": -1 }[name];
    if (move) {
      this.#confirmAt = (this.#confirmAt + move + choices.length) % choices.length;
      this.#drawConfirm();
      return;
    }
    const choice = name === "<Enter>" ? choices[this.#confirmAt] : name === "<Esc>" ? choices.at(-1) : choices.find(c => c.key === name);
    if (!choice) return;
    choice.run();
    this.#render();
  }

  #closeConfirm() {
    this.#confirm = null;
    if (this.#confirmCard) this.#confirmCard.hidden = true;
  }

  #deleteFolder(folder, closeTabs) {
    this.#closeConfirm();
    if (!live(folder)) return;
    const win = this.#win;
    const name = folder.label || "Folder";
    const count = Ops.folderTabs(folder).length;
    const undo = Undo.beforeFolderDelete(win, folder, closeTabs);
    this.#index = this.#hiIndex();
    if (closeTabs) folder.delete();
    else folder.unpackTabs();
    Undo.record(win, `Delete folder ${name}`, undo);
    this.#host.toast(closeTabs ? `Deleted "${name}" and closed ${count} ${count === 1 ? "tab" : "tabs"}. u undoes it.` : `Deleted "${name}". Its tabs stay. u undoes it.`);
  }

  #close(count) {
    const win = this.#win;
    const rows = this.#targets(count);
    const tabs = rows.filter(isTab);
    if (!tabs.length) {
      if (isFolder(this.#at) && !this.#selected.size) this.#askDelete(this.#at);
      else this.#host.toast(rows.some(isFolder) ? "x closes tabs. Delete a folder by highlighting it alone." : "Nothing to close");
      return;
    }
    const undo = Undo.beforeClose(win, tabs);
    const closed = Ops.closeTabs(win, tabs);
    if (closed) Undo.record(win, `Close ${closed} tab${closed === 1 ? "" : "s"}`, undo);
    this.#selected.clear();
    this.#index = Math.min(this.#hiIndex(), Math.max(0, this.#rows.length - 1 - closed));
    if (closed > 1) {
      const keys = this.#host.keysFor("mantra.undo")?.replaceAll("␣", "Space");
      this.#host.toast(`Closed ${closed} tabs. u${keys ? ` or ${keys}` : ""} undoes.`);
    }
    this.#schedule();
  }

  // y: remember the selected tabs (or the highlighted one) to move. p puts
  // them after the highlight, P before it, in this or another workspace.
  #yank() {
    const tabs = this.#targets(1).filter(t => isTab(t) && !t.hasAttribute("zen-essential"));
    if (!tabs.length) {
      this.#host.toast("y moves tabs. Folders and essentials stay where they are.");
      return;
    }
    this.#yanked = tabs;
    this.#selected.clear();
  }

  async #paste(where) {
    const win = this.#win;
    const { gBrowser } = win;
    const anchor = this.#at;
    const tabs = this.#yanked.filter(t => live(t) && t !== anchor);
    if (!tabs.length) return;
    if (anchor?.hasAttribute?.("zen-essential")) {
      this.#host.toast("Tabs can't go among the essentials");
      return;
    }
    const undo = Undo.beforeChange(win, tabs);
    const ws = win.gZenWorkspaces?.activeWorkspace;
    const away = tabs.filter(t => ws && t.getAttribute("zen-workspace-id") !== ws);
    if (away.length) await Ops.moveTabsToWorkspace(win, away, ws);
    const folder = isFolder(anchor) ? anchor : folderOf(anchor);
    if (folder) {
      Ops.addToFolder(win, tabs, folder);
    } else if (anchor) {
      for (const tab of tabs) {
        if (folderOf(tab)) gBrowser.ungroupTab?.(tab);
        if (anchor.pinned && !tab.pinned) gBrowser.pinTab(tab);
        else if (!anchor.pinned && tab.pinned) gBrowser.unpinTab(tab);
      }
    }
    // Keep their order: each one goes after the one before it.
    if (isTab(anchor)) {
      let prev = anchor;
      if (where === "before") gBrowser.moveTabBefore(tabs[0], anchor);
      else gBrowser.moveTabAfter(tabs[0], anchor);
      prev = tabs[0];
      for (const tab of tabs.slice(1)) {
        gBrowser.moveTabAfter(tab, prev);
        prev = tab;
      }
    }
    Undo.record(win, `Move ${tabs.length} tab${tabs.length === 1 ? "" : "s"}`, () => undo());
    this.#yanked = [];
    this.#at = tabs[0];
    this.#holdFocus();
    this.#schedule();
  }

  // a (or the palette key): the palette's actions for the selected tabs,
  // or the highlighted one.
  #actions() {
    const tabs = this.#targets(1).filter(isTab);
    if (!tabs.length) {
      this.#host.toast("a acts on tabs. On a folder, ↵ opens it and h closes it.");
      return;
    }
    this.leave({ focusPage: false });
    this.#host.openActions(tabs);
  }

  // Public, for the palette key while browsing.
  actions() {
    this.#actions();
  }

  #mark(kind, key) {
    if (kind === "m") {
      if (!isTab(this.#at)) {
        this.#host.toast("Marks are for tabs");
        return;
      }
      try {
        Move.setMark(key, this.#at);
        this.#host.toast(`Marked ${key}`);
      } catch (error) {
        if (!error?.toast) throw error;
        this.#host.toast(error.message);
      }
      return;
    }
    const slot = Move.marks()[key];
    const tab = slot ? Move.findTab(this.#win, slot) : null;
    const row = this.#rowFor(tab);
    if (row) {
      this.#at = row;
      this.#render();
    } else {
      this.#host.toast(tab ? `Mark ${key} is in another workspace. ' ${key} outside browse mode goes there.` : `No mark ${key}`);
    }
  }
}
