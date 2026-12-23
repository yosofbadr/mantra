// Mantra arrange: a small grid card that moves and sizes split panes.
// No network code.
//
// Two modes. Panes: arrows pick a pane, Shift+arrows swap it with the pane
// on that side, 1-9 place it on a preset part of the screen, r rotates,
// f flips, = evens the sizes. Cells (Tab): the arrows move a cursor on a
// 6x4 grid, Space starts a box, Enter places the pane in it. The other
// panes fill the rest. While a box is drawn, the card shows where every
// pane would go, or why the box can't work. Every change shows in the
// split at once. Closing the card keeps the layout, and one Undo puts back
// the layout from before.

import * as Ops from "./ops.sys.mjs";
import { typedKey } from "./keys.sys.mjs";

const CSS_URL = new URL("arrange.css", import.meta.url).href;
const HTML = "http://www.w3.org/1999/xhtml";
const COLS = 6;
const ROWS = 4;
const DRAG_PX = 5;

// [c0, r0, c1, r1] in cells, the end exclusive.
const PRESETS = {
  1: [0, 0, 3, ROWS], // left half
  2: [3, 0, COLS, ROWS], // right half
  3: [0, 0, COLS, 2], // top half
  4: [0, 2, COLS, ROWS], // bottom half
  5: [0, 0, 4, ROWS], // left two thirds
  6: [2, 0, COLS, ROWS], // right two thirds
  7: [0, 0, 2, ROWS], // left third
  8: [2, 0, 4, ROWS], // middle third
  9: [4, 0, COLS, ROWS], // right third
};

const ARROWS = {
  ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down",
  h: "left", l: "right", k: "up", j: "down", H: "left", L: "right", K: "up", J: "down",
};

const arrangeKey = event => typedKey(event, key => key in PRESETS || key in ARROWS || "rf= ".includes(key));

const HINTS = {
  panes: "Arrows pick · ⇧ swap · 1–9 place · Tab cells · Enter done",
  cells: "Arrows move · Space start · Enter place · Esc back",
  drawing: "Arrows size · Enter place · Esc clear",
};

// Section: layout math (no DOM, no Zen)

// Every way to cover the free cells with exactly n boxes. Each box starts
// at the first free cell in reading order, so no tiling shows up twice.
// The grid has 24 cells and n is at most 3, so the list stays small.
export function tilings(free, n, limit = 5000) {
  const out = [];
  const walk = (grid, left, acc) => {
    if (out.length >= limit) return;
    const first = grid.indexOf(true);
    if (first < 0) {
      if (!left) out.push(acc);
      return;
    }
    if (!left) return;
    const r0 = Math.floor(first / COLS), c0 = first % COLS;
    for (let c1 = c0 + 1; c1 <= COLS && grid[r0 * COLS + c1 - 1]; c1++) {
      for (let r1 = r0 + 1; r1 <= ROWS; r1++) {
        let rowFree = true;
        for (let c = c0; c < c1; c++) if (!grid[(r1 - 1) * COLS + c]) rowFree = false;
        if (!rowFree) break;
        const next = grid.slice();
        for (let r = r0; r < r1; r++) for (let c = c0; c < c1; c++) next[r * COLS + c] = false;
        walk(next, left - 1, [...acc, { c0, r0, c1, r1 }]);
      }
    }
  };
  walk(free, n, []);
  return out;
}

