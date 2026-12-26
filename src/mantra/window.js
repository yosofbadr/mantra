// Mantra in one browser window. mantra.uc.js runs this file.
//
// Chords for everyone: the leader (default Cmd+.) then letters. Pause and a
// menu shows the next keys. With the vim layer on, Space is a second leader
// when you're not typing, Ctrl-h/l move between sidebar browse mode
// (sidebar.sys.mjs) and the page, and normal-mode keys (keys.sys.mjs) work
// when nothing in the UI has focus.
//
// Cmd+K (or ␣ ␣, ␣ :, ␣ f f) opens the palette from palette/palette.sys.mjs.
//
// Commands come from commands.sys.mjs, settings from config.sys.mjs. Keys
// pressed in pages come from actors/MantraChild.sys.mjs. This file handles
// keys pressed in the browser UI, runs the chord, and draws the menu.
// No network code.

(() => {
  const BASE = Components.stack.filename.replace(/[^/]*$/, "");
  const Health = ChromeUtils.importESModule(`${BASE}health.sys.mjs`);
  const Config = ChromeUtils.importESModule(`${BASE}config.sys.mjs`);
  const Registry = ChromeUtils.importESModule(`${BASE}commands.sys.mjs`);
  const PaletteModule = ChromeUtils.importESModule(`${BASE}palette/palette.sys.mjs`);
  const Query = ChromeUtils.importESModule(`${BASE}palette/query.sys.mjs`);
  const Sources = ChromeUtils.importESModule(`${BASE}palette/sources.sys.mjs`);
  const Keys = ChromeUtils.importESModule(`${BASE}keys.sys.mjs`);
  const Move = ChromeUtils.importESModule(`${BASE}movement.sys.mjs`);
  const Files = ChromeUtils.importESModule(`${BASE}files.sys.mjs`);
  const Store = ChromeUtils.importESModule(`${BASE}store.sys.mjs`);
  const Tidy = ChromeUtils.importESModule(`${BASE}tidy.sys.mjs`);
  const Ops = ChromeUtils.importESModule(`${BASE}ops.sys.mjs`);
  const Tasks = ChromeUtils.importESModule(`${BASE}tasks.sys.mjs`);
  const Page = ChromeUtils.importESModule(`${BASE}page.sys.mjs`);
  const Automation = ChromeUtils.importESModule(`${BASE}automation.sys.mjs`);
  const Sidebar = ChromeUtils.importESModule(`${BASE}sidebar.sys.mjs`);
  const ArrangeModule = ChromeUtils.importESModule(`${BASE}arrange.sys.mjs`);
  const CheatSheetModule = ChromeUtils.importESModule(`${BASE}cheatsheet.sys.mjs`);
  const SettingsModule = ChromeUtils.importESModule(`${BASE}settings.sys.mjs`);
  const HTML = "http://www.w3.org/1999/xhtml";
  const MODIFIER_KEYS = new Set(["Shift", "Control", "Alt", "Meta", "CapsLock", "Fn", "OS", "AltGraph"]);
  const TEXT_ELEMENTS = new Set(["input", "textarea", "search-textbox", "moz-input-box", "moz-input-search"]);
  const KEY_NAMES = { " ": "␣", Tab: "⇥", Enter: "↵", Escape: "esc", Backspace: "⌫" };

  // Section: helpers used by commands

  function doCommand(id) {
    const command = document.getElementById(id);
    if (!command) return false;
    command.doCommand();
    return true;
  }

  function toggleSidebar() {
    // Same as Cmd+S: show or hide the sidebar in compact mode.
    if (!doCommand("cmd_toggleCompactModeIgnoreHover")) window.gZenCompactModeManager?.toggle(true);
  }

  function openZenCommands() {
    // Same as opening the URL bar and pressing Tab while it is empty.
    if (!doCommand("Browser:OpenLocation")) gURLBar.select();
    let frames = 0;
    const waitForUrlbar = () => {
      if (!gURLBar.hasAttribute("breakout-extend")) {
        if (++frames < 30) requestAnimationFrame(waitForUrlbar);
        return;
      }
      gURLBar.value = "";
      window.gZenUIManager?.enableCommandsMode(new KeyboardEvent("keydown", { key: "Tab" }));
    };
    requestAnimationFrame(waitForUrlbar);
  }

  // Sidebar browse mode: j/k through the tab list (sidebar.sys.mjs).
  let browse = null;

  function getBrowse() {
    browse ??= new Sidebar.BrowseMode(window, {
      theme: () => Config.getConfig().theme,
      toast: text => toast(text),
      say: text => say(text),
      run: id => helpers.run(id),
      keysFor: id => helpers.keysFor(id),
      numbers: () => Config.getConfig().tabNumbers,
      preview: () => Config.getConfig().browsePreview,
      togglePreview: () => Config.setConfigValue("browsePreview", !Config.getConfig().browsePreview).catch(error => {
        Health.logError("can't save a setting", error);
        toast(error?.toast ? error.message : "Can't save the setting");
      }),
      openActions: tabs => {
        endChord();
        clearSpace();
        getPalette().actionsFor(tabs);
      },
    });
    return browse;
  }

  // Split arrange card: move and size panes on a grid (arrange.sys.mjs).
  let arrange = null;

  function openArrange({ onDone } = {}) {
    endChord();
    clearSpace();
    palette?.close({ restore: false });
    arrange ??= new ArrangeModule.Arrange(window, { theme: () => Config.getConfig().theme, say: text => say(text), onDone: undo => arrange.onDone?.(undo) });
    arrange.onDone = onDone;
    if (!arrange.open()) toast("Split two or more tabs first");
  }

  function focusSidebar() {
    endChord();
    clearSpace();
    palette?.close({ restore: false });
    getBrowse().enter();
  }

  function focusContent() {
    if (browse?.active) browse.leave({ focusPage: true });
    else gBrowser.selectedBrowser.focus();
  }

  let lastCommand = null;

  // Steps inside the palette for commands that ask something.
  // See Palette#stepView for the spec of each.
  function step(type, spec) {
    endChord();
    clearSpace();
    getPalette().step({ ...spec, type });
  }

  const helpers = {
    toggleSidebar,
    browseSidebar: () => focusSidebar(),
    arrange: options => openArrange(options),
    pageAction: (id, count) => pageAction(id, count),
    openZenCommands,
    openPalette,
    cheatSheet: () => toggleCheatSheet(),
    toast: text => toast(text),
    say: text => say(text),
    // "⌘. b u" style text for a command's chord, or "" if it has none.
    keysFor(id) {
      return paletteHost.chordFor(id)?.join(" ") ?? "";
    },
    ui: {
      pick: spec => step("pick", spec),
      ask: spec => step("ask", spec),
      confirm: spec => step("confirm", spec),
      refresh: () => palette?.refresh(),
    },
    repeat() {
      if (lastCommand) runCommand(lastCommand.command, lastCommand.arg);
      else toast("Nothing to repeat yet");
    },
    config: () => Config.getConfig(),
    commandById: id => commands.get(id) ?? null,
    run(id) {
      const command = commands.get(id);
      if (command) return runCommand(command);
    },
    // One step of a chain: runs the command without making it the command
    // that "repeat" runs or adding it to a chain being recorded.
    runStep(id) {
      const command = commands.get(id);
      if (!command) return undefined;
      if (!available(command)) {
        toast(`${command.label}: not available here`);
        return undefined;
      }
      return command.run();
    },
    // Every binding, for the key list: chords as "⌘. b d" text and
    // normal-mode keys, each with its command id.
    bindings() {
      const lead = Config.getConfig().vim ? "␣" : leaderLabel("leader");
      const chords = Object.entries(currentKeys())
        .map(([chord, id]) => [`${lead} ${chord === " " ? "␣" : chord.split(" ").map(k => KEY_NAMES[k === "Space" ? " " : k] ?? k).join(" ")}`, id]);
      const vim = Object.entries(vimMap()).map(([keys, id]) => [Config.getConfig().vim ? keys : `${keys} (vim layer off)`, id]);
      return { chords, vim };
    },
    async toggleVim() {
      const on = !Config.getConfig().vim;
      await Config.setConfigValue("vim", on);
      toast(on ? "Vim layer on. Space is a leader." : "Vim layer off");
    },
    async toggleTabNumbers() {
      const on = !Config.getConfig().tabNumbers;
      await Config.setConfigValue("tabNumbers", on);
      toast(on ? "Tab numbers on" : "Tab numbers off");
    },
    async toggleReuseTabs() {
      const current = Config.getConfig().duplicates;
      const on = current !== "reuse";
      if (on) previousDuplicates = current;
      const next = on ? "reuse" : previousDuplicates;
      await Config.setConfigValue("duplicates", next);
      toast(on ? "Reuse open tabs on" : "Reuse open tabs off");
    },
    settings: () => openSettings(),
    async toggleTheme() {
      const next = Config.getConfig().theme === "clean" ? "terminal" : "clean";
      await Config.setConfigValue("theme", next);
      toast(`Menu theme: ${next}`);
    },
    async openConfig() {
      const path = Config.configPath();
      if (!(await IOUtils.exists(path))) {
        const { keys, ...rest } = Config.DEFAULTS;
        await Files.writeFile(path, JSON.stringify({ ...rest, keys: { ...keys } }, null, 2) + "\n");
      }
      const file = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
      file.initWithPath(path);
      try {
        file.launch(); // Opens in the default app for .json files.
      } catch {
        openTrustedLinkIn(PathUtils.toFileURI(path), "tab");
      }
    },
    async reloadConfig() {
      await Config.loadConfig();
      toast(Health.problem("config")?.text ?? "Config reloaded");
    },
    async copyDiagnostics() {
      await Health.copyReport(window);
      toast("Copied diagnostics. They have no addresses or tab titles.");
    },
    dismissNotice() {
      const problem = Health.current();
      if (problem) Health.dismiss(problem.id);
    },
  };

  // Section: command registry and chord tree

  let commands = new Map();
  let engineChords = [];
  let enginesLoaded = false;
  let tree = { label: "Leader", children: new Map() };
  let chordsById = new Map(); // command id -> shortest chord, as keys

  // Every chord -> command id: defaults, search engines, then the config.
  function currentKeys() {
    const keys = { ...Registry.DEFAULT_KEYS, ...Registry.autoKeys(Config.getConfig()) };
    for (const { chord, command } of engineChords) keys[chord] = command.id;
    for (const [chord, id] of Object.entries(Config.getConfig().keys)) {
      if (id === null) delete keys[chord];
      else keys[chord] = id;
    }
    return keys;
  }

  // What a new chord would clash with. parts: keys after the leader.
  // Returns { error } when it can't be used, { replaces: label } when it
  // takes over a command's chord, or {}.
  function chordClash(parts) {
    let node = tree;
    for (let i = 0; i < parts.length; i++) {
      const next = node.children?.get(parts[i]);
      if (!next) return {};
      const last = i === parts.length - 1;
      if (next.command && !last) return { error: `${parts.slice(0, i + 1).join(" ")} already runs ${next.command.label}` };
      if (last) return next.children ? { error: `${parts.join(" ")} opens a group of chords` } : { replaces: next.command.label, id: next.command.id };
      node = next;
    }
    return {};
  }

  function buildTree() {
    commands = new Map(Registry.buildCommands(window, helpers).map(c => [c.id, c]));
    for (const { command } of engineChords) commands.set(command.id, command);

    const keys = currentKeys();

    const root = { label: "Leader", children: new Map() };
    const byId = new Map();
    const mistakes = []; // chords in mantra.json that can't work
    for (const [chord, id] of Object.entries(keys)) {
      const command = commands.get(id);
      if (!command) {
        mistakes.push(`"${chord}" in keys runs "${id}", which isn't a command`);
        continue;
      }
      // Split on single spaces, but a chord of just " " is the Space key.
      const parts = chord === " " ? [" "] : chord.split(" ").map(k => (k === "Space" ? " " : k));
      if (!byId.has(id) || byId.get(id).length > parts.length) byId.set(id, parts);
      let node = root;
      parts.forEach((key, index) => {
        const last = index === parts.length - 1;
        const existing = node.children.get(key);
        if (last) {
          if (existing?.children) mistakes.push(`"${chord}" in keys can't run a command, because longer chords start with it`);
          else node.children.set(key, { command });
          return;
        }
        if (!existing?.children) {
          if (existing) mistakes.push(`"${parts.slice(0, index + 1).join(" ")}" can't run ${existing.command.label}, because "${chord}" starts with it`);
          const label = index === 0 && Registry.GROUPS[key] ? Registry.GROUPS[key] : key;
          node.children.set(key, { label, children: new Map() });
        }
        node = node.children.get(key);
      });
    }
    tree = root;
    chordsById = byId;
    // Before the search engines load, their commands look like mistakes.
    if (!enginesLoaded) return;
    for (const [alias, id] of Object.entries(Config.getConfig().aliases)) {
      if (!commands.has(id)) mistakes.push(`"${alias}" in aliases runs "${id}", which isn't a command`);
    }
    Config.setCommandMistakes(mistakes);
  }

  async function loadEngines() {
    engineChords = await Registry.engineCommands(window, { withEngine: searchWith, thisSite: searchThisSite });
    enginesLoaded = true;
    buildTree();
  }

  // Site search: selected text on the page is searched at once, otherwise
  // the palette opens with the engine as a chip.
  async function searchWith(engine, site = null, origin = null) {
    const answer = await Page.request(gBrowser.selectedTab, { op: "selection" }).catch(() => null);
    endChord();
    clearSpace();
    getPalette().searchWith(engine, { site, origin, text: answer?.text ?? "" });
  }

  // The site's own engine if Firefox has one, else the default engine
  // with "site:host" in front.
  async function searchThisSite() {
    let host = "";
    try {
      if (/^https?$/.test(gBrowser.currentURI.scheme)) host = gBrowser.currentURI.host;
    } catch {}
    if (!host) {
      toast("No site to search here");
      return;
    }
    const own = await Query.engineForHost(host);
    const engine = own ?? (await Sources.defaultEngine());
    if (!engine) return;
    // The page's own scheme and port, so an empty search can go back home.
    await searchWith(engine, own ? null : host.replace(/^www\./, ""), own ? null : gBrowser.currentURI.prePath);
  }

  const isPrivate = Ops.isPrivate(window);

  // command.when: () => bool says whether it applies right now.
  function available(command) {
    if (isPrivate && Registry.SAVES_TABS.has(command.id)) return false;
    if (!command.when) return true;
    try {
      return !!command.when();
    } catch {
      return false;
    }
  }

  // arg: the letter a normal-mode key such as "m a" adds, or undefined.
  function runCommand(command, arg) {
    if (!available(command)) {
      toast(isPrivate && Registry.SAVES_TABS.has(command.id)
        ? "Mantra saves nothing from a private window" : `${command.label}: not available here`);
      return;
    }
    if (command.id !== "repeat") lastCommand = { command, arg };
    Automation.noteRun(command);
    // Returns the command's promise, so the palette can wait for a step
    // command that loads its list first.
    try {
      const result = command.run(arg ?? undefined);
      return result?.catch ? result.catch(error => commandFailed(command, error)) : result;
    } catch (error) {
      commandFailed(command, error);
    }
  }

  function commandFailed(command, error) {
    // The rest of these ids is a name you chose.
    const name = command.id.replace(/^(chain|quickmark|search)\..*/, "$1");
    Health.logError(`command failed: ${name}`, error);
    toast(error?.toast ? error.message : `Couldn't run ${command.label.replace(/…$/, "")}`);
  }

  // Section: palette

  let palette = null;

  function getPalette() {
    palette ??= PaletteModule.createPalette(window, paletteHost);
    return palette;
  }

  function openPalette(scope = null, options) {
    endChord();
    clearSpace();
    try {
      getPalette().open(scope, null, options);
    } catch (error) {
      const box = document.getElementById("mantra-pal");
      if (box) box.hidden = true;
      Health.partFailed("the palette", error);
      return false;
    }
    return true;
  }

  // Cheat sheet: every key on one card (cheatsheet.sys.mjs).
  let cheat = null;

  function toggleCheatSheet() {
    endChord();
    clearSpace();
    palette?.close({ restore: false });
    if (arrange?.active) arrange.close();
    settings?.close();
    cheat ??= new CheatSheetModule.CheatSheet(window, { theme: () => Config.getConfig().theme, say: text => say(text), sections: cheatSections });
    cheat.toggle();
  }

  // Settings card: the config's simple values (settings.sys.mjs).
  let settings = null;

  function openSettings() {
    endChord();
    clearSpace();
    palette?.close({ restore: false });
    if (arrange?.active) arrange.close();
    cheat?.close();
    settings ??= new SettingsModule.Settings(window, {
      theme: () => Config.getConfig().theme,
      pretty: text => prettyShortcut(text),
      toast: text => toast(text),
      say: text => say(text),
      openConfig: () => helpers.openConfig(),
      copyDiagnostics: () => helpers.copyDiagnostics().catch(error => commandFailed(commands.get("mantra.copyDiagnostics"), error)),
    });
    settings.open();
  }

  const PALETTE_KEYS = [
    [["↵"], "Run or open"],
    [["⌘↵"], "Second action"],
    [["⌃↵"], "Run and keep the palette open"],
    [["⇧↵"], "Search the web for the text"],
    [["⌘K"], "Actions for the row (or →)"],
    [["⇥"], "Mark a row"],
    [["⌘Y"], "Show or hide the preview"],
    [["⌘A"], "Select all text in the search box"],
    [["⌘⇧A"], "Mark every tab in the results"],
    [["⌘⇧C"], "Copy the results as Markdown"],
    [["⌘⇧⌫"], "Delete the history entry"],
    [["⌘Z"], "Undo a tab change"],
    [["esc"], "Back one step"],
  ].map(([keys, label]) => ({ keys, label }));

  // "<C-o>" -> ["⌃o"], "gg" -> ["g", "g"].
  function vimKeyCaps(sequence) {
    const out = [];
    for (let i = 0; i < sequence.length; ) {
      const found = /^<([CAMS])-([^>]+)>/.exec(sequence.slice(i));
      if (found) {
        out.push({ C: "⌃", A: "⌥", M: "⌘", S: "⇧" }[found[1]] + found[2]);
        i += found[0].length;
      } else {
        out.push(sequence[i]);
        i++;
      }
    }
    return out;
  }

  // The cheat sheet's sections, from the key maps in effect right now.
  function cheatSections() {
    const cfg = Config.getConfig();
    const lead = leaderLabel("leader");
    const nice = key => KEY_NAMES[key] ?? key;
    const basics = [];
    if (cfg.palette) basics.push({ keys: [prettyShortcut(cfg.palette)], label: "Open the palette" });
    basics.push({ keys: [lead], label: "Start a chord. Pause to see the menu" });
    if (cfg.vim) {
      basics.push({ keys: ["␣"], label: cfg.space === "leader" ? "Start a chord when not typing" : "Hold, then a key: start a chord" });
      const right = Services.prefs.getBoolPref("zen.tabs.vertical.right-side", false);
      basics.push({ keys: ["⌃h"], label: right ? "Focus the page" : "Focus the sidebar" });
      basics.push({ keys: ["⌃l"], label: right ? "Focus the sidebar" : "Focus the page" });
    }
    basics.push({ keys: ["esc"], label: "Close a menu, card or the palette" });
    const out = [
      { part: "Basics", title: "Everywhere", rows: basics },
      { part: "Basics", title: "In the palette", rows: PALETTE_KEYS },
    ];

    const part = cfg.vim ? `Chords · after ${lead} or ␣` : `Chords · after ${lead}`;
    const walk = (node, path, rows) => {
      for (const key of [...node.children.keys()].sort(sortKeys)) {
        const child = node.children.get(key);
        if (child.children) walk(child, [...path, nice(key)], rows);
        else rows.push({ keys: [...path, nice(key)], label: child.command.label });
      }
    };
    const top = [];
    const groups = [];
    for (const key of [...tree.children.keys()].sort(sortKeys)) {
      const child = tree.children.get(key);
      if (!child.children) {
        top.push({ keys: [nice(key)], label: child.command.label });
        continue;
      }
      const rows = [];
      walk(child, [], rows);
      groups.push({ part, title: child.label, prefix: [nice(key)], rows });
    }
    out.push({ part, title: "Leader", rows: top }, ...groups);

    if (cfg.vim) {
      const byGroup = new Map();
      for (const [sequence, id] of Object.entries(vimMap())) {
        const command = commands.get(id);
        if (!command) continue;
        const group = command.group || "Other";
        if (!byGroup.has(group)) byGroup.set(group, []);
        const label = Keys.ARG_COMMANDS.has(id) ? `${command.label}, then a letter` : command.label;
        byGroup.get(group).push({ keys: vimKeyCaps(sequence), label });
      }
      const order = [...byGroup.keys()].sort((a, b) => (a === "Other") - (b === "Other"));
      for (const title of order) out.push({ part: "Normal mode · when not typing", title, rows: byGroup.get(title) });
    }
    return out;
  }

  // A new tab (⌘T, the new tab button) opens the palette where Zen would
  // open its floating search: no page given, not a clipboard paste, a plain
  // new tab, and Zen's "replace new tab" setting on. Enter in the palette
  // opens pages in a new tab, so nothing else changes. ⌘T again closes it.
  // Split view's "add tab" asks Zen directly and keeps Zen's search.
  let zenNewTab = null;
  function hookNewTab() {
    const ui = window.gZenUIManager;
    if (!ui || zenNewTab) return;
    if (typeof ui.handleNewTab !== "function") throw new Error("gZenUIManager.handleNewTab is gone");
    zenNewTab = ui.handleNewTab;
    ui.handleNewTab = function (werePassedURL, searchClipboard, where, overridePreference, ...rest) {
      const zenWouldSearch = !overridePreference && !werePassedURL && !searchClipboard && where === "tab"
        && window.gZenVerticalTabsManager?._canReplaceNewTab !== false
        && !document.documentElement.hasAttribute("zen-welcome-stage");
      if (zenWouldSearch && Config.getConfig().newTab === "mantra") {
        if (palette?.destination === "tab") {
          palette.close();
          return true;
        }
        // Zen's own search when the palette can't open.
        if (openPalette(null, { where: "tab" })) return true;
      }
      return zenNewTab.call(this, werePassedURL, searchClipboard, where, overridePreference, ...rest);
    };
  }
  function unhookNewTab() {
    const ui = window.gZenUIManager;
    if (!zenNewTab || !ui) return;
    if (Object.hasOwn(ui, "handleNewTab")) delete ui.handleNewTab;
    if (ui.handleNewTab !== zenNewTab) ui.handleNewTab = zenNewTab;
    zenNewTab = null;
  }

  function onOpenLocation(event) {
    if (event.target.id !== "Browser:OpenLocation" || Config.getConfig().newTab !== "mantra") return;
    if (palette?.destination === "current") {
      consume(event);
      palette.selectQuery();
      return;
    }
    // Zen's own search when the palette can't open.
    if (openPalette(null, { where: "current" })) consume(event);
  }

  // Zen's own commands (the ones its URL bar lists after Tab), when
  // available in this Zen version.
  function zenActions() {
    try {
      const { globalActions } = ChromeUtils.importESModule("resource:///modules/ZenUBGlobalActions.sys.mjs");
      return globalActions.filter(action => {
        try {
          return !!action.label && action.isAvailable(window);
        } catch {
          return false;
        }
      });
    } catch {
      return [];
    }
  }

  const paletteHost = {
    theme: () => Config.getConfig().theme,
    commands: () => [...commands.values()],
    chordFor(id) {
      const parts = chordsById.get(id);
      if (!parts) return null;
      const lead = Config.getConfig().vim ? "␣" : leaderLabel("leader");
      return [lead, ...parts.map(k => KEY_NAMES[k] ?? k)];
    },
    runCommand: command => runCommand(command),
    available,
    zenActions,
    runZenAction(action) {
      if (typeof action.command === "function") action.command(window);
      else doCommand(action.command);
    },
    toast: text => toast(text),
    say: text => say(text),
    config: () => Config.getConfig(),
    setConfigEntry: (name, key, value) => Config.setConfigEntry(name, key, value),
    setConfigValue: (name, value) => Config.setConfigValue(name, value),
    chordClash,
    // Every chord for a command, as written in the config ("b x").
    chordsOf: id => Object.entries(currentKeys()).filter(([, v]) => v === id).map(([chord]) => chord),
    leaderLabel: () => (Config.getConfig().vim ? "␣" : leaderLabel("leader")),
    isPaletteShortcut: event => matchesShortcut(event, Config.getConfig().palette),
  };

  // Section: chord

  let chord = null; // { source, path, onEnd, timer, shown, repeating }
  // True while the Space key is physically down. Real key presses reach this
  // window before the page, so this is right even when the page has focus.
  let spaceDown = false;

  // source: "leader", "space", or "space-hold" (Space held down, so the
  // menu shows right away).
  function startChord(source, onEnd = null) {
    endChord();
    clearSpace();
    hideVimMenu();
    // A chord's commands act on the tab you're on, not the sidebar's highlight.
    if (browse?.active) browse.leave({ focusPage: false });
    chord = { source, path: [], onEnd, timer: 0, shown: false, repeating: false };
    if (source === "space-hold") {
      chord.shown = true;
      renderMenu();
    } else {
      armMenu();
    }
  }

  function endChord() {
    if (!chord) return;
    const { onEnd, timer } = chord;
    clearTimeout(timer);
    chord = null;
    hideMenu();
    try {
      onEnd?.();
    } catch {
      // The page that started the chord is gone.
    }
  }

  function currentNode() {
    let node = tree;
    for (const key of chord.path) node = node.children.get(key);
    return node;
  }

  // Returns true while the chord is still waiting for more keys.
  // us: what a US keyboard has on this key, tried when key isn't mapped.
  function chordKey({ key, us = null, ctrl = false, alt = false, meta = false }) {
    if (!chord) return false;
    if (MODIFIER_KEYS.has(key)) return true;
    if (key === "Escape") {
      endChord();
      return false;
    }
    if (key === "Backspace") {
      if (!chord.path.length) {
        endChord();
        return false;
      }
      chord.path.pop();
      armMenu();
      return true;
    }
    if (ctrl || meta || alt) {
      endChord();
      return false;
    }
    const { children } = currentNode();
    if (us && !children.has(key) && children.has(us)) key = us;
    const next = children.get(key);
    if (!next) {
      if (chord.shown) toast(`${chordText([...chord.path, key])} isn't mapped`);
      endChord();
      return false;
    }
    if (next.children) {
      chord.path.push(key);
      armMenu();
      return true;
    }
    // A command you press several times in a row (split resize): run it and
    // stay in its group, so ⌘. w > > > keeps going. A pause ends the chord.
    if (next.command.repeat) {
      clearTimeout(chord.timer);
      chord.shown = false;
      hideMenu();
      runCommand(next.command);
      if (chord) chord.timer = setTimeout(endChord, REPEAT_MS);
      return !!chord;
    }
    // While Space is held, run the command and go back to the top of the
    // chord, so you can keep pressing keys (␣ held, e e e) until you let go.
    if (spaceDown && chord.source !== "leader") {
      clearTimeout(chord.timer);
      chord.path = [];
      chord.shown = false;
      chord.repeating = true;
      hideMenu();
      runCommand(next.command);
      // The command put you in a text field (new tab, find): stop here so
      // the next keys go there.
      if (isTypingInChrome()) endChord();
      return !!chord;
    }
    endChord();
    runCommand(next.command);
    return false;
  }

  // A command switched tabs while Space is held. Keys now go to the new tab,
  // so release the old page and let the new one forward keys to us.
  function moveChordToSelectedTab() {
    const oldEnd = chord.onEnd;
    chord.onEnd = null;
    try {
      oldEnd?.();
    } catch {
      // The old page is gone.
    }
    try {
      const actor = gBrowser.selectedBrowser.browsingContext?.currentWindowGlobal?.getActor("Mantra");
      if (actor) chord.onEnd = actor.continueChord();
    } catch {
      // The new tab has no page loaded yet. Keys stay in the browser UI.
    }
  }

  function onTabSelect() {
    Move.noteSelected(window, gBrowser.selectedTab);
    if (chord?.repeating && spaceDown) moveChordToSelectedTab();
    else endChord();
  }

  function onTabOpen(event) {
    Move.noteOpened(event.target);
    freshTabs.add(event.target);
    scheduleSectionFix();
  }

  // A normal tab inside the pinned tabs pulls every later new tab in with
  // it (see Ops.fixTabSections). Checked after Zen has placed a new tab,
  // and once after the session is back.
  let sectionTimer = 0;
  function scheduleSectionFix() {
    if (sectionTimer) return;
    sectionTimer = setTimeout(() => {
      sectionTimer = 0;
      if (window.closed) return;
      const moved = Ops.fixTabSections(window);
      if (moved) console.info(`[mantra] moved ${moved} tab(s) out of the pinned tabs`);
    }, 50);
  }

  // Section: tab memory on hover
  // Hovering a tab shows its memory, the same number the Tasks list shows:
  // a line in Firefox's tab preview card when that is on, else a line in
  // the tab tooltip. Hovering a tab starts the reading, so it is usually
  // ready when the card or tooltip appears half a second later.
  const tabTip = document.getElementById("tabbrowser-tab-tooltip");
  let tipLine = null;
  let memRead = null; // { tab, at, text, done }: text is null until read

  function memoryText(info) {
    if (!info) return "";
    if (info.unloaded) return "Unloaded";
    const n = info.shared;
    return `Memory: ${Tasks.size(info.mem)}${n ? `, shared with ${n} other ${n === 1 ? "tab" : "tabs"}` : ""}`;
  }

  function readMemory(tab) {
    if (memRead?.tab === tab && Date.now() - memRead.at < 2000) return memRead;
    const read = { tab, at: Date.now(), text: null };
    read.done = Tasks.tabMemory(tab)
      .then(info => (read.text = memoryText(info)))
      .catch(() => (read.text = ""));
    memRead = read;
    return read;
  }

  // The tab under a node, also from inside a button's shadow tree.
  const tabOf = node => node?.closest?.("tab") ?? node?.getRootNode?.()?.host?.closest?.("tab") ?? null;
  const wantsMemory = tab => Config.getConfig().tabMemory && tab && !tab.hasAttribute("zen-empty-tab");

  // Fills a line with the tab's memory now, or when the reading arrives
  // if the line still shows that tab. still() says whether it does.
  function showMemory(line, tab, still) {
    if (!wantsMemory(tab)) {
      line.hidden = true;
      return;
    }
    const read = readMemory(tab);
    const fill = () => {
      line.textContent = read.text ?? "Memory: …";
      line.hidden = read.text === "";
    };
    fill();
    if (read.text === null) read.done.then(() => still() && fill());
  }

  function onTabHover(event) {
    const tab = tabOf(event.target);
    if (wantsMemory(tab)) readMemory(tab);
  }

  function onTabTipShowing(event) {
    if (event.target !== tabTip) return;
    if (!tipLine) {
      tipLine = document.createXULElement("description");
      tipLine.className = "tooltip-label mantra-tab-memory";
      tabTip.append(tipLine);
    }
    const tab = tabOf(tabTip.triggerNode);
    // Over the sound icon the tooltip says mute or unmute instead.
    if (tab?._overPlayingIcon || tab?._overAudioButton) tipLine.hidden = true;
    else showMemory(tipLine, tab, () => tabOf(tabTip.triggerNode) === tab);
  }

  // Firefox fills the preview card on open, when the mouse moves to another
  // tab, and when the tab changes; each time it sends TabPreviewUpdated.
  // The card is anchored to the tab it shows.
  function onTabPreviewUpdated(event) {
    const panel = event.target;
    if (panel.id !== "tab-preview-panel") return;
    const text = panel.querySelector(".tab-preview-text-container");
    if (!text) return;
    let line = text.querySelector(".mantra-tab-memory");
    if (!line) {
      line = document.createElementNS("http://www.w3.org/1999/xhtml", "div");
      line.className = "mantra-tab-memory";
      text.querySelector(".tab-preview-uri")?.after(line) ?? text.append(line);
    }
    const tab = tabOf(panel.anchorNode);
    showMemory(line, tab, () => tabOf(panel.anchorNode) === tab);
  }

  // The media list keeps tabs that played sound, after they pause.
  function onTabAttrModified(event) {
    if (event.detail?.changed?.includes("soundplaying")) Page.noteSound(event.target);
  }

  // Section: new tabs (URL rules, duplicate handling)
  // When a new tab's first web page matches a URL rule, the rule sends it
  // to its workspace or container (or reuses an existing copy there when
  // duplicates is "reuse"). Otherwise, when the page is already open in
  // another tab in the same container, "notify" shows a toast and "reuse"
  // closes the new tab and switches to the open one. Restored, duplicated
  // and Mantra-placed tabs don't count.

  let previousDuplicates = Config.DEFAULTS.duplicates;
  const freshTabs = new WeakSet();
  const reusingTabs = new WeakSet();

  function rememberDuplicates() {
    const mode = Config.getConfig().duplicates;
    if (mode !== "reuse") previousDuplicates = mode;
  }

  function onTabRestoring(event) {
    freshTabs.delete(event.target);
  }

  function whereText(other) {
    const wsId = other.getAttribute("zen-workspace-id");
    const ws = Ops.workspaceList(window).find(w => w.uuid === wsId);
    return other.hasAttribute("zen-essential") ? "your Essentials"
      : ws && wsId !== window.gZenWorkspaces?.activeWorkspace ? `workspace ${ws.name}` : "this workspace";
  }

  async function reuseOpenTab(tab, other) {
    if (!tab.isConnected || tab.closing || !other.isConnected || other.closing) return;
    if (tab.pinned || tab.hasAttribute("zen-essential") || tab.hasAttribute("zen-glance-tab") || Ops.splitTabSet(window).has(tab)) return;
    const selected = gBrowser.selectedTab === tab;
    const where = whereText(other);
    reusingTabs.add(tab);
    try {
      if (selected) {
        const switched = await Sources.switchToTab(window, other);
        if (!switched) return;
      }
      if (tab.isConnected && !tab.closing) gBrowser.removeTab(tab, { animate: false, skipSessionStore: true });
      if (selected) toast(where === "this workspace" ? "Switched to open tab" : `Switched to open tab in ${where}`);
      else toast(other === gBrowser.selectedTab ? "Already open in this tab" : `Already open in ${where}`);
    } finally {
      reusingTabs.delete(tab);
    }
  }

  const duplicateListener = {
    onLocationChange(browser, webProgress, _request, location, flags) {
      if (!webProgress?.isTopLevel) return;
      const tab = gBrowser.getTabForBrowser(browser);
      if (!tab || !freshTabs.has(tab)) return;
      // A restored tab gets its address before SSTabRestoring fires.
      if (flags & Ci.nsIWebProgressListener.LOCATION_CHANGE_SESSION_STORE) {
        freshTabs.delete(tab);
        return;
      }
      if (!/^https?$/.test(location?.scheme ?? "")) return;
      freshTabs.delete(tab);
      if (Automation.placedByMantra(tab) || Tidy.isAllowedCopy(tab)) return;
      const cfg = Config.getConfig();
      const rule = Automation.findRule(cfg.rules ?? [], location);
      if (rule) {
        if (cfg.duplicates === "reuse") {
          const target = Automation.ruleTarget(window, tab, rule);
          if (target) {
            const copies = Tidy.otherCopies(window, tab, {
              sameContainer: true,
              url: location.spec,
              userContextId: target.userContextId,
              skip: reusingTabs,
            });
            const matching = target.workspaceId
              ? copies.filter(t => t.getAttribute("zen-workspace-id") === target.workspaceId || t.hasAttribute("zen-essential"))
              : copies;
            const other = Tidy.bestCopy(window, matching, { fresh: freshTabs });
            if (other) {
              reuseOpenTab(tab, other).catch(error => Health.logError("reuse open tab failed", error));
              return;
            }
          }
        }
        Automation.applyRule(window, tab, rule, location)
          .then(text => text && toast(text))
          .catch(error => Health.logError("URL rule failed", error, rule.match));
        return;
      }
      const mode = cfg.duplicates;
      if (mode !== "notify" && mode !== "reuse") return;
      const copies = Tidy.otherCopies(window, tab, {
        sameContainer: true,
        url: location.spec,
        skip: reusingTabs,
      });
      const other = Tidy.bestCopy(window, copies, { fresh: freshTabs });
      if (!other) return;
      if (mode === "reuse") {
        reuseOpenTab(tab, other).catch(error => Health.logError("reuse open tab failed", error));
        return;
      }
      const keys = helpers.keysFor("tab.otherCopies");
      toast(`Also open in ${whereText(other)}.${keys ? ` ${keys} goes there.` : ""}`);
    },
  };

  // Snapshots of every workspace, on the config's timer.
  function scheduleSnapshots() {
    const { snapshots, snapshotMinutes } = Config.getConfig();
    Tidy.scheduleSnapshots({ minutes: snapshotMinutes, keep: snapshots });
  }

  function leaderLabel(source) {
    if (source === "space" || source === "space-hold") return "␣";
    return prettyShortcut(Config.getConfig().leader);
  }

  // "Cmd+Shift+K" -> "⌘⇧K".
  function prettyShortcut(text) {
    return text
      .replace(/cmd\+|command\+|meta\+|accel\+/i, "⌘")
      .replace(/ctrl\+|control\+/i, "⌃")
      .replace(/alt\+|option\+|opt\+/i, "⌥")
      .replace(/shift\+/i, "⇧");
  }

  function chordText(path) {
    return [leaderLabel(chord?.source), ...path.map(k => KEY_NAMES[k] ?? k)].join(" ");
  }

  // Section: chord menu

  let menu = null;
  let toastBox = null;
  let toastTimer = 0;

  const CSS = `
    #mantra-menu, #mantra-toast { position: fixed; z-index: 2147483000; color-scheme: light dark; }
    #mantra-menu[hidden], #mantra-toast[hidden] { display: none; }
    #mantra-menu { left: 50%; bottom: 24px; transform: translateX(-50%); width: min(820px, calc(100vw - 48px));
      box-sizing: border-box; user-select: none; -moz-user-select: none; }
    #mantra-menu .mantra-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); }
    #mantra-menu .mantra-entry { display: flex; align-items: center; cursor: pointer; min-width: 0; }
    #mantra-menu .mantra-label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    #mantra-menu .mantra-head { display: flex; align-items: center; }
    #mantra-menu .mantra-hint { margin-inline-start: auto; }

    #mantra-menu.mantra-clean, #mantra-toast.mantra-clean {
      font: 14px/1.35 -apple-system, BlinkMacSystemFont, system-ui, sans-serif;
      background: light-dark(rgba(248, 248, 250, .94), rgba(26, 26, 31, .92));
      backdrop-filter: blur(30px) saturate(1.5);
      color: light-dark(#18181c, #ededf2);
      border: 1px solid light-dark(rgba(0, 0, 0, .12), rgba(255, 255, 255, .12));
      border-radius: 14px; box-shadow: 0 0 0 .5px rgba(0, 0, 0, .5), 0 24px 60px rgba(0, 0, 0, .5);
    }
    #mantra-menu.mantra-clean { padding: 14px 16px 12px; }
    #mantra-menu.mantra-clean .mantra-head { gap: 6px; font-weight: 600; margin-bottom: 10px; padding: 0 6px 10px;
      border-bottom: 1px solid light-dark(rgba(0, 0, 0, .09), rgba(255, 255, 255, .08)); }
    #mantra-menu.mantra-clean .mantra-hint { font-weight: 400; font-size: 12.5px; color: light-dark(#5c5c66, #a3a3ae); }
    #mantra-menu.mantra-clean .mantra-grid { gap: 2px 20px; }
    #mantra-menu.mantra-clean .mantra-entry { gap: 10px; height: 32px; padding: 0 6px; border-radius: 8px; }
    #mantra-menu.mantra-clean .mantra-entry:hover { background: light-dark(rgba(0, 0, 0, .06), rgba(255, 255, 255, .07)); }
    #mantra-menu.mantra-clean kbd { font: 600 12.5px/1 -apple-system, system-ui, sans-serif; display: inline-flex;
      align-items: center; justify-content: center; min-width: 27px; height: 23px; padding: 0 6px;
      box-sizing: border-box; border-radius: 6px; background: light-dark(rgba(0, 0, 0, .05), rgba(255, 255, 255, .08));
      border: 1px solid light-dark(rgba(0, 0, 0, .13), rgba(255, 255, 255, .13)); border-bottom-width: 2px;
      color: light-dark(#33333a, #e4e4ea); flex: none; }
    /* ␣ draws at the baseline; lift it to the middle of the key. */
    #mantra-menu.mantra-clean kbd.mantra-space { padding-bottom: 10px; }
    #mantra-menu.mantra-clean .mantra-group .mantra-label { font-weight: 600;
      color: light-dark(color-mix(in oklab, var(--zen-primary-color, #2f5bd3) 75%, #000), color-mix(in oklab, var(--zen-primary-color, #8aadf4) 40%, #fff)); }
    #mantra-menu.mantra-clean .mantra-arrow { display: none; }

    #mantra-menu.mantra-terminal, #mantra-toast.mantra-terminal {
      font: 12.5px/1.45 "JetBrains Mono", "SF Mono", Menlo, monospace;
      background: light-dark(#f5f5f7, #1a1b26); color: light-dark(#343b58, #a9b1d6);
      border: 1px solid light-dark(#c8cbd9, #4b5068); border-radius: 8px; box-shadow: 0 16px 40px rgba(0, 0, 0, .35);
    }
    #mantra-menu.mantra-terminal { left: auto; right: 24px; transform: none; width: min(640px, calc(100vw - 48px));
      padding: 18px 14px 10px; }
    #mantra-menu.mantra-terminal .mantra-head { position: absolute; top: -10px; left: 12px; right: 12px; gap: 6px; }
    #mantra-menu.mantra-terminal .mantra-keys, #mantra-menu.mantra-terminal .mantra-title { background: light-dark(#f5f5f7, #1a1b26);
      color: light-dark(#343b58, #c0caf5); }
    #mantra-menu.mantra-terminal .mantra-keys { padding-inline-start: 6px; }
    #mantra-menu.mantra-terminal .mantra-title { padding-inline-end: 6px; }
    #mantra-menu.mantra-terminal .mantra-hint { display: none; }
    #mantra-menu.mantra-terminal kbd { font: inherit; background: none; border: 0; padding: 0; }
    #mantra-menu.mantra-terminal .mantra-grid { gap: 2px 18px; }
    #mantra-menu.mantra-terminal .mantra-entry { gap: 8px; }
    #mantra-menu.mantra-terminal .mantra-entry kbd { color: light-dark(#b15c00, #ff9e64); min-width: 1.2em; }
    #mantra-menu.mantra-terminal .mantra-arrow { color: light-dark(#9699a8, #565f89); }
    #mantra-menu.mantra-terminal .mantra-group .mantra-label { color: light-dark(#2f5bd3, #7aa2f7); }
    #mantra-menu.mantra-terminal .mantra-entry:hover .mantra-label { text-decoration: underline; }
    #mantra-menu.mantra-terminal .mantra-foot { margin-top: 8px; color: light-dark(#9699a8, #565f89); }
    #mantra-menu.mantra-clean .mantra-foot { display: none; }

    #mantra-toast { left: 50%; bottom: 24px; transform: translateX(-50%); padding: 10px 16px; width: max-content; max-width: min(560px, calc(100vw - 48px));
      box-sizing: border-box; overflow-wrap: anywhere; }

    /* Sidebar browse mode: highlight, selection, tabs to move, relative numbers. */
    #mantra-browse { position: fixed; bottom: 12px; z-index: 2147482999; padding: 8px 10px; box-sizing: border-box;
      color-scheme: light dark; user-select: none; -moz-user-select: none; }
    #mantra-browse[hidden] { display: none; }
    #mantra-browse.mantra-clean { font: 13px/1.4 -apple-system, BlinkMacSystemFont, system-ui, sans-serif;
      background: light-dark(rgba(248, 248, 250, .96), rgba(26, 26, 31, .95)); color: light-dark(#18181c, #ededf2);
      border: 1px solid light-dark(rgba(0, 0, 0, .12), rgba(255, 255, 255, .12)); border-radius: 10px;
      box-shadow: 0 12px 30px rgba(0, 0, 0, .3); }
    #mantra-browse.mantra-terminal { font: 11.5px/1.45 "JetBrains Mono", "SF Mono", Menlo, monospace;
      background: light-dark(#f5f5f7, #1a1b26); color: light-dark(#343b58, #a9b1d6);
      border: 1px solid light-dark(#c8cbd9, #4b5068); border-radius: 8px; }
    #mantra-browse .mantra-browse-head { font-weight: 600; }
    #mantra-browse .mantra-browse-keys { margin-top: 3px; opacity: .7; display: flex; flex-wrap: wrap; gap: 0 10px; }
    #mantra-browse .mantra-browse-keys > span { white-space: nowrap; }
    /* Browse cards: the preview and the delete card, beside the sidebar. Same glass, rows and key chips as the palette. */
    #mantra-browse-preview, #mantra-browse-confirm { position: fixed; z-index: 2147482998; width: 290px; box-sizing: border-box; overflow: hidden;
      color-scheme: light dark; user-select: none; -moz-user-select: none; pointer-events: none;
      --zb-dim: light-dark(#5c5c66, #a3a3ae); --zb-faint: light-dark(#7a7a85, #8a8a95);
      --zb-line: light-dark(rgba(0, 0, 0, .08), rgba(255, 255, 255, .07)); --zb-cur: light-dark(rgba(0, 0, 0, .07), rgba(255, 255, 255, .12));
      --zb-tile: light-dark(rgba(0, 0, 0, .05), rgba(255, 255, 255, .08)); --zb-red: light-dark(#d03030, #ff7a7a); }
    #mantra-browse-confirm { width: 270px; pointer-events: auto; }
    #mantra-browse-preview[hidden], #mantra-browse-confirm[hidden] { display: none; }
    #mantra-browse-preview.mantra-clean, #mantra-browse-confirm.mantra-clean { font: 12px/1.35 -apple-system, BlinkMacSystemFont, system-ui, sans-serif;
      background: light-dark(rgba(250, 250, 252, .9), rgba(28, 28, 33, .9)); backdrop-filter: blur(30px) saturate(1.4);
      color: light-dark(#18181c, #ededf2); border: 1px solid light-dark(rgba(0, 0, 0, .1), rgba(255, 255, 255, .1)); border-radius: 12px;
      box-shadow: 0 0 0 .5px rgba(0, 0, 0, .3), 0 16px 40px rgba(0, 0, 0, .35); }
    #mantra-browse-preview.mantra-terminal, #mantra-browse-confirm.mantra-terminal { font: 11.5px/1.45 "JetBrains Mono", "SF Mono", Menlo, monospace;
      background: light-dark(#f5f5f7, #1a1b26); color: light-dark(#343b58, #a9b1d6);
      border: 1px solid light-dark(#c8cbd9, #4b5068); border-radius: 8px;
      --zb-line: light-dark(#c8cbd9, #4b5068); --zb-cur: light-dark(rgba(52, 59, 88, .1), rgba(122, 162, 247, .16)); }
    :is(#mantra-browse-preview, #mantra-browse-confirm) .mantra-bp-head { display: flex; align-items: center; gap: 8px; padding: 9px 12px;
      border-bottom: 1px solid var(--zb-line); }
    :is(#mantra-browse-preview, #mantra-browse-confirm) .mantra-bp-title { flex: 1 1 auto; min-width: 0; font-weight: 600; font-size: 12.5px;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    :is(#mantra-browse-preview, #mantra-browse-confirm) .mantra-bp-site { flex: 0 1 auto; max-width: 45%; color: var(--zb-faint); font-size: 11px;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    :is(#mantra-browse-preview, #mantra-browse-confirm) .mantra-bp-icon { width: 14px; height: 14px; flex: none; border-radius: 3px; object-fit: contain; -moz-context-properties: fill, stroke; fill: currentColor; stroke: currentColor; }
    :is(#mantra-browse-preview, #mantra-browse-confirm) .mantra-bp-blank { background: var(--zb-tile); }
    #mantra-browse-preview .mantra-bp-folder { border-radius: 2px 4px 4px 4px; background: var(--zb-dim); opacity: .6; height: 11px; }
    #mantra-browse-preview .mantra-bp-body { padding: 8px; }
    #mantra-browse-preview .mantra-bp-thumb { display: flex; align-items: center; justify-content: center; min-height: 72px;
      border-radius: 6px; overflow: hidden; background: var(--zb-tile); }
    #mantra-browse-preview .mantra-bp-thumb canvas { display: block; width: 100%; height: auto; }
    #mantra-browse-preview .mantra-bp-none { color: var(--zb-faint); padding: 22px 0; }
    #mantra-browse-preview .mantra-bp-meta { display: flex; justify-content: space-between; gap: 8px; padding: 6px 2px 0; color: var(--zb-faint); font-size: 10.5px; }
    #mantra-browse-preview .mantra-bp-meta:not(:has(span:not(:empty))) { display: none; }
    #mantra-browse-preview .mantra-bp-list { display: flex; flex-direction: column; }
    #mantra-browse-preview .mantra-bp-item { display: flex; align-items: center; gap: 8px; padding: 4px 4px; border-radius: 6px; }
    #mantra-browse-preview .mantra-bp-item span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    #mantra-browse-preview .mantra-bp-more { padding: 4px; color: var(--zb-faint); }
    #mantra-browse-confirm .mantra-bc-list { padding: 4px; }
    #mantra-browse-confirm .mantra-bc-opt { display: flex; align-items: center; gap: 8px; padding: 7px 8px; border-radius: 7px; cursor: default; }
    #mantra-browse-confirm .mantra-bc-opt.cur { background: var(--zb-cur); }
    #mantra-browse-confirm .mantra-bc-opt.danger { color: var(--zb-red); }
    #mantra-browse-confirm .mantra-bc-opt.danger.cur { background: light-dark(rgba(208, 48, 48, .1), rgba(255, 90, 90, .16)); }
    #mantra-browse-confirm kbd { margin-left: auto; min-width: 20px; height: 18px; padding: 0 5px; box-sizing: border-box;
      display: inline-flex; align-items: center; justify-content: center; font: 500 10.5px/1 -apple-system, system-ui, sans-serif;
      border-radius: 5px; background: var(--zb-tile); color: var(--zb-dim); }
    #mantra-browse-confirm.mantra-terminal kbd { font-family: inherit; }
    #mantra-browse-confirm .mantra-bc-foot { display: flex; gap: 12px; padding: 7px 12px; border-top: 1px solid var(--zb-line);
      color: var(--zb-faint); font-size: 10.5px; }
    /* Firefox's own hover preview would show the tab under the mouse instead. */
    :root[mantra-browse-preview] #tab-preview-panel { display: none !important; }
    #tabbrowser-tab-tooltip > .mantra-tab-memory { margin-top: 2px; opacity: .65; }
    #tab-preview-panel .mantra-tab-memory { color: var(--text-color-deemphasized); white-space: nowrap;
      overflow: hidden; text-overflow: ellipsis; }
    /* The workspace color, moved toward black or white so it shows on any sidebar. */
    :root[mantra-browse] :is(tab, zen-folder) { --mantra-acc: light-dark(color-mix(in oklab, var(--zen-primary-color, AccentColor) 75%, #000), color-mix(in oklab, var(--zen-primary-color, AccentColor) 55%, #fff)); }
    :root[mantra-browse] tab[mantra-hl] > .tab-stack > .tab-background {
      outline: 2px solid var(--mantra-acc) !important; outline-offset: -2px; }
    /* A highlighted folder is outlined and tinted as a whole, with its tabs. */
    :root[mantra-browse] zen-folder[mantra-hl] {
      outline: 2px solid var(--mantra-acc) !important; outline-offset: -2px; border-radius: 8px;
      background-color: color-mix(in srgb, var(--mantra-acc) 14%, transparent) !important; }
    :root[mantra-browse] tab[mantra-sel] > .tab-stack > .tab-background,
    :root[mantra-browse] zen-folder[mantra-sel] > .tab-group-label-container {
      background-color: color-mix(in srgb, var(--mantra-acc) 28%, transparent) !important; }
    :root[mantra-browse] tab[mantra-yank] > .tab-stack > .tab-background {
      outline: 1px dashed var(--mantra-acc) !important; outline-offset: -3px; }
    :root[mantra-browse] .tab-content[mantra-rel],
    :root[mantra-browse] .tab-group-label-container[mantra-rel] { position: relative; }
    :root[mantra-browse] .tab-content[mantra-rel]::after,
    :root[mantra-browse] .tab-group-label-container[mantra-rel]::after {
      content: attr(mantra-rel); position: absolute; inset-inline-end: 6px; top: 50%; transform: translateY(-50%);
      font: 10px/1 ui-monospace, "SF Mono", Menlo, monospace; opacity: .65; pointer-events: none; }
    :root[mantra-browse] tab[mantra-hl] .tab-content[mantra-rel]::after,
    :root[mantra-browse] zen-folder[mantra-hl] > .tab-group-label-container[mantra-rel]::after { opacity: 1; font-weight: 700; }
    :root[mantra-browse] .tab-close-button { visibility: hidden; }
  `;

  function el(tag, className, text) {
    const node = document.createElementNS(HTML, tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function loadStyles() {
    const uri = "data:text/css;charset=utf-8," + encodeURIComponent(CSS);
    window.windowUtils.loadSheetUsingURIString(uri, window.windowUtils.AUTHOR_SHEET);
  }

  function ensureMenu() {
    if (menu) return;
    menu = el("div");
    menu.id = "mantra-menu";
    menu.hidden = true;
    // Clicking an entry runs it without taking focus from the page.
    menu.addEventListener("mousedown", event => {
      event.preventDefault();
      const entry = event.target.closest?.(".mantra-entry");
      if (entry && chord) chordKey({ key: entry.dataset.key });
    });
    document.documentElement.appendChild(menu);
  }

  function armMenu() {
    clearTimeout(chord.timer);
    if (chord.shown) {
      renderMenu();
      return;
    }
    chord.timer = setTimeout(() => {
      if (!chord) return;
      chord.shown = true;
      renderMenu();
    }, Config.getConfig().menuDelay);
  }

  function sortKeys(a, b) {
    const rank = key => (key === " " ? 0 : key.length > 1 ? 3 : /[a-z0-9]/i.test(key) ? 1 : 2);
    return rank(a) - rank(b) || a.toLowerCase().localeCompare(b.toLowerCase()) || (a < b ? 1 : -1);
  }

  function renderMenu() {
    ensureMenu();
    const theme = Config.getConfig().theme;
    const terminal = theme === "terminal";
    const node = currentNode();
    menu.className = `mantra-${theme}`;
    menu.replaceChildren();

    const head = el("div", "mantra-head");
    const keys = el("span", "mantra-keys");
    const parts = [leaderLabel(chord.source), ...chord.path.map(k => KEY_NAMES[k] ?? k)];
    if (terminal) keys.textContent = parts.join(" ");
    else for (const part of parts) keys.appendChild(keyCap(part));
    head.append(keys, el("span", "mantra-title", node.label), el("span", "mantra-hint", "⌫ back · esc close"));

    const grid = el("div", "mantra-grid");
    for (const key of [...node.children.keys()].sort(sortKeys)) {
      const child = node.children.get(key);
      const group = !!child.children;
      const entry = el("div", group ? "mantra-entry mantra-group" : "mantra-entry");
      entry.dataset.key = key;
      let label = group ? child.label : child.command.label;
      if (terminal) label = group ? `+${label.toLowerCase()}` : label.toLowerCase();
      else if (group) label += " ›";
      entry.append(keyCap(KEY_NAMES[key] ?? key), el("span", "mantra-arrow", "→"), el("span", "mantra-label", label));
      grid.appendChild(entry);
    }
    menu.append(head, grid, el("div", "mantra-foot", "<bs> up · <esc> close"));
    menu.hidden = false;
    sayMenu(node.label, grid);
  }

  // "Tabs: d Duplicate, n New tab, …"
  function sayMenu(title, grid) {
    const entries = [...grid.children].map(entry => {
      const key = entry.querySelector("kbd").textContent;
      return `${key === "␣" ? "Space" : key} ${entry.querySelector(".mantra-label").textContent.replace(/ ›$/, "")}`;
    });
    say(`${title}: ${entries.join(", ")}`);
  }

  function keyCap(text) {
    return el("kbd", text === "␣" ? "mantra-space" : "", text);
  }

  function hideMenu() {
    if (menu) menu.hidden = true;
  }

  // Says something to screen readers only. Same way as Firefox's own
  // A11yUtils: an alert that gets a new element each time.
  let sayBox;

  function say(text) {
    if (!sayBox) {
      sayBox = el("div");
      sayBox.id = "mantra-say";
      sayBox.setAttribute("role", "alert");
      sayBox.style.cssText = "position: fixed; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); pointer-events: none;";
      document.documentElement.appendChild(sayBox);
    }
    sayBox.replaceChildren(el("span", "", text));
  }

  function toast(text) {
    if (!toastBox) {
      toastBox = el("div");
      toastBox.id = "mantra-toast";
      document.documentElement.appendChild(toastBox);
    }
    toastBox.className = `mantra-${Config.getConfig().theme}`;
    toastBox.textContent = text;
    toastBox.hidden = false;
    say(text);
    clearTimeout(toastTimer);
    // Two seconds, and longer for a longer text.
    toastTimer = setTimeout(() => (toastBox.hidden = true), Math.max(2000, text.length * 50));
  }

  // Section: normal-mode keys

  function vimMap() {
    return Keys.vimKeyMap(Config.getConfig().vimKeys);
  }

  // A normal-mode key from a page or the browser UI. Runs only commands
  // bound to a key right now. count: the number typed first. fromWindow:
  // pressed in the browser UI, so page commands go to the page from here.
  function runVimKey(id, arg = null, count = 1, { fromWindow = false } = {}) {
    hideVimMenu();
    if (!Config.getConfig().vim || !Keys.allowedNormal(vimMap(), id, arg, { fromWindow })) return false;
    const command = commands.get(id);
    if (!command) return false;
    if (Keys.PAGE_ACTIONS.has(id)) {
      runCommand(command, count);
      return true;
    }
    const times = Keys.COUNTED.has(id) ? Math.min(Keys.MAX_REPEAT, Math.max(1, count)) : 1;
    for (let i = 0; i < times; i++) runCommand(command, arg ?? undefined);
    return true;
  }

  // Runs a page command (pagekeys.sys.mjs) in the tab you're on. The page
  // gets focus first, so hints and visual mode get the keys after it.
  function pageAction(id, count) {
    if (!Keys.PAGE_ACTIONS.has(id)) return;
    const tab = gBrowser.selectedTab;
    gBrowser.selectedBrowser.focus();
    const n = Number.isInteger(count) && count > 0 ? count : 1;
    Page.request(tab, { op: "action", id, count: n }).then(answer => {
      if (!answer?.ok) toast("This page doesn't take Mantra's page keys");
    });
  }

  // Short messages a page can ask for, by name. The page sends only the name
  // and a number, never text.
  const NOTICES = {
    speed: value => `Speed ${value}×`,
    noMedia: () => "No video or audio on this page",
    noHints: () => "Nothing to click on screen",
    noLinks: () => "No links on screen",
    noInputs: () => "No text field on this page",
    noText: () => "No text on screen",
    copiedLink: () => "Copied link",
    copiedText: () => "Copied text",
    noNext: () => "No next page link",
    noPrev: () => "No previous page link",
    atTop: () => "Already at the top of the site",
  };

  function notice(kind, value) {
    if (Object.hasOwn(NOTICES, kind)) toast(NOTICES[kind](value));
  }

  // The key menu for normal-mode keys: after menuDelay with "g" typed, it
  // lists gg, gi, gu and the rest. Uses the chord menu's box.
  let vimMenuTimer = 0;
  let vimMenuShown = false;

  function vimPending(typed) {
    clearTimeout(vimMenuTimer);
    const sequence = typed.replace(/^[1-9][0-9]*/, "");
    if (!sequence || chord || !Config.getConfig().vim) {
      hideVimMenu();
      return;
    }
    vimMenuTimer = setTimeout(() => renderVimMenu(typed, sequence), vimMenuShown ? 0 : Config.getConfig().menuDelay);
  }

  function renderVimMenu(typed, sequence) {
    if (chord) return;
    const entries = Object.entries(vimMap())
      .filter(([keys, id]) => id && keys.startsWith(sequence) && keys !== sequence && commands.get(id))
      .sort(([a], [b]) => sortKeys(a.slice(sequence.length), b.slice(sequence.length)));
    if (!entries.length) {
      hideVimMenu();
      return;
    }
    ensureMenu();
    const theme = Config.getConfig().theme;
    menu.className = `mantra-${theme}`;
    menu.replaceChildren();
    const head = el("div", "mantra-head");
    const keys = el("span", "mantra-keys");
    keys.appendChild(el("kbd", "", typed));
    head.append(keys, el("span", "mantra-title", "Page keys"), el("span", "mantra-hint", "esc cancels"));
    const grid = el("div", "mantra-grid");
    for (const [rest, id] of entries) {
      let label = commands.get(id).label;
      if (theme === "terminal") label = label.toLowerCase();
      const entry = el("div", "mantra-entry");
      entry.append(el("kbd", "", rest.slice(sequence.length)), el("span", "mantra-arrow", "→"), el("span", "mantra-label", label));
      grid.appendChild(entry);
    }
    menu.append(head, grid);
    menu.hidden = false;
    sayMenu("Page keys", grid);
    vimMenuShown = true;
  }

  function hideVimMenu() {
    clearTimeout(vimMenuTimer);
    if (!vimMenuShown) return;
    vimMenuShown = false;
    if (!chord) hideMenu();
  }

  const chromeNormal = new Keys.NormalMode({
    setTimeout,
    clearTimeout,
    run: (id, arg, count) => runVimKey(id, arg, count, { fromWindow: true }),
    onPending: typed => vimPending(typed),
  });

  // Section: window API, used by the parent actor

  // Names the page side can ask for (ALLOWED in MantraParent.sys.mjs).
  const FROM_PAGE = {
    "focus-sidebar": () => focusSidebar(),
    palette: () => openPalette(null),
  };

  window.mantra = Object.freeze({
    // A name above, or any command id ("tab.sort").
    run(name) {
      const fn = Object.hasOwn(FROM_PAGE, name) ? FROM_PAGE[name] : null;
      if (!fn) {
        const command = commands.get(name);
        if (command) runCommand(command);
        return;
      }
      try {
        fn();
      } catch (error) {
        Health.logError("a key from a page failed", error);
      }
    },
    startChord,
    chordKey,
    runVimKey,
    vimPending,
    notice,
    // Ids of commands that apply right now (for tests and scripts).
    available: () => [...commands.values()].filter(available).map(c => c.id),
    get chordActive() {
      return !!chord;
    },
  });

  // Section: keys pressed in the browser UI

  function focusedChromeElement() {
    let element = document.commandDispatcher.focusedElement ?? document.activeElement;
    while (element?.shadowRoot?.activeElement) element = element.shadowRoot.activeElement;
    return element;
  }

  function isTypingInChrome() {
    if (gURLBar.focused) return true;
    const element = focusedChromeElement();
    if (!element) return false;
    if (element.isContentEditable) return true;
    if (TEXT_ELEMENTS.has(element.localName)) {
      const type = (element.type || "text").toLowerCase();
      return !["button", "checkbox", "radio", "submit", "reset", "range", "color"].includes(type);
    }
    return false;
  }

  function chromeIsIdle() {
    const element = focusedChromeElement();
    return !element || element === document.documentElement || element === document.body ||
      element.localName === "tab" ||
      element.classList?.contains("tab-content");
  }

  // Dual-role Space in the browser UI. Same rule as in pages: a key pressed
  // while Space is down (or within spaceFollowMs after) starts a chord,
  // holding Space shows the menu. A tap on its own does
  // nothing here, because Space has no job when nothing is focused.
  const SPACE_HOLD_MIN_MS = 200;
  // How long a repeat command (split resize) waits for the next key.
  const REPEAT_MS = 1500;
  let spacePending = null; // { held, timer }

  function clearSpace() {
    if (spacePending) clearTimeout(spacePending.timer);
    spacePending = null;
  }

  function onKeyUp(event) {
    if (event.key !== " ") return;
    if (event.isTrusted) spaceDown = false;
    // Letting go of Space ends a chord you were repeating in, unless you're
    // halfway through one (␣ held, b, release, then d still works).
    if (chord?.repeating && !chord.path.length) endChord();
    if (!spacePending?.held) return;
    clearTimeout(spacePending.timer);
    spacePending.held = false;
    spacePending.timer = setTimeout(clearSpace, Config.getConfig().spaceFollowMs);
  }

  function consume(event) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  function matchesShortcut(event, text) {
    return Keys.matchesShortcut(event, Config.parseShortcut(text));
  }

  function onKeyDown(event) {
    if (!event.isTrusted || MODIFIER_KEYS.has(event.key)) return;
    if (event.key === " ") spaceDown = true;
    // The palette has focus. It takes the keys it uses, the rest type.
    if (palette?.isOpen) {
      if (palette.handleKey(event)) consume(event);
      return;
    }
    // The arrange card has focus and takes every plain key.
    if (arrange?.active && arrange.handleKey(event)) {
      consume(event);
      return;
    }
    // The cheat sheet takes Esc, ? and scrolling. Other keys type a filter.
    if (cheat?.active && cheat.handleKey(event)) {
      consume(event);
      return;
    }
    // The settings card takes plain keys, and every key while it records a
    // shortcut.
    if (settings?.active && settings.handleKey(event)) {
      consume(event);
      return;
    }
    const target = event.originalTarget;
    // Keys aimed at a page. The child actor handles those.
    if (!target || target.localName === "browser" || target.ownerDocument !== document) return;

    if (chord) {
      consume(event);
      if (!event.repeat) chordKey(Keys.chordKey(event));
      return;
    }
    if (spacePending) {
      consume(event);
      if (event.key === " " && event.repeat) return; // Space is still down.
      startChord("space");
      chordKey(Keys.chordKey(event));
      return;
    }
    if (event.defaultPrevented || event.isComposing) return;
    if (target.closest?.("menupopup, panel")) return;

    // Sidebar browse mode takes every key but the leader. The palette key
    // opens the actions for the highlighted or selected tabs.
    if (browse?.active) {
      if (matchesShortcut(event, Config.getConfig().leader)) {
        consume(event);
        if (!event.repeat) startChord("leader");
        return;
      }
      consume(event);
      if (matchesShortcut(event, Config.getConfig().palette)) browse.actions();
      else browse.handleKey(event);
      return;
    }

    // The leader works everywhere in the UI, also while typing.
    if (matchesShortcut(event, Config.getConfig().leader)) {
      consume(event);
      if (!event.repeat) startChord("leader");
      return;
    }
    if (matchesShortcut(event, Config.getConfig().palette)) {
      consume(event);
      if (!event.repeat) openPalette(null);
      return;
    }

    const vim = Config.getConfig().vim;
    if (!vim || isTypingInChrome()) return;

    // Ctrl-h and Ctrl-l follow the sidebar: the key that points at it moves
    // focus into the sidebar, the other moves focus back to the page.
    const ctrlOnly = event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey;
    const sidebarRight = Services.prefs.getBoolPref("zen.tabs.vertical.right-side", false);
    if (ctrlOnly && event.code === (sidebarRight ? "KeyH" : "KeyL")) {
      consume(event);
      focusContent();
      return;
    }

    if (ctrlOnly && event.code === (sidebarRight ? "KeyL" : "KeyH")) {
      consume(event);
      focusSidebar();
      return;
    }

    const plain = !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey;
    if (!chromeIsIdle()) {
      chromeNormal.reset();
      return;
    }
    if (event.key !== " " || !plain) {
      if (event.repeat && !chromeNormal.pending) return;
      chromeNormal.setMap(vimMap());
      const name = Keys.keyName(event, typed => chromeNormal.expects(typed));
      if (name && chromeNormal.key(name)) consume(event);
      return;
    }
    chromeNormal.reset();
    consume(event);
    if (event.repeat) return;
    const { space, menuDelay } = Config.getConfig();
    if (space === "leader") {
      startChord("space");
      return;
    }
    const timer = setTimeout(() => startChord("space-hold"), Math.max(SPACE_HOLD_MIN_MS, menuDelay));
    spacePending = { held: true, timer };
  }

  // A click outside the menu, switching tabs or leaving the window ends a chord.
  function onMouseDown(event) {
    if (chord && !menu?.contains(event.originalTarget)) endChord();
  }

  // Close the palette when focus moves elsewhere, such as to the sidebar.
  function onFocusIn(event) {
    if (!palette?.isOpen || palette.contains(event.originalTarget)) return;
    if (palette.busy) setTimeout(() => palette.takeFocus(), 0);
    else palette.close({ restore: false });
  }

  // Section: start

  // Runs one step of the start. When it fails, a notice names the part and
  // the other steps still run.
  function part(name, start) {
    try {
      const result = start();
      result?.catch?.(error => Health.partFailed(name, error));
    } catch (error) {
      Health.partFailed(name, error);
    }
  }

  // The listeners, so they can all be removed when the window closes.
  const undoStart = [];
  function listen(target, type, listener, capture = false) {
    const safe = event => {
      try {
        listener(event);
      } catch (error) {
        Health.logError(`${type} failed`, error);
      }
    };
    target.addEventListener(type, safe, capture);
    undoStart.push(() => target.removeEventListener(type, safe, capture));
  }
  function observe(topic, run) {
    const observer = { observe: run };
    Services.obs.addObserver(observer, topic);
    undoStart.push(() => Services.obs.removeObserver(observer, topic));
  }

  const root = window.windowRoot;
  const { tabContainer } = gBrowser;

  part("the menu's look", loadStyles);
  part("commands", buildTree);
  part("settings", () => {
    observe(Config.CHANGED_TOPIC, () => part("commands", () => {
      buildTree();
      rememberDuplicates();
      scheduleSnapshots();
      if (browse?.active) browse.redraw();
    }));
    return Config.ready().then(() => {
      part("commands", buildTree);
      rememberDuplicates();
      scheduleSnapshots();
    });
  });
  part("search engine chords", () => {
    observe("browser-search-engine-modified", () => part("search engine chords", loadEngines));
    return loadEngines();
  });
  part("saved tabs", () => Store.load());
  part("keys", () => {
    listen(root, "keydown", onKeyDown, true);
    listen(root, "keyup", onKeyUp, true);
    listen(window, "mousedown", onMouseDown, true);
    listen(window, "focusin", onFocusIn, true);
    listen(window, "deactivate", () => {
      spaceDown = false;
      clearSpace();
      endChord();
    });
  });
  part("the palette for ⌘T and ⌘L", () => {
    hookNewTab();
    listen(root, "command", onOpenLocation, true);
  });
  part("the jump list", () => {
    listen(tabContainer, "TabSelect", onTabSelect);
    Move.noteSelected(window, gBrowser.selectedTab);
  });
  part("rules for new tabs", () => {
    listen(tabContainer, "TabOpen", onTabOpen);
    listen(tabContainer, "SSTabRestoring", onTabRestoring);
    gBrowser.addTabsProgressListener(duplicateListener);
    undoStart.push(() => gBrowser.removeTabsProgressListener(duplicateListener));
  });
  part("the pinned tabs check", () =>
    Promise.all([SessionStore.promiseAllWindowsRestored, window.gZenWorkspaces?.promiseInitialized]).then(scheduleSectionFix));
  part("tab memory", () => {
    listen(tabContainer, "TabAttrModified", onTabAttrModified);
    listen(window, "mouseover", onTabHover);
    if (tabTip) listen(tabTip, "popupshowing", onTabTipShowing);
    listen(window, "TabPreviewUpdated", onTabPreviewUpdated);
  });
  // Set by mantra.sys.mjs, which also starts the keys inside pages.
  part("keys in web pages", () => {
    if (!Services.ppmm.sharedData.has("mantra:sidebarRight")) throw new Error("mantra.sys.mjs didn't load");
  });

  window.addEventListener("unload", () => {
    const steps = [
      endChord,
      () => browse?.leave({ focusPage: false }),
      () => palette?.close({ restore: false }),
      () => settings?.close(),
      unhookNewTab,
      clearSpace,
      () => chromeNormal.reset(),
      () => Store.flush(),
      ...undoStart,
    ];
    for (const step of steps) {
      try {
        step();
      } catch (error) {
        Health.logError("closing a window failed", error);
      }
    }
    delete window.mantra;
  }, { once: true });
})();
