// Reads and writes Mantra's JSON files so that a damaged one costs nothing.
// Everything is in <profile>/chrome. No network code.
//
// Writes go through a temporary file, so a crash can't leave half a file.
// With keep: true there is also a copy, <name>.backup.json, written after
// each good save. A file that turns out to be damaged is renamed to
// <name>.damaged-<time>.json, never overwritten, and the backup takes over.
// A file that can't be read at all is left alone, and nothing is saved until
// Zen restarts.

import { setTimeout, clearTimeout } from "resource://gre/modules/Timer.sys.mjs";
import * as Health from "./health.sys.mjs";

const RETRY_MS = 3000;
const RETRY_MAX_MS = 60000;

export function pathOf(name) {
  return PathUtils.join(PathUtils.profileDir, "chrome", name);
}

const isMap = value => !!value && typeof value === "object" && !Array.isArray(value);

// Reads a file that holds one JSON object. Returns { status, value, text,
// error }. status: "ok", "missing", "damaged" (not valid) or "unreadable".
export async function readFile(path) {
  let bytes;
  try {
    bytes = await IOUtils.read(path);
  } catch (error) {
    return { status: error?.name === "NotFoundError" ? "missing" : "unreadable", value: null, text: "", error };
  }
  let text = "";
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    const value = JSON.parse(text);
    if (!isMap(value)) throw new SyntaxError("it should be one { … } object");
    return { status: "ok", value, text, error: null };
  } catch (error) {
    return { status: "damaged", value: null, text, size: bytes.length, error };
  }
}

export function writeFile(path, text) {
  return IOUtils.writeUTF8(path, text, { tmpPath: `${path}.tmp` });
}

// A file kept in memory and saved a moment after each change.
export class SavedFile {
  #name;
  #what;
  #keep;
  #delay;
  #loading = null;
  #timer = 0;
  #retry = 0;
  #dirty = false;
  #blocked = false;
  #writing = Promise.resolve();

  // name: "mantra-state" for mantra-state.json. what: its contents in words,
  // for messages. keep: true when losing it would hurt. delay: ms from a
  // change to the write.
  constructor({ name, what, keep = false, delay }) {
    this.data = {};
    this.#name = name;
    this.#what = what;
    this.#keep = keep;
    this.#delay = delay;
    try {
      IOUtils.profileBeforeChange.addBlocker(`Mantra: save ${name}`, () => this.flush());
    } catch (error) {
      // Zen is already quitting.
      Health.logError("can't wait for the last save", error);
    }
  }

  get path() {
    return pathOf(`${this.#name}.json`);
  }

  get #backup() {
    return pathOf(`${this.#name}.backup.json`);
  }

  load() {
    this.#loading ??= this.#read().catch(error => {
      this.#blocked = true;
      Health.logError(`can't load ${this.#name}`, error);
    });
    return this.#loading;
  }

  async #read() {
    let found = await readFile(this.path);
    if (found.status === "damaged") {
      Health.logError(`${this.#name} is damaged`, found.error);
      if (this.#keep) found = await this.#recover(found);
    } else if (found.status === "unreadable") {
      this.#blocked = true;
      Health.logError(`can't read ${this.#name}`, found.error);
      if (this.#keep) Health.setProblem(this.#name, `Mantra can't read ${this.#name}.json. Your ${this.#what} are missing, and new ones won't be saved until you restart Zen.`);
    } else if (found.status === "ok" && this.#keep) {
      const copy = await readFile(this.#backup);
      if (copy.text !== found.text) await writeFile(this.#backup, found.text).catch(error => Health.logError(`can't write the backup of ${this.#name}`, error));
    }
    // A change made before the file was read wins over what is in it.
    if (found.value) this.data = { ...found.value, ...this.data };
  }

  // Puts the damaged file aside and returns what the backup holds.
  async #recover({ size }) {
    let kept = "";
    if (size) {
      kept = `${this.#name}.damaged-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.json`;
      try {
        await IOUtils.move(this.path, pathOf(kept));
      } catch (error) {
        Health.logError(`can't rename the damaged ${this.#name}`, error);
        this.#blocked = true;
        Health.setProblem(this.#name, `${this.#name}.json is damaged and Mantra can't rename it. Your ${this.#what} won't be saved until you move the file and restart Zen.`);
        return readFile(this.#backup);
      }
    }
    const copy = await readFile(this.#backup);
    if (copy.status === "ok") {
      await writeFile(this.path, copy.text).catch(error => Health.logError(`can't write ${this.#name}`, error));
    }
    const rest = kept ? ` The damaged file is kept as ${kept}.` : "";
    Health.setProblem(this.#name, copy.status === "ok"
      ? `${this.#name}.json was damaged. Mantra put back your ${this.#what} from its last save.${rest}`
      : `${this.#name}.json was damaged and there is no backup, so your ${this.#what} are gone from the lists.${rest}`);
    return copy;
  }

  // Call after changing data.
  changed() {
    this.#dirty = true;
    this.#schedule(this.#delay);
  }

  #schedule(ms) {
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.flush(), ms);
  }

  // Writes now, if anything changed.
  flush() {
    clearTimeout(this.#timer);
    this.#writing = this.#writing.then(() => this.#save());
    return this.#writing;
  }

  async #save() {
    if (!this.#dirty) return;
    await this.load(); // Never write before knowing what the file holds.
    if (this.#blocked) return;
    this.#dirty = false;
    const text = JSON.stringify(this.data);
    try {
      await writeFile(this.path, text);
      if (this.#keep) {
        if (this.#retry) Health.setProblem(`${this.#name}-write`, null);
        await writeFile(this.#backup, text);
      }
      this.#retry = 0;
    } catch (error) {
      this.#dirty = true;
      Health.logError(`can't write ${this.#name}`, error);
      if (this.#keep) Health.setProblem(`${this.#name}-write`, `Mantra can't save your ${this.#what}. It keeps trying. Check that the disk isn't full.`);
      this.#retry = Math.min(RETRY_MAX_MS, this.#retry * 2 || RETRY_MS);
      this.#schedule(this.#retry);
    }
  }
}