// Boxes that tile the grid -> nested rows and columns, the only layouts
// Zen's split view can show. Cuts the box at every line no item crosses,
// columns first. Returns null when no line cuts it.
// make: { split(direction), leaf(item) } builds the nodes.
export function treeOf(items, make, box = { c0: 0, r0: 0, c1: COLS, r1: ROWS }) {
  if (items.length === 1) return make.leaf(items[0]);
  for (const [direction, a, b] of [["row", "c0", "c1"], ["column", "r0", "r1"]]) {
    const lo = box[a], hi = box[b];
    const cuts = [];
    for (let k = lo + 1; k < hi; k++) if (items.every(it => it[b] <= k || it[a] >= k)) cuts.push(k);
    if (!cuts.length) continue;
    const edges = [lo, ...cuts, hi];
    const children = [];
    for (let i = 0; i < edges.length - 1; i++) {
      const part = items.filter(it => it[a] >= edges[i] && it[b] <= edges[i + 1]);
      if (!part.length) continue;
      const child = treeOf(part, make, { ...box, [a]: edges[i], [b]: edges[i + 1] });
      if (!child) return null;
      child.sizeInParent = ((edges[i + 1] - edges[i]) / (hi - lo)) * 100;
      children.push(child);
    }
    if (children.length === 1) return children[0];
    const node = make.split(direction);
    node.children = children;
    return node;
  }
  return null;
}

// The cells outside box, in reading order. true = free.
function freeCells(box) {
  const free = [];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) free.push(!(c >= box.c0 && c < box.c1 && r >= box.r0 && r < box.r1));
  }
  return free;
}

// The number of separate free areas (cells touching side by side).
function countGaps(free) {
  const seen = free.map(f => !f);
  let gaps = 0;
  for (let i = 0; i < seen.length; i++) {
    if (seen[i]) continue;
    gaps++;
    const stack = [i];
    seen[i] = true;
    while (stack.length) {
      const k = stack.pop(), c = k % COLS;
      for (const j of [c > 0 ? k - 1 : -1, c < COLS - 1 ? k + 1 : -1, k - COLS, k + COLS]) {
        if (j >= 0 && j < seen.length && !seen[j]) {
          seen[j] = true;
          stack.push(j);
        }
      }
    }
  }
  return gaps;
}

// Why the other n panes can't go around box, in a few plain words.
export function whyNot(box, n) {
  const free = freeCells(box);
  const panes = n > 1 ? "panes" : "pane";
  if (!free.includes(true)) return `Leave room for the other ${panes}`;
  const gaps = countGaps(free);
  if (gaps > n) return `Leaves ${gaps} gaps for ${n} ${panes}`;
  return `The other ${panes} can't fill the space left`;
}

function permutations(list) {
  if (list.length <= 1) return [list];
  return list.flatMap((item, i) => permutations([...list.slice(0, i), ...list.slice(i + 1)]).map(rest => [item, ...rest]));
}

// Places the pane in box and fits the others into the cells left over.
// others: [{ id, x, y }] with the pane's old center in percent. cell: the
// width and height of one cell on screen, so thin slivers can be avoided.
// Returns [{ id, c0, r0, c1, r1 }] for the others, or null.
export function fitOthers(box, others, cell = { w: 16 / COLS, h: 9 / ROWS }) {
  const free = freeCells(box);
  if (!free.includes(true)) return null;
  const tester = { split: () => ({}), leaf: () => ({}) };
  let best = null;
  for (const boxes of tilings(free, others.length)) {
    const areas = boxes.map(b => (b.c1 - b.c0) * (b.r1 - b.r0));
    const total = areas.reduce((x, y) => x + y, 0);
    const uneven = (Math.max(...areas) - Math.min(...areas)) / total;
    const thin = boxes.reduce((sum, b) => {
      const w = (b.c1 - b.c0) * cell.w, h = (b.r1 - b.r0) * cell.h;
      return sum + Math.max(0, Math.max(w / h, h / w) - 2.5);
    }, 0);
    const centers = boxes.map(b => ({ x: ((b.c0 + b.c1) / 2 / COLS) * 100, y: ((b.r0 + b.r1) / 2 / ROWS) * 100 }));
    for (const order of permutations(boxes.map((_, i) => i))) {
      const moved = order.reduce((sum, bi, k) => sum + Math.hypot(others[k].x - centers[bi].x, others[k].y - centers[bi].y), 0) / (100 * others.length);
      const score = uneven * 3 + thin + moved;
      if (best && score >= best.score) continue;
      const placed = order.map((bi, k) => ({ id: others[k].id, ...boxes[bi] }));
      if (!treeOf([{ id: "self", ...box }, ...placed], tester)) continue;
      best = { score, placed };
    }
  }
  return best?.placed ?? null;
}

