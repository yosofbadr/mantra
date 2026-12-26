// Mantra tidy and sessions: cleanup lists (old tabs, tabs by site, memory),
// stashed tabs, saved workspace sessions and automatic snapshots.
//
// Stashes, sessions and snapshots are saved in mantra-state.json
// (store.sys.mjs) as lists of { url, title, pinned }. Restoring makes
// unloaded tabs through SessionStore, so a restored page loads only when you
// select its tab. Only http, https, file, about, data, view-source and
// moz-extension addresses are saved or restored. No network code.

import * as Store from "./store.sys.mjs";
import * as Ops from "./ops.sys.mjs";
import * as Sources from "./palette/sources.sys.mjs";
import * as Undo from "./undo.sys.mjs";
import { logError } from "./health.sys.mjs";
import { setInterval, clearInterval } from "resource://gre/modules/Timer.sys.mjs";

const SAFE_URL = /^(https?|file|about|data|view-source|moz-extension):/i;
const SKIP_URL = /^about:(blank|newtab|home)$/i;
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const MAX_STASHES = 100;
const MAX_SESSIONS = 100;

function isEssential(tab) {
  return tab.hasAttribute("zen-essential");
}

function newId() {
  return Services.uuid.generateUUID().toString().slice(1, 9);
}

// "5 minutes", "3 hours", "9 days".
export function ageText(ms) {
  const unit = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
  if (ms < HOUR) return unit(Math.max(1, Math.round(ms / MINUTE)), "minute");
  if (ms < DAY) return unit(Math.round(ms / HOUR), "hour");
  return unit(Math.round(ms / DAY), "day");
}

// "Today 14:30", "Yesterday 09:05", "3 Nov 18:00".
export function whenText(time, now = Date.now()) {
  const date = new Date(time);
  const clock = date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  const today = new Date(now).toDateString();
  const yesterday = new Date(now - DAY).toDateString();
  if (date.toDateString() === today) return `Today ${clock}`;
  if (date.toDateString() === yesterday) return `Yesterday ${clock}`;
  return `${date.toLocaleDateString(undefined, { day: "numeric", month: "short" })} ${clock}`;
}

// Section: saving and restoring tabs

// What we keep of a tab, or null for blank pages and unsafe addresses.
export function savedTab(tab) {
  const url = Sources.tabUrl(tab);
  if (!url || !SAFE_URL.test(url) || SKIP_URL.test(url)) return null;
  const entry = { url, title: tab.label || url };
  if (tab.pinned) entry.pinned = true;
  return entry;
}

function savedTabs(tabs) {
  return tabs.map(savedTab).filter(Boolean);
}

function validEntry(entry) {
  return entry && typeof entry.url === "string" && SAFE_URL.test(entry.url);
}

// Opens saved tabs as unloaded tabs in the workspace on screen. Returns
// the new tabs. (Moving them to another workspace right away mixes up their
// pages, because SessionStore fills them in a moment later.)
export function restoreTabs(win, entries) {
  const { gBrowser } = win;
  const principal = win.E10SUtils.SERIALIZED_SYSTEMPRINCIPAL;
  const tabs = [];
  // Tabs without a page of their own yet, like Firefox's session restore.
  // About 20 times faster, but Zen sets no workspace on them, and the title
  // has to be set by hand. Zen only takes it on a tab made without a label.
  const workspace = win.gZenWorkspaces?.activeWorkspace;
  const lazy = typeof gBrowser.setInitialTabTitle === "function";
  for (const entry of entries.filter(validEntry)) {
    const tab = gBrowser.addTrustedTab("about:blank", { inBackground: true, skipAnimation: true, createLazyBrowser: lazy, noInitialLabel: lazy });
    if (lazy && workspace) tab.setAttribute("zen-workspace-id", workspace);
    win.SessionStore.setTabState(tab, JSON.stringify({
      entries: [{ url: entry.url, title: entry.title || entry.url, triggeringPrincipal_base64: principal }],
      index: 1,
    }));
    if (lazy) gBrowser.setInitialTabTitle(tab, entry.title || entry.url);
    if (entry.pinned) gBrowser.pinTab(tab);
    tabs.push(tab);
  }
  return tabs;
}

