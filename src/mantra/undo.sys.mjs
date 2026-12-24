// Mantra undo: one step back for each bulk change (close, move to a
// workspace, add to or make a folder, pin, mute, sort, group by site).
// A change records how to put the tabs back, and ⌘. U (or ⌘Z in the
// palette) runs the newest record. One list per window, newest last.
// No network code.

import { setTimeout } from "resource://gre/modules/Timer.sys.mjs";
import { logError } from "./health.sys.mjs";

const MAX = 20;
const stacks = new WeakMap();

function stack(win) {
  if (!stacks.has(win)) stacks.set(win, []);
  return stacks.get(win);
}

function live(tab) {
  return !!tab && tab.isConnected && !tab.closing;
}

const realTab = t => !t.hasAttribute("zen-empty-tab") && !t.hasAttribute("zen-glance-tab");

// label says what it undoes ("Close 3 tabs"). undo may be async.
export function record(win, label, undo) {
  const list = stack(win);
  list.push({ label, undo, at: Date.now() });
  if (list.length > MAX) list.shift();
}

export function last(win) {
  return stack(win).at(-1) ?? null;
}

// Runs the newest record. Returns its label, or null when there is none.
export async function undoLast(win) {
  const entry = stack(win).pop();
  if (!entry) return null;
  await entry.undo();
  return entry.label;
}

// Section: closing

const SAVE_WAIT = 5000; // ms
const EMPTY = new Set(["", "about:blank", "about:home", "about:newtab", "about:privatebrowsing"]);
const urlOf = tab => tab.linkedBrowser?.currentURI?.spec ?? "";
// saved: false for an empty tab, which Firefox doesn't keep.
const page = tab => {
  const url = urlOf(tab);
  return { tab, url, saved: !EMPTY.has(url) };
};
const closedUrl = c => c.state?.entries?.[(c.state.index ?? 1) - 1]?.url ?? c.state?.entries?.at(-1)?.url ?? "";

// Pairs closed entries with the tabs they were: [closedId, tab]. Firefox
// adds a tab to its closed list, or updates its address there, only once the
// page has sent its last history. On a busy Mac that can take over a second,
// so this waits for tabs that aren't there yet.
async function whenSaved(pages, closed) {
  const end = Date.now() + SAVE_WAIT;
  for (;;) {
    const missing = [...pages];
    const pairs = [];
    for (const c of closed()) {
      const i = missing.findIndex(p => p.url === closedUrl(c));
      if (i < 0) continue;
      pairs.push([c.closedId, missing[i].tab]);
      missing.splice(i, 1);
    }
    if (!missing.some(p => p.saved) || Date.now() > end) return pairs;
    await new Promise(resolve => setTimeout(resolve, 50));
  }
}

// Call just before closing tabs. Firefox closes them a moment later, so
// the closed-tab ids aren't known yet. Undo looks for closed entries that
// weren't there before, with the same pages, and reopens those. Firefox's
// own places are off when the tabs weren't next to each other, and it may
// pick the workspace on screen, so the snapshot puts each one back.
export function beforeClose(win, tabs) {
  const ss = win.SessionStore;
  const before = new Set(ss.getClosedTabDataForWindow(win).map(c => c.closedId));
  const valid = tabs.filter(live);
  const items = snapshot(win, valid);
  const wasSelected = valid.find(t => t.selected) ?? null;
  // Read now: a closed tab has no browser left.
  const pages = valid.map(page);
  return async () => {
    const pairs = await whenSaved(pages, () => ss.getClosedTabDataForWindow(win).filter(c => !before.has(c.closedId)));
    const zw = win.gZenWorkspaces;
    const selected = win.gBrowser.selectedTab;
    const activeWs = zw?.activeWorkspace;
    const reopened = new Map(); // closed tab -> reopened tab
    // Newest first, as Firefox's own "Reopen closed tab" does.
    for (const [id, old] of pairs) {
      const index = ss.getClosedTabDataForWindow(win).findIndex(c => c.closedId === id);
      if (index < 0) continue;
      const tab = ss.undoCloseTab(win, index);
      if (tab) reopened.set(old, tab);
    }
    // Let Zen file the reopened tabs first.
    await new Promise(resolve => setTimeout(resolve, 150));
    // Firefox selects each tab it reopens, and Zen follows it to its
    // workspace. Go back to the tab you were on, or to the closed tab that
    // was selected, and to that tab's workspace.
    const target = reopened.get(wasSelected) ?? (live(selected) ? selected : null);
    const targetWs = target?.getAttribute("zen-workspace-id") || activeWs;
    try {
      if (zw && targetWs && zw.activeWorkspace !== targetWs) await zw.changeWorkspaceWithID(targetWs);
    } catch (error) {
      logError("undo: can't go back to the workspace", error);
    }
    if (live(target)) win.gBrowser.selectedTab = target;
    const swap = tab => reopened.get(tab) ?? tab;
    restore(win, items.filter(item => reopened.has(item.tab)).map(item => ({
      ...item, tab: swap(item.tab), above: item.above.map(swap), below: item.below.map(swap),
    })), []);
    return reopened.size;
  };
}

// Section: deleted folders

