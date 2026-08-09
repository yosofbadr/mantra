// Mantra config. One JSON file in the profile:
//   <profile>/chrome/mantra.json
// It lives outside the mod folder so updating the mod doesn't overwrite it.
// A missing or broken file means defaults. Only this file is read or written.
// No network code.

import { splitSequence, vimKeyMap } from "./keys.sys.mjs";

const FILE_NAME = "mantra.json";
const SHARED_KEY = "mantra:keys";
export const CHANGED_TOPIC = "mantra-config-changed";

export const DEFAULTS = Object.freeze({
  // Vim layer: Space is a second leader when you're not typing, plus Ctrl-h/l.
  vim: false,
  // What Space does with the vim layer on, when you're not typing.
  //   "dual":   tap Space and the page gets a normal Space (play/pause,
  //             scroll, press a button). Space held down plus a key starts
  //             a chord. Hold Space on its own to see the chord menu.
  //   "leader": Space always starts a chord, except on buttons and other
  //             controls where Space already does something.
  space: "dual",
  // With "dual": how long after you let go of Space a key still starts a
  // chord, in milliseconds. 0 means Space must still be down when you press
  // the first chord key, and a tap reaches the page with no extra wait.
  // Raising it lets you release Space first, but delays every tap by as much.
  spaceFollowMs: 0,
  // Chord leader for everyone. Works while typing.
  leader: "Cmd+.",
  // Opens the palette. Works while typing. "" turns the shortcut off (the
  // chords still open it). Taking Cmd+K means pages and Firefox don't get it.
  palette: "Cmd+K",
  // "clean" or "terminal". Used by the chord menu and the palette.
  theme: "clean",
  // Relative numbers beside the sidebar rows in browse mode, for counts
  // like 4j. false hides them.
  tabNumbers: true,
  // A preview card beside the highlighted tab in browse mode. Tab turns it
  // on or off there.
  browsePreview: true,
  // A line with the tab's memory in the tooltip when you hover a tab.
  tabMemory: true,
  // What the palette's main search lists. A prefix (# history, * bookmarks,
  // < closed, @ tabs, > commands) still searches a kind that is off here.
  search: { tabs: true, commands: true, workspaces: true, apps: true, bookmarks: true, history: true, closed: true },
  // Milliseconds to wait after a key before the chord menu appears. Also how
  // long you hold Space before the menu appears (at least 200).
  menuDelay: 400,
  // Extra or changed chords: { "b x": "tab.close" }. null removes a default.
  keys: {},
  // Palette aliases: { "co": "tab.closeOthers" }. Typing the alias puts the
  // command first.
  aliases: {},
  // Palette favorites, listed first when the search is empty and ranked
  // higher: [{ key: "cmd:tab.close", title: "Close tab", url: "" }].
  favorites: [],
  // Vim layer keys outside text fields, added to or replacing the defaults
  // in keys.sys.mjs: { "J": "tab.next", "x": null }. null removes a key.
  vimKeys: {},
  // Which tab to show after closing the current one with Mantra:
  // "zen" (Zen decides), "last" (the last used tab) or "parent" (the tab
  // that opened it, else the last used tab).
  afterClose: "zen",
  // Automatic snapshots of every workspace: how many to keep (0 turns them
  // off) and how often, in minutes. A snapshot that matches the last one
  // isn't saved.
  snapshots: 10,
  snapshotMinutes: 30,
  // "notify": a toast when a new tab shows a page that is already open in
  // another tab. "off": no toast.
  duplicates: "notify",
  // What a new tab (⌘T, the new tab button) opens when Zen would show its
  // own floating search: "mantra" (the palette) or "zen" (Zen's search).
  newTab: "mantra",
  // Command chains: { "name": { "label": "…", "steps": [...] } } or
  // { "name": [...] }. A step is a command id, { "wait": ms } (up to
  // 10000) or { "open": "https://…", "where": "tab" | "current" |
  // "background" }. Each chain is the command chain.<name>.
  chains: {},
  // Quickmarks: one key after "m" opens a page or a set of pages.
  // { "g": "https://github.com" } or { "w": { "name": "Work", "urls": [...],
  // "open": "tabs" | "folder" | "split" | "workspace" } }. m, + and * are
  // taken by the quickmark commands.
  quickmarks: {},
  // URL rules for new tabs: [{ "match": "github.com", "workspace": "Work" },
  // { "match": "youtube.com/watch*", "container": "Personal" }]. match is a
  // site (with its subdomains) or an address pattern with * (site and path,
  // matched from the start). The first rule that matches wins.
  rules: [],
});

export const QUICKMARK_TAKEN = Object.freeze(["m", "+", "*"]);
export const OPEN_MODES = Object.freeze(["tabs", "folder", "split", "workspace"]);
const OPEN_URL = /^(https?|file):|^about:[a-z]/i;
const MAX_CHAIN_STEPS = 50;
const MAX_QUICKMARK_URLS = 20;
const MAX_RULES = 100;

