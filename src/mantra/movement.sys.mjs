// Mantra movement: Harpoon slots, tab marks, the jump list and opener
// relations (parent, children and siblings of a tab).
//
// Tabs are found again by an id Mantra stores on each tab through
// SessionStore, so slots and marks survive a restart. When the tab is gone,
// a slot opens its saved URL in a new tab. Slots and marks are saved in
// mantra-state.json (store.sys.mjs). The jump list lives in memory.
// No network code: the only page loaded is a slot's own URL, when you pick
// a slot whose tab was closed.

import * as Store from "./store.sys.mjs";
import * as Sources from "./palette/sources.sys.mjs";
import * as Ops from "./ops.sys.mjs";
import { setTimeout, clearTimeout } from "resource://gre/modules/Timer.sys.mjs";

// SessionStore through the tab's window: Zen doesn't serve the module at
// Firefox's resource:// path.
function sessionStore(tab) {
  return tab.ownerDocument.defaultView.SessionStore;
}

export const HARPOON_SLOTS = 4;
const ID_KEY = "mantraId";
const OPENER_KEY = "mantraOpener";
const JUMP_MAX = 100;
// A tab must stay selected this long to count as a visit. Zen selects a
// workspace's last tab on the way to another tab, and that isn't a visit.
const JUMP_SETTLE_MS = 250;
const MARK_KEY = /^[a-zA-Z0-9]$/;

// Section: tab ids

function live(tab) {
  return !!tab && tab.isConnected && !tab.closing;
}

export function tabId(tab) {
  let id = "";
  try {
    id = sessionStore(tab).getCustomTabValue(tab, ID_KEY);
  } catch {
    id = "";
  }
  if (!id) {
    id = Services.uuid.generateUUID().toString().slice(1, -1);
    try {
      sessionStore(tab).setCustomTabValue(tab, ID_KEY, id);
    } catch {
      // The tab isn't tracked by SessionStore (a private window).
    }
  }
  return id;
}

function storedId(tab) {
  try {
    return sessionStore(tab).getCustomTabValue(tab, ID_KEY) || "";
  } catch {
    return "";
  }
}

export function findTabById(win, id) {
  if (!id) return null;
  return Sources.tabs(win).map(t => t.tab).find(t => storedId(t) === id) ?? null;
}

// A saved pointer to a tab: { id, url, title }.
export function slotFor(tab) {
  return { id: tabId(tab), url: Sources.tabUrl(tab), title: tab.label || "" };
}

// The open tab for a slot: by id, or else the first tab on the same URL.
export function findTab(win, slot) {
  if (!slot) return null;
  const byId = findTabById(win, slot.id);
  if (byId) return byId;
  return slot.url ? Sources.tabs(win).map(t => t.tab).find(t => Sources.tabUrl(t) === slot.url) ?? null : null;
}

// Shows the slot's tab, or opens its URL when the tab is gone. Returns the
// tab, or null.
export async function goToSlot(win, slot) {
  const tab = findTab(win, slot);
  if (tab) {
    await Sources.switchToTab(win, tab);
    return tab;
  }
  if (!slot?.url) return null;
  const opened = Sources.openUrl(win, slot.url, "tab");
  return opened ?? win.gBrowser.selectedTab;
}

// Section: Harpoon (up to 4 tabs per workspace)

function harpoonKey(win) {
  return win.gZenWorkspaces?.activeWorkspace || "default";
}

