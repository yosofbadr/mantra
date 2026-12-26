// Mantra config. One JSON file in the profile:
//   <profile>/chrome/mantra.json
// It lives outside the mod folder so updating the mod doesn't overwrite it.
// A missing file means defaults. After each good load a copy goes to
// mantra.backup.json. When mantra.json has a typo, the settings stay as they
// were, or come from that copy on a new start, and a notice says where the
// typo is. Wrong values are named too, and only those use the default.
// No network code.

import { splitSequence, vimKeyMap } from "./keys.sys.mjs";
import { pathOf, readFile, writeFile } from "./files.sys.mjs";
import * as Health from "./health.sys.mjs";

const FILE_NAME = "mantra.json";
const BACKUP_NAME = "mantra.backup.json";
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
  // Times beside the lines of a YouTube transcript, and in the text you copy.
  transcriptTimes: false,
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
  // What to do when a new tab opens a page that is already open in another
  // tab (in the same container): "notify" (a toast), "reuse" (close the new
  // tab and switch to the open one) or "off".
  duplicates: "notify",
  // Search UI for ⌘L and for new tabs when Zen would show its floating search.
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

let loaded = null;

function filePath() {
  return pathOf(FILE_NAME);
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

const BOOLEANS = ["vim", "tabNumbers", "browsePreview", "tabMemory", "transcriptTimes"];
const CHOICES = {
  space: ["dual", "leader"],
  theme: ["clean", "terminal"],
  afterClose: ["zen", "last", "parent"],
  duplicates: ["notify", "reuse", "off"],
  newTab: ["mantra", "zen"],
};
const RANGES = { spaceFollowMs: [0, 500], menuDelay: [0, 3000], snapshots: [0, 100], snapshotMinutes: [5, 24 * 60] };

const isMap = value => !!value && typeof value === "object" && !Array.isArray(value);
const quoted = value => {
  const text = JSON.stringify(value) ?? String(value);
  return text.length > 60 ? "that" : text;
};

// The settings a file asks for. bad gets one line for each value that can't
// be used, in words for the notice.
function clean(raw, bad = []) {
  const next = { ...DEFAULTS, search: { ...DEFAULTS.search }, keys: {}, aliases: {}, favorites: [], vimKeys: {}, chains: {}, quickmarks: {}, rules: [] };
  if (!isMap(raw)) return next;
  for (const name of Object.keys(raw)) {
    // "_note" and "$schema" are free for your own notes.
    if (!Object.hasOwn(DEFAULTS, name) && !/^[_$/]/.test(name)) bad.push(`there is no setting called ${quoted(name)}`);
  }
  const given = name => raw[name] !== undefined;
  for (const name of BOOLEANS) {
    if (typeof raw[name] === "boolean") next[name] = raw[name];
    else if (given(name)) bad.push(`${name} should be true or false, not ${quoted(raw[name])}`);
  }
  for (const [name, words] of Object.entries(CHOICES)) {
    if (words.includes(raw[name])) next[name] = raw[name];
    else if (given(name)) bad.push(`${name} should be ${words.map(quoted).join(" or ")}, not ${quoted(raw[name])}`);
  }
  for (const [name, [min, max]] of Object.entries(RANGES)) {
    if (!given(name)) continue;
    if (!Number.isFinite(raw[name])) {
      bad.push(`${name} should be a number, not ${quoted(raw[name])}`);
      continue;
    }
    next[name] = Math.min(max, Math.max(min, name === "snapshots" ? Math.round(raw[name]) : raw[name]));
    if (raw[name] < min || raw[name] > max) bad.push(`${name} should be from ${min} to ${max}, not ${raw[name]}`);
  }
  for (const name of ["leader", "palette"]) {
    if (parseShortcut(raw[name]) || (name === "palette" && raw[name] === "")) next[name] = raw[name];
    else if (given(name)) bad.push(`${name} should be a shortcut such as ${quoted(DEFAULTS[name])}, not ${quoted(raw[name])}`);
  }

  // The entries of a group. take(key, value) puts one in next and returns
  // true, or returns false when it can't be used.
  const entries = (name, take) => {
    if (!given(name)) return;
    if (!isMap(raw[name])) {
      bad.push(`${name} should be a group in { }`);
      return;
    }
    for (const [key, value] of Object.entries(raw[name])) {
      if (!take(key, value)) bad.push(`${name} has an entry that can't be used: ${quoted(key)}`);
    }
  };
  const list = (name, take) => {
    if (!given(name)) return;
    if (!Array.isArray(raw[name])) bad.push(`${name} should be a list in [ ]`);
    else raw[name].forEach((value, i) => take(value) || bad.push(`${name} has an entry that can't be used: number ${i + 1}`));
  };
  entries("search", (kind, on) => {
    if (!Object.hasOwn(DEFAULTS.search, kind) || typeof on !== "boolean") return false;
    next.search[kind] = on;
    return true;
  });
  entries("keys", (chord, id) => {
    if (!chord.trim() || (id !== null && typeof id !== "string")) return false;
    next.keys[chord.trim().replace(/\s+/g, " ")] = id;
    return true;
  });
  entries("aliases", (alias, id) => {
    const word = alias.trim().toLowerCase();
    if (!word || /\s/.test(word) || typeof id !== "string") return false;
    next.aliases[word] = id;
    return true;
  });
  list("favorites", f => {
    if (typeof f?.key !== "string" || !f.key) return false;
    if (next.favorites.length < MAX_FAVORITES) {
      next.favorites.push({ key: f.key, title: typeof f.title === "string" ? f.title : f.key, url: typeof f.url === "string" ? f.url : "" });
    }
    return true;
  });
  entries("vimKeys", (sequence, id) => {
    if (!sequence || splitSequence(sequence).join("") !== sequence || (id !== null && typeof id !== "string")) return false;
    next.vimKeys[sequence] = id;
    return true;
  });
  entries("chains", (name, value) => {
    const chain = /^[\w-]{1,40}$/.test(name) ? cleanChain(value) : null;
    if (chain) next.chains[name] = chain;
    return !!chain;
  });
  entries("quickmarks", (key, value) => {
    const mark = quickmarkKeyOk(key) ? cleanQuickmark(value) : null;
    if (mark) next.quickmarks[key] = mark;
    return !!mark;
  });
  list("rules", value => {
    const rule = cleanRule(value);
    if (rule && next.rules.length < MAX_RULES) next.rules.push(rule);
    return !!rule;
  });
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

let config = clean(null);
let hasLoaded = false; // the settings came from a good (or missing) file
let unusable = false; // the file has a typo or can't be read right now
let mistakes = []; // values in the file that can't be used
let commandMistakes = []; // the same for commands, found by the window

// Where JSON.parse stopped, as " near line 4: expected …".
function place(error) {
  const text = error instanceof SyntaxError ? error.message : "";
  const found = /^(?:JSON\.parse: )?(.*?) at line (\d+) column \d+/.exec(text);
  return found ? ` near line ${found[2]}: ${found[1]}` : text && `: ${text}`;
}

const OPEN = { id: "mantra.openConfig", label: `Open ${FILE_NAME}` };

function showMistakes() {
  const all = [...mistakes, ...commandMistakes];
  Health.setProblem("config", all.length ? `${FILE_NAME}: ${all[0]}${all.length > 1 ? ` (and ${all.length - 1} more)` : ""}.` : null, OPEN);
}

// Reads the file. Returns true when it could be used, also when there is
// none or some of its values were wrong.
export async function loadConfig() {
  const found = await readFile(filePath());
  let raw = found.value;
  if (found.status === "damaged" || found.status === "unreadable") {
    unusable = true;
    Health.logError(`${FILE_NAME} is ${found.status}`, found.error);
    let source = "keeps your last working settings";
    if (!hasLoaded) {
      raw = (await readFile(pathOf(BACKUP_NAME))).value;
      if (!raw) source = "uses the defaults until it's fixed";
    }
    Health.setProblem("config", found.status === "damaged"
      ? `${FILE_NAME} has a mistake${place(found.error)}. Mantra ${source}.`
      : `Mantra can't read ${FILE_NAME}. It ${source}.`, OPEN);
    if (!hasLoaded) apply(clean(raw));
    return false;
  }
  hasLoaded = true;
  unusable = false;
  mistakes = [];
  apply(clean(raw, mistakes));
  // The windows have checked the commands by now, in apply.
  showMistakes();
  backUp(found).catch(error => Health.logError("can't write the backup of the config", error));
  return true;
}

function apply(next) {
  config = next;
  share();
  Services.obs.notifyObservers(null, CHANGED_TOPIC);
}

async function backUp({ status, text }) {
  const path = pathOf(BACKUP_NAME);
  if (status === "missing") return IOUtils.remove(path, { ignoreAbsent: true });
  if ((await readFile(path)).text !== text) await writeFile(path, text);
}

// Called by a window when it has matched the config with its commands.
export function setCommandMistakes(list) {
  if (JSON.stringify(list) === JSON.stringify(commandMistakes)) return;
  commandMistakes = list;
  if (hasLoaded && !unusable) showMistakes();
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

// One change at a time, so two at once can't undo each other.
let editing = Promise.resolve();

function editConfig(change, name) {
  if (!Object.hasOwn(DEFAULTS, name)) return Promise.resolve();
  const edit = editing.then(() => writeChange(change));
  editing = edit.catch(() => {});
  return edit;
}

async function writeChange(change) {
  const found = await readFile(filePath());
  if (found.status === "damaged" || found.status === "unreadable") {
    // A file with a mistake in it is left alone, so nothing in it is lost.
    throw Object.assign(new Error(found.status === "damaged"
      ? `Fix ${FILE_NAME} first: it has a mistake${place(found.error)}`
      : `Can't read ${FILE_NAME}, so the setting isn't saved`), { toast: true });
  }
  const raw = found.value ?? {};
  change(raw);
  await writeFile(filePath(), JSON.stringify(raw, null, 2) + "\n");
  await loadConfig();
}
