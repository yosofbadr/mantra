// Mantra's saved state: Harpoon slots, tab marks, stashed tabs, sessions.
// One local JSON file, <profile>/chrome/mantra-state.json, with one key per
// feature. files.sys.mjs does the reading and writing, and keeps a backup.
// Nothing leaves the computer. No network code.

import { SavedFile } from "./files.sys.mjs";

const file = new SavedFile({
  name: "mantra-state",
  what: "stashes, sessions, snapshots, marks and Harpoon tabs",
  keep: true,
  delay: 1000,
});

export function filePath() {
  return file.path;
}

export function load() {
  return file.load();
}

// A copy, so callers can't change the saved value by accident.
export function get(key, fallback) {
  return Object.hasOwn(file.data, key) ? structuredClone(file.data[key]) : fallback;
}

export function set(key, value) {
  if (value === undefined) delete file.data[key];
  else file.data[key] = structuredClone(value);
  file.changed();
}

// Writes now, if anything changed.
export function flush() {
  return file.flush();
}