// Text that can't break a label: trimmed, one line, at most `max` long.
function line(text, max = 80) {
  return typeof text === "string" ? text.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

function cleanStep(step) {
  if (typeof step === "string" && /^[\w.:-]+$/.test(step)) return { run: step };
  if (!step || typeof step !== "object") return null;
  if (Number.isFinite(step.wait)) return { wait: Math.min(10000, Math.max(0, Math.round(step.wait))) };
  if (typeof step.open === "string" && OPEN_URL.test(step.open.trim())) {
    return { open: step.open.trim(), where: ["current", "background"].includes(step.where) ? step.where : "tab" };
  }
  return null;
}

export function cleanChain(value) {
  const raw = Array.isArray(value) ? { steps: value } : value;
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.steps)) return null;
  const steps = raw.steps.slice(0, MAX_CHAIN_STEPS).map(cleanStep).filter(Boolean);
  return steps.length ? { label: line(raw.label), steps } : null;
}

export function cleanQuickmark(value) {
  const raw = typeof value === "string" ? { urls: [value] } : value;
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.urls)) return null;
  const urls = raw.urls.filter(u => typeof u === "string" && OPEN_URL.test(u.trim())).map(u => u.trim()).slice(0, MAX_QUICKMARK_URLS);
  if (!urls.length) return null;
  return { name: line(raw.name, 60), urls, open: OPEN_MODES.includes(raw.open) ? raw.open : "tabs" };
}

export function quickmarkKeyOk(key) {
  return typeof key === "string" && [...key].length === 1 && !/\s/.test(key) && !QUICKMARK_TAKEN.includes(key);
}

