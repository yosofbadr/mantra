// Mantra command registry. Every key, the chord menu and the palette
// read from this list. A command is { id, label, group, run }.
// Default chords are in DEFAULT_KEYS. The config file can add or remove them.
// No network code.

// Chord prefix -> group name shown in the chord menu.
export const GROUPS = Object.freeze({
  b: "Tabs",
  f: "Find",
  s: "Search with",
  u: "View and settings",
  w: "Split view",
  y: "Copy",
  Tab: "Workspaces",
});

// Chord (keys after the leader, space separated) -> command id.
export const DEFAULT_KEYS = Object.freeze({
  " ": "find.tabs",
  "`": "tab.last",
  ":": "find.commands",
  ".": "repeat",
  e: "ui.sidebar",

  "b d": "tab.close",
  "b o": "tab.closeOthers",
  "b l": "tab.closeLeft",
  "b r": "tab.closeRight",
  "b u": "tab.reopen",
  "b n": "tab.new",
  "b c": "tab.duplicate",
  "b p": "tab.pin",
  "b m": "tab.mute",

  "f f": "find.all",
  "f u": "find.url",
  "f c": "find.commands",
  "f t": "find.tabs",
  "f b": "find.bookmarks",
  "f h": "find.history",

  "Tab ]": "ws.next",
  "Tab [": "ws.previous",
  "Tab n": "ws.new",
  "Tab 1": "ws.1", "Tab 2": "ws.2", "Tab 3": "ws.3", "Tab 4": "ws.4", "Tab 5": "ws.5",
  "Tab 6": "ws.6", "Tab 7": "ws.7", "Tab 8": "ws.8", "Tab 9": "ws.9",

  "w v": "split.vertical",
  "w s": "split.horizontal",
  "w g": "split.grid",
  "w n": "split.empty",
  "w d": "split.off",

  "u s": "ui.sidebarSide",
  "u c": "ui.compact",
  "u t": "ui.themePicker",
  "u v": "mantra.vim",
  "u T": "mantra.theme",
  "u o": "mantra.openConfig",
  "u r": "mantra.reloadConfig",

  "y y": "copy.url",
  "y m": "copy.markdown",
  "y t": "copy.title",
});

function doCommand(win, id) {
  const command = win.document.getElementById(id);
  if (!command) return false;
  command.doCommand();
  return true;
}

function copy(win, text) {
  Cc["@mozilla.org/widget/clipboardhelper;1"].getService(Ci.nsIClipboardHelper).copyString(text);
}