// The nearest pane on that side that overlaps on the other axis.
// panes: [{ left, top, right, bottom }] as edges in percent.
export function neighbor(panes, from, direction) {
  const a = panes[from];
  if (!a) return -1;
  const mid = p => ({ x: (p.left + p.right) / 2, y: (p.top + p.bottom) / 2 });
  const am = mid(a);
  let best = -1, bestDist = Infinity;
  panes.forEach((p, i) => {
    if (i === from) return;
    const pm = mid(p);
    const across = direction === "left" || direction === "right"
      ? p.bottom > a.top + 1 && p.top < a.bottom - 1
      : p.right > a.left + 1 && p.left < a.right - 1;
    const ahead = { left: pm.x < am.x, right: pm.x > am.x, up: pm.y < am.y, down: pm.y > am.y }[direction];
    if (!across || !ahead) return;
    const dist = Math.hypot(pm.x - am.x, pm.y - am.y);
    if (dist < bestDist) {
      bestDist = dist;
      best = i;
    }
  });
  return best;
}

// Section: the card

export class Arrange {
  #win;
  #doc;
  #host;
  #el = null; // { root, map, cells, box, hint, make, paneFor }
  #state = null; // { panes, sel, mode, cursor, anchor, before, changed, drag, plan }

  // host: { theme(), say(text), onDone(undo) }. onDone runs when the card closes after
  // a change, with a function that puts back the layout from before.
  constructor(win, host) {
    this.#win = win;
    this.#doc = win.document;
    this.#host = host;
    win.windowUtils.loadSheetUsingURIString(CSS_URL, win.windowUtils.AUTHOR_SHEET);
  }

  get active() {
    return !!this.#state;
  }

  contains(node) {
    return !!this.#el && this.#el.root.contains(node);
  }