function allHarpoons() {
  const value = Store.get("harpoon", {});
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

export function harpoon(win) {
  const list = allHarpoons()[harpoonKey(win)];
  return Array.isArray(list) ? list.filter(s => s && typeof s.url === "string").slice(0, HARPOON_SLOTS) : [];
}

function saveHarpoon(win, list) {
  const all = allHarpoons();
  if (list.length) all[harpoonKey(win)] = list;
  else delete all[harpoonKey(win)];
  Store.set("harpoon", all);
}

// The slot number (1-4) the tab has, or 0.
export function harpoonIndex(win, tab) {
  const id = storedId(tab);
  const url = Sources.tabUrl(tab);
  const list = harpoon(win);
  const index = list.findIndex(s => (id && s.id === id));
  return (index >= 0 ? index : list.findIndex(s => !s.id && s.url === url)) + 1;
}

// Returns { added: n } with the new slot number, { already: n }, or { full: true }.
export function harpoonAdd(win, tab) {
  Ops.refusePrivate(win);
  const already = harpoonIndex(win, tab);
  if (already) return { already };
  const list = harpoon(win);
  if (list.length >= HARPOON_SLOTS) return { full: true };
  list.push(slotFor(tab));
  saveHarpoon(win, list);
  return { added: list.length };
}

// Puts the tab in slot n (1-4), replacing what was there.
export function harpoonSet(win, n, tab) {
  Ops.refusePrivate(win);
  const list = harpoon(win).filter(s => s.id !== storedId(tab));
  const slot = slotFor(tab);
  if (n - 1 < list.length) list[n - 1] = slot;
  else list.push(slot);
  saveHarpoon(win, list.slice(0, HARPOON_SLOTS));
}

export function harpoonRemove(win, n) {
  const list = harpoon(win);
  list.splice(n - 1, 1);
  saveHarpoon(win, list);
}

export function harpoonMove(win, n, step) {
  const list = harpoon(win);
  const to = n - 1 + step;
  if (to < 0 || to >= list.length) return n;
  [list[n - 1], list[to]] = [list[to], list[n - 1]];
  saveHarpoon(win, list);
  return to + 1;
}

export function harpoonClear(win) {
  saveHarpoon(win, []);
}

// Keeps titles and URLs up to date for slots whose tab is open.
export function harpoonRefresh(win) {
  const list = harpoon(win);
  if (Ops.isPrivate(win)) return list;
  let changed = false;
  for (const slot of list) {
    const tab = findTabById(win, slot.id);
    if (!tab) continue;
    const url = Sources.tabUrl(tab);
    if (url && (url !== slot.url || tab.label !== slot.title)) {
      slot.url = url;
      slot.title = tab.label || slot.title;
      changed = true;
    }
  }
  if (changed) saveHarpoon(win, list);
  return list;
}

export async function harpoonGo(win, n) {
  const slot = harpoon(win)[n - 1];
  if (!slot) return null;
  const tab = await goToSlot(win, slot);
  // A reopened page gets a new tab: point the slot at it. Keep the saved
  // URL and title, the new tab is still loading.
  if (tab && tab !== findTabById(win, slot.id) && !Ops.isPrivate(win)) {
    const list = harpoon(win);
    list[n - 1] = { ...slot, id: tabId(tab) };
    saveHarpoon(win, list);
  }
  return tab;
}

// Section: marks (one letter or digit -> a tab, in any workspace)

export function isMarkKey(key) {
  return typeof key === "string" && MARK_KEY.test(key);
}

export function marks() {
  const value = Store.get("marks", {});
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([key, slot]) => isMarkKey(key) && typeof slot?.url === "string"));
}

export function setMark(key, tab) {
  if (!isMarkKey(key)) return false;
  Ops.refusePrivate(tab.ownerDocument.defaultView);
  Store.set("marks", { ...marks(), [key]: slotFor(tab) });
  return true;
}

export function removeMark(key) {
  const all = marks();
  delete all[key];
  Store.set("marks", all);
}

export async function goToMark(win, key) {
  const slot = marks()[key];
  if (!slot) return null;
  const tab = await goToSlot(win, slot);
  if (tab && tab !== findTabById(win, slot.id) && !Ops.isPrivate(win)) Store.set("marks", { ...marks(), [key]: { ...slot, id: tabId(tab) } });
  return tab;
}

// Section: jump list (tabs you visited, across workspaces)

const jumpLists = new WeakMap();

function jumpState(win) {
  let state = jumpLists.get(win);
  if (!state) {
    state = { list: [], index: -1, moving: false, timer: 0 };
    jumpLists.set(win, state);
  }
  return state;
}