// helpers comes from mantra.uc.js: toggleSidebar, openZenCommands,
// openPalette, repeat, toggleVim, toggleTheme, openConfig, reloadConfig.
export function buildCommands(win, helpers) {
  const { gBrowser } = win;
  const tab = () => gBrowser.selectedTab;
  // extra: { zen: "<command id>" } when it runs a Zen command, so the
  // palette doesn't list Zen's own entry for it twice. { hidden: true }
  // keeps it out of the palette (commands that open the palette).
  const C = (id, label, group, run, extra = {}) => ({ id, label, group, run, ...extra });
  const D = (id, label, group, zen) => C(id, label, group, () => doCommand(win, zen), { zen });

  const list = [
    C("find.all", "Open palette", "Find", () => helpers.openPalette(null), { hidden: true }),
    C("find.tabs", "Find open tabs", "Find", () => helpers.openPalette("@"), { hidden: true }),
    C("find.commands", "Find commands", "Find", () => helpers.openPalette(">"), { hidden: true }),
    C("find.bookmarks", "Find bookmarks", "Find", () => helpers.openPalette("*"), { hidden: true }),
    C("find.history", "Find in history", "Find", () => helpers.openPalette("#"), { hidden: true }),
    C("find.url", "Open URL or search", "Find", () => {
      if (!doCommand(win, "Browser:OpenLocation")) win.gURLBar.select();
    }),
    C("zen.commands", "Zen commands", "Find", () => helpers.openZenCommands()),
    C("repeat", "Repeat last command", "Other", () => helpers.repeat()),

    C("tab.close", "Close tab", "Tabs", () => gBrowser.removeTab(tab(), { animate: true })),
    C("tab.closeOthers", "Close other tabs", "Tabs", () => gBrowser.removeAllTabsBut(tab())),
    C("tab.closeLeft", "Close tabs above", "Tabs", () => gBrowser.removeTabsToTheStartFrom(tab())),
    C("tab.closeRight", "Close tabs below", "Tabs", () => gBrowser.removeTabsToTheEndFrom(tab())),
    C("tab.reopen", "Reopen closed tab", "Tabs", () => {
      if (!doCommand(win, "History:UndoCloseTab")) win.undoCloseTab();
    }),
    D("tab.new", "New tab", "Tabs", "cmd_newNavigatorTab"),
    C("tab.duplicate", "Duplicate tab", "Tabs", () => {
      gBrowser.selectedTab = gBrowser.duplicateTab(tab());
    }),
    D("tab.pin", "Pin or unpin tab", "Tabs", "cmd_zenTogglePinTab"),
    C("tab.mute", "Mute or unmute tab", "Tabs", () => tab().toggleMuteAudio()),
    C("tab.last", "Last used tab", "Tabs", () => {
      const current = tab();
      const last = [...gBrowser.tabs]
        .filter(t => t !== current && !t.hidden && !t.closing && !t.hasAttribute("zen-empty-tab"))
        .sort((a, b) => b.lastAccessed - a.lastAccessed)[0];
      if (last) gBrowser.selectedTab = last;
    }),

    D("ws.next", "Next workspace", "Workspaces", "cmd_zenWorkspaceForward"),
    D("ws.previous", "Previous workspace", "Workspaces", "cmd_zenWorkspaceBackward"),
    D("ws.new", "New workspace", "Workspaces", "cmd_zenOpenWorkspaceCreation"),

    D("split.vertical", "Split selected tabs side by side", "Split view", "cmd_zenSplitViewVertical"),
    D("split.horizontal", "Split selected tabs top and bottom", "Split view", "cmd_zenSplitViewHorizontal"),
    D("split.grid", "Split selected tabs in a grid", "Split view", "cmd_zenSplitViewGrid"),
    D("split.empty", "New empty split", "Split view", "cmd_zenNewEmptySplit"),
    D("split.off", "Unsplit", "Split view", "cmd_zenSplitViewUnsplit"),

    C("ui.sidebar", "Show or hide sidebar", "View", () => helpers.toggleSidebar(), { zen: "cmd_toggleCompactModeIgnoreHover" }),
    D("ui.sidebarSide", "Move sidebar to the other side", "View", "cmd_zenToggleTabsOnRight"),
    D("ui.compact", "Compact mode on or off", "View", "cmd_zenCompactModeToggle"),
    D("ui.themePicker", "Zen theme picker", "View", "cmd_zenOpenZenThemePicker"),
    C("mantra.vim", "Vim layer on or off", "View", () => helpers.toggleVim()),
    C("mantra.theme", "Switch menu theme (clean, terminal)", "View", () => helpers.toggleTheme()),
    C("mantra.openConfig", "Open Mantra config file", "View", () => helpers.openConfig()),
    C("mantra.reloadConfig", "Reload Mantra config", "View", () => helpers.reloadConfig()),

    D("copy.url", "Copy URL", "Copy", "cmd_zenCopyCurrentURL"),
    D("copy.markdown", "Copy as Markdown link", "Copy", "cmd_zenCopyCurrentURLMarkdown"),
    C("copy.title", "Copy page title", "Copy", () => copy(win, gBrowser.selectedBrowser.contentTitle || tab().label)),
  ];

  for (let n = 1; n <= 9; n++) {
    list.push(C(`ws.${n}`, `Go to workspace ${n}`, "Workspaces", () => win.gZenWorkspaces?.shortcutSwitchTo(n - 1)));
  }
  return list;
}

// Search engines installed in Firefox, as "s <letter>" chords. The letter is
// the engine's alias without "@", or the first free letter of its name.
// Newer Firefox builds dropped Services.search in favour of this module.
function searchService() {
  try {
    return ChromeUtils.importESModule("moz-src:///toolkit/components/search/SearchService.sys.mjs").SearchService;
  } catch {
    return Services.search;
  }
}

export async function engineCommands(win) {
  let engines = [];
  try {
    engines = await searchService().getVisibleEngines();
  } catch (error) {
    console.error("[mantra] can't list search engines", error);
    return [];
  }
  const used = new Set();
  const out = [];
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
        run: () => win.gURLBar.search("", { searchEngine: engine, searchModeEntry: "shortcut" }),
      },
    });
  }
  return out;
}