// Section: cleanup lists

// Tabs a cleanup may close or unload: unpinned, not essential, not the one
// you're on, not playing sound. In every workspace.
export function tidyTabs(win) {
  const current = Ops.currentTab(win);
  return Ops.allTabs(win).filter(t => t !== current && !t.pinned && !isEssential(t) && !t.hasAttribute("soundplaying"));
}

// Tabs not selected for `ms`, oldest first.
export function oldTabs(win, ms, now = Date.now()) {
  return tidyTabs(win)
    .filter(t => (t.lastAccessed || 0) && now - t.lastAccessed > ms)
    .sort((a, b) => (a.lastAccessed || 0) - (b.lastAccessed || 0));
}

export const AGES = [
  { label: "1 hour", ms: HOUR },
  { label: "1 day", ms: DAY },
  { label: "3 days", ms: 3 * DAY },
  { label: "1 week", ms: 7 * DAY },
  { label: "1 month", ms: 30 * DAY },
];

export const siteOf = Ops.siteOf;

// Sites with two or more tabs a cleanup may touch: [{ site, tabs }], most
// tabs first.
export function siteGroups(win) {
  const bySite = new Map();
  for (const tab of tidyTabs(win)) {
    const site = siteOf(tab);
    if (!site) continue;
    if (!bySite.has(site)) bySite.set(site, []);
    bySite.get(site).push(tab);
  }
  return [...bySite].filter(([, tabs]) => tabs.length > 1)
    .map(([site, tabs]) => ({ site, tabs }))
    .sort((a, b) => b.tabs.length - a.tabs.length || a.site.localeCompare(b.site));
}

// Memory per loaded tab, from the local process list. Tabs in one process
// share its memory, so each gets an equal part. [{ tab, bytes, shared }],
// largest first.
export async function memoryUse(win) {
  const info = await ChromeUtils.requestProcInfo();
  const bytesByPid = new Map(info.children.map(c => [c.pid, c.memory]));
  const byPid = new Map();
  for (const tab of Ops.allTabs(win)) {
    if (tab.hasAttribute("pending")) continue;
    let pid = 0;
    try {
      pid = tab.linkedBrowser?.browsingContext?.currentWindowGlobal?.osPid ?? 0;
    } catch {
      pid = 0;
    }
    if (!pid || !bytesByPid.has(pid)) continue;
    if (!byPid.has(pid)) byPid.set(pid, []);
    byPid.get(pid).push(tab);
  }
  const out = [];
  for (const [pid, tabs] of byPid) {
    const bytes = bytesByPid.get(pid) / tabs.length;
    for (const tab of tabs) out.push({ tab, bytes, shared: tabs.length });
  }
  return out.sort((a, b) => b.bytes - a.bytes);
}

