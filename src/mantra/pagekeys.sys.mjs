// Mantra page keys, run inside a page by the child actor: scrolling, link
// hints, visual mode, moving between pages, pass-through and video speed.
// These are the commands in Keys.PAGE_ACTIONS. The child calls run() for a
// finished key sequence, and key() while a mode (hints, visual, pass) takes
// the keys. Hints and the mode badge are drawn in anonymous content, which
// the page's scripts can't see or change. No network code.

import * as Data from "./pagedata.sys.mjs";

const STEP_PX = 70;
const HINT_CHARS = "asdfjklghqweruio";
const MAX_SCANNED = 20000;
const RATE_STEP = 0.25;
const RATE_MIN = 0.25;
const RATE_MAX = 4;
const RATE_PREFERRED = 2;

// Commands a held key repeats (j held down keeps scrolling).
export const REPEATABLE = new Set([
  "scroll.down", "scroll.up", "scroll.left", "scroll.right", "scroll.halfDown", "scroll.halfUp",
]);

const CLICKABLE = [
  "a[href]", "button", "select", "textarea", "summary", "[onclick]", "label[for]",
  "input:not([type=hidden])", '[contenteditable=""]', "[contenteditable=true]",
  "[role=button]", "[role=link]", "[role=tab]", "[role=menuitem]", "[role=menuitemcheckbox]",
  "[role=menuitemradio]", "[role=option]", "[role=checkbox]", "[role=radio]", "[role=switch]",
  "[role=combobox]", "[role=textbox]", "[tabindex]:not([tabindex='-1'])",
].join(",");
const EDITABLE = '[contenteditable=""], [contenteditable=true]';
const TEXT_FIELD = [
  "textarea", EDITABLE, "[role=textbox]", "[role=searchbox]",
  "input:not([type]), input[type=text], input[type=search], input[type=email], input[type=url]",
  "input[type=password], input[type=tel], input[type=number]",
].join(",");
const NO_COVER_CHECK = `input, textarea, select, ${EDITABLE}`;

// "Next", "Next page ›", "Older posts »", "›", ">>". Arrows may follow the
// words (or come before them, for previous).
const NEXT_TEXT = /^(?:(?:next(?: page)?|older(?: posts| entries)?|more)\s*[›»→>]*|[›»→]|>>?)$/i;
const PREV_TEXT = /^(?:[‹«←<]*\s*(?:prev(?:ious)?(?: page)?|newer(?: posts| entries)?)|[‹«←]|<<?)$/i;

function clamp(n, lo, hi) {
  return Math.min(hi, Math.max(lo, n));
}

// Section: drawing (anonymous content)

// A layer over the page that the page can't see. Falls back to a closed
// shadow root on pages without anonymous content.
class Layer {
  #doc;
  #content = null;
  #host = null;
  root = null;