// Call just before deleting a folder. Undo makes a folder with the same
// name in the same place and puts its tabs back in it. Closed tabs come
// back first: Firefox saves the deleted folder as a closed tab group, but
// reopens it as a plain group, not a Zen folder. Tabs in subfolders come
// back in the one folder.
export function beforeFolderDelete(win, folder, closing) {
  const info = {
    id: folder.id,
    label: folder.label,
    ws: folder.getAttribute("zen-workspace-id"),
    after: folder.previousElementSibling,
    tabs: (folder.allItemsRecursive ?? folder.tabs ?? []).filter(t => t.localName === "tab" && realTab(t)),
  };
  const pages = closing ? info.tabs.map(page) : [];
  return async () => {
    let tabs = info.tabs.filter(live);
    let group = null;
    if (closing) {
      await whenSaved(pages, () => win.SessionStore.getClosedTabGroups({ sourceWindow: win }).find(g => g.id === info.id)?.tabs ?? []);
      group = win.SessionStore.undoCloseTabGroup(win, info.id);
      tabs = [...(group?.tabs ?? [])].filter(realTab);
    }
    if (!tabs.length) return;
    const options = { label: info.label, workspaceId: info.ws, renameFolder: false };
    if (info.after?.isConnected && info.after.parentNode) options.insertAfter = info.after;
    for (const tab of tabs) if (tab.group && !tab.group.isZenFolder) win.gBrowser.ungroupTab(tab);
    win.gZenFolders.createFolder(tabs, options);
    if (group?.isConnected && !group.tabs.length) group.remove();
  };
}

// Section: moves, folders, pins

// Where each tab is now: workspace, folder, pinned, muted, and its
// neighbours in its workspace. Sorted in list order.
function snapshot(win, tabs) {
  const order = [...win.gBrowser.tabs].filter(realTab);
  const all = (() => {
    try {
      return [...(win.gZenWorkspaces?.allStoredTabs ?? [])].filter(realTab);
    } catch {
      return [];
    }
  })();
  const list = all.length ? all : order;
  return tabs
    .filter(t => live(t) && !t.hasAttribute("zen-essential"))
    .map(tab => {
      const ws = tab.getAttribute("zen-workspace-id");
      const same = list.filter(t => t.getAttribute("zen-workspace-id") === ws && !t.hasAttribute("zen-essential"));
      const i = same.indexOf(tab);
      return {
        tab,
        ws,
        pinned: tab.pinned,
        muted: tab.muted,
        folder: tab.group?.isZenFolder ? tab.group : null,
        // Neighbours in its workspace, nearest first.
        above: same.slice(0, i).reverse(),
        below: same.slice(i + 1),
        index: list.indexOf(tab),
      };
    })
    .sort((a, b) => a.index - b.index);
}

// Call before changing tabs. Returns a function that puts each tab back in
// its workspace, folder, pinned state, mute state and place in the list.
// made: folders the change creates, deleted on undo once they are empty.
export function beforeChange(win, tabs) {
  const items = snapshot(win, tabs);
  return (made = []) => restore(win, items, made);
}

function restore(win, items, made) {
  const { gBrowser } = win;
  const todo = items.filter(item => live(item.tab));

  // Workspaces first, in one Zen call per workspace.
  const byWs = new Map();
  for (const item of todo) {
    if (item.ws && item.tab.getAttribute("zen-workspace-id") !== item.ws) {
      if (!byWs.has(item.ws)) byWs.set(item.ws, []);
      byWs.get(item.ws).push(item.tab);
    }
  }
  for (const [ws, tabs] of byWs) win.gZenWorkspaces?.moveTabsToWorkspace(tabs, ws);

  for (const item of todo) {
    const { tab } = item;
    const folder = item.folder?.isConnected ? item.folder : null;
    if (tab.group && tab.group !== folder) gBrowser.ungroupTab(tab);
    if (folder && tab.group !== folder) {
      if (!tab.pinned) gBrowser.pinTab(tab);
      folder.addTabs([tab]);
    }
    // Zen keeps tabs pinned after they leave a folder.
    if (!folder && tab.pinned !== item.pinned) {
      if (item.pinned) gBrowser.pinTab(tab);
      else gBrowser.unpinTab(tab);
    }
    if (tab.muted !== item.muted) tab.toggleMuteAudio();
  }

  // Places, in the old order. Each tab goes after the nearest old
  // neighbour above that is in the same section (pinned or not) and folder.
  // Tabs earlier in this list are back in place by then. Failing that, it
  // goes before the nearest old neighbour below that didn't move, or to
  // the top of its section.
  const moved = new Set(todo.map(item => item.tab));
  const fits = (other, tab) => live(other) && other !== tab && realTab(other)
    && !other.hasAttribute("zen-essential")
    && other.pinned === tab.pinned && other.group === tab.group
    && other.getAttribute("zen-workspace-id") === tab.getAttribute("zen-workspace-id");
  for (const item of todo) {
    const { tab } = item;
    try {
      const above = item.above.find(t => fits(t, tab));
      const below = above ? null : item.below.find(t => !moved.has(t) && fits(t, tab));
      const first = above || below ? null : [...gBrowser.tabs].find(t => fits(t, tab));
      if (above) gBrowser.moveTabAfter(tab, above);
      else if (below) gBrowser.moveTabBefore(tab, below);
      else if (first && first._tPos < tab._tPos) gBrowser.moveTabBefore(tab, first);
    } catch (error) {
      logError("undo: can't move tab back", error);
    }
  }

  for (const folder of made) {
    if (folder?.isConnected && !(folder.tabs ?? []).some(realTab)) folder.delete();
  }
  return todo.length;
}
