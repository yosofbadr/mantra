// Mantra command registry. Every key, the chord menu and the palette
// read from this list. A command is { id, label, group, run }.
// Default chords are in DEFAULT_KEYS. The config file can add or remove them.
// No network code.

import * as Ops from "./ops.sys.mjs";
import * as Sources from "./palette/sources.sys.mjs";
import * as Browse from "./browse.sys.mjs";
import * as Undo from "./undo.sys.mjs";
import * as Usage from "./palette/usage.sys.mjs";
import * as Move from "./movement.sys.mjs";
import * as Tidy from "./tidy.sys.mjs";
import * as Page from "./page.sys.mjs";
import * as Transcript from "./transcript.sys.mjs";
import * as Automation from "./automation.sys.mjs";
import * as Config from "./config.sys.mjs";
import * as Tasks from "./tasks.sys.mjs";
import { logError, current as currentNotice } from "./health.sys.mjs";

// Split resize step, in percent of the parent pane.
const RESIZE_STEP = 5;

// Chord prefix -> group name shown in the chord menu.
export const GROUPS = Object.freeze({
  b: "Tabs",
  c: "Chains and rules",
  f: "Find",
  g: "Go to",
  h: "Harpoon",
  m: "Quickmarks",
  p: "Page",
  q: "Sessions",
  s: "Search with",
  t: "Tidy",
  u: "View and settings",
  w: "Split view",
  y: "Copy",
  z: "Folders",
  Tab: "Workspaces",
});

// Commands that save something about your tabs to a file. A private window
// doesn't offer them.
export const SAVES_TABS = new Set([
  "tidy.stashTab", "tidy.stashAll", "session.save", "session.snapshotNow", "harpoon.add", "mark.set",
  "quickmark.add", "quickmark.addProject", "rule.workspace", "rule.container",
]);

// Chord (keys after the leader, space separated) -> command id.
export const DEFAULT_KEYS = Object.freeze({
  " ": "find.tabs",
  "`": "tab.last",
  ":": "find.commands",
  ".": "repeat",
  "?": "mantra.cheatsheet",
  e: "sidebar.browse",
  U: "mantra.undo",
  o: "jump.back",
  i: "jump.forward",
  1: "harpoon.1", 2: "harpoon.2", 3: "harpoon.3", 4: "harpoon.4",

  "h a": "harpoon.add",
  "h h": "harpoon.menu",
  "h d": "harpoon.remove",
  "h c": "harpoon.clear",

  "g p": "tab.parent",
  "g c": "tab.children",
  "g s": "tab.siblings",
  "g j": "jump.list",
  "g m": "mark.jump",
  "g M": "mark.set",
  "g 0": "tab.first",
  "g $": "tab.lastInList",
  "g d": "tab.otherCopies",

  "t t": "tidy.menu",
  "t d": "tab.dedup",
  "t o": "tidy.old",
  "t u": "tidy.unload",
  "t s": "tidy.sites",
  "t m": "tidy.memory",
  "t x": "tidy.stashTab",
  "t X": "tidy.stashAll",
  "t l": "tidy.stashes",

  "q s": "session.save",
  "q l": "session.list",
  "q S": "session.snapshots",
  "q n": "session.snapshotNow",

  "b d": "tab.close",
  "b D": "tab.closeToLast",
  "b P": "tab.closeToParent",
  "b o": "tab.closeOthers",
  "b l": "tab.closeLeft",
  "b r": "tab.closeRight",
  "b u": "tab.reopen",
  "b n": "tab.new",
  "b c": "tab.duplicate",
  "b p": "tab.pin",
  "b m": "tab.mute",
  "b M": "tab.muteOthers",
  "b a": "media.hub",
  "b e": "tab.essential",
  "b R": "tab.rename",
  "b i": "tab.icon",
  "b z": "tab.unload",
  "b Z": "tab.unloadOthers",
  "b x": "tab.dedup",
  "b s": "tab.sort",
  "b g": "tab.groupBySite",
  "b w": "tab.toWorkspace",
  "b W": "tab.toWindow",
  "b k": "tab.moveUp",
  "b j": "tab.moveDown",
  "b K": "tab.moveTop",
  "b J": "tab.moveBottom",
  "b b": "tab.bookmark",
  "b C": "tab.container",

  "f f": "find.all",
  "f u": "find.url",
  "f c": "find.commands",
  "f t": "find.tabs",
  "f b": "find.bookmarks",
  "f h": "find.history",
  "f a": "tab.playing",
  "f l": "find.links",
  "f o": "find.outline",
  "f g": "find.inTabs",
  "f r": "find.closed",
  "f d": "find.downloads",
  "f x": "find.extensions",
  "f p": "find.about",
  "f k": "mantra.keymaps",

  "Tab ]": "ws.next",
  "Tab [": "ws.previous",
  "Tab n": "ws.new",
  "Tab N": "ws.newNamed",
  "Tab s": "ws.switch",
  "Tab r": "ws.rename",
  "Tab i": "ws.icon",
  "Tab d": "ws.delete",
  "Tab h": "ws.moveEarlier",
  "Tab l": "ws.moveLater",
  "Tab z": "ws.unload",
  "Tab Z": "ws.unloadOthers",
  "Tab 1": "ws.1", "Tab 2": "ws.2", "Tab 3": "ws.3", "Tab 4": "ws.4", "Tab 5": "ws.5",
  "Tab 6": "ws.6", "Tab 7": "ws.7", "Tab 8": "ws.8", "Tab 9": "ws.9",

  "w v": "split.vertical",
  "w s": "split.horizontal",
  "w g": "split.grid",
  "w n": "split.empty",
  "w d": "split.off",
  "w r": "split.rotate",
  "w f": "split.flip",
  "w =": "split.even",
  "w a": "split.arrange",
  "w >": "split.wider",
  "w <": "split.narrower",
  "w +": "split.taller",
  "w -": "split.shorter",
  "w x": "split.leave",

  "z n": "folder.new",
  "z a": "folder.add",
  "z x": "folder.remove",
  "z r": "folder.rename",
  "z i": "folder.icon",
  "z s": "folder.subfolder",
  "z z": "folder.unload",
  "z u": "folder.unpack",
  "z d": "folder.delete",
  "z w": "folder.toWorkspace",
  "z W": "folder.convert",
  "z M": "folder.collapseAll",
  "z R": "folder.expandAll",

  "u b": "ui.sidebar",
  "u s": "ui.sidebarSide",
  "u c": "ui.compact",
  "u e": "ui.sidebarExpand",
  "u f": "ui.fullscreen",
  "u m": "page.reader",
  "u p": "page.pip",
  "u =": "page.zoomIn",
  "u -": "page.zoomOut",
  "u 0": "page.zoomReset",
  "u t": "ui.themePicker",
  "u v": "mantra.vim",
  "u a": "window.tasks",
  "u ,": "mantra.settings",
  "u n": "mantra.tabNumbers",
  "u d": "mantra.reuseTabs",
  "u T": "mantra.theme",
  "u o": "mantra.openConfig",
  "u r": "mantra.reloadConfig",

  "c r": "chain.record",
  "c c": "chain.list",
  "c w": "rule.workspace",
  "c o": "rule.container",
  "c u": "rule.list",

  "m m": "quickmark.list",
  "m +": "quickmark.add",
  "m *": "quickmark.addProject",

  "y y": "copy.url",
  "y m": "copy.markdown",
  "y t": "copy.title",
  "y h": "copy.host",
  "y a": "hint.copyLink",

  "p f": "hint.open",
  "p F": "hint.openTab",
  "p b": "hint.openBackground",
  "p i": "hint.input",
  "p v": "visual.start",
  "p /": "page.find",
  "p ]": "page.next",
  "p [": "page.prev",
  "p u": "page.up",
  "p U": "page.root",
  "p r": "page.reload",
  "p p": "page.passThrough",
  "p -": "media.slower",
  "p =": "media.faster",
  "p 0": "media.normalSpeed",
});

function doCommand(win, id) {
  const command = win.document.getElementById(id);
  if (!command) return false;
  command.doCommand();
  return true;
}

// Firefox's find bar. gLazyFindCommand creates the bar on first use.
function findCommand(win, method, ...args) {
  if (typeof win.gLazyFindCommand === "function") {
    win.gLazyFindCommand(method, ...args);
    return;
  }
  const bar = win.gFindBar ?? win.gBrowser.getCachedFindBar?.();
  if (bar && typeof bar[method] === "function") bar[method](...args);
  else doCommand(win, "cmd_find");
}

// Vim's *: search for the selected text and go to its next match. Firefox's
// own "use selection for find" only sets the search text.
async function findSelection(win) {
  const finder = win.gBrowser.selectedBrowser?.finder;
  const bar = await win.gBrowser.getFindBar?.();
  if (!finder?.setSearchStringToSelection || !bar?._findField) {
    findCommand(win, "onFindSelectionCommand");
    return;
  }
  const { selectedText } = (await finder.setSearchStringToSelection()) ?? {};
  if (!selectedText) return;
  bar._findField.value = selectedText;
  await findAgain(win, false);
}

// n and N. Firefox's first find after a new search, or after the find bar
// closes, can land on the match that is already selected. Then find once more.
async function findAgain(win, previous) {
  const bar = await win.gBrowser.getFindBar?.();
  const finder = win.gBrowser.selectedBrowser?.finder;
  if (!bar?.onFindAgainCommand || !finder?.addResultListener) {
    findCommand(win, "onFindAgainCommand", previous);
    return;
  }
  const tab = win.gBrowser.selectedTab;
  await Page.request(tab, { op: "markSelection" });
  await new Promise(resolve => {
    const done = () => {
      finder.removeResultListener(listener);
      win.clearTimeout(timer);
      resolve();
    };
    const listener = { onFindResult: done, onMatchesCountResult() {}, onHighlightFinished() {}, onCurrentSelection() {} };
    const timer = win.setTimeout(done, 1000);
    finder.addResultListener(listener);
    bar.onFindAgainCommand(previous);
  });
  const answer = await Page.request(tab, { op: "selectionMoved" });
  if (answer && !answer.moved) bar.onFindAgainCommand(previous);
}

function copy(win, text) {
  Cc["@mozilla.org/widget/clipboardhelper;1"].getService(Ci.nsIClipboardHelper).copyString(text);
}

