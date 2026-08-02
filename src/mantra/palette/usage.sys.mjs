// Mantra palette usage counts, for ranking. One local JSON file:
//   <profile>/chrome/mantra-usage.json
// { "<key>": [timesPicked, lastPickedMs] }. Keys are "cmd:<id>",
// "tab:<url>", "url:<url>" and "ws:<id>". Nothing leaves the computer.
// Writes are batched: at most one every 2 seconds.

import { setTimeout, clearTimeout } from "resource://gre/modules/Timer.sys.mjs";

const FILE_NAME = "mantra-usage.json";
const MAX_ENTRIES = 500;
const WRITE_DELAY_MS = 2000;
const DAY_MS = 86400000;

let data = {};
let loading = null;
let timer = 0;

function filePath() {
  return PathUtils.join(PathUtils.profileDir, "chrome", FILE_NAME);
}

export function load() {
  loading ??= IOUtils.readJSON(filePath())
    .then(value => {
      if (value && typeof value === "object" && !Array.isArray(value)) data = { ...value, ...data };
    })
    .catch(error => {
      if (error?.name !== "NotFoundError") console.error("[mantra] can't read usage file", error);
    });
  return loading;
}

function entry(key) {
  const value = data[key];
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
  data[key] = [count(key) + 1, Date.now()];
  clearTimeout(timer);
  timer = setTimeout(save, WRITE_DELAY_MS);
}

async function save() {
  const keys = Object.keys(data);
  if (keys.length > MAX_ENTRIES) {
    keys.sort((a, b) => data[a][1] - data[b][1]);
    for (const key of keys.slice(0, keys.length - MAX_ENTRIES)) delete data[key];
  }
  try {
    await IOUtils.writeUTF8(filePath(), JSON.stringify(data), { tmpPath: filePath() + ".tmp" });
  } catch (error) {
    console.error("[mantra] can't write usage file", error);
  }
}

// Forgets one row's picks, so it ranks like a new row.
export function forget(key) {
  if (!(key in data)) return;
  delete data[key];
  clearTimeout(timer);
  timer = setTimeout(save, WRITE_DELAY_MS);
}

// Forgets every pick.
export function clear() {
  data = {};
  clearTimeout(timer);
  timer = setTimeout(save, WRITE_DELAY_MS);
}
