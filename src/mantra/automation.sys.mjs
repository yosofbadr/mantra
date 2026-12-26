// Mantra automation: command chains, quickmarks and URL rules, all read
// from mantra.json (config.sys.mjs checks them).
//   - A chain runs commands one after another, with waits and pages to open.
//   - A quickmark opens a page, or a set of pages as tabs, a folder, a split
//     or a workspace. If it is already open, it goes there instead.
//   - A URL rule sends a new tab for a site to a workspace or a container.
// No network code: pages open only when you run a chain or quickmark, or
// when a rule reopens a tab you opened in a container.

import * as Ops from "./ops.sys.mjs";
import * as Sources from "./palette/sources.sys.mjs";
import * as Browse from "./browse.sys.mjs";
import * as Tidy from "./tidy.sys.mjs";
import { setTimeout } from "resource://gre/modules/Timer.sys.mjs";

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
// A chain can run another chain, but not deeper than this.
const MAX_DEPTH = 4;
// Between steps, so tabs and splits can settle.
const STEP_GAP_MS = 60;

// Section: chains

let depth = 0;

// runStep(id) runs one command and returns its promise. commandById(id)
// returns the command or null. Stops at the first step that can't run and
// returns { ok: false, error }, else { ok: true }.
export async function runChain(win, chain, { runStep, commandById }) {
  if (depth >= MAX_DEPTH) return { ok: false, error: "Chains are nested too deep" };
  depth++;
  try {
    for (const [i, step] of chain.steps.entries()) {
      const where = `step ${i + 1}`;
      if (step.wait !== undefined) {
        await sleep(step.wait);
      } else if (step.open) {
        openPage(win, step.open, step.where);
      } else {
        const command = commandById(step.run);
        if (!command) return { ok: false, error: `${where}: no command "${step.run}"` };
        if (command.flow) return { ok: false, error: `${where}: "${command.label}" asks a question, which a chain can't answer` };
        await runStep(step.run);
      }
      await sleep(STEP_GAP_MS);
    }
    return { ok: true };
  } finally {
    depth--;
  }
}

// Tabs a chain or quickmark opened. Their place is already chosen, so URL
// rules and the duplicate notice leave them alone.
const placed = new WeakSet();

export function placedByMantra(tab) {
  return placed.has(tab);
}

function openPage(win, url, where = "tab") {
  const { gBrowser } = win;
  if (where === "current") {
    win.openTrustedLinkIn(url, "current");
    return;
  }
  const tab = gBrowser.addTrustedTab(url, { inBackground: where === "background", relatedToCurrent: true });
  placed.add(tab);
  if (where !== "background") gBrowser.selectedTab = tab;
}

// Recording: every command you run is added, until you stop. Commands
// that ask a question can't be replayed, so they are left out.
const NOT_RECORDED = new Set(["chain.record", "repeat"]);
let recording = null;

export function isRecording() {
  return !!recording;
}

export function startRecording() {
  recording = { steps: [], skipped: [] };
}

// { steps, skipped } with skipped the labels of commands left out.
export function stopRecording() {
  const result = recording ?? { steps: [], skipped: [] };
  recording = null;
  return result;
}

export function noteRun(command) {
  if (!recording || NOT_RECORDED.has(command.id)) return;
  if (command.flow || command.hidden) recording.skipped.push(command.label);
  else recording.steps.push(command.id);
}

// Section: quickmarks