  // Returns false when there is no split with 2 or more panes here.
  open() {
    const view = Ops.activeSplit(this.#win);
    if (!view?.layoutTree || (view.tabs?.length ?? 0) < 2) return false;
    if (this.#state) return true;
    this.#build();
    this.#state = {
      view, panes: [], sel: 0, mode: "panes", cursor: { c: 0, r: 0 }, anchor: null,
      before: snapshot(view.layoutTree), changed: false, drag: null,
    };
    this.#read(this.#win.gBrowser.selectedTab);
    this.#place();
    this.#el.root.hidden = false;
    this.#el.root.className = `mantra-${this.#host.theme?.() ?? "clean"}`;
    this.#render();
    this.#el.root.focus({ preventScroll: true });
    const g = this.#win.gBrowser.tabContainer;
    g.addEventListener("TabSelect", this.#onTabChange);
    g.addEventListener("TabClose", this.#onTabChange);
    return true;
  }

  // focus: select the picked pane's tab (Enter), else leave focus as it was.
  close({ focus = false } = {}) {
    const state = this.#state;
    if (!state) return;
    this.#state = null;
    this.#el.root.hidden = true;
    const g = this.#win.gBrowser.tabContainer;
    g.removeEventListener("TabSelect", this.#onTabChange);
    g.removeEventListener("TabClose", this.#onTabChange);
    const tab = state.panes[state.sel]?.tab;
    if (focus && tab?.isConnected) this.#win.gBrowser.selectedTab = tab;
    this.#win.gBrowser.selectedBrowser?.focus();
    if (state.changed) this.#host.onDone?.(() => this.#restore(state));
  }

  // A key while the card is open. Returns true when it was used. The card
  // takes every plain key, so typing never reaches the page behind it.
  handleKey(event) {
    const state = this.#state;
    if (!state) return false;
    const key = arrangeKey(event);
    // A shortcut (⌘W, the leader) closes the card and does its usual job.
    if (event.metaKey || event.ctrlKey || event.altKey) {
      this.close();
      return false;
    }
    if (key === "Tab") {
      this.#setMode(state.mode === "panes" ? "cells" : "panes");
      return true;
    }
    if (PRESETS[key]) {
      const [c0, r0, c1, r1] = PRESETS[key];
      this.#placeSel({ c0, r0, c1, r1 });
      this.#setMode("panes");
      return true;
    }
    if (state.mode === "cells") return this.#cellsKey(event) || true;
    const direction = ARROWS[key];
    if (direction) {
      const next = neighbor(state.panes, state.sel, direction);
      if (next >= 0 && event.shiftKey) this.#swap(state.sel, next);
      else if (next >= 0) state.sel = next;
      else this.#flash();
      this.#render();
      return true;
    }
    if (key === "Escape") this.close();
    else if (key === "Enter") this.close({ focus: true });
    else if (key === "r") this.#change(() => Ops.rotateSplitTabs(this.#win), true);
    else if (key === "f") this.#change(() => Ops.flipSplitLayout(this.#win));
    else if (key === "=") this.#change(() => Ops.evenSplitSizes(this.#win));
    return true;
  }

  #cellsKey(event) {
    const state = this.#state;
    const key = arrangeKey(event);
    const direction = ARROWS[key];
    if (direction) {
      const { cursor } = state;
      if (direction === "left") cursor.c = Math.max(0, cursor.c - 1);
      if (direction === "right") cursor.c = Math.min(COLS - 1, cursor.c + 1);
      if (direction === "up") cursor.r = Math.max(0, cursor.r - 1);
      if (direction === "down") cursor.r = Math.min(ROWS - 1, cursor.r + 1);
      this.#render();
    } else if (key === " ") {
      state.anchor = state.anchor ? null : { ...state.cursor };
      this.#render();
    } else if (key === "Enter") {
      if (!state.anchor) state.anchor = { ...state.cursor };
      if (this.#placeSel(this.#box())) this.#setMode("panes");
      else this.#render();
    } else if (key === "Escape") {
      if (state.anchor) {
        state.anchor = null;
        this.#render();
      } else this.#setMode("panes");
    }
    return true;
  }

  // Section: changes

  // run: an Ops function that changes the split. keepSel: the picked tab
  // moved with the rotation, so pick the pane in the same place again.
  #change(run, keepSel = false) {
    const state = this.#state;
    const at = state.panes[state.sel];
    if (!run()) return;
    state.changed = true;
    this.#read(keepSel ? null : at?.tab, keepSel ? at : null);
    this.#render();
  }

  #swap(a, b) {
    const state = this.#state;
    const splitter = this.#win.gZenViewSplitter;
    const tab = state.panes[a].tab;
    const n1 = splitter.getSplitNodeFromTab(tab);
    const n2 = splitter.getSplitNodeFromTab(state.panes[b].tab);
    if (!n1 || !n2) return;
    splitter.swapNodes(n1, n2);
    splitter.applyGridLayout(state.view.layoutTree);
    state.changed = true;
    this.#read(tab);
  }

  // Where the panes go if the picked one moves to box: { box, me, placed }
  // or { box, reason }. Kept until the box or the panes change, so the
  // preview and Enter use the same answer.
  #plan(box) {
    const state = this.#state;
    const key = `${state.sel}:${box.c0},${box.r0},${box.c1},${box.r1}`;
    if (state.plan?.key === key) return state.plan;
    const me = state.panes[state.sel];
    const others = state.panes.filter(p => p !== me).map(p => ({ id: p.tab, x: (p.left + p.right) / 2, y: (p.top + p.bottom) / 2 }));
    const rect = this.#mapRect();
    const cell = { w: rect.width / COLS || 16 / COLS, h: rect.height / ROWS || 9 / ROWS };
    const placed = me ? fitOthers(box, others, cell) : null;
    state.plan = placed ? { key, box, me, placed } : { key, box, reason: whyNot(box, others.length) };
    return state.plan;
  }

  // Puts the picked pane in box and the others around it. Returns false
  // (and flashes) when the others can't fit.
  #placeSel(box) {
    const state = this.#state;
    const { me, placed } = this.#plan(box);
    const make = this.#makers();
    const tree = placed && make && treeOf([{ id: me.tab, ...box }, ...placed], make);
    if (!tree) {
      this.#flash();
      return false;
    }
    Ops.setSplitTree(this.#win, tree);
    state.changed = true;
    this.#read(me.tab);
    return true;
  }

  // Node makers built from Zen's own classes, read off the current tree.
  #makers() {
    const root = this.#state.view.layoutTree;
    let leaf = root;
    while (leaf?.children?.length) leaf = leaf.children[0];
    if (!leaf || leaf === root) return null;
    const Split = root.constructor, Leaf = leaf.constructor;
    return { split: direction => new Split(direction, 100), leaf: item => new Leaf(item.id ?? item.tab, 100) };
  }

  // Undo: the same split, still on screen, with the same tabs.
  #restore(state) {
    const win = this.#win;
    const view = Ops.activeSplit(win);
    if (view !== state.view) return;
    const tabs = new Set(view.tabs);
    const saved = [];
    const walk = s => (s.kids ? s.kids.forEach(walk) : saved.push(s.tab));
    walk(state.before);
    if (saved.length !== tabs.size || !saved.every(t => tabs.has(t))) return;
    const root = view.layoutTree;
    let leaf = root;
    while (leaf?.children?.length) leaf = leaf.children[0];
    const build = s => {
      const node = s.kids ? new root.constructor(s.dir, s.size) : new leaf.constructor(s.tab, s.size);
      if (s.kids) node.children = s.kids.map(build);
      node.sizeInParent = s.size;
      return node;
    };
    Ops.setSplitTree(win, build(state.before));
  }