export function sizeText(bytes) {
  return bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(bytes / 1e6))} MB`;
}

// Tabs opened on purpose as a new copy (Duplicate tab, Palette "Open a new
// copy"). Automatic reuse and the duplicate toast leave them alone.
const allowedCopies = new WeakSet();

export function allowCopy(tab) {
  if (tab) allowedCopies.add(tab);
  return tab;
}

export function isAllowedCopy(tab) {
  return !!tab && allowedCopies.has(tab);
}

function samePageUrl(url) {
  if (!url) return "";
  try {
    const parsed = new URL(url);
    parsed.hash = "";
    return parsed.href;
  } catch {
    return url.replace(/#.*$/, "");
  }
}

// Other open tabs showing the same page (ignoring #fragments).
// sameContainer: only tabs in the same container (userContextId).
export function otherCopies(win, tab, { sameContainer = false, url = null, userContextId = null, skip = null } = {}) {
  const target = samePageUrl(url ?? (tab ? Sources.tabUrl(tab) : ""));
  if (!target || SKIP_URL.test(target)) return [];
  const ctx = userContextId ?? tab?.userContextId ?? 0;
  return Ops.allTabs(win).filter(t =>
    t !== tab
    && !skip?.has(t)
    && (!sameContainer || (t.userContextId ?? 0) === ctx)
    && samePageUrl(Sources.tabUrl(t)) === target);
}

// Picks which existing copy to switch to when more than one is open:
// an established tab first, then pinned or essential, then this workspace,
// then most recently used.
export function bestCopy(win, copies, { fresh = null } = {}) {
  if (!copies.length) return null;
  if (copies.length === 1) return copies[0];
  const activeWs = win.gZenWorkspaces?.activeWorkspace;
  const inActive = t => isEssential(t) || !activeWs || t.getAttribute("zen-workspace-id") === activeWs;
  return [...copies].sort((a, b) =>
    Number(!!fresh?.has(a)) - Number(!!fresh?.has(b))
    || Number(isEssential(b) || b.pinned) - Number(isEssential(a) || a.pinned)
    || Number(inActive(b)) - Number(inActive(a))
    || (b.lastAccessed || 0) - (a.lastAccessed || 0))[0];
}

// Section: stash (tabs put away in a list and closed)

function readList(key) {
  const value = Store.get(key, []);
  return Array.isArray(value) ? value.filter(item => item && typeof item.id === "string" && Array.isArray(item.tabs)) : [];
}

// A name for a new stash: the site when every tab is from one site, else
// the workspace on screen.
export function stashName(win, tabs) {
  const sites = new Set(tabs.map(siteOf));
  if (sites.size === 1 && !sites.has("")) return [...sites][0];
  const ws = Ops.workspaceList(win).find(w => w.uuid === win.gZenWorkspaces?.activeWorkspace);
  return ws?.name || "Tabs";
}

export function stashes() {
  return readList("stash");
}

// Saves the tabs as a new list, newest first. The caller closes them.
// Returns the list, or null when no tab can be saved.
export function stash(name, tabs) {
  if (tabs.length) Ops.refusePrivate(tabs[0].ownerDocument.defaultView);
  const entries = savedTabs(tabs);
  if (!entries.length) return null;
  const item = { id: newId(), name, created: Date.now(), tabs: entries };
  Store.set("stash", [item, ...stashes()].slice(0, MAX_STASHES));
  return item;
}

// Stashes the tabs and closes them. Undo reopens them and drops the list.
// Returns { item, count }; item is null when no tab could be saved.
export function stashAndClose(win, tabs, name = stashName(win, tabs)) {
  const item = stash(name, tabs);
  if (!item) return { item: null, count: 0 };
  const undo = Undo.beforeClose(win, tabs);
  const count = Ops.closeTabs(win, tabs);
  if (count) {
    Undo.record(win, `Stash ${count} tab${count === 1 ? "" : "s"}`, async () => {
      deleteStash(item.id);
      await undo();
    });
  }
  return { item, count };
}

// Restores a list, or one tab of it (index). Without keep, what was
// restored leaves the list. Returns the new tabs.
export function unstash(win, id, { index = null, keep = false } = {}) {
  const all = stashes();
  const item = all.find(s => s.id === id);
  if (!item) return [];
  const entries = index === null ? item.tabs : item.tabs.slice(index, index + 1);
  const tabs = restoreTabs(win, entries);
  if (!keep) {
    if (index === null) all.splice(all.indexOf(item), 1);
    else item.tabs.splice(index, 1);
    Store.set("stash", all.filter(s => s.tabs.length));
  }
  return tabs;
}

export function renameStash(id, name) {
  Store.set("stash", stashes().map(s => (s.id === id ? { ...s, name } : s)));
}

export function deleteStash(id) {
  Store.set("stash", stashes().filter(s => s.id !== id));
}

// Section: sessions (a workspace's tabs, saved by name)

export function sessions() {
  return readList("sessions");
}

function workspaceInfo(win, wsId) {
  return Ops.workspaceList(win).find(w => w.uuid === wsId) ?? null;
}

// Saves the tabs of a workspace. A session with the same name is replaced.
export function saveSession(win, name, wsId) {
  Ops.refusePrivate(win);
  const ws = workspaceInfo(win, wsId);
  const entries = savedTabs(Ops.tabsInWorkspace(win, wsId));
  if (!entries.length) return null;
  const item = { id: newId(), name, created: Date.now(), workspace: ws?.name ?? "", icon: ws?.icon ?? "", tabs: entries };
  Store.set("sessions", [item, ...sessions().filter(s => s.name !== name)].slice(0, MAX_SESSIONS));
  return item;
}

export function renameSession(id, name) {
  Store.set("sessions", sessions().map(s => (s.id === id ? { ...s, name } : s)));
}

export function deleteSession(id) {
  Store.set("sessions", sessions().filter(s => s.id !== id));
}

// Opens saved tabs in a new workspace called `name` and shows it.
export async function restoreAsWorkspace(win, name, entries, icon = "") {
  const zw = win.gZenWorkspaces;
  if (!zw) return restoreTabs(win, entries);
  const ws = await zw.createAndSaveWorkspace(name, icon || undefined, true, 0);
  if (!ws) return [];
  await zw.changeWorkspaceWithID(ws.uuid);
  if (zw.activeWorkspace !== ws.uuid) return [];
  const tabs = restoreTabs(win, entries);
  const first = tabs.find(t => !t.pinned) ?? tabs[0];
  if (first) win.gBrowser.selectedTab = first;
  return tabs;
}

// Section: snapshots (every workspace, saved on a timer)

export function snapshots() {
  const value = Store.get("snapshots", []);
  return Array.isArray(value) ? value.filter(s => s && Array.isArray(s.workspaces)) : [];
}

function snapshotOf(win) {
  const list = Ops.workspaceList(win);
  const workspaces = list.length
    ? list.map(ws => ({ name: ws.name, icon: ws.icon ?? "", tabs: savedTabs(Ops.tabsInWorkspace(win, ws.uuid)) }))
    : [{ name: "Tabs", icon: "", tabs: savedTabs(Ops.allTabs(win)) }];
  return workspaces.filter(ws => ws.tabs.length);
}

// Saves every workspace, unless nothing changed since the last snapshot.
// keep: how many snapshots to keep. Returns true when it saved one.
export function takeSnapshot(win, keep) {
  Ops.refusePrivate(win);
  const workspaces = snapshotOf(win);
  if (!workspaces.length || keep <= 0) return false;
  const all = snapshots();
  if (all[0] && JSON.stringify(all[0].workspaces) === JSON.stringify(workspaces)) return false;
  Store.set("snapshots", [{ id: newId(), created: Date.now(), workspaces }, ...all].slice(0, keep));
  return true;
}

export function deleteSnapshot(id) {
  Store.set("snapshots", snapshots().filter(s => s.id !== id));
}

// The timer's step: the window used last, leaving out private ones. Returns
// true when it saved a snapshot.
export function autoSnapshot(keep) {
  try {
    const { BrowserWindowTracker } = ChromeUtils.importESModule("resource:///modules/BrowserWindowTracker.sys.mjs");
    const win = BrowserWindowTracker.orderedWindows.find(w => !w.closed && w.toolbar.visible && !Ops.isPrivate(w));
    return !!win && takeSnapshot(win, keep);
  } catch (error) {
    logError("snapshot failed", error);
    return false;
  }
}

let snapshotTimer = null;
let snapshotMinutes = 0;
let snapshotKeep = 0;

// Starts, changes or stops the snapshot timer. Called by every window with
// the config; only one timer runs.
export function scheduleSnapshots({ minutes, keep }) {
  snapshotKeep = keep;
  const on = minutes > 0 && keep > 0;
  if (on && snapshotTimer !== null && minutes === snapshotMinutes) return;
  if (snapshotTimer !== null) clearInterval(snapshotTimer);
  snapshotTimer = null;
  snapshotMinutes = minutes;
  if (!on) return;
  snapshotTimer = setInterval(() => autoSnapshot(snapshotKeep), minutes * MINUTE);
}
