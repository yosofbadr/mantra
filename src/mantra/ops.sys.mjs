// Mantra tab, folder, workspace and split view operations on Zen.
// Commands call these. Each takes the browser window first.
// Bulk changes go through one Firefox or Zen call, so one "Reopen closed
// tab" brings back a whole batch. No network code.

import { setTimeout, clearTimeout } from "resource://gre/modules/Timer.sys.mjs";
import { logError } from "./health.sys.mjs";

// Section: private windows

export function isPrivate(win) {
  return win.docShell.QueryInterface(Ci.nsILoadContext).usePrivateBrowsing;
}

// Call before saving anything about a window's tabs to a file.
export function refusePrivate(win) {
  if (isPrivate(win)) throw Object.assign(new Error("Mantra saves nothing from a private window"), { toast: true });
}

// Section: tabs

function live(tab) {
  return !!tab && tab.isConnected && !tab.closing;
}

function isEssential(tab) {
  return tab.hasAttribute("zen-essential");
}

// The tab you are on. While a Glance preview is open, list operations
// (move, pin, folders) act on the tab under it.
export function currentTab(win) {
  const tab = win.gBrowser.selectedTab;
  try {
    return win.gZenGlanceManager?.getTabOrGlanceParent?.(tab) || tab;
  } catch {
    return tab;
  }
}

// Tabs of the workspace on screen, essentials included, in sidebar order.
export function visibleTabs(win) {
  return [...win.gBrowser.tabs].filter(t =>
    live(t) && !t.hidden && !t.hasAttribute("zen-glance-tab") && !t.hasAttribute("zen-empty-tab"));
}

// Use Zen's visibility rules for collapsed folders, active tabs and splits.
function sidebarRowShown(row) {
  try {
    if (typeof row.visible === "boolean") return row.visible;
  } catch {}
  if (row.hidden) return false;
  for (let parent = row.group; parent?.isZenFolder; parent = parent.group) {
    if (parent.collapsed && !row.hasAttribute?.("folder-active")) return false;
  }
  return true;
}

export function sidebarRows(win) {
  const active = win.gZenWorkspaces?.activeWorkspace;
  const tabs = visibleTabs(win).filter(sidebarRowShown);
  const folders = [...win.gBrowser.tabContainer.querySelectorAll("zen-folder")].filter(folder => {
    const workspace = folder.getAttribute("zen-workspace-id");
    return live(folder) && (!active || !workspace || workspace === active) && sidebarRowShown(folder);
  });
  return [...tabs, ...folders].sort((a, b) =>
    a.compareDocumentPosition(b) & win.Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1);
}

// Every tab in the window, in every workspace.
export function allTabs(win) {
  let all = null;
  try {
    all = win.gZenWorkspaces?.allStoredTabs;
  } catch {
    all = null;
  }
  if (!all?.length) all = win.gBrowser.tabs;
  return [...all].filter(t => live(t) && !t.hasAttribute("zen-glance-tab") && !t.hasAttribute("zen-empty-tab"));
}

// Unpinned tabs on screen. Pinned tabs, essentials and folder tabs (Zen
// pins those) are never closed or sorted in bulk.
export function looseTabs(win) {
  return visibleTabs(win).filter(t => !t.pinned && !isEssential(t) && !t.group);
}

// Tabs that "Close other tabs" closes: unpinned ones, without the current
// tab and the tabs split with it.
export function otherTabs(win) {
  const current = currentTab(win);
  const keep = new Set([current, ...(splitTabsOf(win, current) ?? [])]);
  return visibleTabs(win).filter(t => !t.pinned && !isEssential(t) && !keep.has(t));
}

// side: "above" or "below" the current tab. Unpinned tabs only.
export function tabsBeside(win, side) {
  const current = currentTab(win);
  const list = visibleTabs(win);
  const index = list.indexOf(current);
  if (index < 0) return [];
  const part = side === "above" ? list.slice(0, index) : list.slice(index + 1);
  return part.filter(t => !t.pinned && !isEssential(t));
}