function sameUrl(a, b) {
  const plain = url => url.replace(/#.*$/, "").replace(/\/$/, "");
  return plain(a) === plain(b);
}

function openTabs(win, urls) {
  const { gBrowser } = win;
  let index = gBrowser.selectedTab._tPos + 1;
  const tabs = urls.map(url => gBrowser.addTrustedTab(url, { inBackground: true, index: index++ }));
  for (const tab of tabs) placed.add(tab);
  return tabs;
}

// Opens a quickmark. { again: true } opens a new copy even when the page
// or folder is already open. Returns text for a toast.
export async function openQuickmark(win, mark, { again = false } = {}) {
  const { gBrowser } = win;
  const name = mark.name || mark.urls[0];
  if (mark.open === "workspace") {
    const ws = Ops.workspaceList(win).find(w => w.name === name);
    if (ws && !again) {
      await Sources.switchWorkspace(win, ws.uuid);
      return `Switched to workspace ${name}`;
    }
    if (!win.gZenWorkspaces) return openQuickmark(win, { ...mark, open: "tabs" }, { again });
    const tabs = await Tidy.restoreAsWorkspace(win, name, mark.urls.map(url => ({ url, title: url })));
    return tabs.length ? `Opened workspace ${name}` : `Couldn't make workspace ${name}`;
  }
  if (mark.open === "folder" && win.gZenFolders) {
    const folder = Ops.folders(win).find(f => f.label === name);
    if (folder && !again) {
      folder.collapsed = false;
      const first = Ops.folderTabs(folder)[0];
      if (first) gBrowser.selectedTab = first;
      return `Went to folder ${name}`;
    }
    const tabs = openTabs(win, mark.urls);
    win.gZenFolders.createFolder(tabs, { label: name });
    gBrowser.selectedTab = tabs[0];
    return `Opened folder ${name}`;
  }
  if (mark.open === "split" && mark.urls.length > 1) {
    const tabs = openTabs(win, mark.urls.slice(0, 4));
    gBrowser.selectedTab = tabs[0];
    const error = Ops.splitTabs(win, tabs);
    return error ?? `Opened ${name} in a split`;
  }
  // Tabs. One page that is already open: go there.
  if (mark.urls.length === 1 && !again) {
    const open = Ops.allTabs(win).find(t => sameUrl(Sources.tabUrl(t), mark.urls[0]));
    if (open) {
      await Sources.switchToTab(win, open);
      return "";
    }
  }
  const tabs = openTabs(win, mark.urls);
  gBrowser.selectedTab = tabs[0];
  return mark.urls.length > 1 ? `Opened ${mark.urls.length} tabs` : "";
}

// The pages a new project quickmark saves: this workspace's tabs that can
// be saved, pinned and unpinned, essentials left out.
export function projectUrls(win) {
  return Ops.visibleTabs(win)
    .filter(t => !t.hasAttribute("zen-essential") && !t.hasAttribute("zen-empty-tab"))
    .map(Tidy.savedTab).filter(Boolean).map(e => e.url);
}

// Section: URL rules

function escape(text) {
  return text.replace(/[.+?^${}()|[\]\\]/g, "\\$&");
}

// Does `rule.match` cover this address? A plain site covers its
// subdomains. A pattern with / or * is matched against site and path, from
// the start.
export function ruleMatches(rule, uri) {
  let host = "";
  try {
    host = uri.host.toLowerCase();
  } catch {
    return false;
  }
  if (!host) return false;
  const match = rule.match;
  if (!/[/*]/.test(match)) return host === match || host.endsWith(`.${match}`);
  const target = `${host}${uri.pathQueryRef ?? "/"}`.toLowerCase();
  return new RegExp(`^${escape(match).replace(/\*/g, ".*")}`).test(target);
}

export function findRule(rules, uri) {
  return rules.find(rule => ruleMatches(rule, uri)) ?? null;
}

// Where `rule` would put `tab`: { userContextId, workspaceId }, or null when
// the rule names a container or workspace that doesn't exist.
export function ruleTarget(win, tab, rule) {
  let userContextId = tab.userContextId ?? 0;
  if (rule.container) {
    const container = Browse.containers(win).find(c => c.name.toLowerCase() === rule.container.toLowerCase());
    if (!container) return null;
    userContextId = container.id;
  }
  let workspaceId = null;
  if (rule.workspace && win.gZenWorkspaces) {
    const ws = Ops.workspaceList(win).find(w => w.name.toLowerCase() === rule.workspace.toLowerCase());
    if (!ws) return null;
    workspaceId = ws.uuid;
  }
  return { userContextId, workspaceId };
}

// Applies a rule to a new tab that just started loading `uri`. Returns
// text for a toast, or "" when the tab already is where the rule wants it.
export async function applyRule(win, tab, rule, uri) {
  const { gBrowser } = win;
  if (tab.pinned || tab.hasAttribute("zen-essential") || tab.closing) return "";
  const selected = gBrowser.selectedTab === tab;
  const done = [];
  if (rule.container) {
    const container = Browse.containers(win).find(c => c.name.toLowerCase() === rule.container.toLowerCase());
    if (!container) return `Rule for ${rule.match}: no container named ${rule.container}`;
    if (tab.userContextId !== container.id) {
      // A tab can't change container, so the page opens again in a new one.
      const added = gBrowser.addTrustedTab(uri.spec, { userContextId: container.id, index: tab._tPos + 1, inBackground: !selected });
      if (selected) gBrowser.selectedTab = added;
      gBrowser.removeTab(tab, { animate: false });
      tab = added;
      done.push(`in container ${container.name}`);
    }
  }
  if (rule.workspace && win.gZenWorkspaces) {
    const ws = Ops.workspaceList(win).find(w => w.name.toLowerCase() === rule.workspace.toLowerCase());
    if (!ws) return `Rule for ${rule.match}: no workspace named ${rule.workspace}`;
    if (tab.getAttribute("zen-workspace-id") !== ws.uuid) {
      await Ops.moveTabsToWorkspace(win, [tab], ws.uuid);
      if (selected) await Sources.switchToTab(win, tab);
      done.push(`in workspace ${ws.name}`);
    }
  }
  return done.length ? `Opened ${done.join(" and ")} (rule for ${rule.match})` : "";
}