function plural(n, word) {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

// helpers comes from window.js: toggleSidebar, openZenCommands,
// openPalette, repeat, toggleVim, toggleTheme, openConfig, reloadConfig,
// toast, keysFor and ui (pick, ask, confirm steps in the palette).
export function buildCommands(win, helpers) {
  const { gBrowser } = win;
  const { ui, toast } = helpers;
  // For the rows in browse.sys.mjs.
  const browseCtx = {
    win,
    copy: text => {
      Sources.copy(text);
      toast("Copied");
    },
    toast,
    refresh: () => ui.refresh(),
  };
  const tab = () => gBrowser.selectedTab;
  const listTab = () => Ops.currentTab(win);
  // extra: { zen: "<command id>" } when it runs a Zen command, so the
  // palette doesn't list Zen's own entry for it twice. { hidden: true }
  // keeps it out of the palette (commands that open the palette).
  // { when: () => bool } hides it when it doesn't apply. { flow: true }
  // when it may ask something in the palette.
  const C = (id, label, group, run, extra = {}) => ({ id, label, group, run, ...extra });
  const D = (id, label, group, zen, extra = {}) => C(id, label, group, () => doCommand(win, zen), { zen, ...extra });
  // A command the page runs (pagekeys.sys.mjs). A count repeats it.
  const P = (id, label, group, extra = {}) => C(id, label, group, count => helpers.pageAction(id, count), extra);
  const has = id => () => !!win.document.getElementById(id);

  // Match the controls Zen shows in the site information panel.
  const developerModeForSite = () => {
    const uri = gBrowser.currentURI;
    if (!uri || (!uri.schemeIs("http") && !uri.schemeIs("https")) ||
        !Services.prefs.getBoolPref("zen.browser-toolbar.enabled", false) ||
        Services.prefs.getBoolPref("devtools.policy.disabled", false)) return null;
    const toolbar = ChromeUtils.importESModule("resource:///modules/zen/browsertoolbar/ZenBrowserToolbar.sys.mjs");
    if (typeof toolbar.setDeveloperModeAllowed !== "function") return null;
    return toolbar.isLocalDevelopmentURI(uri) || toolbar.isDeveloperModeUnlocked() ? { toolbar, uri } : null;
  };

  // Tasks: one row per tab with its memory and CPU, busiest first, then
  // Zen's own processes. Updates every 2 s while it is open.
  const openTasks = async () => {
    Tasks.forget();
    let data = await Tasks.sample(win);
    let byMemory = false;
    const tick = async () => {
      data = await Tasks.sample(win);
    };
    const GB = 1024 ** 3;
    const stats = ({ mem, cpu }) => [
      { text: Tasks.size(mem), cls: byMemory ? "main" : "" },
      { text: Tasks.pct(cpu), cls: byMemory ? "" : "main" },
      { bar: byMemory ? mem / (2 * GB) : (cpu ?? 0) / 50 },
    ];
    const refreshSoon = () => win.setTimeout(async () => {
      await tick();
      ui.refresh();
    }, 400);
    const unload = async t => {
      if (!t) return;
      const n = await Ops.unloadTabs(win, [t]);
      toast(n ? `Unloaded "${t.label}"` : "Already unloaded");
      refreshSoon();
    };
    const tabRow = ({ tab: t, mem, cpu, shared }) => ({
      tab: t,
      key: `task:${t.linkedPanel || t.label}`,
      sub: [Sources.siteOf(Sources.tabUrl(t)), shared ? `shares a process with ${shared} ${shared === 1 ? "tab" : "tabs"}` : ""].filter(Boolean).join(" · "),
      tag: t.hasAttribute("soundplaying") ? "playing" : undefined,
      stats: stats({ mem, cpu }),
      actions: [
        { label: "Switch to tab", hint: "↵", run: () => Sources.switchToTab(win, t) },
        { label: "Unload tab", hint: "⌘U", keep: true, run: () => unload(t) },
        { label: "Reload tab", keep: true, run: () => (Ops.reloadTab(win, t), refreshSoon()) },
        { label: "Close tab", keep: true, danger: true, run: () => {
          const undo = Undo.beforeClose(win, [t]);
          win.gBrowser.removeTab(t, { animate: true });
          Undo.record(win, "Close tab", undo);
          refreshSoon();
        } },
      ],
    });
    const GLYPH = { main: "Z", gpu: "▦", ext: "⧉", other: "⋯" };
    const browserRow = row => ({
      key: `task:${row.id}`,
      title: row.title,
      sub: row.sub,
      glyph: GLYPH[row.id],
      stats: stats(row),
      actions: [{ label: "Open Firefox task manager", run: () => doCommand(win, "View:AboutProcesses") }],
    });
    const sorted = list => (byMemory ? [...list].sort((a, b) => b.mem - a.mem) : list);
    ui.pick({
      crumb: "Tasks",
      placeholder: "Filter tabs…",
      empty: "No loaded tabs match.",
      filter: false,
      sections: () => [
        { title: "Tabs", rows: sorted(data.tabs).map(tabRow) },
        { title: "Browser", rows: sorted(data.browser).map(browserRow) },
      ],
      note: () => {
        const { total, unloaded } = data;
        const parts = [`Zen ${Tasks.size(total.mem)}`, `CPU ${Tasks.pct(total.cpu)}`, `Graphics ${Tasks.pct(total.gpu)}`];
        if (unloaded) parts.push(`${unloaded} unloaded`);
        parts.push(`busiest by ${byMemory ? "memory" : "CPU"}`);
        return parts.join(" · ");
      },
      live: { ms: 2000, tick },
      keys: {
        m: () => (byMemory = !byMemory),
        u: item => unload(item?.tab),
      },
      hints: () => [["⌘M", byMemory ? "By CPU" : "By memory"], ["⌘U", "Unload"]],
    });
    // The first sample has no CPU % yet: a second one shortly after has.
    refreshSoon();
  };

  const canSplit = () => !tab().hasAttribute("zen-essential");
  // Splits the tabs you ⌘-clicked in the sidebar. With only this tab, asks
  // which tab goes beside it.
  const splitWith = layout => {
    const picked = win.gBrowser.selectedTabs;
    if (picked.length > 1) {
      const error = Ops.splitTabs(win, picked, layout);
      return error ? toast(error) : undefined;
    }
    const current = tab();
    ui.pick({
      crumb: layout === "hsep" ? "Split top and bottom" : "Split side by side",
      placeholder: layout === "hsep" ? "Pick a tab to show below this one…" : "Pick a tab to show beside this one…",
      items: () => Ops.allTabs(win)
        .filter(t => t !== current && !t.hasAttribute("zen-essential"))
        .sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))
        .map(t => ({ tab: t, label: "Split with this tab", run: () => { const error = Sources.splitWithSelected(win, t, layout); if (error) toast(error); } })),
    });
  };
  const workspacesOn = () => Ops.workspaceList(win).length > 0;
  const foldersOn = () => !!win.gZenFolders && workspacesOn();
  const hasFolders = () => foldersOn() && Ops.folders(win).length > 0;

  // Keys for use in a sentence. ␣ reads like an underscore there, so it is spelled out.
  const spoken = id => helpers.keysFor(id)?.replaceAll("␣", "Space") || "";
  const undoHint = () => {
    const keys = spoken("mantra.undo");
    return keys ? ` ${keys} undoes.` : "";
  };
  const closed = n => toast(n ? `Closed ${plural(n, "tab")}.${undoHint()}` : "No tabs to close");

  // Closes tabs so that "Undo" can reopen them.
  const closeTabs = tabs => {
    const undo = Undo.beforeClose(win, tabs);
    const n = Ops.closeTabs(win, tabs);
    if (n) Undo.record(win, `Close ${plural(n, "tab")}`, undo);
    return n;
  };
  // Runs change(), then records how to put the tabs back. label(result)
  // names the change, or returns "" when nothing changed.
  const undoable = (tabs, label, change) => {
    const undo = Undo.beforeChange(win, tabs);
    const result = change();
    const text = label(result);
    if (text) Undo.record(win, text, () => undo(result?.folders));
    return result;
  };

  // Closes a set of tabs, asking first (with the list) when it is more than one.
  const closeSome = (crumb, getTabs) => () => {
    const tabs = getTabs();
    if (tabs.length <= 1) return closed(closeTabs(tabs));
    ui.confirm({
      crumb,
      label: t => `Close ${plural(t.length, "tab")}`,
      detail: `Undo brings them all back${spoken("mantra.undo") ? ` (${spoken("mantra.undo")})` : ""}`,
      tabs,
      run: t => closed(closeTabs(t)),
    });
  };

  // Rows for workspace pickers.
  const workspaceRows = ({ skipActive = false, run, flow = false }) => {
    const zw = win.gZenWorkspaces;
    return Ops.workspaceList(win)
      .filter(ws => !skipActive || ws.uuid !== zw.activeWorkspace)
      .map(ws => ({
        key: `ws:${ws.uuid}`,
        title: ws.name || "Workspace",
        sub: plural(Ops.tabsInWorkspace(win, ws.uuid).length, "tab"),
        glyph: ws.icon && !ws.icon.includes(":") ? ws.icon : "◫",
        icon: ws.icon?.includes(":") ? ws.icon : undefined,
        acc: ws.uuid === zw.activeWorkspace ? "current" : "",
        kind: "ws",
        // Fills the preview pane (tab count, current workspace).
        ws: { id: ws.uuid, name: ws.name || "Workspace", active: ws.uuid === zw.activeWorkspace },
        flow,
        run: () => run(ws),
      }));
  };

  const folderRows = ({ skip = null, run, flow = false }) =>
    Ops.folders(win)
      .filter(f => f !== skip)
      .map(f => ({
        key: `folder:${f.id}`,
        title: Ops.folderPath(f),
        sub: plural(Ops.folderTabs(f).length, "tab"),
        glyph: f.collapsed ? "▸" : "▾",
        acc: f.contains(listTab()) ? "has this tab" : "",
        flow,
        run: () => run(f),
      }));

  // "Pick a folder, then do something", as one command.
  const folderStep = (crumb, run, { flow = false, skip = null } = {}) => () =>
    ui.pick({ crumb, placeholder: "Pick a folder…", empty: "No folders in this workspace.", items: () => folderRows({ run, flow, skip: skip?.() }) });

  // Closes the selected tab, then shows the tab `mode` names: "last" (last
  // used), "parent" (the opener, else the last used) or "zen" (Zen picks).
  const closeCurrent = mode => {
    const t = tab();
    const target = mode === "parent" ? Move.parentTab(win, t) ?? Move.lastUsedTab(win, t)
      : mode === "last" ? Move.lastUsedTab(win, t) : null;
    closeTabs([t]);
    if (target?.isConnected && !target.closing) Sources.switchToTab(win, target);
  };

  const shortTitle = t => `"${(t.label || "tab").slice(0, 30)}"`;
  const tabRows = (tabs, label) => tabs
    .sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))
    .map(t => ({ tab: t, label, run: () => Sources.switchToTab(win, t) }));
  // A list of related tabs: none says so, one switches, more ask.
  const relatedTabs = (crumb, empty, getTabs) => () => {
    const tabs = getTabs();
    if (!tabs.length) return toast(empty);
    if (tabs.length === 1) return Sources.switchToTab(win, tabs[0]);
    ui.pick({ crumb, placeholder: "Pick a tab…", items: () => tabRows(getTabs(), "Switch to tab") });
  };

  const harpoonRows = () => Move.harpoonRefresh(win).map((slot, i) => {
    const n = i + 1;
    const open = Move.findTab(win, slot);
    const actions = [
      { label: open ? "Go to tab" : "Open page again", hint: "↵", run: () => Move.harpoonGo(win, n) },
      { label: "Move up", keep: true, run: () => Move.harpoonMove(win, n, -1) },
      { label: "Move down", keep: true, run: () => Move.harpoonMove(win, n, 1) },
      ...(Ops.isPrivate(win) ? [] : [{ label: "Put this tab here instead", keep: true, run: () => Move.harpoonSet(win, n, listTab()) }]),
      { label: "Remove from Harpoon", keep: true, danger: true, run: () => Move.harpoonRemove(win, n) },
    ];
    const keys = helpers.keysFor(`harpoon.${n}`);
    const row = open ? { tab: open } : { title: slot.title || slot.url, sub: slot.url, glyph: "○" };
    return { ...row, key: `harpoon:${n}:${slot.id}`, acc: `${n}${open ? "" : " · closed"}${keys ? ` · ${keys}` : ""}`, actions };
  });
  const harpoonMenu = (crumb = "Harpoon") => ui.pick({
    crumb,
    placeholder: "Harpoon: up to 4 tabs in this workspace…",
    empty: `No tabs in Harpoon yet.${spoken("harpoon.add") ? ` ${spoken("harpoon.add")} adds this one.` : ""}`,
    filter: false,
    items: harpoonRows,
  });

  const markRows = () => Object.entries(Move.marks()).sort(([a], [b]) => a.localeCompare(b)).map(([key, slot]) => {
    const open = Move.findTab(win, slot);
    const row = open ? { tab: open } : { title: slot.title || slot.url, sub: slot.url, glyph: "○" };
    return {
      ...row,
      key: `mark:${key}`,
      acc: `'${key}${open ? "" : " · closed"}`,
      actions: [
        { label: open ? "Go to tab" : "Open page again", hint: "↵", run: () => Move.goToMark(win, key) },
        { label: "Remove mark", keep: true, danger: true, run: () => Move.removeMark(key) },
      ],
    };
  });
  const setMark = (key, t) => {
    if (!Move.setMark(key, t)) return toast("A mark is one letter or digit");
    toast(`Marked ${shortTitle(t)} as '${key}`);
  };

  const moveToWorkspace = (tabs, ws) => {
    undoable(tabs, () => `Move to ${ws.name}`, () => Ops.moveTabsToWorkspace(win, tabs, ws.uuid));
    toast(`Moved to ${ws.name}.${undoHint()}`);
  };

  // Section: tidy and sessions helpers

  const ago = t => (t.lastAccessed ? `used ${Tidy.ageText(Date.now() - t.lastAccessed)} ago` : "");
  const activeWs = () => win.gZenWorkspaces?.activeWorkspace ?? null;
  const stashed = (item, count) => toast(item
    ? `Stashed ${plural(item.tabs.length, "tab")} in "${item.name}".${count ? undoHint() : ""}`
    : "Nothing to stash: blank pages aren't saved");
  const stashTabs = (tabs, name) => {
    const { item, count } = Tidy.stashAndClose(win, tabs, name);
    stashed(item, count);
  };
  // Asks before closing or stashing a set of tabs, listing them with notes.
  const confirmTabs = ({ crumb, verb, tabs, note = ago, run }) => ui.confirm({
    crumb,
    label: t => `${verb} ${plural(t.length, "tab")}`,
    detail: verb === "Stash" ? `They go to a stashed list (${spoken("tidy.stashes") || "Stashed tabs"}) and close` : `Undo brings them all back${spoken("mantra.undo") ? ` (${spoken("mantra.undo")})` : ""}`,
    tabs,
    note,
    run,
  });
  const unloaded = async tabs => {
    const n = await Ops.unloadTabs(win, tabs);
    toast(n ? `Unloaded ${plural(n, "tab")}` : "Nothing to unload: those tabs are already unloaded");
  };

  // One row per age ("Not used for 1 day"). first: the action Enter runs.
  const ageRows = first => Tidy.AGES.map(age => {
    const tabs = () => Tidy.oldTabs(win, age.ms);
    const n = tabs().length;
    const loaded = tabs().filter(t => !t.hasAttribute("pending")).length;
    const actions = {
      close: { label: `Close ${plural(n, "tab")}…`, flow: true, run: () => confirmTabs({ crumb: `Not used for ${age.label}`, verb: "Close", tabs: tabs(), run: t => closed(closeTabs(t)) }) },
      unload: { label: `Unload ${plural(loaded, "loaded tab")}`, run: () => unloaded(tabs()) },
      stash: { label: `Stash ${plural(n, "tab")}…`, flow: true, run: () => confirmTabs({ crumb: `Not used for ${age.label}`, verb: "Stash", tabs: tabs(), run: t => stashTabs(t, `Not used for ${age.label}`) }) },
    };
    const order = [first, ...["close", "unload", "stash"].filter(k => k !== first && !(k === "stash" && Ops.isPrivate(win)))];
    return {
      key: `age:${age.label}`,
      title: `Not used for ${age.label}`,
      sub: n ? `${plural(n, "tab")}, ${loaded} loaded` : "No tabs",
      glyph: "◷",
      acc: n ? String(n) : "",
      actions: n ? order.map((k, i) => ({ ...actions[k], hint: i ? undefined : "↵" })) : [],
    };
  });

  const siteRows = () => Tidy.siteGroups(win).map(({ site, tabs }) => {
    const here = tabs.filter(t => t.getAttribute("zen-workspace-id") === activeWs() && !t.group);
    const actions = [
      { label: `Close ${plural(tabs.length, "tab")}…`, hint: "↵", flow: true, run: () => confirmTabs({ crumb: site, verb: "Close", tabs, run: t => closed(closeTabs(t)) }) },
      ...(Ops.isPrivate(win) ? [] : [{ label: `Stash ${plural(tabs.length, "tab")}`, run: () => stashTabs(tabs, site) }]),
      { label: "Show tabs…", flow: true, run: () => ui.pick({ crumb: site, placeholder: "Pick a tab…", items: () => tabRows(Tidy.siteGroups(win).find(g => g.site === site)?.tabs ?? [], "Switch to tab") }) },
    ];
    if (foldersOn() && here.length > 1) {
      actions.push({ label: `Put ${plural(here.length, "tab")} from this workspace into a folder`, run: () => {
        undoable(here, r => (r.folders[0] ? `Folder for ${site}` : ""), () => {
          const folder = win.gZenFolders.createFolder(here, { label: site, renameFolder: false });
          return { folders: [folder].filter(Boolean) };
        });
        toast(`Made folder "${site}".${undoHint()}`);
      } });
    }
    return { key: `site:${site}`, title: site, sub: plural(tabs.length, "tab"), glyph: "◎", acc: String(tabs.length), actions };
  });

  const stashRows = () => Tidy.stashes().map(item => ({
    key: `stash:${item.id}`,
    title: item.name,
    sub: `${plural(item.tabs.length, "tab")} · ${Tidy.whenText(item.created)}`,
    glyph: "▤",
    actions: [
      { label: "Restore all and remove the list", hint: "↵", run: () => toast(`Restored ${plural(Tidy.unstash(win, item.id).length, "tab")}`) },
      { label: "Restore all and keep the list", run: () => toast(`Restored ${plural(Tidy.unstash(win, item.id, { keep: true }).length, "tab")}`) },
      { label: "Open one tab…", flow: true, run: () => ui.pick({
        crumb: item.name,
        placeholder: "Pick a tab to restore…",
        empty: "The list is empty.",
        items: () => (Tidy.stashes().find(s => s.id === item.id)?.tabs ?? []).map((entry, index) => ({
          key: `stash:${item.id}:${index}:${entry.url}`,
          title: entry.title,
          sub: entry.url,
          glyph: "○",
          actions: [
            { label: "Restore and remove from the list", hint: "↵", run: () => Tidy.unstash(win, item.id, { index }) },
            { label: "Restore and keep in the list", run: () => Tidy.unstash(win, item.id, { index, keep: true }) },
          ],
        })),
      }) },
      { label: "Rename…", flow: true, run: () => ui.ask({ crumb: `Rename "${item.name}"`, value: item.name, placeholder: "New name…", label: name => `Rename to "${name}"`, submit: name => Tidy.renameStash(item.id, name) }) },
      { label: "Delete list", danger: true, keep: true, run: () => Tidy.deleteStash(item.id) },
    ],
  }));

  const restored = (tabs, where) => toast(tabs.length ? `Restored ${plural(tabs.length, "tab")} ${where}` : "Nothing to restore");
  const sessionRows = () => Tidy.sessions().map(item => ({
    key: `session:${item.id}`,
    title: item.name,
    sub: `${plural(item.tabs.length, "tab")} · saved ${Tidy.whenText(item.created)}`,
    glyph: item.icon && !item.icon.includes(":") ? item.icon : "◫",
    acc: item.workspace && item.workspace !== item.name ? `from ${item.workspace}` : "",
    actions: [
      { label: "Restore as a new workspace", hint: "↵", run: async () => restored(await Tidy.restoreAsWorkspace(win, item.name, item.tabs, item.icon), `in "${item.name}"`) },
      { label: "Restore into this workspace", run: () => restored(Tidy.restoreTabs(win, item.tabs), "here") },
      { label: "Update with this workspace's tabs", keep: true, run: () => {
        const saved = Tidy.saveSession(win, item.name, activeWs());
        toast(saved ? `Saved ${plural(saved.tabs.length, "tab")} as "${item.name}"` : "This workspace has no tabs to save");
      } },
      { label: "Rename…", flow: true, run: () => ui.ask({ crumb: `Rename "${item.name}"`, value: item.name, placeholder: "New name…", label: name => `Rename to "${name}"`, submit: name => Tidy.renameSession(item.id, name) }) },
      { label: "Delete session", danger: true, keep: true, run: () => Tidy.deleteSession(item.id) },
    ],
  }));

  // Page pickers: links, headings and text matches read from the page.
  const copyText = (text, what) => {
    Sources.copy(text);
    toast(`Copied ${what}`);
  };
  const openFromPage = (t, url, select) => {
    if (!Page.openLink(win, t, url, { select })) toast("Mantra only opens http and https links");
  };
  const linkRows = (t, list) => list.map(l => ({
    key: `link:${l.id}`,
    title: l.text || l.url,
    sub: l.url,
    icon: Sources.pageIcon(l.url),
    acc: l.newTab ? "new tab" : l.onScreen ? "on screen" : "",
    actions: [
      { label: "Open link", hint: "↵", run: async () => {
        const answer = await Page.request(t, { op: "clickLink", id: l.id });
        // Gone: the page changed since the list was made.
        if (answer?.newTab || answer?.gone || !answer) openFromPage(t, l.url, true);
      } },
      { label: "Open in a new tab", hint: "⌘↵", keep: true, run: () => openFromPage(t, l.url, false) },
      { label: "Open in a new tab and show it", run: () => openFromPage(t, l.url, true) },
      { label: "Open beside this tab", run: () => {
        const added = Page.openLink(win, t, l.url);
        if (added) Sources.splitWithSelected(win, added);
      } },
      { label: "Copy link", run: () => copyText(l.url, "link") },
    ],
  }));
  const headingRows = (t, list) => list.map(h => ({
    key: `heading:${h.id}`,
    title: `${"\u2003".repeat(Math.min(h.level - 1, 4))}${h.text}`,
    glyph: `H${h.level}`,
    acc: h.here ? "you are here" : "",
    actions: [
      { label: "Go to heading", hint: "↵", run: () => Page.request(t, { op: "scrollToHeading", id: h.id }) },
      ...(h.anchor ? [{ label: "Copy link to heading", run: () => {
        const url = Sources.tabUrl(t).replace(/#.*$/, "");
        copyText(`${url}#${encodeURIComponent(h.anchor)}`, "link to heading");
      } }] : []),
    ],
  }));
  const matchRows = (text, found) => found.flatMap(({ tab: t, count, items }) => items
    .filter(() => t.isConnected && !t.closing)
    .map((m, i) => ({
      key: `match:${Move.tabId(t)}:${m.index}`,
      title: `${m.before}${m.match}${m.after}`,
      sub: t.label,
      icon: Sources.iconForTab(win, t),
      acc: i === 0 ? `${count}${count >= 999 ? "+" : ""} ${count === 1 ? "match" : "matches"}` : "",
      actions: [
        { label: "Show match", hint: "↵", run: async () => {
          await Sources.switchToTab(win, t);
          const answer = await Page.request(t, { op: "revealText", text, index: m.index });
          if (!answer?.ok) toast("That text is no longer on the page");
        } },
        { label: "Switch to tab", run: () => Sources.switchToTab(win, t) },
      ],
    })));
  // The YouTube video on screen, or null.
  const currentVideo = () => Transcript.site.id(Sources.tabUrl(tab()));
  const askVideo = (label, verb, flow, submit) => ui.ask({
    crumb: "YouTube link",
    placeholder: "Paste a YouTube link…",
    hint: "Paste a YouTube link, then press Enter",
    label: text => (Transcript.site.id(text) ? label : "That isn't a link to a YouTube video"),
    verb,
    flow,
    submit: text => {
      const id = Transcript.site.id(text);
      if (!id) return toast("That isn't a link to a YouTube video");
      return submit(id);
    },
  });
  const copyTranscript = async (id, t = null) => {
    toast("Getting the transcript…");
    transcriptCopy(await Transcript.read(win, id, t), Config.getConfig().transcriptTimes).run();
  };
  const transcriptCopy = (found, times) => {
    const what = times ? "transcript with times" : "transcript";
    return { label: `Copy ${what}`, run: () => copyText(times ? Transcript.timedText(found) : Transcript.plainText(found), what) };
  };
  // `first` is the transcript YouTube gives when you don't ask for a language.
  const pickLanguage = (id, t, found, first) => ui.pick({
    crumb: "Language",
    placeholder: "Pick a language…",
    empty: "No language matches that.",
    items: () => Transcript.otherLanguages(win, found)
      .map(code => ({ code, name: Transcript.languageName(code) }))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(({ code, name }) => ({ key: `language:${code}`, title: name, glyph: "文", flow: true, label: "Show transcript", run: () => (code === first.language ? showTranscript(id, t) : showTranscript(id, t, code, first)) })),
  });
  // Shows the step right away and fills it in, because a link takes a while.
  const showTranscript = (id, t = null, wanted = "", first = null) => {
    let found = null;
    let failed = "";
    const go = async line => {
      // The tab may show another video by now.
      if (t?.isConnected && !t.closing && Transcript.site.id(Sources.tabUrl(t)) === id) {
        await Sources.switchToTab(win, t);
        const answer = await Page.mediaDo(t, "goto", line.time);
        if (answer?.ad) return toast("An ad is playing. Try again after it.");
        if (answer?.ok) return;
      }
      Sources.openUrl(win, Transcript.site.url(id, line.time), "tab");
    };
    const setTimes = on => Config.setConfigValue("transcriptTimes", on)
      .catch(error => toast(error?.toast ? error.message : "Can't save the setting"))
      .then(() => ui.refresh());
    const rows = (times = Config.getConfig().transcriptTimes) => found.lines.map((line, i) => ({
      key: `transcript:${i}`,
      title: line.text,
      glyph: "¶",
      acc: times ? Page.timeText(line.time) : "",
      pv: { title: line.text, meta: [["Time", Page.timeText(line.time)]] },
      actions: [
        { label: "Play from here", hint: "↵", run: () => go(line) },
        { ...transcriptCopy(found, times), hint: "⌘↵" },
        { ...transcriptCopy(found, !times), label: `Copy transcript ${times ? "without" : "with"} times` },
        { label: "Copy as subtitles (SRT)", run: () => copyText(Transcript.srtText(found), "subtitles") },
        { label: "Copy this line", run: () => copyText(line.text, "line") },
        { label: "Copy link to this moment", run: () => copyText(Transcript.site.url(id, line.time), "link") },
        { label: times ? "Hide times" : "Show times", keep: true, run: () => setTimes(!times) },
        ...(Transcript.otherLanguages(win, found).length ? [{ label: "Change language…", flow: true, run: () => pickLanguage(id, t, found, first ?? found) }] : []),
      ],
    }));
    const get = () => {
      failed = "";
      Transcript.read(win, id, t, wanted, first).then(answer => (found = answer)).catch(error => {
        failed = error?.toast ? error.message : "Couldn't get the transcript";
        if (!error?.toast) logError("transcript failed", error);
      }).then(() => ui.refresh());
    };
    ui.pick({
      crumb: wanted ? Transcript.languageName(wanted) : "YouTube transcript",
      placeholder: "Search what is said…",
      empty: "Nothing said matches that.",
      filter: "words",
      note: () => (found ? `${found.title} · ${plural(found.lines.length, "line")}` : ""),
      items: () => {
        if (found) return rows();
        return [failed
          ? { key: "transcript:failed", always: true, title: failed, glyph: "!", label: "Try again", keep: true, run: get }
          : { key: "transcript:wait", always: true, title: "Getting the transcript…", glyph: "…", label: "Close", run: () => {} }];
      },
    });
    get();
  };
  // "▶ 1:23 / 4:56 · 1.5× · muted"
  const mediaText = (t, s) => {
    const muted = t.hasAttribute("muted") || s?.muted ? "muted" : "";
    if (!s) return [t.hasAttribute("soundplaying") ? "playing sound" : "", muted].filter(Boolean).join(" · ");
    const time = `${s.paused ? "paused" : "▶"} ${Page.timeText(s.time)}${s.duration ? ` / ${Page.timeText(s.duration)}` : ""}`;
    const rate = Math.abs(s.rate - 1) > 0.001 ? `${s.rate}×` : "";
    return [time, rate, muted].filter(Boolean).join(" · ");
  };

  const snapshotWorkspaces = snap => ui.pick({
    crumb: `Snapshot ${Tidy.whenText(snap.created)}`,
    placeholder: "Pick a workspace to restore…",
    filter: false,
    items: () => [
      ...snap.workspaces.map((ws, i) => ({
        key: `snapws:${snap.id}:${i}`,
        title: ws.name,
        sub: plural(ws.tabs.length, "tab"),
        glyph: ws.icon && !ws.icon.includes(":") ? ws.icon : "◫",
        actions: [
          { label: "Restore as a new workspace", hint: "↵", run: async () => restored(await Tidy.restoreAsWorkspace(win, ws.name, ws.tabs, ws.icon), `in "${ws.name}"`) },
          { label: "Restore into this workspace", run: () => restored(Tidy.restoreTabs(win, ws.tabs), "here") },
        ],
      })),
      ...(snap.workspaces.length > 1 ? [{
        key: `snapall:${snap.id}`,
        title: `Restore all ${plural(snap.workspaces.length, "workspace")} as new workspaces`,
        glyph: "⟲",
        run: async () => {
          let n = 0;
          for (const ws of snap.workspaces) n += (await Tidy.restoreAsWorkspace(win, ws.name, ws.tabs, ws.icon)).length;
          toast(`Restored ${plural(n, "tab")} in ${plural(snap.workspaces.length, "workspace")}`);
        },
      }] : []),
    ],
  });
  const snapshotRows = () => Tidy.snapshots().map(snap => ({
    key: `snap:${snap.id}`,
    title: Tidy.whenText(snap.created),
    sub: `${plural(snap.workspaces.length, "workspace")}, ${plural(snap.workspaces.reduce((n, ws) => n + ws.tabs.length, 0), "tab")}: ${snap.workspaces.map(ws => ws.name).join(", ")}`,
    glyph: "⟲",
    actions: [
      { label: "Pick what to restore…", hint: "↵", flow: true, run: () => snapshotWorkspaces(snap) },
      { label: "Delete snapshot", danger: true, keep: true, run: () => Tidy.deleteSnapshot(snap.id) },
    ],
  }));

  const groupBySite = () => {
    const { folders } = undoable(Ops.looseTabs(win), r => (r.folders.length ? "Put tabs into folders by site" : ""), () => Ops.groupBySite(win));
    toast(folders.length ? `Made ${plural(folders.length, "folder")}.${undoHint()}` : "No site has two unpinned tabs");
  };

  const list = [
    C("find.all", "Open palette", "Find", () => helpers.openPalette(null), { hidden: true }),
    C("find.tabs", "List open tabs", "Find", () => helpers.openPalette("@"), { keywords: "all tabs sidebar list find" }),
    C("find.commands", "Find commands", "Find", () => helpers.openPalette(">"), { hidden: true }),
    C("find.bookmarks", "Find bookmarks", "Find", () => helpers.openPalette("*"), { hidden: true }),
    C("find.history", "Find in history", "Find", () => helpers.openPalette("#"), { hidden: true }),
    C("find.links", "Links on this page…", "Find", async () => {
      const t = tab();
      const list = await Page.links(t);
      if (!list) return toast("Mantra can't read this page");
      if (!list.length) return toast("No links on this page");
      ui.pick({ crumb: "Links", placeholder: "Search links by text or address…", empty: "No links.", items: () => linkRows(t, list) });
    }, { flow: true }),
    C("find.outline", "Headings on this page…", "Find", async () => {
      const t = tab();
      const list = await Page.headings(t);
      if (!list) return toast("Mantra can't read this page");
      if (!list.length) return toast("No headings on this page");
      ui.pick({ crumb: "Outline", placeholder: "Search headings…", empty: "No headings.", items: () => headingRows(t, list) });
    }, { flow: true }),
    C("find.transcript", "YouTube transcript…", "Find", () => {
      const id = currentVideo();
      if (id) showTranscript(id, tab());
      else askVideo("Get the transcript", "Get", true, id => showTranscript(id));
    }, { flow: true, keywords: "captions subtitles transcribe video" }),
    C("find.transcriptLink", "YouTube transcript from a link…", "Find", () => askVideo("Get the transcript", "Get", true, id => showTranscript(id)),
      { flow: true, keywords: "captions subtitles transcribe video url" }),
    C("find.inTabs", "Find text in open tabs…", "Find", () => ui.ask({
      crumb: "Find in tabs",
      placeholder: "Text to find…",
      hint: "Type text, then press Enter to search loaded tabs",
      label: text => `Find "${text}" in loaded tabs`,
      verb: "Find",
      flow: true,
      submit: async text => {
        const found = await Page.findInTabs(win, text);
        if (!found.length) return toast(`No loaded tab has "${text}"`);
        ui.pick({ crumb: `"${text}"`, placeholder: "Filter matches…", empty: "No matches.", items: () => matchRows(text, found) });
      },
    }), { flow: true }),
    C("find.closed", "Recently closed tabs and windows", "Find", () => helpers.openPalette("<")),
    C("find.downloads", "Downloads…", "Find", async () => {
      const list = await Browse.downloads();
      if (!list.length) return toast("No downloads yet");
      ui.pick({ crumb: "Downloads", placeholder: "Search downloads…", empty: "No downloads left.", items: () => list.map(d => Browse.downloadRow(browseCtx, d, list)) });
    }, { flow: true }),
    C("find.extensions", "Extensions…", "Find", async () => {
      const list = await Browse.extensions();
      if (!list.length) return toast("No extensions installed");
      ui.pick({ crumb: "Extensions", placeholder: "Search extensions…", items: () => list.map(a => Browse.extensionRow(browseCtx, a)) });
    }, { flow: true }),
    C("find.about", "Browser pages (about:)…", "Find", () => {
      ui.pick({ crumb: "about: pages", placeholder: "Search about: pages…", items: () => Browse.aboutPages().map(p => Browse.aboutRow(browseCtx, p)) });
    }, { flow: true }),
    C("tab.container", "Open in container…", "Tabs", () => {
      ui.pick({ crumb: "Containers", placeholder: "Pick a container…", items: () => Browse.containers(win).map(c => Browse.containerRow(browseCtx, c)) });
    }, { flow: true, when: () => Browse.containers(win).length > 0 }),
    C("find.url", "Open URL or search", "Find", () => {
      if (!doCommand(win, "Browser:OpenLocation")) win.gURLBar.select();
    }),
    D("find.inPage", "Find in page", "Find", "cmd_find"),
    C("zen.commands", "Zen commands", "Find", () => helpers.openZenCommands()),
    C("repeat", "Repeat last command", "Other", () => helpers.repeat()),
    C("palette.resetRanking", "Reset palette ranking", "Palette", () => ui.confirm({
      crumb: "Reset palette ranking",
      label: () => "Forget how often each row was picked",
      detail: "Favorites, aliases and keys stay.",
      run: () => {
        Usage.clear();
        toast("Palette ranking reset");
      },
    }), { flow: true }),
    // The label names the change it undoes. lead: it only ranks high when
    // the search starts with "undo", so "sort" finds Sort before "Undo: Sort".
    Object.defineProperty(C("mantra.undo", "", "Tabs", async () => {
      const label = await Undo.undoLast(win);
      toast(label ? `Undone: ${label}` : "Nothing to undo");
    }, { lead: "undo" }), "label", { get: () => (Undo.last(win) ? `Undo: ${Undo.last(win).label}` : "Undo last tab change"), enumerable: true }),

    // Tabs
    C("tab.close", "Close tab", "Tabs", () => closeCurrent(helpers.config().afterClose)),
    C("tab.closeToLast", "Close tab, go to the last used tab", "Tabs", () => closeCurrent("last")),
    C("tab.closeToParent", "Close tab, go to the tab that opened it", "Tabs", () => closeCurrent("parent")),
    C("tab.closeOthers", "Close other tabs", "Tabs", closeSome("Close other tabs", () => Ops.otherTabs(win)), { flow: true }),
    C("tab.closeLeft", "Close tabs above", "Tabs", closeSome("Close tabs above", () => Ops.tabsBeside(win, "above")), { flow: true }),
    C("tab.closeRight", "Close tabs below", "Tabs", closeSome("Close tabs below", () => Ops.tabsBeside(win, "below")), { flow: true }),
    C("tab.closeUnpinned", "Close all unpinned tabs", "Tabs", () => {
      const tabs = Ops.looseTabs(win);
      const undo = Undo.beforeClose(win, tabs);
      doCommand(win, "cmd_zenCloseUnpinnedTabs");
      if (tabs.length) Undo.record(win, `Close ${plural(tabs.length, "unpinned tab")}`, undo);
    }, { zen: "cmd_zenCloseUnpinnedTabs" }),
    C("tab.dedup", "Close duplicate tabs", "Tabs", () => {
      const dups = Ops.duplicateTabs(win);
      if (!dups.length) return toast("No page is open twice");
      ui.confirm({
        crumb: "Close duplicate tabs",
        label: t => `Close ${plural(t.length, "duplicate tab")}`,
        detail: "Keeps the current, pinned or most recently used copy",
        tabs: dups.map(d => d.tab),
        run: t => closed(closeTabs(t)),
      });
    }, { flow: true }),
    C("tab.reopen", "Reopen closed tab", "Tabs", () => {
      if (!doCommand(win, "History:UndoCloseTab")) win.SessionStore.undoCloseTab(win, 0);
    }),
    D("tab.new", "New tab", "Tabs", "cmd_newNavigatorTab"),
    C("tab.duplicate", "Duplicate tab", "Tabs", () => {
      const source = listTab();
      gBrowser.selectedTab = Tidy.allowCopy(gBrowser.duplicateTab(source, true, { tabIndex: source._tPos + 1 }));
    }),
    D("tab.pin", "Pin or unpin tab", "Tabs", "cmd_zenTogglePinTab"),
    C("tab.essential", "Add to or remove from Essentials", "Tabs", () => {
      const t = listTab();
      const pm = win.gZenPinnedTabManager;
      if (t.hasAttribute("zen-essential")) pm.removeEssentials(t);
      else if (pm.canEssentialBeAdded(t)) pm.addToEssentials(t);
      else toast("Essentials are full");
    }, { when: () => !!win.gZenPinnedTabManager && !gBrowser.isTabGroup?.(listTab().group) }),
    C("tab.rename", "Rename tab", "Tabs", () => win.setTimeout(() => Ops.tabMenuCommand(win, "context_zen-edit-tab-title"), 50),
      { when: has("context_zen-edit-tab-title") }),
    C("tab.icon", "Change tab icon", "Tabs", () => win.setTimeout(() => Ops.tabMenuCommand(win, "context_zen-edit-tab-icon"), 50),
      { when: has("context_zen-edit-tab-icon") }),
    C("tab.resetPinned", "Reset pinned tab to its saved page", "Tabs", () => win.gZenPinnedTabManager.resetPinnedTab(listTab()),
      { when: () => !!win.gZenPinnedTabManager && listTab().pinned }),
    C("tab.replacePinnedUrl", "Save current page as the pinned tab's page", "Tabs",
      () => win.gZenPinnedTabManager.replacePinnedUrlWithCurrent(listTab()),
      { when: () => !!win.gZenPinnedTabManager && listTab().pinned }),
    D("tab.editPinnedUrl", "Edit pinned tab's page", "Tabs", "cmd_zenEditPinnedUrl", { when: () => listTab().pinned }),
    C("tab.mute", "Mute or unmute tab", "Tabs", () => tab().toggleMuteAudio()),
    C("tab.muteOthers", "Mute other tabs playing sound", "Tabs", () => {
      const n = Ops.muteOthers(win);
      toast(n ? `Muted ${plural(n, "tab")}` : "No other tab is playing sound");
    }),
    C("tab.playing", "Go to tab playing sound", "Tabs", () => {
      const playing = Ops.playingTabs(win);
      if (!playing.length) return toast("No tab is playing sound");
      if (playing.length === 1) return Sources.switchToTab(win, playing[0]);
      ui.pick({ crumb: "Playing sound", placeholder: "Pick a tab…", items: () => Ops.playingTabs(win).map(t => ({ tab: t })) });
    }, { flow: true }),
    C("media.hub", "Media in tabs…", "Tabs", async () => {
      let list = await Page.mediaTabs(win);
      if (!list.length) return toast("No tab has audio or video");
      const reload = async () => {
        list = await Page.mediaTabs(win);
        ui.refresh();
      };
      const act = (t, action, value) => async () => {
        const answer = await Page.mediaDo(t, action, value);
        if (answer?.blocked) toast("The page didn't allow play. Go to the tab and press play there.");
        await reload();
      };
      ui.pick({
        crumb: "Media",
        placeholder: "Tabs with audio or video…",
        empty: "No media left.",
        items: () => list.filter(r => r.tab.isConnected && !r.tab.closing).map(({ tab: t, media: m }) => {
          const s = m?.state;
          const controls = s ? [
            { label: s.paused ? "Play" : "Pause", hint: "↵", keep: true, run: act(t, "toggle") },
            { label: "Back 10 seconds", keep: true, run: act(t, "seek", -10) },
            { label: "Forward 10 seconds", keep: true, run: act(t, "seek", 10) },
            { label: "Faster", keep: true, run: act(t, "rate", 1) },
            { label: "Slower", keep: true, run: act(t, "rate", -1) },
            ...(Math.abs(s.rate - 1) > 0.001 ? [{ label: "Normal speed", keep: true, run: act(t, "rate", 0) }] : []),
            { label: "Start again", keep: true, run: act(t, "restart") },
          ] : [];
          return {
            tab: t,
            key: `media:${Move.tabId(t)}`,
            acc: mediaText(t, s),
            actions: [
              ...controls,
              { label: t.hasAttribute("muted") ? "Unmute tab" : "Mute tab", keep: true, run: async () => {
                t.toggleMuteAudio();
                await reload();
              } },
              { label: "Go to tab", ...(s ? {} : { hint: "↵" }), run: () => Sources.switchToTab(win, t) },
              { label: "Pause everything else", keep: true, run: async () => {
                await Page.pauseAll(win, t);
                await reload();
              } },
            ],
          };
        }),
      });
    }, { flow: true }),
    C("media.toggle", "Play or pause media", "Tabs", async () => {
      // The tab you're on, else the tab playing sound.
      const current = tab();
      const target = (await Page.tabMedia(current)) ? current : Ops.playingTabs(win)[0];
      if (!target) return toast("No audio or video to play or pause");
      const answer = await Page.mediaDo(target, "toggle");
      if (answer?.blocked) return toast("The page didn't allow play. Press play on the page.");
      if (answer?.state && target !== current) toast(`${answer.state.paused ? "Paused" : "Playing"}: ${target.label}`);
    }),
    C("media.pauseAll", "Pause media in every tab", "Tabs", async () => {
      const n = await Page.pauseAll(win);
      toast(n ? `Paused ${plural(n, "tab")}` : "Nothing is playing");
    }),
    C("tab.unload", "Unload tab to save memory", "Tabs", () => Ops.unloadTabs(win, [listTab()])),
    C("tab.unloadOthers", "Unload other tabs in this workspace", "Tabs", async () => {
      const current = listTab();
      const n = await Ops.unloadTabs(win, Ops.visibleTabs(win).filter(t => t !== current && !t.hasAttribute("zen-essential")));
      toast(n ? `Unloaded ${plural(n, "tab")}` : "Nothing to unload");
    }),
    D("tab.reload", "Reload tab", "Tabs", "Browser:Reload"),
    D("tab.reloadHard", "Reload tab without cache", "Tabs", "Browser:ReloadSkipCache"),
    C("tab.bookmark", "Bookmark tab", "Tabs", () => win.PlacesCommandHook.bookmarkPage()),
    D("tab.bookmarkAll", "Bookmark all tabs", "Tabs", "Browser:BookmarkAllTabs"),
    C("tab.last", "Last used tab", "Tabs", () => {
      const current = tab();
      const last = [...gBrowser.tabs]
        .filter(t => t !== current && !t.hidden && !t.closing && !t.hasAttribute("zen-empty-tab"))
        .sort((a, b) => b.lastAccessed - a.lastAccessed)[0];
      if (last) gBrowser.selectedTab = last;
    }),
    D("tab.next", "Next tab", "Tabs", "Browser:NextTab"),
    D("tab.previous", "Previous tab", "Tabs", "Browser:PrevTab"),
    C("tab.first", "Go to first tab", "Tabs", () => {
      const tabs = Ops.visibleTabs(win);
      if (tabs.length) gBrowser.selectedTab = tabs.find(t => !t.pinned && !t.hasAttribute("zen-essential")) ?? tabs[0];
    }),
    C("tab.lastInList", "Go to last tab", "Tabs", () => {
      const tabs = Ops.visibleTabs(win);
      if (tabs.length) gBrowser.selectedTab = tabs.at(-1);
    }),
    C("tab.moveUp", "Move tab up", "Tabs", () => gBrowser.moveTabBackward()),
    C("tab.moveDown", "Move tab down", "Tabs", () => gBrowser.moveTabForward()),
    C("tab.moveTop", "Move tab to the top", "Tabs", () => Ops.moveTabToEnd(win, "top")),
    C("tab.moveBottom", "Move tab to the bottom", "Tabs", () => Ops.moveTabToEnd(win, "bottom")),
    C("tab.toWorkspace", "Move tab to workspace…", "Tabs", () => {
      const t = listTab();
      ui.pick({
        crumb: `Move "${(t.label || "tab").slice(0, 24)}"`,
        placeholder: "Pick a workspace…",
        empty: "No other workspace.",
        items: () => workspaceRows({ skipActive: true, run: ws => moveToWorkspace([t], ws) }),
      });
    }, { flow: true, when: () => Ops.workspaceList(win).length > 1 && !listTab().hasAttribute("zen-essential") }),
    C("tab.toWindow", "Move tab to a new window", "Tabs", () => gBrowser.replaceTabWithWindow(listTab())),
    C("tab.sort", "Sort tabs…", "Tabs", () => {
      ui.pick({
        crumb: "Sort tabs",
        placeholder: "Sort unpinned tabs in this workspace…",
        items: () => Object.entries(Ops.SORTS).map(([key, sort]) => ({
          key: `sort:${key}`,
          title: sort.label,
          glyph: "↕",
          flow: true,
          // Shows the new order first.
          run: () => {
            const tabs = Ops.looseTabs(win);
            if (tabs.length < 2) return toast("Nothing to sort");
            ui.confirm({
              crumb: sort.label,
              label: () => `Sort ${plural(tabs.length, "tab")} in this order`,
              detail: `Pinned tabs and folders stay put.${undoHint()}`,
              tabs: [...tabs].sort(sort.compare),
              trim: false,
              note: key === "site" ? Ops.siteOf : key === "recent" || key === "oldest" ? ago : undefined,
              run: () => {
                const n = undoable(Ops.looseTabs(win), n => (n ? "Sort tabs" : ""), () => Ops.sortTabs(win, key));
                toast(n ? `Sorted ${plural(n, "tab")}.${undoHint()}` : "Nothing to sort");
              },
            });
          },
        })),
      });
    }, { flow: true }),
    C("tab.groupBySite", "Put tabs from the same site into folders…", "Tabs", () => {
      const groups = Ops.siteFolders(win);
      if (!groups.length) return toast("No site has two unpinned tabs");
      ui.confirm({
        crumb: "Folders by site",
        label: () => `Make ${plural(groups.length, "folder")}: ${groups.map(([site]) => site).join(", ")}`.slice(0, 120),
        detail: `One folder per site with two or more unpinned tabs.${undoHint()}`,
        tabs: groups.flatMap(([, tabs]) => tabs),
        trim: false,
        note: Ops.siteOf,
        run: groupBySite,
      });
    }, { flow: true, when: foldersOn }),
    // Go to: jump list, opener relations, marks
    C("jump.back", "Previous visited tab", "Go to", async () => {
      if (!(await Move.jump(win, -1))) toast("Start of the jump list");
    }),
    C("jump.forward", "Next visited tab", "Go to", async () => {
      if (!(await Move.jump(win, 1))) toast("End of the jump list");
    }),
    C("jump.list", "Jump list…", "Go to", () => {
      const { list } = Move.jumps(win);
      if (!list.length) return toast("The jump list is empty");
      ui.pick({
        crumb: "Jump list",
        placeholder: "Tabs you visited, newest first…",
        items: () => {
          const { list: tabs, index } = Move.jumps(win);
          return tabs.map((t, i) => ({ tab: t, key: `jump:${i}`, acc: i === index ? "you are here" : "", label: "Go to tab", run: () => Move.jumpTo(win, t) })).reverse();
        },
      });
    }, { flow: true }),
    C("tab.parent", "Go to the tab that opened this one", "Go to", () => {
      const parent = Move.parentTab(win, listTab());
      if (parent) Sources.switchToTab(win, parent);
      else toast("No tab opened this one, or it was closed");
    }),
    C("tab.children", "Tabs opened from this one…", "Go to",
      relatedTabs("Opened from this tab", "No open tab was opened from this one", () => Move.childTabs(win, listTab())), { flow: true }),
    C("tab.siblings", "Tabs opened from the same tab…", "Go to",
      relatedTabs("Opened from the same tab", "No other open tab came from the same tab", () => Move.siblingTabs(win, listTab())), { flow: true }),
    C("mark.set", "Mark this tab with a letter…", "Go to", key => {
      const t = listTab();
      if (key) return setMark(key, t);
      ui.ask({
        crumb: `Mark ${shortTitle(t)}`,
        placeholder: "One letter or digit…",
        hint: "Type a letter or digit, then press Enter",
        label: text => (Move.isMarkKey(text) ? `Mark as '${text}${Move.marks()[text] ? ` (replaces ${Move.marks()[text].title || "a tab"})` : ""}` : "A mark is one letter or digit"),
        submit: text => setMark(text, t),
      });
    }, { flow: true }),
    C("mark.jump", "Marked tabs…", "Go to", async key => {
      if (key) {
        if (!(await Move.goToMark(win, key))) toast(`No tab is marked '${key}`);
        return;
      }
      if (!Object.keys(Move.marks()).length) return toast("No marks yet. Mark a tab first.");
      ui.pick({ crumb: "Marks", placeholder: "Search marked tabs…", empty: "No marks left.", items: markRows });
    }, { flow: true }),

    // Harpoon: up to 4 tabs per workspace, one key each
    C("harpoon.add", "Add tab to Harpoon", "Harpoon", () => {
      const t = listTab();
      const result = Move.harpoonAdd(win, t);
      if (result.added) toast(`Harpoon ${result.added}: ${shortTitle(t)}`);
      else if (result.already) toast(`Already in Harpoon as ${result.already}`);
      else harpoonMenu("Harpoon is full: remove a tab or put this one in its place");
    }, { flow: true }),
    C("harpoon.menu", "Harpoon…", "Harpoon", () => harpoonMenu(), { flow: true }),
    C("harpoon.remove", "Remove tab from Harpoon", "Harpoon", () => {
      const n = Move.harpoonIndex(win, listTab());
      if (!n) return toast("This tab isn't in Harpoon");
      Move.harpoonRemove(win, n);
      toast(`Removed from Harpoon ${n}`);
    }),
    C("harpoon.clear", "Clear Harpoon for this workspace", "Harpoon", () => {
      const n = Move.harpoon(win).length;
      if (!n) return toast("Harpoon is already empty");
      ui.confirm({ crumb: "Clear Harpoon", label: () => `Remove ${plural(n, "tab")} from Harpoon`, detail: "The tabs stay open", run: () => Move.harpoonClear(win) });
    }, { flow: true }),

    C("tab.otherCopies", "Other tabs with this page…", "Go to",
      relatedTabs("Same page", "This page isn't open in another tab", () => Tidy.otherCopies(win, listTab())), { flow: true }),

    // Tidy: cleanup lists and stashed tabs
    C("tidy.menu", "Tidy tabs…", "Tidy", () => ui.pick({
      crumb: "Tidy",
      placeholder: "What to tidy…",
      filter: false,
      items: () => {
        const week = Tidy.oldTabs(win, 7 * 24 * 3600 * 1000).length;
        const row = (id, title, sub, glyph) => ({ key: `tidy:${id}`, title, sub, glyph, chord: helpers.keysFor(id)?.split(" ").filter(Boolean), flow: true, label: "Open", run: () => helpers.run(id) });
        const all = Ops.allTabs(win).length;
        return [
          row("tab.dedup", "Close duplicate tabs", plural(Ops.duplicateTabs(win).length, "duplicate"), "⧉"),
          row("tidy.old", "Close tabs you haven't used", `${plural(week, "tab")} not used for a week`, "◷"),
          row("tidy.sites", "Tabs by site", plural(Tidy.siteGroups(win).length, "site") + " with several tabs", "◎"),
          row("tidy.memory", "Tabs by memory", `${plural(all, "tab")} open, ${Ops.allTabs(win).filter(t => !t.hasAttribute("pending")).length} loaded`, "▦"),
          row("tidy.stashAll", "Stash this workspace's tabs", plural(Ops.looseTabs(win).length, "unpinned tab"), "▤"),
          row("tidy.stashes", "Stashed tabs", plural(Tidy.stashes().length, "list"), "▤"),
          row("session.list", "Sessions", plural(Tidy.sessions().length, "saved session"), "◫"),
          row("session.snapshots", "Snapshots", plural(Tidy.snapshots().length, "snapshot"), "⟲"),
        ].filter(r => r.key !== "tidy:tidy.stashAll" || !Ops.isPrivate(win));
      },
    }), { flow: true }),
    C("tidy.old", "Close tabs you haven't used…", "Tidy", () => ui.pick({
      crumb: "Not used lately",
      placeholder: "Pick an age…",
      filter: false,
      items: () => ageRows("close"),
    }), { flow: true }),
    C("tidy.unload", "Unload tabs you haven't used…", "Tidy", () => ui.pick({
      crumb: "Unload old tabs",
      placeholder: "Pick an age…",
      filter: false,
      items: () => ageRows("unload"),
    }), { flow: true }),
    C("tidy.sites", "Tabs by site…", "Tidy", () => {
      if (!Tidy.siteGroups(win).length) return toast("No site has two tabs that can be closed");
      ui.pick({ crumb: "Tabs by site", placeholder: "Search sites…", empty: "No site has two tabs left.", items: siteRows });
    }, { flow: true }),
    C("tidy.memory", "Tabs by memory…", "Tidy", async () => {
      let list = await Tidy.memoryUse(win);
      if (!list.length) return toast("No loaded tabs to measure");
      const drop = t => {
        list = list.filter(m => m.tab !== t);
      };
      ui.pick({
        crumb: "Tabs by memory",
        placeholder: "Loaded tabs, largest first…",
        empty: "No loaded tabs left.",
        filter: false,
        items: () => list.filter(m => m.tab.isConnected && !m.tab.closing).map(({ tab: t, bytes, shared }) => ({
          tab: t,
          key: `mem:${Move.tabId(t)}`,
          acc: `${Tidy.sizeText(bytes)}${shared > 1 ? ` (process shared by ${shared})` : ""}`,
          actions: [
            { label: "Unload tab", hint: "↵", keep: true, run: async () => {
              drop(t);
              await Ops.unloadTabs(win, [t]);
              ui.refresh();
            } },
            { label: "Close tab", keep: true, danger: true, run: () => {
              drop(t);
              closeTabs([t]);
            } },
            { label: "Switch to tab", run: () => Sources.switchToTab(win, t) },
          ],
        })),
      });
    }, { flow: true }),
    C("tidy.stashTab", "Stash tab", "Tidy", () => {
      const t = listTab();
      if (t.pinned || t.hasAttribute("zen-essential")) return toast("Pinned tabs and essentials aren't stashed");
      stashTabs([t]);
    }),
    C("tidy.stashAll", "Stash this workspace's unpinned tabs…", "Tidy", () => {
      const tabs = Ops.looseTabs(win);
      if (!tabs.length) return toast("No unpinned tabs to stash");
      confirmTabs({ crumb: "Stash tabs", verb: "Stash", tabs, run: t => stashTabs(t) });
    }, { flow: true }),
    C("tidy.stashes", "Stashed tabs…", "Tidy", () => {
      if (!Tidy.stashes().length) return toast(`Nothing stashed yet.${spoken("tidy.stashTab") ? ` ${spoken("tidy.stashTab")} stashes a tab.` : ""}`);
      ui.pick({ crumb: "Stashed tabs", placeholder: "Search stashed lists…", empty: "No stashed lists left.", items: stashRows });
    }, { flow: true }),

    // Sessions: a workspace's tabs saved by name, and snapshots
    C("session.save", "Save workspace as a session…", "Sessions", () => {
      const ws = Ops.workspaceList(win).find(w => w.uuid === activeWs());
      const n = (activeWs() ? Ops.tabsInWorkspace(win, activeWs()) : Ops.allTabs(win)).length;
      ui.ask({
        crumb: "Save session",
        value: ws?.name ?? "Session",
        placeholder: "Session name…",
        hint: "Type a name, then press Enter",
        label: name => `${Tidy.sessions().some(s => s.name === name) ? "Replace" : "Save"} session "${name}" (${plural(n, "tab")})`,
        submit: name => {
          const item = Tidy.saveSession(win, name, activeWs());
          toast(item ? `Saved ${plural(item.tabs.length, "tab")} as "${name}"` : "This workspace has no tabs to save");
        },
      });
    }, { flow: true, when: workspacesOn }),
    C("session.list", "Sessions…", "Sessions", () => {
      if (!Tidy.sessions().length) return toast(`No sessions yet.${spoken("session.save") ? ` ${spoken("session.save")} saves this workspace.` : ""}`);
      ui.pick({ crumb: "Sessions", placeholder: "Search sessions…", empty: "No sessions left.", items: sessionRows });
    }, { flow: true }),
    C("session.snapshots", "Snapshots…", "Sessions", () => {
      if (!Tidy.snapshots().length) return toast("No snapshots yet");
      ui.pick({ crumb: "Snapshots", placeholder: "Every workspace, saved on a timer, newest first…", empty: "No snapshots left.", filter: false, items: snapshotRows });
    }, { flow: true }),
    C("session.snapshotNow", "Take a snapshot of every workspace", "Sessions", () => {
      const keep = helpers.config().snapshots || 10;
      toast(Tidy.takeSnapshot(win, keep) ? "Snapshot saved" : "Nothing changed since the last snapshot");
    }),

    // Workspaces
    D("ws.next", "Next workspace", "Workspaces", "cmd_zenWorkspaceForward"),
    D("ws.previous", "Previous workspace", "Workspaces", "cmd_zenWorkspaceBackward"),
    D("ws.new", "New workspace", "Workspaces", "cmd_zenOpenWorkspaceCreation"),
    C("ws.newNamed", "New workspace with a name…", "Workspaces", () => {
      ui.ask({
        crumb: "New workspace",
        placeholder: "Workspace name…",
        hint: "Type a name, then press Enter",
        label: name => `Create workspace "${name}"`,
        submit: name => Ops.createWorkspace(win, name),
      });
    }, { flow: true, when: workspacesOn }),
    C("ws.switch", "Switch workspace…", "Workspaces", () => {
      ui.pick({
        crumb: "Switch workspace",
        placeholder: "Pick a workspace…",
        items: () => workspaceRows({ run: ws => win.gZenWorkspaces.changeWorkspaceWithID(ws.uuid) }),
      });
    }, { flow: true, when: workspacesOn }),
    C("ws.rename", "Rename workspace…", "Workspaces", () => {
      const zw = win.gZenWorkspaces;
      const ask = ws => ui.ask({
        crumb: `Rename "${ws.name}"`,
        value: ws.name,
        placeholder: "New name…",
        label: name => `Rename to "${name}"`,
        submit: name => Ops.renameWorkspace(win, ws.uuid, name),
      });
      const current = Ops.workspaceList(win).find(ws => ws.uuid === zw.activeWorkspace);
      if (current) ask(current);
    }, { flow: true, when: workspacesOn }),
    D("ws.icon", "Change workspace icon", "Workspaces", "cmd_zenChangeWorkspaceIcon", { when: workspacesOn }),
    C("ws.delete", "Delete workspace…", "Workspaces", () => {
      const zw = win.gZenWorkspaces;
      ui.pick({
        crumb: "Delete workspace",
        placeholder: "Pick a workspace to delete…",
        // The current one goes last, so Enter doesn't pick it by accident.
        items: () => {
          const rows = workspaceRows({ flow: true, run: ws => {
            const tabs = Ops.tabsInWorkspace(win, ws.uuid);
            ui.confirm({
              crumb: `Delete "${ws.name}"`,
              label: () => `Delete "${ws.name}" and close its ${plural(tabs.length, "tab")}`,
              detail: "Zen closes the workspace's tabs too",
              run: async () => {
                const ok = await Ops.deleteWorkspace(win, ws.uuid);
                toast(ok ? `Deleted ${ws.name}` : `Couldn't delete ${ws.name}`);
              },
            });
          } });
          return [...rows.filter(r => !r.acc), ...rows.filter(r => r.acc)];
        },
      });
    }, { flow: true, when: () => Ops.workspaceList(win).length > 1 }),
    C("ws.moveEarlier", "Move workspace earlier in the list", "Workspaces", () => Ops.shiftWorkspace(win, -1), { when: () => Ops.workspaceList(win).length > 1 }),
    C("ws.moveLater", "Move workspace later in the list", "Workspaces", () => Ops.shiftWorkspace(win, 1), { when: () => Ops.workspaceList(win).length > 1 }),
    D("ws.unload", "Unload this workspace's tabs", "Workspaces", "cmd_zenUnloadWorkspace", { when: workspacesOn }),
    D("ws.unloadOthers", "Unload all other workspaces", "Workspaces", "cmd_zenUnloadAllOtherWorkspace", { when: () => Ops.workspaceList(win).length > 1 }),
    D("ws.manage", "Manage workspaces", "Workspaces", "cmd_zenManageWorkspaces", { when: workspacesOn }),

    // Folders
    C("folder.new", "New folder with this tab", "Folders", () => {
      const t = listTab();
      undoable([t], r => (r.folders[0] ? "New folder" : ""), () => ({ folders: [Ops.newFolder(win, [t])].filter(Boolean) }));
    },
      { when: () => foldersOn() && !listTab().hasAttribute("zen-essential") }),
    C("folder.add", "Add tab to folder…", "Folders", folderStep("Add to folder", f => {
      const t = listTab();
      undoable([t], () => `Add to ${f.label}`, () => Ops.addToFolder(win, [t], f));
      toast(`Added to ${f.label}.${undoHint()}`);
    }, { skip: () => listTab().group }), { flow: true, when: () => hasFolders() && !listTab().hasAttribute("zen-essential") }),
    C("folder.remove", "Take tab out of its folder", "Folders", () => {
      const t = listTab();
      undoable([t], () => "Take tab out of folder", () => {
        if (gBrowser.ungroupTab) gBrowser.ungroupTab(t);
        else t.group.removeTab(t);
      });
    }, { when: () => !!listTab().group?.isZenFolder }),
    C("folder.rename", "Rename folder…", "Folders", folderStep("Rename folder", f => ui.ask({
      crumb: `Rename "${f.label}"`,
      value: f.label,
      placeholder: "New name…",
      label: name => `Rename to "${name}"`,
      submit: name => (f.name = name),
    }), { flow: true }), { flow: true, when: hasFolders }),
    C("folder.icon", "Change folder icon…", "Folders", folderStep("Folder icon", f => win.setTimeout(() => win.gZenFolders.changeFolderUserIcon(f), 50)),
      { flow: true, when: hasFolders }),
    C("folder.subfolder", "New subfolder in…", "Folders", folderStep("New subfolder", f => win.setTimeout(() => f.createSubfolder(), 50)),
      { flow: true, when: hasFolders }),
    C("folder.unload", "Unload a folder's tabs…", "Folders", folderStep("Unload folder", f => f.unloadAllTabs(new win.CustomEvent("MantraUnloadFolder"))),
      { flow: true, when: hasFolders }),
    C("folder.unpack", "Unpack folder, keep its tabs…", "Folders", folderStep("Unpack folder", f => f.unpackTabs()),
      { flow: true, when: hasFolders }),
    C("folder.delete", "Delete folder…", "Folders", folderStep("Delete folder", f => ui.pick({
      crumb: `Delete "${f.label}"`,
      placeholder: "What happens to its tabs?",
      filter: false,
      items: () => [
        { key: "keep", title: "Delete folder, keep its tabs", glyph: "▭", run: () => f.unpackTabs() },
        { key: "close", title: `Delete folder and close its ${plural(Ops.folderTabs(f).length, "tab")}`, glyph: "!", danger: true, run: () => f.delete() },
      ],
    }), { flow: true }), { flow: true, when: hasFolders }),
    C("folder.toWorkspace", "Move folder to workspace…", "Folders", folderStep("Move folder", f => ui.pick({
      crumb: `Move "${f.label}"`,
      placeholder: "Pick a workspace…",
      empty: "No other workspace.",
      items: () => workspaceRows({ skipActive: true, run: ws => {
        win.gZenFolders.changeFolderToSpace(f, ws.uuid);
        toast(`Moved to ${ws.name}`);
      } }),
    }), { flow: true }), { flow: true, when: () => hasFolders() && Ops.workspaceList(win).length > 1 }),
    C("folder.convert", "Turn folder into a workspace…", "Folders", folderStep("Folder to workspace", f => Ops.folderToWorkspace(win, f)),
      { flow: true, when: hasFolders }),
    C("folder.collapseAll", "Collapse all folders", "Folders", () => win.gZenFolders.collapseAllFolders(), { when: hasFolders }),
    C("folder.expandAll", "Expand all folders", "Folders", () => win.gZenFolders.expandAllFolders(), { when: hasFolders }),

    // Split view
    // Split: the tabs you ⌘-clicked in the sidebar, or this tab and one you pick.
    C("split.vertical", "Split side by side…", "Split view", () => splitWith("vsep"), { flow: true, when: canSplit }),
    C("split.horizontal", "Split top and bottom…", "Split view", () => splitWith("hsep"), { flow: true, when: canSplit }),
    C("split.grid", "Split in a grid", "Split view", () => {
      const tabs = win.gBrowser.selectedTabs;
      if (tabs.length < 3) return toast("⌘-click 3 or 4 tabs in the sidebar first");
      const error = Ops.splitTabs(win, tabs, "grid");
      if (error) toast(error);
    }),
    D("split.empty", "New empty split", "Split view", "cmd_zenNewEmptySplit"),
    D("split.off", "Unsplit", "Split view", "cmd_zenSplitViewUnsplit", { when: () => !!Ops.activeSplit(win) }),
    C("split.rotate", "Rotate tabs in the split", "Split view", () => Ops.rotateSplitTabs(win), { when: () => (Ops.activeSplit(win)?.tabs?.length ?? 0) > 1 }),
    C("split.flip", "Flip split between rows and columns", "Split view", () => Ops.flipSplitLayout(win), { when: () => !!Ops.activeSplit(win)?.layoutTree }),
    C("split.even", "Make split panes the same size", "Split view", () => Ops.evenSplitSizes(win), { when: () => !!Ops.activeSplit(win)?.layoutTree }),
    C("split.arrange", "Arrange split panes…", "Split view", () => helpers.arrange({
      onDone: undo => {
        Undo.record(win, "Arrange split panes", undo);
        toast(`Panes arranged.${undoHint()}`);
      },
    }), { when: () => (Ops.activeSplit(win)?.tabs?.length ?? 0) > 1 }),
    // repeat: the chord stays in the w group, so ⌘. w > > > keeps going.
    ...[
      ["split.wider", "Make this pane wider", "width", RESIZE_STEP],
      ["split.narrower", "Make this pane narrower", "width", -RESIZE_STEP],
      ["split.taller", "Make this pane taller", "height", RESIZE_STEP],
      ["split.shorter", "Make this pane shorter", "height", -RESIZE_STEP],
    ].map(([id, label, axis, step]) => C(id, label, "Split view", () => {
      if (!Ops.resizeSplit(win, axis, step)) toast(axis === "width" ? "No pane to the side of this one" : "No pane above or below this one");
    }, { repeat: true, when: () => Ops.inSplit(win) })),
    C("split.leave", "Take this tab out of the split", "Split view", () => Ops.leaveSplit(win), { when: () => Ops.inSplit(win) }),

    // Glance
    D("glance.close", "Close Glance", "Glance", "cmd_zenGlanceClose", { when: () => Ops.glanceOpen(win) }),
    D("glance.expand", "Open Glance as a full tab", "Glance", "cmd_zenGlanceExpand", { when: () => Ops.glanceOpen(win) }),
    D("glance.split", "Open Glance in split view", "Glance", "cmd_zenGlanceSplit", { when: () => Ops.glanceOpen(win) }),

    // Page
    D("page.back", "Back", "Page", "Browser:Back"),
    D("page.forward", "Forward", "Page", "Browser:Forward"),
    D("page.reader", "Reader view on or off", "Page", "View:ReaderView"),
    D("page.pip", "Picture-in-picture", "Page", "View:PictureInPicture"),
    C("page.zoomIn", "Zoom in", "Page", () => win.FullZoom.enlarge()),
    C("page.zoomOut", "Zoom out", "Page", () => win.FullZoom.reduce()),
    C("page.zoomReset", "Reset zoom", "Page", () => win.FullZoom.reset()),
    D("page.source", "View page source", "Page", "View:PageSource"),
    D("page.info", "Page info", "Page", "View:PageInfo"),
    D("page.save", "Save page as…", "Page", "Browser:SavePage"),
    D("page.print", "Print", "Page", "cmd_print"),
    D("page.screenshot", "Take a screenshot", "Page", "Browser:Screenshot"),

    // Window
    D("window.new", "New window", "Window", "cmd_newNavigator"),
    D("window.private", "New private window", "Window", "Tools:PrivateBrowsing"),
    D("window.reopen", "Reopen closed window", "Window", "History:UndoCloseWindow"),
    D("window.downloads", "Downloads", "Window", "Tools:Downloads"),
    D("window.addons", "Extensions and themes", "Window", "Tools:Addons"),
    C("window.tasks", "Tasks (memory and CPU per tab)", "Window", () => openTasks(), { flow: true }),
    D("window.processes", "Firefox task manager (about:processes)", "Window", "View:AboutProcesses"),
    D("window.clearData", "Clear recent history…", "Window", "Tools:Sanitize"),

    // View
    C("ui.sidebar", "Show or hide sidebar", "View", () => helpers.toggleSidebar(), { zen: "cmd_toggleCompactModeIgnoreHover" }),
    C("sidebar.browse", "Browse tabs in the sidebar", "View", () => helpers.browseSidebar()),
    D("ui.sidebarExpand", "Expand or collapse sidebar", "View", "cmd_zenToggleSidebar"),
    D("ui.sidebarSide", "Move sidebar to the other side", "View", "cmd_zenToggleTabsOnRight"),
    D("ui.compact", "Compact mode on or off", "View", "cmd_zenCompactModeToggle"),
    C("ui.fullscreen", "Full screen on or off", "View", () => (win.fullScreen = !win.fullScreen)),
    D("ui.themePicker", "Zen theme picker", "View", "cmd_zenOpenZenThemePicker"),
    C("ui.developerMode", "Toggle Developer Mode", "View", () => {
      const site = developerModeForSite();
      if (!site) return;
      const { toolbar, uri } = site;
      const enabled = !toolbar.isDeveloperModeAllowed(uri);
      toolbar.setDeveloperModeAllowed(uri, enabled);
      toast(enabled ? "Developer Mode on for this site" : "Developer Mode off for this site");
    }, { when: developerModeForSite, keywords: "dev mode devmode developermod developer toolbar localhost" }),
    C("mantra.cheatsheet", "Keyboard shortcuts", "View", () => helpers.cheatSheet(), { keywords: "cheat sheet help keys bindings" }),
    C("mantra.settings", "Settings", "View", () => helpers.settings(), { keywords: "preferences options customise customize configure" }),
    C("mantra.vim", "Vim layer on or off", "View", () => helpers.toggleVim()),
    C("mantra.tabNumbers", "Tab numbers on or off", "View", () => helpers.toggleTabNumbers(), { keywords: "browse relative sidebar" }),
    C("mantra.reuseTabs", "Reuse open tabs on or off", "View", () => helpers.toggleReuseTabs(), { keywords: "duplicates existing switch localhost" }),
    C("mantra.theme", "Switch menu theme (clean, terminal)", "View", () => helpers.toggleTheme()),
    C("mantra.openConfig", "Open Mantra config file", "View", () => helpers.openConfig()),
    C("mantra.reloadConfig", "Reload Mantra config", "View", () => helpers.reloadConfig()),
    C("mantra.copyDiagnostics", "Copy diagnostics", "View", () => helpers.copyDiagnostics(), { keywords: "report a problem bug debug version error log" }),
    C("mantra.dismissNotice", "Dismiss notice", "View", () => helpers.dismissNotice(), { when: () => !!currentNotice() }),

    D("copy.url", "Copy URL", "Copy", "cmd_zenCopyCurrentURL"),
    D("copy.markdown", "Copy as Markdown link", "Copy", "cmd_zenCopyCurrentURLMarkdown"),
    C("copy.title", "Copy page title", "Copy", () => copy(win, gBrowser.selectedBrowser.contentTitle || tab().label)),
    C("copy.host", "Copy site name", "Copy", () => {
      const host = (() => {
        try {
          return gBrowser.currentURI.host;
        } catch {
          return "";
        }
      })();
      if (host) copy(win, host);
      else toast("This page has no site name");
    }),

    C("copy.transcript", "Copy YouTube transcript", "Copy", () => {
      const id = currentVideo();
      if (id) return copyTranscript(id, tab());
      askVideo("Copy the transcript", "Copy", false, id => copyTranscript(id));
    }, { flow: true, keywords: "captions subtitles transcribe video" }),

    // Page keys. These run inside the page (pagekeys.sys.mjs).
    P("hint.open", "Click a link or button (hints)", "Page"),
    P("hint.openTab", "Open a link in a new tab (hints)", "Page"),
    P("hint.openBackground", "Open a link in a background tab (hints)", "Page"),
    P("hint.copyLink", "Copy a link address (hints)", "Copy"),
    P("hint.input", "Go to a text field (hints)", "Page"),
    P("page.focusInput", "Go to the first text field", "Page"),
    P("visual.start", "Select text with keys (visual mode)", "Page"),
    P("visual.line", "Select lines with keys (visual line mode)", "Page"),
    P("page.next", "Next page (link with next, ›, »)", "Page"),
    P("page.prev", "Previous page (link with previous, ‹, «)", "Page"),
    P("page.up", "Go up one level in the address", "Page"),
    P("page.root", "Go to the site's home page", "Page"),
    P("page.passThrough", "Let the page have every key until Esc", "Page"),
    P("page.passOne", "Let the page have the next key", "Page", { hidden: true }),
    P("media.slower", "Video slower", "Media"),
    P("media.faster", "Video faster", "Media"),
    P("media.normalSpeed", "Video normal speed", "Media"),
    P("media.preferredSpeed", "Video at 2× speed", "Media"),
    ...["down", "up", "left", "right", "halfDown", "halfUp", "top", "bottom"].map(dir =>
      P(`scroll.${dir}`, `Scroll ${dir.replace("half", "half a page ").toLowerCase()}`, "Page", { hidden: true })),
    D("page.reload", "Reload page", "Page", "Browser:Reload"),
    C("page.find", "Find in page", "Page", () => findCommand(win, "onFindCommand")),
    C("page.findNext", "Find next", "Page", () => findAgain(win, false), { hidden: true }),
    C("page.findPrevious", "Find previous", "Page", () => findAgain(win, true), { hidden: true }),
    C("page.findSelection", "Find the selected text", "Page", () => findSelection(win)),
  ];

  for (let n = 1; n <= Move.HARPOON_SLOTS; n++) {
    list.push(C(`harpoon.${n}`, `Go to Harpoon ${n}`, "Harpoon", async () => {
      if (!(await Move.harpoonGo(win, n))) toast(`Harpoon ${n} is empty`);
    }));
  }
  list.push(C("mantra.keymaps", "Key bindings…", "Find", () => {
    const { chords, vim } = helpers.bindings();
    const row = (keys, id, kind) => {
      const command = helpers.commandById(id);
      return command && {
        key: `keys:${kind}:${keys}`,
        title: command.label,
        sub: command.group,
        acc: keys,
        kind: "cmd",
        glyph: kind === "vim" ? "⌨" : "⌘",
        label: "Run command",
        run: () => helpers.run(id),
      };
    };
    ui.pick({
      crumb: "Key bindings",
      placeholder: "Search keys and commands…",
      items: () => [...vim.map(([keys, id]) => row(keys, id, "vim")), ...chords.map(([keys, id]) => row(keys, id, "chord"))].filter(Boolean),
    });
  }, { flow: true }));
  for (let n = 1; n <= 9; n++) {
    list.push(C(`ws.${n}`, `Go to workspace ${n}`, "Workspaces", () => win.gZenWorkspaces?.shortcutSwitchTo(n - 1),
      { when: () => Ops.workspaceList(win).length >= n }));
  }
  list.push(...automationCommands());
  return list;

  // Section: automation (chains, quickmarks, URL rules from the config)
  function automationCommands() {
    const config = () => helpers.config();
    const keys = id => helpers.keysFor(id);
    const save = async (change, message) => {
      try {
        await change();
        if (message) toast(typeof message === "function" ? message() : message);
        return true;
      } catch (error) {
        toast(error?.toast ? error.message : "Couldn't save mantra.json");
        return false;
      }
    };
    const host = url => {
      try {
        return new URL(url).hostname.replace(/^www\./, "") || url;
      } catch {
        return url;
      }
    };
    const markName = mark => mark.name || host(mark.urls[0]);
    const stepText = s => (s.run ? helpers.commandById(s.run)?.label ?? s.run : s.wait !== undefined ? `wait ${s.wait} ms` : `open ${host(s.open)}`);
    const slug = text => text.trim().toLowerCase().replace(/[^\w-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
    const MODES = {
      tabs: ["As tabs", "Opens the pages next to the tab you're on", "▤"],
      folder: ["As a folder", "Goes to the folder when it is open", "▢"],
      split: ["As a split view", "Up to 4 pages side by side", "◫"],
      workspace: ["As a workspace", "Switches to the workspace when it exists", "▦"],
    };

    // Chains.
    const chains = Object.entries(config().chains ?? {}).map(([name, chain]) => C(`chain.${name}`, chain.label || `Chain: ${name}`, "Automation", async () => {
      const result = await Automation.runChain(win, chain, { runStep: helpers.runStep, commandById: helpers.commandById });
      if (!result.ok) toast(`Chain ${chain.label || name} stopped at ${result.error}`);
    }));
    const record = C("chain.record", "", "Automation", () => {
      if (!Automation.isRecording()) {
        Automation.startRecording();
        const again = keys("chain.record");
        toast(`Recording a chain. Run commands, then ${again || "this command"} again to save it.`);
        return;
      }
      const { steps, skipped } = Automation.stopRecording();
      if (!steps.length) return toast(skipped.length ? "Nothing to save: commands that ask a question can't be in a chain" : "Nothing recorded");
      const left = skipped.length ? ` Left out (they ask a question): ${skipped.join(", ")}.` : "";
      ui.ask({
        crumb: "Save chain",
        placeholder: "Name the chain…",
        hint: `${plural(steps.length, "step")}: ${steps.map(id => stepText({ run: id })).join(" → ")}`,
        verb: "Save",
        label: text => {
          const name = slug(text);
          if (!name) return "Use letters or digits in the name";
          return `Save ${plural(steps.length, "step")} as "${text.trim()}"${config().chains?.[name] ? " (replaces it)" : ""}`;
        },
        submit: text => {
          const name = slug(text);
          if (!name) return toast("Use letters or digits in the name");
          return save(() => Config.setConfigEntry("chains", name, { label: text.trim().slice(0, 80), steps }), `Saved chain "${text.trim()}".${left}`);
        },
      });
    }, { flow: true });
    Object.defineProperty(record, "label", {
      enumerable: true,
      get: () => (Automation.isRecording() ? "Stop recording and save the chain" : "Record a chain"),
    });
    const chainRows = () => Object.entries(config().chains ?? {}).map(([name, chain]) => ({
      key: `chain:${name}`,
      title: chain.label || name,
      sub: chain.steps.map(stepText).join(" → "),
      glyph: "⛓",
      acc: keys(`chain.${name}`),
      actions: [
        { label: "Run chain", hint: "↵", run: () => helpers.run(`chain.${name}`) },
        { label: "Delete chain", danger: true, keep: true, run: () => save(() => Config.setConfigEntry("chains", name, undefined), `Deleted chain "${chain.label || name}"`).then(() => ui.refresh()) },
      ],
    }));

    // Quickmarks.
    const quickmarks = Object.entries(config().quickmarks ?? {}).map(([key, mark]) => C(`quickmark.${key}`, `Open ${markName(mark)}`, "Quickmarks", async () => {
      const text = await Automation.openQuickmark(win, mark);
      if (text) toast(text);
    }));
    const quickmarkRows = () => Object.entries(config().quickmarks ?? {}).map(([key, mark]) => ({
      key: `quickmark:${key}`,
      title: markName(mark),
      sub: mark.urls.join(" · "),
      icon: /^https?:/.test(mark.urls[0]) ? Sources.pageIcon(mark.urls[0]) : "",
      acc: [keys(`quickmark.${key}`), mark.open !== "tabs" ? mark.open : ""].filter(Boolean).join(" · "),
      actions: [
        { label: "Open", hint: "↵", run: () => helpers.run(`quickmark.${key}`) },
        { label: "Open a new copy", hint: "⌘↵", run: async () => {
          const text = await Automation.openQuickmark(win, mark, { again: true });
          if (text) toast(text);
        } },
        { label: "Copy addresses", run: () => {
          Sources.copy(mark.urls.join("\n"));
          toast(mark.urls.length > 1 ? `Copied ${mark.urls.length} addresses` : "Copied");
        } },
        { label: "Delete quickmark", danger: true, keep: true, run: () => save(() => Config.setConfigEntry("quickmarks", key, undefined), `Deleted quickmark ${key}`).then(() => ui.refresh()) },
      ],
    }));
    // The ask step for a quickmark's key. mark: what to save.
    const askKey = (crumb, mark) => ui.ask({
      crumb,
      placeholder: "One key…",
      hint: `Type the key that opens it after ${keys("quickmark.list").replace(/ m$/, "") || "the leader"} m`,
      verb: "Save",
      label: text => {
        const key = text.trim();
        if (!Config.quickmarkKeyOk(key)) return `Can't use "${key}": one key, not ${Config.QUICKMARK_TAKEN.join(" ")}`;
        const old = config().quickmarks?.[key];
        return `m ${key} opens ${markName(mark)}${old ? ` (replaces ${markName(old)})` : ""}`;
      },
      submit: text => {
        const key = text.trim();
        if (!Config.quickmarkKeyOk(key)) return toast(`Can't use "${key}" as a quickmark key`);
        return save(() => Config.setConfigEntry("quickmarks", key, mark), () => `${keys(`quickmark.${key}`) || `m ${key}`} opens ${markName(mark)}`);
      },
    });

    // URL rules.
    const saveRule = rule => {
      const rules = [...(config().rules ?? [])];
      const at = rules.findIndex(r => r.match === rule.match);
      if (at >= 0) rules[at] = { ...rules[at], ...rule };
      else rules.push(rule);
      return Config.setConfigValue("rules", rules);
    };
    const ruleText = r => [r.workspace && `workspace ${r.workspace}`, r.container && `container ${r.container}`].filter(Boolean).join(", ");
    const ruleRows = () => (config().rules ?? []).map((r, i, all) => ({
      key: `rule:${r.match}`,
      title: r.match,
      sub: `New tabs open in ${ruleText(r)}`,
      glyph: "→",
      acc: i === 0 && all.length > 1 ? "checked first" : "",
      actions: [
        { label: "Delete rule", hint: "↵", danger: true, keep: true, run: () => save(() => Config.setConfigValue("rules", all.filter(x => x !== r)), `Deleted the rule for ${r.match}`).then(() => ui.refresh()) },
        ...(i > 0 ? [{ label: "Check this rule first", keep: true, run: () => save(() => Config.setConfigValue("rules", [r, ...all.filter(x => x !== r)])).then(() => ui.refresh()) }] : []),
      ],
    }));
    const siteHere = () => Ops.siteOf(tab());

    return [
      ...chains,
      record,
      C("chain.list", "Chains…", "Automation", () => {
        if (!Object.keys(config().chains ?? {}).length) return toast(`No chains yet. ${keys("chain.record") || "Record a chain"} records one.`);
        ui.pick({ crumb: "Chains", placeholder: "Search chains…", empty: "No chains left.", items: chainRows });
      }, { flow: true }),
      ...quickmarks,
      C("quickmark.list", "Quickmarks…", "Quickmarks", () => {
        if (!Object.keys(config().quickmarks ?? {}).length) return toast(`No quickmarks yet. ${keys("quickmark.add") || "Save this tab as a quickmark"} adds one.`);
        ui.pick({ crumb: "Quickmarks", placeholder: "Search quickmarks…", empty: "No quickmarks left.", items: quickmarkRows });
      }, { flow: true }),
      C("quickmark.add", "Save this tab as a quickmark…", "Quickmarks", () => {
        const t = tab();
        const url = Sources.tabUrl(t);
        if (!/^(https?|file):/.test(url)) return toast("Only web and file pages can be quickmarks");
        askKey("Quickmark", { name: (t.label || "").slice(0, 60), urls: [url], open: "tabs" });
      }, { flow: true }),
      C("quickmark.addProject", "Save this workspace's tabs as a quickmark…", "Quickmarks", () => {
        const urls = Automation.projectUrls(win);
        if (!urls.length) return toast("No tabs here that can be saved");
        const name = Ops.workspaceList(win).find(w => w.uuid === activeWs())?.name || "Project";
        ui.pick({
          crumb: "Quickmark",
          placeholder: `Open these ${plural(urls.length, "tab")} again…`,
          filter: false,
          items: () => Object.entries(MODES)
            .filter(([mode]) => (mode !== "folder" || win.gZenFolders) && (mode !== "workspace" || win.gZenWorkspaces) && (mode !== "split" || urls.length > 1))
            .map(([mode, [title, sub, glyph]]) => ({
              key: `mode:${mode}`,
              title: mode === "folder" || mode === "workspace" ? `${title} named "${name}"` : title,
              sub: mode === "split" && urls.length > 4 ? `The first 4 of ${urls.length} pages side by side` : sub,
              glyph,
              flow: true,
              label: "Choose",
              run: () => askKey(`Quickmark › ${title}`, { name, urls, open: mode }),
            })),
        });
      }, { flow: true }),
      C("rule.workspace", "Open this site's new tabs in a workspace…", "Automation", () => {
        const site = siteHere();
        if (!site) return toast("Rules work on web pages only");
        ui.pick({
          crumb: `Rule for ${site}`,
          placeholder: "Pick a workspace…",
          items: () => Ops.workspaceList(win).map(ws => ({
            key: `rule-ws:${ws.uuid}`,
            title: ws.name,
            glyph: ws.icon || "▦",
            actions: [
              { label: "Save rule and move this tab", hint: "↵", run: async () => {
                if (!(await save(() => saveRule({ match: site, workspace: ws.name }), `New ${site} tabs open in ${ws.name}`))) return;
                const t = tab();
                if (t.getAttribute("zen-workspace-id") !== ws.uuid && !t.pinned && !t.hasAttribute("zen-essential")) {
                  await Ops.moveTabsToWorkspace(win, [t], ws.uuid);
                  await Sources.switchToTab(win, t);
                }
              } },
              { label: "Save rule only", hint: "⌘↵", run: () => save(() => saveRule({ match: site, workspace: ws.name }), `New ${site} tabs open in ${ws.name}`) },
            ],
          })),
        });
      }, { flow: true, when: () => Ops.workspaceList(win).length > 0 }),
      C("rule.container", "Open this site's new tabs in a container…", "Automation", () => {
        const site = siteHere();
        if (!site) return toast("Rules work on web pages only");
        ui.pick({
          crumb: `Rule for ${site}`,
          placeholder: "Pick a container…",
          items: () => Browse.containers(win).map(c => ({
            key: `rule-c:${c.id}`,
            title: c.name,
            glyph: "▣",
            color: c.color,
            actions: [
              { label: "Save rule", hint: "↵", run: () => save(() => saveRule({ match: site, container: c.name }), `New ${site} tabs open in ${c.name}`) },
            ],
          })),
        });
      }, { flow: true, when: () => Browse.containers(win).length > 0 }),
      C("rule.list", "URL rules…", "Automation", () => {
        if (!(config().rules ?? []).length) return toast("No URL rules yet");
        ui.pick({ crumb: "URL rules", placeholder: "Search rules…", empty: "No rules left.", items: ruleRows });
      }, { flow: true }),
    ];
  }
}

// Chords made from the config: "m <key>" for each quickmark.
export function autoKeys(config) {
  return Object.fromEntries(Object.keys(config.quickmarks ?? {}).map(key => [`m ${key}`, `quickmark.${key}`]));
}

// Search engines installed in Firefox, as "s <letter>" chords. The letter is
// the engine's alias without "@", or the first free letter of its name.
// "s s" searches the site you are on. search: { withEngine(engine),
// thisSite() } from window.js, which open the palette's site search.
// Newer Firefox builds dropped Services.search in favour of this module.
function searchService() {
  try {
    return ChromeUtils.importESModule("moz-src:///toolkit/components/search/SearchService.sys.mjs").SearchService;
  } catch {
    return Services.search;
  }
}

export async function engineCommands(win, search) {
  let engines = [];
  try {
    engines = await searchService().getVisibleEngines();
  } catch (error) {
    logError("can't list search engines", error);
    return [];
  }
  const used = new Set(["s"]);
  const out = [{
    chord: "s s",
    command: { id: "search.site", label: "Search this site", group: "Search with", run: () => search.thisSite() },
  }];
  for (const engine of engines) {
    const candidates = [
      ...(engine.aliases || []).map(alias => alias.replace(/^@/, "")[0]),
      ...engine.name.toLowerCase().replace(/[^a-z0-9]/g, ""),
    ].filter(Boolean).map(c => c.toLowerCase());
    const letter = candidates.find(c => !used.has(c));
    if (!letter) continue;
    used.add(letter);
    out.push({
      chord: `s ${letter}`,
      command: {
        id: `search.${engine.name}`,
        label: `Search ${engine.name}`,
        group: "Search with",
        run: () => search.withEngine(engine),
      },
    });
  }
  return out;
}
