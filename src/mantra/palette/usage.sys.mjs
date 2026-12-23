// Mantra palette usage counts, for ranking. One local JSON file:
//   <profile>/chrome/mantra-usage.json
// { "<key>": [timesPicked, lastPickedMs] }. Keys are "cmd:<id>",
// "tab:<url>", "url:<url>" and "ws:<id>". Nothing leaves the computer.
// Picks in a private window aren't counted (palette.sys.mjs).

import { SavedFile } from "../files.sys.mjs";

const MAX_ENTRIES = 500;
const DAY_MS = 86400000;

const file = new SavedFile({ name: "mantra-usage", what: "palette ranking", delay: 2000 });

export function load() {
  return file.load();
}

function entry(key) {
  const value = file.data[key];
  return Array.isArray(value) && Number.isFinite(value[0]) && Number.isFinite(value[1]) ? value : null;
}

export function count(key) {
  return entry(key)?.[0] ?? 0;
}

// 0 to 6. More picks score higher, and old picks fade.
export function bonus(key) {
  const value = entry(key);
  if (!value) return 0;
  const days = (Date.now() - value[1]) / DAY_MS;
  const fade = days < 1 ? 1 : days < 7 ? 0.7 : days < 30 ? 0.4 : 0.15;
  return Math.min(6, Math.log2(1 + value[0]) * 2) * fade;
}

export function record(key) {
  if (!key) return;
  file.data[key] = [count(key) + 1, Date.now()];
  trim();
  file.changed();
}

// Drops the entries picked longest ago.
function trim() {
  const keys = Object.keys(file.data);
  if (keys.length <= MAX_ENTRIES) return;
  const last = key => entry(key)?.[1] ?? 0;
  keys.sort((a, b) => last(a) - last(b));
  for (const key of keys.slice(0, keys.length - MAX_ENTRIES)) delete file.data[key];
}

// Forgets one row's picks, so it ranks like a new row.
export function forget(key) {
  if (!Object.hasOwn(file.data, key)) return;
  delete file.data[key];
  file.changed();
}

// Forgets every pick.
export function clear() {
  file.data = {};
  file.changed();
}