export function closeTabs(win, tabs) {
  const valid = tabs.filter(live);
  if (valid.length) win.gBrowser.removeTabs(valid);
  return valid.length;
}

// Reloads a tab, or loads it when it is unloaded. An unloaded tab has no
// browser. Firefox makes one and then puts the tab's history back, and a
// reload that comes before that is done leaves the tab unloaded for good.
export function reloadTab(win, tab) {
  if (!live(tab)) return;
  const { gBrowser } = win;
  if (tab.linkedPanel || !gBrowser.insertBrowser) {
    gBrowser.reloadTab(tab);
    return;
  }
  const load = () => {
    clearTimeout(timer);
    tab.removeEventListener("SSTabRestoring", load);
    if (live(tab) && tab.hasAttribute("pending")) gBrowser.reloadTab(tab);
  };
  const timer = setTimeout(load, 5000);
  tab.addEventListener("SSTabRestoring", load);
  gBrowser.insertBrowser(tab);
}

// Firefox picks another tab first if the current one is unloaded.
export async function unloadTabs(win, tabs) {
  const valid = tabs.filter(t => live(t) && !t.hasAttribute("pending"));
  if (valid.length) await win.gBrowser.explicitUnloadTabs(valid);
  return valid.length;
}

// Pins them all, or unpins them all when every one is pinned already.
export function togglePinTabs(win, tabs) {
  const valid = tabs.filter(t => live(t) && !isEssential(t));
  const unpin = valid.length && valid.every(t => t.pinned);
  for (const tab of valid) {
    if (unpin) win.gBrowser.unpinTab(tab);
    else if (!tab.pinned) win.gBrowser.pinTab(tab);
  }
  return { count: valid.length, unpin };
}

// Mutes them all, or unmutes them all when every one is muted already.
export function toggleMuteTabs(win, tabs) {
  const valid = tabs.filter(live);
  const unmute = valid.length && valid.every(t => t.muted);
  for (const tab of valid) if (tab.muted === unmute) tab.toggleMuteAudio();
  return { count: valid.length, unmute };
}

export function tabsToNewWindow(win, tabs) {
  const valid = tabs.filter(t => live(t) && !t.hasAttribute("zen-glance-tab"));
  if (!valid.length) return 0;
  if (win.gBrowser.replaceTabsWithWindow) win.gBrowser.replaceTabsWithWindow(valid);
  else win.gBrowser.replaceTabWithWindow(valid[0]);
  return valid.length;
}

export function playingTabs(win) {
  return allTabs(win).filter(t => t.hasAttribute("soundplaying"));
}

