// Mantra's saved state: Harpoon slots, tab marks, stashed tabs, sessions.
// One local JSON file, <profile>/chrome/mantra-state.json, with one key per
// feature. Writes are batched (at most one per second) and go through a
// temporary file, so a crash can't leave half a file. Nothing leaves the
// computer. No network code.

import { setTimeout, clearTimeout } from "resource://gre/modules/Timer.sys.mjs";

const FILE_NAME = "mantra-state.json";
const WRITE_DELAY_MS = 1000;

let data = {};
let loading = null;
let timer = 0;
let writing = Promise.resolve();

export function filePath() {
  return PathUtils.join(PathUtils.profileDir, "chrome", FILE_NAME);
}

export function load() {
  loading ??= IOUtils.readJSON(filePath())
    .then(value => {
      if (value && typeof value === "object" && !Array.isArray(value)) data = { ...value, ...data };
    })
    .catch(error => {
      if (error?.name !== "NotFoundError") console.error("[mantra] can't read state file", error);
    });
  return loading;
}

// A copy, so callers can't change the saved value by accident.
export function get(key, fallback) {
  return Object.hasOwn(data, key) ? structuredClone(data[key]) : fallback;
}

export function set(key, value) {
  if (value === undefined) delete data[key];
  else data[key] = structuredClone(value);
  clearTimeout(timer);
  timer = setTimeout(save, WRITE_DELAY_MS);
}

// Writes now. Tests and shutdown use this.
export function flush() {
  clearTimeout(timer);
  return save();
}

function save() {
  const text = JSON.stringify(data);
  writing = writing.then(() => IOUtils.writeUTF8(filePath(), text, { tmpPath: filePath() + ".tmp" }))
    .catch(error => console.error("[mantra] can't write state file", error));
  return writing;
}