  // Section: state

  // Reads the panes from Zen. Picks the pane showing tab, or the pane
  // closest to the old one's place.
  #read(tab, near = null) {
    const state = this.#state;
    const splitter = this.#win.gZenViewSplitter;
    state.panes = state.view.tabs.map(t => {
      const pos = splitter.getSplitNodeFromTab(t)?.positionToRoot;
      return pos && { tab: t, left: pos.left, top: pos.top, right: 100 - pos.right, bottom: 100 - pos.bottom };
    }).filter(Boolean);
    state.plan = null;
    let sel = state.panes.findIndex(p => p.tab === tab);
    if (sel < 0 && near) {
      const d = p => Math.hypot(p.left - near.left, p.top - near.top);
      sel = state.panes.reduce((best, p, i) => (d(p) < d(state.panes[best]) ? i : best), 0);
    }
    state.sel = Math.max(0, sel);
  }

  #setMode(mode) {
    const state = this.#state;
    state.mode = mode;
    state.anchor = null;
    if (mode === "cells") {
      const p = state.panes[state.sel];
      if (p) {
        state.cursor = {
          c: Math.min(COLS - 1, Math.floor((p.left / 100) * COLS)),
          r: Math.min(ROWS - 1, Math.floor((p.top / 100) * ROWS)),
        };
      }
    }
    this.#render();
  }

  // The box from the anchor to the cursor, ends exclusive.
  #box() {
    const { anchor, cursor } = this.#state;
    const a = anchor ?? cursor;
    return {
      c0: Math.min(a.c, cursor.c), r0: Math.min(a.r, cursor.r),
      c1: Math.max(a.c, cursor.c) + 1, r1: Math.max(a.r, cursor.r) + 1,
    };
  }

  #onTabChange = () => {
    // A tab switch inside the split (from a swap) is fine. Anything else
    // means the split on the card is no longer the one on screen.
    this.#win.setTimeout(() => {
      if (this.#state && Ops.activeSplit(this.#win) !== this.#state.view) this.close();
    }, 0);
  };

  // Section: DOM

  #mapRect() {
    return this.#el.map.getBoundingClientRect();
  }

  // Bottom middle of the page area, sized like it.
  #place() {
    const area = this.#doc.getElementById("tabbrowser-tabpanels")?.getBoundingClientRect();
    const box = area ?? { left: 0, top: 0, width: this.#win.innerWidth, height: this.#win.innerHeight };
    const w = 320;
    const h = Math.round(Math.min(220, Math.max(120, (w * box.height) / Math.max(1, box.width))));
    const { root, map } = this.#el;
    map.style.width = `${w}px`;
    map.style.height = `${h}px`;
    root.style.left = `${Math.round(box.left + box.width / 2)}px`;
    root.style.top = `${Math.round(box.top + box.height - 24)}px`;
  }

  #build() {
    if (this.#el) return;
    const make = (tag, cls) => {
      const node = this.#doc.createElementNS(HTML, tag);
      if (cls) node.className = cls;
      return node;
    };
    const root = make("div");
    root.id = "mantra-arrange";
    root.tabIndex = -1;
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-label", "Arrange panes");
    root.hidden = true;
    const title = make("div", "za-title");
    title.textContent = "Arrange panes";
    const map = make("div", "za-map");
    const cells = make("div", "za-cells");
    for (let i = 0; i < COLS * ROWS; i++) cells.append(make("div", "za-cell"));
    const box = make("div", "za-box");
    map.append(cells, box);
    const hint = make("div", "za-hint");
    root.append(title, map, hint);
    this.#doc.documentElement.append(root);
    this.#el = { root, map, cells, box, hint, make, paneFor: new Map() };

    map.addEventListener("mousedown", this.#onMouseDown);
    root.addEventListener("focusout", event => {
      if (this.#state && !root.contains(event.relatedTarget) && !this.#state.drag) this.close();
    });
  }

  // Says the picked pane and its place, or the cells picked on the grid.
  #speak(box, problem) {
    const state = this.#state;
    const pane = state.panes[state.sel];
    const range = (a, b) => (b - a > 1 ? `${a + 1} to ${b}` : `${a + 1}`);
    const size = pane && `${Math.round(pane.right - pane.left)}% wide, ${Math.round(pane.bottom - pane.top)}% high, `
      + `${Math.round(pane.left)}% from the left, ${Math.round(pane.top)}% from the top`;
    const text = box ? [`Column ${range(box.c0, box.c1)}, row ${range(box.r0, box.r1)}`, problem].filter(Boolean).join(". ")
      : pane ? `${pane.tab.label}, ${size}` : "";
    if (!text || text === state.spoken) return;
    this.#host.say(state.spoken === undefined ? `Arrange panes. ${HINTS.panes.replaceAll(" · ", ", ").replace("⇧", "Shift")}. ${text}` : text);
    state.spoken = text;
  }

  // Cells mode with a box drawn shows the result before Enter: the picked
  // pane in the box and the others where they would go. A box that can't
  // work shows in red, with the reason in the hint line.
  #render() {
    const state = this.#state;
    if (!state) return;
    const { root, map, cells, box: boxEl, hint, make, paneFor } = this.#el;
    const box = state.mode === "cells" ? this.#box() : null;
    const plan = box && state.anchor ? this.#plan(box) : null;
    const ok = !!plan?.placed;
    root.toggleAttribute("cells", state.mode === "cells");
    root.toggleAttribute("preview", ok);
    root.toggleAttribute("bad", !!plan && !ok);
    hint.textContent = plan && !ok ? plan.reason : HINTS[plan ? "drawing" : state.mode];
    this.#speak(box, plan && !ok ? plan.reason : "");

    const shown = ok
      ? [{ tab: plan.me.tab, sel: true, ...percent(box) }, ...plan.placed.map(p => ({ tab: p.id, sel: false, ...percent(p) }))]
      : state.panes.map((p, i) => ({ ...p, sel: i === state.sel }));
    // One element per tab, kept between renders so moves animate.
    for (const [tab, node] of paneFor) {
      if (!shown.some(p => p.tab === tab)) {
        node.remove();
        paneFor.delete(tab);
      }
    }
    for (const p of shown) {
      let pane = paneFor.get(p.tab);
      if (!pane) {
        pane = make("div", "za-pane");
        paneFor.set(p.tab, pane);
        map.insertBefore(pane, cells);
      }
      pane.toggleAttribute("sel", p.sel);
      pane.style.left = `${p.left}%`;
      pane.style.top = `${p.top}%`;
      pane.style.width = `${p.right - p.left}%`;
      pane.style.height = `${p.bottom - p.top}%`;
      pane.replaceChildren();
      const icon = p.tab.getAttribute("image");
      if (icon) {
        const img = make("img", "za-icon");
        img.src = icon;
        pane.append(img);
      }
      const label = make("span", "za-label");
      label.textContent = p.tab.label;
      pane.append(label);
    }

    boxEl.hidden = !plan || ok;
    if (plan && !ok) {
      const b = percent(box);
      Object.assign(boxEl.style, { left: `${b.left}%`, top: `${b.top}%`, width: `${b.right - b.left}%`, height: `${b.bottom - b.top}%` });
    }
    [...cells.children].forEach((cell, i) => {
      const c = i % COLS, r = Math.floor(i / COLS);
      cell.toggleAttribute("cursor", !!box && c === state.cursor.c && r === state.cursor.r);
      cell.toggleAttribute("in", !!plan && c >= box.c0 && c < box.c1 && r >= box.r0 && r < box.r1);
    });
  }

  #flash() {
    const root = this.#el.root;
    root.removeAttribute("nope");
    // Restart the animation.
    void root.offsetWidth;
    root.setAttribute("nope", "");
  }

  // Panes: click picks a pane, dragging it onto another swaps them.
  // Cells: dragging over cells places the picked pane there.
  #onMouseDown = event => {
    const state = this.#state;
    if (!state || event.button !== 0) return;
    event.preventDefault();
    const rect = this.#mapRect();
    const cellAt = e => ({
      c: Math.max(0, Math.min(COLS - 1, Math.floor(((e.clientX - rect.left) / rect.width) * COLS))),
      r: Math.max(0, Math.min(ROWS - 1, Math.floor(((e.clientY - rect.top) / rect.height) * ROWS))),
    });
    const paneAt = e => {
      const x = ((e.clientX - rect.left) / rect.width) * 100, y = ((e.clientY - rect.top) / rect.height) * 100;
      return state.panes.findIndex(p => x >= p.left && x < p.right && y >= p.top && y < p.bottom);
    };
    const win = this.#win;
    const start = { x: event.clientX, y: event.clientY };
    if (state.mode === "cells") {
      state.cursor = cellAt(event);
      state.anchor = { ...state.cursor };
    } else {
      const i = paneAt(event);
      if (i >= 0) state.sel = i;
    }
    state.drag = { moved: false };
    this.#render();
    const move = e => {
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > DRAG_PX) state.drag.moved = true;
      if (state.mode === "cells") {
        state.cursor = cellAt(e);
        this.#render();
      }
    };
    const up = e => {
      win.removeEventListener("mousemove", move, true);
      win.removeEventListener("mouseup", up, true);
      state.drag = null;
      if (this.#state !== state) return;
      if (state.mode === "cells") {
        state.cursor = cellAt(e);
        if (this.#placeSel(this.#box())) this.#setMode("panes");
        else this.#render();
      } else {
        const target = paneAt(e);
        if (target >= 0 && target !== state.sel) {
          this.#swap(state.sel, target);
          this.#render();
        }
      }
      this.#el.root.focus({ preventScroll: true });
    };
    win.addEventListener("mousemove", move, true);
    win.addEventListener("mouseup", up, true);
  };
}

// A box in cells -> edges in percent of the map.
function percent(b) {
  return { left: (b.c0 / COLS) * 100, top: (b.r0 / ROWS) * 100, right: (b.c1 / COLS) * 100, bottom: (b.r1 / ROWS) * 100 };
}

// The tree as plain data: { dir, size, kids } or { tab, size }.
function snapshot(node) {
  return node.children?.length
    ? { dir: node.direction, size: node.sizeInParent, kids: node.children.map(snapshot) }
    : { tab: node.tab, size: node.sizeInParent };
}