export function siteOf(tab) {
  try {
    const url = tab.linkedBrowser?.currentURI?.spec ?? "";
    if (!/^https?:/.test(url)) return "";
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

// Unpinned tabs that show a page already open in another tab, in every
// workspace. Keeps the current tab, then a pinned or essential copy, then
// the one used last. Returns [{ tab, keep }].
export function duplicateTabs(win) {
  const current = currentTab(win);
  const groups = new Map();
  for (const tab of allTabs(win)) {
    const url = (tab.linkedBrowser?.currentURI?.spec ?? "").replace(/#.*$/, "");
    if (!url || url === "about:blank" || url === "about:newtab") continue;
    if (!groups.has(url)) groups.set(url, []);
    groups.get(url).push(tab);
  }
  const rank = t => (t === current ? 3 : isEssential(t) || t.pinned ? 2 : 1);
  const out = [];
  for (const tabs of groups.values()) {
    if (tabs.length < 2) continue;
    tabs.sort((a, b) => rank(b) - rank(a) || (b.lastAccessed || 0) - (a.lastAccessed || 0));
    const keep = tabs[0];
    for (const tab of tabs.slice(1)) {
      if (!tab.pinned && !isEssential(tab)) out.push({ tab, keep });
    }
  }
  return out;
}

export const SORTS = {
  site: { label: "By site", compare: (a, b) => siteOf(a).localeCompare(siteOf(b)) },
  title: { label: "By title, A to Z", compare: (a, b) => (a.label || "").localeCompare(b.label || "") },
  titleDesc: { label: "By title, Z to A", compare: (a, b) => (b.label || "").localeCompare(a.label || "") },
  recent: { label: "Most recently used first", compare: (a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0) },
  oldest: { label: "Least recently used first", compare: (a, b) => (a.lastAccessed || 0) - (b.lastAccessed || 0) },
};

// Sorts the unpinned tabs on screen. Folders and pinned tabs stay put.
export function sortTabs(win, by) {
  const tabs = looseTabs(win);
  if (tabs.length < 2) return 0;
  const sorted = [...tabs].sort(SORTS[by].compare);
  win.gBrowser.moveTabsBefore(sorted, tabs[0]);
  return sorted.length;
}

// What groupBySite would make: [[site, tabs]] for each site with two or
// more unpinned tabs on screen.
export function siteFolders(win) {
  const bySite = new Map();
  for (const tab of looseTabs(win)) {
    const site = siteOf(tab);
    if (!site) continue;
    if (!bySite.has(site)) bySite.set(site, []);
    bySite.get(site).push(tab);
  }
  return [...bySite].filter(([, tabs]) => tabs.length > 1);
}

// One folder per site that has two or more unpinned tabs. Returns
// { folders } with the folders it made.
export function groupBySite(win) {
  const folders = [];
  for (const [site, tabs] of siteFolders(win)) {
    const folder = win.gZenFolders.createFolder(tabs, { label: site, renameFolder: false });
    if (folder) folders.push(folder);
  }
  return { folders };
}

// where: "top", "bottom". Within the tab's own section (pinned or not).
export function moveTabToEnd(win, where) {
  const tab = currentTab(win);
  const section = visibleTabs(win).filter(t => !isEssential(t) && t.pinned === tab.pinned && t.group === tab.group);
  if (section.length < 2) return;
  if (where === "top" && section[0] !== tab) win.gBrowser.moveTabBefore(tab, section[0]);
  if (where === "bottom" && section.at(-1) !== tab) win.gBrowser.moveTabAfter(tab, section.at(-1));
}

export function muteOthers(win) {
  const current = currentTab(win);
  let count = 0;
  for (const tab of allTabs(win)) {
    if (tab !== current && tab.hasAttribute("soundplaying") && !tab.muted) {
      tab.toggleMuteAudio();
      count++;
    }
  }
  return count;
}

// Runs a command from Zen's tab context menu on the current tab.
export function tabMenuCommand(win, itemId) {
  const item = win.document.getElementById(itemId);
  if (!item) return false;
  win.TabContextMenu.contextTab = currentTab(win);
  item.doCommand();
  return true;
}

// Zen keeps each workspace's pinned tabs in one container and the other
// tabs in another. Firefox finds where the pinned tabs end by counting
// pinned tabs from the top. So once a normal tab gets into a pinned
// container, every new tab opens there too and looks pinned. This moves
// normal tabs out of pinned containers, to the top of their workspace's
// normal tabs, in order. Tabs in folders and Glance previews stay; Zen
// manages those. Returns how many tabs moved.
export function fixTabSections(win) {
  const zen = win.gZenWorkspaces;
  if (!zen) return 0;
  const byWs = new Map();
  for (const section of win.document.querySelectorAll(".zen-workspace-pinned-tabs-section")) {
    for (const tab of section.querySelectorAll(".tabbrowser-tab")) {
      if (!live(tab) || tab.pinned || isEssential(tab)) continue;
      if (tab.hasAttribute("zen-glance-tab") || tab.hasAttribute("glance-id") || tab.hasAttribute("zen-empty-tab")) continue;
      if (tab.group?.isZenFolder) continue;
      const id = tab.getAttribute("zen-workspace-id") || section.closest("zen-workspace")?.id;
      if (!id) continue;
      if (!byWs.has(id)) byWs.set(id, []);
      const list = byWs.get(id);
      // A split view moves as one: Zen moves its group for any of its tabs.
      const split = tab.group?.hasAttribute("split-view-group") ? tab.group : null;
      if (!split || !list.some(t => t.group === split)) list.push(tab);
    }
  }
  let count = 0;
  for (const [id, tabs] of byWs) {
    try {
      zen.moveTabsToWorkspace(tabs, id);
      count += tabs.length;
    } catch (error) {
      logError("can't move tabs out of the pinned section", error);
    }
  }
  if (count) win.gBrowser.tabContainer._invalidateCachedTabs?.();
  return count;
}

// Section: workspaces

export function workspaceList(win) {
  const zw = win.gZenWorkspaces;
  if (!zw || zw.privateWindowOrDisabled) return [];
  try {
    return zw.getWorkspaces() || [];
  } catch {
    return [];
  }
}

export function tabsInWorkspace(win, id) {
  return allTabs(win).filter(t => !isEssential(t) && t.getAttribute("zen-workspace-id") === id);
}

export async function createWorkspace(win, name) {
  const zw = win.gZenWorkspaces;
  await zw.createAndSaveWorkspace(name, undefined, false, 0);
  return zw.activeWorkspace;
}

export function renameWorkspace(win, id, name) {
  const ws = workspaceList(win).find(w => w.uuid === id);
  if (!ws) return false;
  ws.name = name;
  win.gZenWorkspaces.saveWorkspace(ws);
  return true;
}

// Zen closes the workspace's tabs. Its promise settles on the next UI
// update, so give up waiting after a few seconds.
export async function deleteWorkspace(win, id) {
  let timer;
  const timeout = new Promise(resolve => (timer = setTimeout(() => resolve(false), 5000)));
  const removal = Promise.resolve(win.gZenWorkspaces.removeWorkspace(id)).then(() => true);
  try {
    await Promise.race([removal, timeout]);
  } finally {
    clearTimeout(timer);
  }
  return !workspaceList(win).some(w => w.uuid === id);
}

// step: -1 (earlier) or 1 (later) in the workspace order.
export async function shiftWorkspace(win, step) {
  const zw = win.gZenWorkspaces;
  const list = workspaceList(win);
  const index = list.findIndex(w => w.uuid === zw.activeWorkspace);
  const target = index + step;
  if (index < 0 || target < 0 || target >= list.length) return false;
  await zw.reorderWorkspace(zw.activeWorkspace, target);
  return true;
}

export async function moveTabsToWorkspace(win, tabs, id) {
  const valid = tabs.filter(t => live(t) && !isEssential(t));
  if (valid.length) win.gZenWorkspaces.moveTabsToWorkspace([...valid], id);
  return valid.length;
}

// Section: folders

// Regular folders of the workspace on screen, in sidebar order. Live
// folders are left out: Zen manages their tabs.
export function folders(win) {
  const active = win.gZenWorkspaces?.activeWorkspace;
  return [...win.gBrowser.tabContainer.querySelectorAll("zen-folder")].filter(f => {
    if (!f.isZenFolder || f.isLiveFolder) return false;
    const ws = f.getAttribute("zen-workspace-id");
    return !active || !ws || ws === active;
  });
}

export function folderPath(folder) {
  const names = [];
  for (let f = folder; f?.isZenFolder; f = f.group) names.unshift(f.label || "Folder");
  return names.join(" / ");
}

export function folderTabs(folder) {
  return (folder.tabs ?? []).filter(t => !t.hasAttribute("zen-empty-tab"));
}

// Zen folders hold pinned tabs. Tabs from another workspace move first.
export function addToFolder(win, tabs, folder) {
  const valid = tabs.filter(t => live(t) && !isEssential(t));
  if (!valid.length) return 0;
  const ws = folder.getAttribute("zen-workspace-id");
  const away = valid.filter(t => ws && t.getAttribute("zen-workspace-id") !== ws);
  if (away.length) win.gZenWorkspaces.moveTabsToWorkspace(away, ws);
  for (const tab of valid) if (!tab.pinned) win.gBrowser.pinTab(tab);
  folder.addTabs(valid);
  return valid.length;
}

export function newFolder(win, tabs) {
  const valid = tabs.filter(t => live(t) && !isEssential(t));
  if (!valid.length) return null;
  return win.gZenFolders.createFolder(valid, { renameFolder: true });
}

// A new workspace named after the folder, holding its tabs (still pinned).
// Uses only Zen's public calls: Zen's own menu keeps its target private.
export async function folderToWorkspace(win, folder) {
  const zw = win.gZenWorkspaces;
  const current = zw.getActiveWorkspaceFromCache?.();
  const icon = folder.icon?.querySelector("svg .icon image")?.getAttribute("href");
  const ws = await zw.createAndSaveWorkspace(folder.label || "Folder", icon, true, current?.containerTabId ?? 0);
  if (!ws) return null;
  win.gZenFolders.changeFolderToSpace(folder, ws.uuid);
  await folder.unpackTabs();
  await zw.changeWorkspaceWithID(ws.uuid);
  return ws;
}

// Section: split view

export function activeSplit(win) {
  const splitter = win.gZenViewSplitter;
  return splitter?.splitViewActive ? splitter._data?.[splitter.currentView] ?? null : null;
}

// Every tab that is in a split view, in any workspace.
export function splitTabSet(win) {
  const data = win.gZenViewSplitter?._data;
  return new Set(Array.isArray(data) ? data.flatMap(d => d.tabs ?? []) : []);
}

// Up to 4 tabs side by side (Zen's limit), in a grid when more than 2.
// layout: "vsep" (side by side), "hsep" (one above the other) or "grid".
export function splitTabs(win, tabs, layout = null) {
  const valid = tabs.filter(t => live(t) && !t.hasAttribute("zen-glance-tab")).slice(0, 4);
  if (valid.length < 2) return "Pick at least 2 tabs";
  const splitter = win.gZenViewSplitter;
  if (!splitter?.splitTabs) return "Split view is not available";
  const ws = valid[0].getAttribute("zen-workspace-id");
  const away = valid.filter(t => !isEssential(t) && t.getAttribute("zen-workspace-id") !== ws);
  if (ws && away.length) win.gZenWorkspaces.moveTabsToWorkspace(away, ws);
  splitter.splitTabs(valid, layout ?? (valid.length > 2 ? "grid" : "vsep"), 0);
  return null;
}

function splitTabsOf(win, tab) {
  const data = win.gZenViewSplitter?._data?.find?.(d => d.tabs?.includes(tab));
  return data?.tabs ?? null;
}

function redraw(splitter, view) {
  splitter.removeSplitters();
  splitter.applyGridLayout(view.layoutTree);
}

// Puts a new layout tree on the split on screen. A flat tree also sets
// Zen's gridType, so Zen's own split commands see the real layout.
export function setSplitTree(win, tree) {
  const splitter = win.gZenViewSplitter;
  const view = activeSplit(win);
  if (!view || !tree) return false;
  splitter.removeSplitters();
  splitter._tabToSplitNode?.clear?.();
  view.layoutTree = tree;
  if (tree.children?.length && tree.children.every(c => !c.children?.length)) {
    view.gridType = tree.direction === "row" ? "vsep" : "hsep";
  }
  splitter.applyGridLayout(tree);
  return true;
}

// Each tab moves one place on, the last to the first.
export function rotateSplitTabs(win) {
  const splitter = win.gZenViewSplitter;
  const view = activeSplit(win);
  if (!view || view.tabs.length < 2) return false;
  const nodes = view.tabs.map(t => splitter.getSplitNodeFromTab(t));
  if (!nodes.every(Boolean)) return false;
  for (let i = nodes.length - 1; i > 0; i--) splitter.swapNodes(nodes[i], nodes[i - 1]);
  splitter.applyGridLayout(view.layoutTree);
  return true;
}

// Rows become columns and columns rows.
export function flipSplitLayout(win) {
  const splitter = win.gZenViewSplitter;
  const view = activeSplit(win);
  if (!view?.layoutTree) return false;
  const flip = node => {
    if (!node?.children?.length) return;
    if (node.direction === "row") node.direction = "column";
    else if (node.direction === "column") node.direction = "row";
    node.children.forEach(flip);
  };
  flip(view.layoutTree);
  const flat = view.layoutTree.children?.every(c => !c.children?.length);
  if (flat) view.gridType = view.layoutTree.direction === "row" ? "vsep" : "hsep";
  splitter._tabToSplitNode?.clear?.();
  redraw(splitter, view);
  return true;
}

export function evenSplitSizes(win) {
  const splitter = win.gZenViewSplitter;
  const view = activeSplit(win);
  if (!view?.layoutTree) return false;
  const even = node => {
    if (!node.children?.length) return;
    const size = parseFloat((100 / node.children.length).toFixed(4));
    for (const child of node.children) {
      child.sizeInParent = size;
      even(child);
    }
  };
  even(view.layoutTree);
  redraw(splitter, view);
  return true;
}

// Makes the current tab's pane wider or narrower (axis "width") or taller or
// shorter (axis "height") by step percent of its parent, like vim's Ctrl-w > <
// + -. The size comes from the neighbour after the pane (before it for the
// last pane). No pane goes below MIN_PANE percent. Returns false when there
// is nothing to resize along that axis.
const MIN_PANE = 10;
export function resizeSplit(win, axis, step) {
  const splitter = win.gZenViewSplitter;
  const view = activeSplit(win);
  if (!view?.layoutTree) return false;
  const want = axis === "width" ? "row" : "column";
  const path = [];
  const find = node => {
    path.push(node);
    if (node.tab === currentTab(win) || node.tabs?.includes?.(currentTab(win))) return true;
    for (const child of node.children ?? []) if (find(child)) return true;
    path.pop();
    return false;
  };
  if (!find(view.layoutTree)) return false;
  for (let i = path.length - 1; i > 0; i--) {
    const parent = path[i - 1];
    if (parent.direction !== want || parent.children.length < 2) continue;
    const node = path[i];
    const at = parent.children.indexOf(node);
    const other = parent.children[at + 1] ?? parent.children[at - 1];
    const change = Math.max(MIN_PANE - node.sizeInParent, Math.min(step, other.sizeInParent - MIN_PANE));
    if (!change) return true;
    node.sizeInParent = parseFloat((node.sizeInParent + change).toFixed(4));
    other.sizeInParent = parseFloat((other.sizeInParent - change).toFixed(4));
    redraw(splitter, view);
    return true;
  }
  return false;
}

// Takes the current tab out of its split view and keeps it selected.
export function leaveSplit(win) {
  const container = currentTab(win).linkedBrowser?.closest(".browserSidebarContainer");
  if (!container) return false;
  win.gZenViewSplitter.removeTabFromSplit({ shiftKey: false }, container);
  return true;
}

export function inSplit(win) {
  return !!activeSplit(win)?.tabs?.includes(currentTab(win));
}

// Section: Glance

export function glanceOpen(win) {
  const tab = win.gBrowser.selectedTab;
  return tab.hasAttribute("zen-glance-tab") || !!tab.glanceTab;
}