export function cleanRule(raw) {
  if (!raw || typeof raw !== "object") return null;
  const match = line(raw.match, 200).toLowerCase().replace(/^https?:\/\//, "");
  const workspace = line(raw.workspace, 60);
  const container = line(raw.container, 60);
  if (!match || (!workspace && !container)) return null;
  const rule = { match };
  if (workspace) rule.workspace = workspace;
  if (container) rule.container = container;
  return rule;
}

const MAX_FAVORITES = 50;

let config = { ...DEFAULTS, keys: {}, aliases: {}, favorites: [], vimKeys: {}, chains: {}, quickmarks: {}, rules: [] };
let loaded = null;

function filePath() {
  return PathUtils.join(PathUtils.profileDir, "chrome", FILE_NAME);
}

export function configPath() {
  return filePath();
}

// "Cmd+." -> { key: ".", meta: true, ctrl: false, alt: false, shift: false }
export function parseShortcut(text) {
  const result = { key: "", meta: false, ctrl: false, alt: false, shift: false };
  if (typeof text !== "string" || !text) return null;
  const parts = text.split("+");
  // "Cmd++" means the plus key.
  let key = parts.pop();
  if (key === "" && parts.at(-1) === "") {
    parts.pop();
    key = "+";
  }
  for (const part of parts) {
    const name = part.trim().toLowerCase();
    if (["cmd", "command", "meta", "accel"].includes(name)) result.meta = true;
    else if (["ctrl", "control"].includes(name)) result.ctrl = true;
    else if (["alt", "option", "opt"].includes(name)) result.alt = true;
    else if (name === "shift") result.shift = true;
    else return null;
  }
  if (!key) return null;
  result.key = key.length === 1 ? key.toLowerCase() : key;
  // A leader without Cmd, Ctrl or Alt would fire while typing.
  if (!result.meta && !result.ctrl && !result.alt) return null;
  return result;
}

function clean(raw) {
  const next = { ...DEFAULTS, keys: {}, aliases: {}, favorites: [], vimKeys: {}, chains: {}, quickmarks: {}, rules: [] };
  if (!raw || typeof raw !== "object") return next;
  if (typeof raw.vim === "boolean") next.vim = raw.vim;
  if (raw.space === "dual" || raw.space === "leader") next.space = raw.space;
  if (Number.isFinite(raw.spaceFollowMs)) next.spaceFollowMs = Math.min(500, Math.max(0, raw.spaceFollowMs));
  if (parseShortcut(raw.leader)) next.leader = raw.leader;
  if (raw.palette === "" || parseShortcut(raw.palette)) next.palette = raw.palette;
  if (raw.theme === "clean" || raw.theme === "terminal") next.theme = raw.theme;
  if (typeof raw.tabNumbers === "boolean") next.tabNumbers = raw.tabNumbers;
  if (typeof raw.browsePreview === "boolean") next.browsePreview = raw.browsePreview;
  if (typeof raw.tabMemory === "boolean") next.tabMemory = raw.tabMemory;
  next.search = { ...DEFAULTS.search };
  if (raw.search && typeof raw.search === "object") {
    for (const kind of Object.keys(DEFAULTS.search)) {
      if (typeof raw.search[kind] === "boolean") next.search[kind] = raw.search[kind];
    }
  }
  if (Number.isFinite(raw.menuDelay)) next.menuDelay = Math.min(3000, Math.max(0, raw.menuDelay));
  if (raw.keys && typeof raw.keys === "object") {
    for (const [chord, id] of Object.entries(raw.keys)) {
      if (typeof chord !== "string" || !chord.trim()) continue;
      if (id === null || typeof id === "string") next.keys[chord.trim().replace(/\s+/g, " ")] = id;
    }
  }
  if (raw.aliases && typeof raw.aliases === "object") {
    for (const [alias, id] of Object.entries(raw.aliases)) {
      const word = typeof alias === "string" ? alias.trim().toLowerCase() : "";
      if (word && !/\s/.test(word) && typeof id === "string") next.aliases[word] = id;
    }
  }
  if (Array.isArray(raw.favorites)) {
    next.favorites = raw.favorites
      .filter(f => f && typeof f.key === "string" && f.key)
      .slice(0, MAX_FAVORITES)
      .map(f => ({ key: f.key, title: typeof f.title === "string" ? f.title : f.key, url: typeof f.url === "string" ? f.url : "" }));
  }
  if (raw.vimKeys && typeof raw.vimKeys === "object" && !Array.isArray(raw.vimKeys)) {
    for (const [sequence, id] of Object.entries(raw.vimKeys)) {
      if (sequence && splitSequence(sequence).join("") === sequence && (id === null || typeof id === "string")) next.vimKeys[sequence] = id;
    }
  }
  if (["zen", "last", "parent"].includes(raw.afterClose)) next.afterClose = raw.afterClose;
  if (Number.isInteger(raw.snapshots)) next.snapshots = Math.min(100, Math.max(0, raw.snapshots));
  if (Number.isFinite(raw.snapshotMinutes)) next.snapshotMinutes = Math.min(24 * 60, Math.max(5, raw.snapshotMinutes));
  if (raw.duplicates === "notify" || raw.duplicates === "off") next.duplicates = raw.duplicates;
  if (raw.newTab === "mantra" || raw.newTab === "zen") next.newTab = raw.newTab;
  if (raw.chains && typeof raw.chains === "object" && !Array.isArray(raw.chains)) {
    for (const [name, value] of Object.entries(raw.chains)) {
      const chain = /^[\w-]{1,40}$/.test(name) ? cleanChain(value) : null;
      if (chain) next.chains[name] = chain;
    }
  }
  if (raw.quickmarks && typeof raw.quickmarks === "object" && !Array.isArray(raw.quickmarks)) {
    for (const [key, value] of Object.entries(raw.quickmarks)) {
      const mark = quickmarkKeyOk(key) ? cleanQuickmark(value) : null;
      if (mark) next.quickmarks[key] = mark;
    }
  }
  if (Array.isArray(raw.rules)) next.rules = raw.rules.slice(0, MAX_RULES).map(cleanRule).filter(Boolean);
  return next;
}

function share() {
  // Content processes can't read our file or custom prefs. They only need
  // these values to decide which keys start a chord.
  Services.ppmm.sharedData.set(SHARED_KEY, {
    vim: config.vim,
    space: config.space,
    menuDelay: config.menuDelay,
    spaceFollowMs: config.spaceFollowMs,
    leader: parseShortcut(config.leader),
    palette: parseShortcut(config.palette),
    vimKeys: vimKeyMap(config.vimKeys),
  });
  Services.ppmm.sharedData.flush();
}

export async function loadConfig() {
  let raw = null;
  try {
    raw = await IOUtils.readJSON(filePath());
  } catch (error) {
    if (error?.name !== "NotFoundError") console.error("[mantra] can't read config", filePath(), error);
  }
  config = clean(raw);
  share();
  Services.obs.notifyObservers(null, CHANGED_TOPIC);
  return config;
}

export function ready() {
  loaded ??= loadConfig();
  return loaded;
}

export function getConfig() {
  return config;
}

// Changes one top-level value and writes the whole file back.
export async function setConfigValue(name, value) {
  await editConfig(raw => {
    raw[name] = value;
  }, name);
}

// Sets one entry of a map value ("keys", "aliases"). undefined removes it;
// null in "keys" removes a default chord.
export async function setConfigEntry(name, key, value) {
  await editConfig(raw => {
    const map = raw[name] && typeof raw[name] === "object" && !Array.isArray(raw[name]) ? raw[name] : {};
    if (value === undefined) delete map[key];
    else map[key] = value;
    raw[name] = map;
  }, name);
}

async function editConfig(change, name) {
  if (!Object.hasOwn(DEFAULTS, name)) return;
  let raw = {};
  try {
    raw = await IOUtils.readJSON(filePath());
  } catch (error) {
    // A file with a mistake in it is left alone, so nothing in it is lost.
    if (error?.name !== "NotFoundError") {
      throw Object.assign(new Error(`Fix ${FILE_NAME} first: it isn't valid JSON`), { toast: true });
    }
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) raw = {};
  change(raw);
  await IOUtils.writeUTF8(filePath(), JSON.stringify(raw, null, 2) + "\n", { tmpPath: filePath() + ".tmp" });
  await loadConfig();
}