  constructor(doc) {
    this.#doc = doc;
    try {
      this.#content = doc.insertAnonymousContent();
      this.root = this.#content.root;
    } catch {
      this.#host = doc.createElement("div");
      this.root = this.#host.attachShadow({ mode: "closed" });
      (doc.body ?? doc.documentElement).appendChild(this.#host);
    }
    this.box = this.make("div", "position:fixed;inset:0;pointer-events:none;z-index:2147483647;overflow:hidden;");
    this.root.appendChild(this.box);
  }

  // Styles go through the CSSOM, which a page's style-src rules don't block.
  make(tag, css, text = "") {
    const el = this.#doc.createElement(tag);
    el.style.cssText = css;
    if (text) el.textContent = text;
    return el;
  }

  remove() {
    try {
      if (this.#content) this.#doc.removeAnonymousContent(this.#content);
      this.#host?.remove();
    } catch {}
    this.#content = null;
    this.#host = null;
  }
}

// Hint labels: large, bold and high contrast. Dark labels on light pages,
// yellow labels on dark pages, so they stand out from the page either way.
const LABEL_CSS = "position:absolute;padding:2px 5px;border-radius:5px;font:700 13px/1.15 ui-monospace,SFMono-Regular,Menlo,monospace;"
  + "letter-spacing:.06em;text-transform:uppercase;white-space:nowrap;";
const LABEL_THEME = {
  light: "background:#18181f;color:#fff;border:1px solid rgba(255,255,255,.28);box-shadow:0 1px 2px rgba(0,0,0,.25),0 3px 10px rgba(0,0,0,.28);",
  dark: "background:#ffd75e;color:#17140a;border:1px solid rgba(0,0,0,.45);box-shadow:0 1px 2px rgba(0,0,0,.4),0 3px 10px rgba(0,0,0,.45);",
};
// Typed letters fade, the next letter to type gets the accent.
const LABEL_TYPED = "opacity:.4;";
const LABEL_NEXT = { light: "color:#ffd75e;", dark: "color:#b4380c;" };

const BADGE_CSS = "position:absolute;right:12px;bottom:12px;padding:3px 8px;border-radius:4px;font:bold 12px/1.3 ui-monospace,SFMono-Regular,Menlo,monospace;"
  + "background:#191724;color:#e0def4;border:1px solid #524f67;";

// "light" or "dark": the page's background behind the body text.
export function pageTone(doc) {
  const win = doc.defaultView;
  for (const el of [doc.body, doc.documentElement]) {
    if (!el) continue;
    const m = win.getComputedStyle(el)?.backgroundColor?.match(/[\d.]+/g);
    if (!m || (m.length > 3 && Number(m[3]) < 0.5)) continue;
    const [r, g, b] = m.map(Number);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b > 128 ? "light" : "dark";
  }
  return win.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

// Moves labels right until none overlaps another. All labels have the same
// size, so one measured label gives the size of every label.
export function spreadLabels(spots, width, height, viewWidth) {
  const placed = [];
  for (const spot of spots) {
    spot.left = clamp(spot.left, 0, Math.max(0, viewWidth - width));
    for (let tries = 0; tries < 8; tries++) {
      const hit = placed.find(o => spot.left < o.left + width + 1 && o.left < spot.left + width + 1
        && spot.top < o.top + height && o.top < spot.top + height);
      if (!hit) break;
      spot.left = hit.left + width + 2;
    }
    spot.left = Math.min(spot.left, Math.max(0, viewWidth - width));
    placed.push(spot);
  }
  return spots;
}

// Section: page checks

function rendered(el, win) {
  const style = win.getComputedStyle(el);
  return style && style.visibility !== "hidden" && Number(style.opacity) !== 0;
}

function* elements(root, budget) {
  for (const el of root.querySelectorAll("*")) {
    if (budget.n-- <= 0) return;
    yield el;
    const shadow = el.openOrClosedShadowRoot;
    if (shadow) yield* elements(shadow, budget);
  }
}

function covered(el, rect, win) {
  if (el.matches(NO_COVER_CHECK)) return false;
  const x = clamp(rect.left + rect.width / 2, 0, win.innerWidth - 1);
  const y = clamp(rect.top + rect.height / 2, 0, win.innerHeight - 1);
  const top = el.getRootNode().elementFromPoint?.(x, y);
  return !!top && !top.shadowRoot && !el.contains(top) && !top.contains(el);
}

// Elements on screen you can act on. kind: "click", "link" (http links)
// or "input" (text fields).
export function hintTargets(doc, kind) {
  const win = doc.defaultView;
  const vw = win.innerWidth;
  const vh = win.innerHeight;
  const pointer = el => win.getComputedStyle(el)?.cursor === "pointer";
  const picked = [];
  const pickedSet = new Set();
  for (const el of elements(doc, { n: MAX_SCANNED })) {
    if (el.disabled) continue;
    let semantic;
    if (kind === "link") semantic = el.matches("a[href]") && /^https?:/i.test(el.href);
    else if (kind === "input") semantic = el.matches(TEXT_FIELD) && !el.readOnly;
    else semantic = el.matches(CLICKABLE);
    if (!semantic && kind !== "click") continue;
    const rect = el.getBoundingClientRect();
    if (rect.width < 4 || rect.height < 4) continue;
    if (rect.bottom < 0 || rect.top > vh || rect.right < 0 || rect.left > vw) continue;
    if (!semantic) {
      if (!pointer(el)) continue;
      // The cursor is inherited: only hint where the pointer area starts.
      if (el.parentElement && pointer(el.parentElement)) continue;
    }
    // Inside an editor, the editor has the hint. Inside a link or button,
    // the link or button has it.
    if (el.parentElement?.closest(EDITABLE)) continue;
    const owner = el.parentElement?.closest("a[href], button");
    if (owner && pickedSet.has(owner)) continue;
    if (!rendered(el, win) || covered(el, rect, win)) continue;
    picked.push({ el, rect });
    pickedSet.add(el);
  }
  // Top to bottom, then left to right, so labels read in order.
  picked.sort((a, b) => Math.round(a.rect.top / 8) - Math.round(b.rect.top / 8) || a.rect.left - b.rect.left);
  return picked;
}

// Labels of the same length, none a prefix of another.
export function hintLabels(count, chars = HINT_CHARS) {
  if (count <= 0) return [];
  let length = 1;
  while (chars.length ** length < count) length++;
  const labels = [];
  for (let i = 0; i < count; i++) {
    let n = i;
    let label = "";
    for (let j = 0; j < length; j++) {
      label = chars[n % chars.length] + label;
      n = Math.floor(n / chars.length);
    }
    labels.push(label);
  }
  return labels;
}

// Section: scrolling

function canScroll(el, axis, win) {
  const style = win.getComputedStyle(el);
  if (!style) return false;
  const overflow = axis === "y" ? style.overflowY : style.overflowX;
  const room = axis === "y" ? el.scrollHeight - el.clientHeight : el.scrollWidth - el.clientWidth;
  return room > 4 && /(auto|scroll|overlay)/.test(overflow);
}

// The element to scroll: the scroll box under the middle of the window, else
// the page, else the largest scroll box on screen. null means the window.
export function scrollTarget(doc, axis) {
  const win = doc.defaultView;
  let el = doc.elementFromPoint(win.innerWidth / 2, win.innerHeight / 2);
  while (el && el !== doc.body && el !== doc.documentElement) {
    if (canScroll(el, axis, win)) return el;
    el = el.parentElement ?? el.getRootNode()?.host ?? null;
  }
  if ((axis === "y" ? win.scrollMaxY : win.scrollMaxX) > 0) return null;
  let best = null;
  let bestArea = 0;
  for (const candidate of elements(doc, { n: 5000 })) {
    if (!canScroll(candidate, axis, win)) continue;
    const r = candidate.getBoundingClientRect();
    const area = Math.max(0, Math.min(r.right, win.innerWidth) - Math.max(r.left, 0)) * Math.max(0, Math.min(r.bottom, win.innerHeight) - Math.max(r.top, 0));
    if (area > bestArea) {
      best = candidate;
      bestArea = area;
    }
  }
  return best;
}

function scrollBy(doc, dx, dy, instant) {
  const target = scrollTarget(doc, dy ? "y" : "x");
  const options = { left: dx, top: dy, behavior: instant ? "instant" : "smooth" };
  (target ?? doc.defaultView).scrollBy(options);
}

function scrollTo(doc, where) {
  const target = scrollTarget(doc, "y");
  const box = target ?? doc.defaultView;
  const height = target ? target.scrollHeight : doc.scrollingElement?.scrollHeight ?? 0;
  box.scrollTo({ top: where === "top" ? 0 : height, behavior: "instant" });
}

function halfPage(doc) {
  const target = scrollTarget(doc, "y");
  return Math.round((target ? target.clientHeight : doc.defaultView.innerHeight) / 2);
}

// Section: the class the child actor uses

// host: { notice(kind, value), copy(text) }. A notice is a short message
// the browser window shows as a toast. copy puts text on the clipboard.
export class PageKeys {
  #actor;
  #host;
  #mode = null; // null, "hints", "visual", "pass", "passOne"
  #hints = null; // { action, items: [{ el, label, node }], typed }
  #visual = null; // { line }
  #layer = null;
  #badge = null;

  constructor(actor, host) {
    this.#actor = actor;
    this.#host = host;
  }

  get #doc() {
    return this.#actor.document;
  }

  get #win() {
    return this.#actor.contentWindow;
  }

  // The mode that takes keys, or null.
  get mode() {
    return this.#mode;
  }

  // Runs one page command. count: the number typed before it.
  run(id, { count = 1, repeat = false } = {}) {
    const doc = this.#doc;
    if (!doc?.defaultView) return false;
    const n = clamp(Number.isInteger(count) ? count : 1, 1, 999);
    switch (id) {
      case "scroll.down": scrollBy(doc, 0, STEP_PX * n, repeat); break;
      case "scroll.up": scrollBy(doc, 0, -STEP_PX * n, repeat); break;
      case "scroll.left": scrollBy(doc, -STEP_PX * n, 0, repeat); break;
      case "scroll.right": scrollBy(doc, STEP_PX * n, 0, repeat); break;
      case "scroll.halfDown": scrollBy(doc, 0, halfPage(doc) * n, repeat); break;
      case "scroll.halfUp": scrollBy(doc, 0, -halfPage(doc) * n, repeat); break;
      case "scroll.top": scrollTo(doc, "top"); break;
      case "scroll.bottom": scrollTo(doc, "bottom"); break;
      case "hint.open": this.#startHints("click", "click"); break;
      case "hint.openTab": this.#startHints("click", "tab"); break;
      case "hint.openBackground": this.#startHints("click", "background"); break;
      case "hint.copyLink": this.#startHints("link", "copy"); break;
      case "hint.input": this.#startHints("input", "focus"); break;
      case "page.focusInput": this.#focusFirstInput(); break;
      case "visual.start": this.#startVisual(false); break;
      case "visual.line": this.#startVisual(true); break;
      case "page.next": this.#followRel("next"); break;
      case "page.prev": this.#followRel("prev"); break;
      case "page.up": this.#goUp(false); break;
      case "page.root": this.#goUp(true); break;
      case "page.passThrough": this.#setMode("pass", "PASS · Esc to stop"); break;
      case "page.passOne": this.#setMode("passOne", "PASS ONE KEY"); break;
      case "media.slower": this.#speed(r => r - RATE_STEP); break;
      case "media.faster": this.#speed(r => r + RATE_STEP); break;
      case "media.normalSpeed": this.#speed(() => 1); break;
      case "media.preferredSpeed": this.#speed(() => RATE_PREFERRED); break;
      default: return false;
    }
    return true;
  }

  // A key while a mode is on. Returns true to hide it from the page.
  key(event) {
    switch (this.#mode) {
      case "hints": return this.#hintKey(event);
      case "visual": return this.#visualKey(event);
      case "pass":
        if (event.key === "Escape" && !event.ctrlKey && !event.metaKey && !event.altKey) {
          this.exit();
          return true;
        }
        return false;
      case "passOne":
        this.exit();
        return false;
      default: return false;
    }
  }

  // Leaves any mode and removes what it drew.
  exit() {
    this.#mode = null;
    this.#hints = null;
    this.#visual = null;
    this.#layer?.remove();
    this.#layer = null;
    this.#badge = null;
  }

  #setMode(mode, badge) {
    this.exit();
    this.#mode = mode;
    if (badge) this.#showBadge(badge);
  }