// Call on every TabSelect.
export function noteSelected(win, tab) {
  const state = jumpState(win);
  clearTimeout(state.timer);
  if (state.moving) return;
  state.timer = setTimeout(() => {
    if (win.closed || win.gBrowser.selectedTab !== tab || !live(tab) || tab.hasAttribute("zen-glance-tab")) return;
    // Like vim: a new visit drops the forward part and any older visit to
    // the same tab.
    state.list = state.list.slice(0, state.index + 1).filter(t => live(t) && t !== tab);
    state.list.push(tab);
    if (state.list.length > JUMP_MAX) state.list.splice(0, state.list.length - JUMP_MAX);
    state.index = state.list.length - 1;
  }, JUMP_SETTLE_MS);
}

// The tabs in the jump list, oldest first, and where you are in it.
export function jumps(win) {
  const state = jumpState(win);
  const current = state.list[state.index];
  state.list = state.list.filter(live);
  state.index = Math.max(-1, state.list.indexOf(current));
  if (state.index < 0) state.index = state.list.length - 1;
  return { list: [...state.list], index: state.index };
}

// step -1 goes back, +1 forward. Returns the tab, or null at either end.
export async function jump(win, step) {
  const state = jumpState(win);
  clearTimeout(state.timer);
  jumps(win);
  const current = win.gBrowser.selectedTab;
  // The selected tab isn't in the list yet (it was selected moments ago):
  // add it, so going back and then forward returns to it.
  if (step < 0 && state.list[state.index] !== current && live(current)) {
    state.list = state.list.slice(0, state.index + 1).filter(t => t !== current);
    state.list.push(current);
    state.index = state.list.length - 1;
  }
  let index = state.index + step;
  while (index >= 0 && index < state.list.length && (!live(state.list[index]) || state.list[index] === current)) index += step;
  const target = state.list[index];
  if (!target) return null;
  state.index = index;
  state.moving = true;
  try {
    await Sources.switchToTab(win, target);
  } finally {
    state.moving = false;
  }
  return target;
}

// Goes to a tab chosen from the jump list, keeping the list as it is.
export async function jumpTo(win, tab) {
  const state = jumpState(win);
  const index = state.list.indexOf(tab);
  if (index < 0) return Sources.switchToTab(win, tab);
  state.index = index;
  state.moving = true;
  try {
    return await Sources.switchToTab(win, tab);
  } finally {
    state.moving = false;
  }
}

// Section: opener relations

// Call on TabOpen. Firefox forgets openerTab after a restart, so keep the
// opener's id on the new tab.
export function noteOpened(tab) {
  const opener = tab.openerTab;
  if (!live(opener)) return;
  try {
    sessionStore(tab).setCustomTabValue(tab, OPENER_KEY, tabId(opener));
  } catch {
    // Not tracked (private window).
  }
}

function openerId(tab) {
  try {
    return sessionStore(tab).getCustomTabValue(tab, OPENER_KEY) || "";
  } catch {
    return "";
  }
}

export function parentTab(win, tab) {
  if (live(tab.openerTab)) return tab.openerTab;
  return findTabById(win, openerId(tab));
}

export function childTabs(win, tab) {
  const id = storedId(tab);
  return Sources.tabs(win).map(t => t.tab).filter(t => t !== tab && (t.openerTab === tab || (id && openerId(t) === id)));
}

export function siblingTabs(win, tab) {
  const parent = parentTab(win, tab);
  return parent ? childTabs(win, parent).filter(t => t !== tab) : [];
}

// The most recently used tab other than `tab`, in this workspace first.
export function lastUsedTab(win, tab) {
  const wsId = tab.getAttribute("zen-workspace-id");
  const others = Sources.tabs(win).map(t => t.tab).filter(t => t !== tab && live(t))
    .sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0));
  return others.find(t => t.getAttribute("zen-workspace-id") === wsId) ?? others[0] ?? null;
}
