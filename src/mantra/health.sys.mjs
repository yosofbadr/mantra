// What went wrong, and what someone needs to know to fix it.
//   logError     an error for the console and for "Copy diagnostics"
//   setProblem   something you should know about; every window shows it in a
//                notice (notice.sys.mjs) until it is fixed or dismissed
//   copyReport   copies the text for "Copy diagnostics"
// The report is made to be pasted in public. It has no addresses, tab titles,
// file paths, or anything you typed in mantra.json. No network code.

export const VERSION = "0.1.0"; // The same as in theme.json. tools/check.sh compares them.
const TESTED = "Zen 1.27";
export const PROBLEM_TOPIC = "mantra-problem";
const MAX_ERRORS = 20;
// The button of a notice that has no other action.
export const COPY = Object.freeze({ id: "mantra.copyDiagnostics", label: "Copy diagnostics" });

const errors = []; // newest last: { what, text, count }
const problems = new Map(); // id -> { id, text, action, dismissed }

// Section: errors

// Removes anything that could be personal from an error's text: addresses,
// file paths, and quoted text that isn't a plain name from the code.
export function scrub(text) {
  return String(text ?? "")
    .replace(/(URL constructor: ).*( is not a valid URL)/s, "$1…$2")
    .replace(/\b(?:https?|file|data|about|blob|moz-extension|view-source|ftp|mailto|javascript):[^\s"'`)\]]*/gi, "<address>")
    .replace(/(?<!\w)(?:"([^"]*)"|'([^']*)'|`([^`]*)`|“([^”]*)”)/g, (all, ...inner) =>
      (/^[\w$.#-]{1,60}$/.test(inner.slice(0, 4).find(Boolean) ?? "") ? all : `${all[0]}…${all.at(-1)}`))
    .replace(/(?:~|\/(?:Users|home|private|var|tmp|Volumes|Applications))\/[^\n:"']*/g, "<path>")
    .replace(/\b[\w.+-]+@[\w-]+\.[\w.-]+\b/g, "<email>")
    .replace(/\s+/g, " ")
    .slice(0, 300);
}

// The first places in Mantra's own code that the error came through.
function where(error) {
  // A syntax error's stack is the file that loaded the broken one.
  const start = error?.name === "SyntaxError" && error.fileName ? `${error.fileName}:${error.lineNumber}\n` : "";
  return `${start}${error?.stack ?? ""}`.split("\n")
    .map(line => /([\w-]+(?:\.sys|\.uc)?\.m?js)(?:\?[^:]*)?:(\d+)/.exec(line))
    .filter(Boolean).slice(0, 3).map(([, file, line]) => `${file}:${line}`).join(" < ");
}

// what: fixed words, never text from a page or from you. That goes in
// details, which only the console gets.
export function logError(what, error, ...details) {
  console.error(`[mantra] ${what}`, ...details, error);
  // A message meant for you, such as "Can't move this tab", isn't a bug.
  if (error?.toast) return;
  const text = [scrub(error?.name && error.message !== undefined ? `${error.name}: ${error.message}` : error), where(error)].filter(Boolean).join(" at ");
  const last = errors.at(-1);
  if (last && last.what === what && last.text === text) {
    last.count++;
    return;
  }
  errors.push({ what, text, count: 1 });
  if (errors.length > MAX_ERRORS) errors.shift();
}

// Section: problems

// text null means the problem is gone. action: the notice's button, as
// { id, label } with a command id. Without one the button is COPY.
export function setProblem(id, text, action = null) {
  const old = problems.get(id);
  if ((old?.text ?? null) === text) return;
  if (text === null) problems.delete(id);
  else problems.set(id, { id, text, action, dismissed: false });
  Services.obs.notifyObservers(null, PROBLEM_TOPIC);
}

export function dismiss(id) {
  const problem = problems.get(id);
  if (!problem || problem.dismissed) return;
  problem.dismissed = true;
  Services.obs.notifyObservers(null, PROBLEM_TOPIC);
}

// The problem to show, or null. The newest first.
export function current() {
  return [...problems.values()].reverse().find(problem => !problem.dismissed) ?? null;
}

export function problem(id) {
  return problems.get(id) ?? null;
}

export function startFailed(error) {
  logError("can't start", error);
  setProblem("start", `Mantra couldn't start, so its keys and commands are off. ${updateHint()}`.trim());
}

// Parts of the window that didn't start, across windows.
const failedParts = new Set();

export function partFailed(name, error) {
  logError(`didn't start: ${name}`, error);
  failedParts.add(name);
  setProblem("parts", `Part of Mantra didn't start: ${[...failedParts].join(", ")}. The rest works. ${updateHint()}`.trim());
}

export function updateHint() {
  const zen = Services.appinfo.version;
  return zen.startsWith(TESTED.replace(/\D*/, "")) ? "" : `This is Zen ${zen}, and Mantra ${VERSION} was tested with ${TESTED}.`;
}

// Section: report

// config: { values, defaults } from config.sys.mjs, or null when it didn't
// load. Only settings with a fixed set of values are written out. Of the
// others, only how many there are.
function report(win, config, sine) {
  const lines = [
    `Mantra ${VERSION} (tested with ${TESTED})`,
    `Zen ${Services.appinfo.version}, Firefox ${Services.appinfo.platformVersion}, build ${Services.appinfo.appBuildID}`,
    `Sine ${scrub(sine)}`,
    `${Services.appinfo.OS} ${Services.sysinfo.getProperty("version")}, ${Services.appinfo.XPCOMABI}, ${Services.locale.appLocaleAsBCP47}`,
  ];
  try {
    const all = win?.gZenWorkspaces?.allStoredTabs?.length ?? win?.gBrowser?.tabs.length;
    const spaces = win?.gZenWorkspaces?.getWorkspaces?.()?.length ?? 0;
    lines.push(`${[...Services.wm.getEnumerator("navigator:browser")].length} windows, ${all} tabs, ${spaces} workspaces`);
  } catch {
    lines.push("Can't count tabs and workspaces");
  }
  if (config) {
    const changed = [];
    for (const [name, value] of Object.entries(config.values)) {
      const normal = config.defaults[name];
      if (JSON.stringify(value) === JSON.stringify(normal)) continue;
      if (Array.isArray(value)) changed.push(`${name} (${value.length})`);
      else if (name === "search") changed.push(`search without ${Object.keys(value).filter(k => !value[k]).join(", ")}`);
      else if (value && typeof value === "object") changed.push(`${name} (${Object.keys(value).length})`);
      else changed.push(`${name} ${JSON.stringify(value)}`);
    }
    lines.push(`Changed settings: ${changed.join("; ") || "none"}`);
  } else {
    lines.push("Settings didn't load");
  }
  lines.push("", "Problems:", ...[...problems.values()].map(p => `- ${scrub(p.text.replace(/"(?:[^"\\]|\\.)*"/g, "<text>"))}`));
  if (!problems.size) lines.push("- none");
  lines.push("", "Errors, oldest first:", ...errors.map(e => `- ${e.what}: ${e.text}${e.count > 1 ? ` (${e.count} times)` : ""}`));
  if (!errors.length) lines.push("- none");
  return lines.join("\n");
}

async function sineVersion() {
  try {
    return (await IOUtils.readJSON(PathUtils.join(PathUtils.profileDir, "chrome", "JS", "engine.json"))).version || "unknown";
  } catch {
    return "unknown";
  }
}

export async function copyReport(win) {
  let config = null;
  try {
    const Config = ChromeUtils.importESModule(new URL("config.sys.mjs", import.meta.url).href);
    config = { values: Config.getConfig(), defaults: Config.DEFAULTS };
  } catch {
    // The report says so.
  }
  const text = report(win, config, await sineVersion());
  Cc["@mozilla.org/widget/clipboardhelper;1"].getService(Ci.nsIClipboardHelper).copyString(text);
  return text;
}