  #layerFor() {
    this.#layer ??= new Layer(this.#doc);
    return this.#layer;
  }

  #showBadge(text) {
    const layer = this.#layerFor();
    if (!this.#badge) {
      this.#badge = layer.make("div", BADGE_CSS);
      layer.box.appendChild(this.#badge);
    }
    this.#badge.textContent = text;
  }

  // Section: hints

  #startHints(kind, action) {
    this.exit();
    const targets = hintTargets(this.#doc, kind);
    if (!targets.length) {
      this.#host.notice(kind === "input" ? "noInputs" : kind === "link" ? "noLinks" : "noHints");
      return;
    }
    // One text field on screen: no need to pick it.
    if (kind === "input" && targets.length === 1) {
      this.#focusField(targets[0].el);
      return;
    }
    const labels = hintLabels(targets.length);
    const layer = this.#layerFor();
    const tone = pageTone(this.#doc);
    const items = targets.map(({ el }, i) => {
      const node = layer.make("div", LABEL_CSS + LABEL_THEME[tone]);
      node.textContent = labels[i];
      layer.box.appendChild(node);
      return { el, label: labels[i], node };
    });
    const size = items[0].node.getBoundingClientRect();
    const spots = targets.map(({ rect }) => ({ left: Math.max(0, rect.left - 2), top: Math.max(0, rect.top - 2) }));
    spreadLabels(spots, size.width, size.height, this.#doc.defaultView.innerWidth);
    items.forEach((item, i) => {
      item.node.style.left = `${spots[i].left}px`;
      item.node.style.top = `${spots[i].top}px`;
    });
    this.#mode = "hints";
    this.#hints = { action, items, typed: "", tone };
    this.#renderHints();
  }

  #renderHints() {
    const { items, typed, tone } = this.#hints;
    const doc = this.#doc;
    for (const item of items) {
      const match = item.label.startsWith(typed);
      item.node.style.display = match ? "" : "none";
      if (!match) continue;
      const done = doc.createElement("span");
      done.style.cssText = LABEL_TYPED;
      done.textContent = typed;
      const next = doc.createElement("span");
      if (typed) next.style.cssText = LABEL_NEXT[tone];
      next.textContent = item.label.slice(typed.length);
      item.node.replaceChildren(done, next);
    }
  }

  #hintKey(event) {
    if (event.metaKey || event.ctrlKey) {
      this.exit();
      return false;
    }
    const hints = this.#hints;
    if (event.key === "Escape") {
      this.exit();
    } else if (event.key === "Backspace") {
      hints.typed = hints.typed.slice(0, -1);
      this.#renderHints();
    } else if (event.key.length === 1) {
      const typed = hints.typed + event.key.toLowerCase();
      const matches = hints.items.filter(item => item.label.startsWith(typed));
      if (matches.length === 1 && matches[0].label === typed) {
        const { action } = hints;
        this.exit();
        try {
          this.#act(matches[0].el, action);
        } catch (error) {
          console.error("Mantra: hint action failed", error);
        }
      } else if (matches.length) {
        hints.typed = typed;
        this.#renderHints();
      }
    }
    return true;
  }

  #act(el, action) {
    if (!el.isConnected) return;
    if (action === "copy") {
      this.#host.copy(el.href);
      this.#host.notice("copiedLink");
      return;
    }
    if (action === "focus" || (action === "click" && el.matches(TEXT_FIELD))) {
      this.#focusField(el);
      return;
    }
    const link = el.closest?.("a[href]");
    const utils = this.#win.windowUtils;
    let mods = 0;
    if (link && action === "tab") mods = utils.MODIFIER_META | utils.MODIFIER_SHIFT;
    else if (link && action === "background") mods = utils.MODIFIER_META;
    this.#click(el, mods);
  }

  // A real click at the element's middle: the browser makes trusted mouse
  // events, so the page's own handlers run and Cmd opens links in tabs.
  #click(el, mods) {
    const win = this.#win;
    const rect = [...el.getClientRects()].find(r => r.width > 0 && r.height > 0) ?? el.getBoundingClientRect();
    const x = clamp(rect.left + Math.min(rect.width / 2, 20), 0, win.innerWidth - 1);
    const y = clamp(rect.top + rect.height / 2, 0, win.innerHeight - 1);
    // Firefox 141 and later: window.synthesizeMouseEvent. Older builds
    // have windowUtils.sendMouseEvent.
    const send = (type, clickCount) => {
      if (typeof win.synthesizeMouseEvent === "function") {
        win.synthesizeMouseEvent(type, x, y, { button: 0, clickCount, modifiers: mods }, { toWindow: true });
      } else {
        win.windowUtils.sendMouseEvent(type, x, y, 0, clickCount, mods);
      }
    };
    send("mousemove", 0);
    send("mousedown", 1);
    send("mouseup", 1);
  }

  #focusField(el) {
    el.focus();
    try {
      const end = el.value?.length;
      if (Number.isInteger(end)) el.setSelectionRange(end, end);
    } catch {}
  }

  #focusFirstInput() {
    const doc = this.#doc;
    const onScreen = hintTargets(doc, "input")[0]?.el;
    const anywhere = [...doc.querySelectorAll(TEXT_FIELD)].find(el => !el.disabled && el.getClientRects().length);
    const el = onScreen ?? anywhere;
    if (!el) {
      this.#host.notice("noInputs");
      return;
    }
    el.scrollIntoView({ block: "nearest" });
    this.#focusField(el);
  }

  // Section: visual mode

  #startVisual(line) {
    const win = this.#win;
    const doc = this.#doc;
    const selection = win.getSelection();
    if (!selection.rangeCount || selection.isCollapsed) {
      const start = this.#firstTextOnScreen(doc);
      if (!start) {
        this.#host.notice("noText");
        return;
      }
      selection.collapse(start, 0);
    }
    this.#setMode("visual", "");
    this.#visual = { line };
    if (line) this.#lineSelect();
    this.#visualBadge();
  }

  #visualBadge() {
    this.#showBadge(`${this.#visual.line ? "VISUAL LINE" : "VISUAL"} · hjkl w b 0 $ gg G o · y copy · Esc`);
  }

  #firstTextOnScreen(doc) {
    if (!doc.body) return null;
    const win = doc.defaultView;
    const walker = doc.createTreeWalker(doc.body, 4 /* NodeFilter.SHOW_TEXT */);
    const range = doc.createRange();
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.data.trim()) continue;
      range.selectNodeContents(node);
      const rect = range.getBoundingClientRect();
      if (rect.height > 0 && rect.bottom > 0 && rect.top < win.innerHeight) return node;
    }
    return null;
  }

  #lineSelect() {
    const selection = this.#win.getSelection();
    const forward = this.#forward(selection);
    if (forward) {
      this.#swap(selection);
      selection.modify("extend", "backward", "lineboundary");
      this.#swap(selection);
      selection.modify("extend", "forward", "lineboundary");
    } else {
      this.#swap(selection);
      selection.modify("extend", "forward", "lineboundary");
      this.#swap(selection);
      selection.modify("extend", "backward", "lineboundary");
    }
  }

  #forward(selection) {
    if (!selection.anchorNode || !selection.focusNode) return true;
    const doc = this.#doc;
    const range = doc.createRange();
    range.setStart(selection.anchorNode, selection.anchorOffset);
    range.setEnd(selection.focusNode, selection.focusOffset);
    return !range.collapsed || (selection.anchorNode === selection.focusNode && selection.anchorOffset <= selection.focusOffset);
  }

  #swap(selection) {
    const { anchorNode, anchorOffset, focusNode, focusOffset } = selection;
    if (anchorNode && focusNode) selection.setBaseAndExtent(focusNode, focusOffset, anchorNode, anchorOffset);
  }

  #visualKey(event) {
    if (event.metaKey) return false; // Cmd+C copies as usual.
    const selection = this.#win.getSelection();
    const move = (direction, unit) => selection.modify("extend", direction, unit);
    const visual = this.#visual;
    const g = visual.g;
    visual.g = false;
    switch (event.key) {
      case "Escape":
        selection.collapseToEnd?.();
        this.exit();
        return true;
      case "h": case "ArrowLeft": move("backward", "character"); break;
      case "l": case "ArrowRight": move("forward", "character"); break;
      case "j": case "ArrowDown": move("forward", "line"); if (visual.line) move("forward", "lineboundary"); break;
      case "k": case "ArrowUp": move("backward", "line"); if (visual.line) move("backward", "lineboundary"); break;
      case "w": case "e": move("forward", "word"); break;
      case "b": move("backward", "word"); break;
      case "0": case "^": move("backward", "lineboundary"); break;
      case "$": move("forward", "lineboundary"); break;
      case "G": move("forward", "documentboundary"); break;
      case "g":
        if (!g) {
          visual.g = true;
          return true;
        }
        move("backward", "documentboundary");
        break;
      case "o": this.#swap(selection); break;
      case "V":
        visual.line = !visual.line;
        if (visual.line) this.#lineSelect();
        this.#visualBadge();
        break;
      case "v":
        visual.line = false;
        this.#visualBadge();
        break;
      case "y": {
        const text = selection.toString();
        if (text) {
          this.#host.copy(text);
          this.#host.notice("copiedText");
        }
        selection.collapseToEnd?.();
        this.exit();
        return true;
      }
      default:
        return true;
    }
    selection.focusNode?.parentElement?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    return true;
  }

  // Section: moving between pages

  #followRel(which) {
    const doc = this.#doc;
    const win = this.#win;
    const rel = doc.querySelector(`a[rel~=${which}][href], link[rel~=${which}][href]`);
    const pattern = which === "next" ? NEXT_TEXT : PREV_TEXT;
    let target = rel;
    if (!target) {
      for (const a of doc.querySelectorAll("a[href], [role=link]")) {
        const text = (a.innerText || a.getAttribute("aria-label") || a.title || "").replace(/\s+/g, " ").trim();
        if (text && text.length < 30 && pattern.test(text) && a.getClientRects().length) {
          target = a;
          break;
        }
      }
    }
    if (!target) {
      this.#host.notice(which === "next" ? "noNext" : "noPrev");
      return;
    }
    if (target.localName === "link") {
      if (/^https?:/i.test(target.href)) win.location.href = target.href;
      return;
    }
    try {
      doc.notifyUserGestureActivation();
    } catch {}
    target.click();
  }

  #goUp(root) {
    const win = this.#win;
    let url;
    try {
      url = new URL(win.location.href);
    } catch {
      return;
    }
    if (!/^(https?|file):$/.test(url.protocol)) return;
    const before = url.href;
    if (root) {
      url.pathname = "/";
      url.search = "";
      url.hash = "";
    } else if (url.hash) {
      url.hash = "";
    } else if (url.search) {
      url.search = "";
    } else {
      const parts = url.pathname.replace(/\/+$/, "").split("/");
      parts.pop();
      url.pathname = `${parts.join("/")}/`;
    }
    if (url.href === before) {
      this.#host.notice("atTop");
      return;
    }
    win.location.href = url.href;
  }

  // Section: video speed

  #speed(change) {
    const media = Data.mainMedia(this.#doc);
    if (!media) {
      this.#host.notice("noMedia");
      return;
    }
    const rate = clamp(Math.round(change(media.playbackRate) * 100) / 100, RATE_MIN, RATE_MAX);
    media.playbackRate = rate;
    this.#host.notice("speed", rate);
  }
}
