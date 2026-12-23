// Mantra palette query syntax. All local, no network code:
//   a | b | c   split view with what each part names (up to 4, a grid past 2)
//   a - b       the same, one above the other
//   | a         split the current tab with a
//   +a          open a in Glance
//   gh text     quicklinks: bookmark keywords (%s, %S, {clipboard}) and
//               search engine aliases ("@" dropped, it is the tabs scope)
//   2*(3+4)     calculator
// A part names an open tab, a URL, a quicklink, a history page or, failing
// those, a web search.

import * as Sources from "./sources.sys.mjs";
import { logError } from "../health.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  PlacesUtils: "resource://gre/modules/PlacesUtils.sys.mjs",
});

const MAX_SPLIT = 4;

// Section: split and Glance syntax

// Returns { kind: "split", layout, parts, withCurrent, strong },
// { kind: "glance", term } or null. strong: "|" was used, which plain
// searches never contain, so the split is the top hit.
export function parse(query) {
  const text = query.trim();
  const glance = /^\+(\S.*)$/.exec(text);
  if (glance) return { kind: "glance", term: glance[1].trim() };
  if (text.includes("|")) {
    const withCurrent = text.startsWith("|");
    const parts = text.split("|").map(p => p.trim()).filter(Boolean);
    const need = withCurrent ? 1 : 2;
    if (parts.length < need) return null;
    return { kind: "split", layout: null, parts: parts.slice(0, MAX_SPLIT - (withCurrent ? 1 : 0)), withCurrent, strong: true };
  }
  // " - " with spaces on both sides, so "e-mail" or "2026-11-29" don't count.
  if (/\S\s+-\s+\S/.test(text)) {
    const parts = text.split(/\s+-\s+/).map(p => p.trim()).filter(Boolean);
    if (parts.length >= 2 && parts.length <= MAX_SPLIT) {
      return { kind: "split", layout: "hsep", parts, withCurrent: false, strong: false };
    }
  }
  return null;
}

export function layoutFor(spec, count) {
  return count > 2 ? "grid" : spec.layout ?? "vsep";
}

// Section: quicklinks

let links = [];
let loading = null;

// Reads bookmark keywords and engine aliases again. Cheap; call on open.
export function load() {
  loading ??= (async () => {
    const found = [];
    try {
      const db = await lazy.PlacesUtils.promiseDBConnection();
      const rows = await db.executeCached(`
        SELECT k.keyword, k.post_data, h.url,
               (SELECT title FROM moz_bookmarks b WHERE b.fk = h.id AND b.type = 1 AND title <> '' LIMIT 1) AS title
        FROM moz_keywords k JOIN moz_places h ON h.id = k.place_id`);
      for (const row of rows) {
        // POST keywords are rare and need a body built from the form; skip them.
        if (row.getResultByName("post_data")) continue;
        const url = row.getResultByName("url");
        found.push({
          keyword: row.getResultByName("keyword").toLowerCase(),
          name: row.getResultByName("title") || url.replace(/^https?:\/\/(www\.)?/, "").split(/[/?#]/)[0],
          kind: "bookmark",
          url,
          user: true,
          needsArg: /%s/i.test(url),
        });
      }
    } catch (error) {
      logError("can't read bookmark keywords", error);
    }
    try {
      const service = searchService();
      const engines = (await service.getVisibleEngines?.()) ?? [];
      for (const engine of engines) {
        const user = engine.alias ? [engine.alias] : [];
        const all = new Set([...user, ...(engine.aliases ?? [])].map(a => a.toLowerCase()));
        for (const alias of all) {
          const keyword = alias.replace(/^@/, "");
          if (!keyword || found.some(f => f.keyword === keyword)) continue;
          found.push({ keyword, name: engine.name, kind: "engine", engine, user: user.map(a => a.toLowerCase()).includes(alias), needsArg: true });
        }
      }
    } catch (error) {
      logError("can't read search engine aliases", error);
    }
    links = found;
    loading = null;
    return found;
  })();
  return loading;
}

function searchService() {
  try {
    return ChromeUtils.importESModule("moz-src:///toolkit/components/search/SearchService.sys.mjs").SearchService;
  } catch {
    return Services.search;
  }
}

export function all() {
  return links;
}

// "gh mantra" -> { link, arg: "mantra" }. The keyword must be the whole
// first word. Returns null when no quicklink has that keyword.
export function matchLink(query) {
  const m = /^(\S+)(?:\s+(.*))?$/.exec(query.trim());
  if (!m) return null;
  const link = links.find(l => l.keyword === m[1].toLowerCase());
  return link ? { link, arg: (m[2] ?? "").trim() } : null;
}

// Quicklinks whose keyword starts with what is typed, for completion.
// Site searches also match by name ("you" finds YouTube).
export function linksStartingWith(word) {
  const w = word.toLowerCase();
  if (!w) return [];
  return links.filter(l => l.keyword !== w && (l.keyword.startsWith(w) || (l.needsArg && w.length > 1 && l.name.toLowerCase().startsWith(w))));
}

// Section: site search

// A site search for an engine from Firefox's list. site: a host, for
// "search this site" with an engine that doesn't know the site (the
// search gets "site:host" in front).
export function engineLink(engine, site = null, origin = null) {
  const alias = (engine.alias || engine.aliases?.[0] || "").replace(/^@/, "").toLowerCase();
  return { keyword: alias, name: site ?? engine.name, kind: "engine", engine, site, origin, user: true, needsArg: true };
}

// The site a search goes to, so history can be narrowed to it.
export function linkHost(link) {
  if (link.site) return link.site.replace(/^www\./, "").toLowerCase();
  if (link.kind === "engine") return hostOf(link.engine.getSubmission("x")?.uri.spec ?? "");
  return hostOf(link.url.replace(/%s/gi, "x"));
}

// The engine whose searches go to this host, or null.
export async function engineForHost(host) {
  const want = host.replace(/^www\./, "").toLowerCase();
  if (!want) return null;
  try {
    const engines = (await searchService().getVisibleEngines?.()) ?? [];
    return engines.find(e => hostOf(e.getSubmission("x")?.uri.spec ?? "") === want) ?? null;
  } catch {
    return null;
  }
}

// { url, postData } or null when the link can't be filled (no engine
// submission). The clipboard is only read here, when the link runs.
export function fill(link, arg) {
  if (link.kind === "engine") {
    const submission = link.engine.getSubmission(link.site ? `site:${link.site} ${arg}` : arg);
    return submission ? { url: submission.uri.spec, postData: submission.postData } : null;
  }
  let url = link.url;
  if (/\{clipboard\}/i.test(url)) url = url.replace(/\{clipboard\}/gi, encodeURIComponent(readClipboard()));
  url = url.replace(/%s/g, encodeURIComponent(arg)).replace(/%S/g, arg);
  return { url, postData: null };
}

// The site's main page, for a site search with no text.
export function home(link) {
  try {
    if (link.origin) return `${link.origin}/`;
    if (link.site) return `https://${link.site}/`;
    const url = link.kind === "engine" ? link.engine.getSubmission("x")?.uri.spec : link.url;
    const u = new URL(url);
    return /^https?:$/.test(u.protocol) ? `${u.origin}/` : null;
  } catch {
    return null;
  }
}

export function readClipboard() {
  try {
    const trans = Cc["@mozilla.org/widget/transferable;1"].createInstance(Ci.nsITransferable);
    trans.init(null);
    trans.addDataFlavor("text/plain");
    Services.clipboard.getData(trans, Services.clipboard.kGlobalClipboard);
    const out = {};
    trans.getTransferData("text/plain", out);
    return out.value?.QueryInterface(Ci.nsISupportsString).data ?? "";
  } catch {
    return "";
  }
}

// Section: what a part names

const hostOf = url => {
  try {
    return new URL(url).host.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
};

function tabFor(win, term, taken) {
  const t = term.toLowerCase();
  const tabs = Sources.tabs(win)
    .map(entry => entry.tab)
    .filter(tab => !taken.has(tab) && !tab.hasAttribute("zen-essential") && !tab.hasAttribute("zen-empty-tab") && !tab.closing);
  const byHost = tabs.filter(tab => hostOf(Sources.tabUrl(tab)).includes(t));
  const byTitle = tabs.filter(tab => (tab.label || "").toLowerCase().includes(t));
  const pick = list => list.sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))[0] ?? null;
  return pick(byHost) ?? pick(byTitle);
}

// What a part names, without waiting: a quicklink, a URL or an open tab.
// Returns { tab, title } | { url, title, postData } | null.
export function resolveNow(win, term, taken = new Set(), { tabs = true } = {}) {
  const quick = matchLink(term);
  if (quick && (quick.arg || !quick.link.needsArg)) {
    const filled = fill(quick.link, quick.arg);
    if (filled) return { ...filled, title: quick.arg ? `${quick.link.name}: ${quick.arg}` : quick.link.name };
  }
  const url = Sources.fixupUrl(term);
  if (url) return { url, title: url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "") };
  if (tabs) {
    const tab = tabFor(win, term, taken);
    if (tab) return { tab, title: tab.label };
  }
  return null;
}

// Also looks in history, then falls back to a web search.
export async function resolve(win, term, taken = new Set(), options = {}) {
  const now = resolveNow(win, term, taken, options);
  if (now) return now;
  try {
    const rows = await Sources.searchPlaces(term, null, 10);
    const t = term.toLowerCase();
    const row = rows.find(r => hostOf(r.url).includes(t)) ?? rows[0];
    if (row) return { url: row.url, title: row.title || row.url };
  } catch (error) {
    logError("quick split history lookup failed", error);
  }
  const engine = Sources.cachedEngine() ?? (await Sources.defaultEngine());
  const submission = engine?.getSubmission(term);
  if (submission) return { url: submission.uri.spec, postData: submission.postData, title: `${engine.name}: ${term}` };
  return null;
}

export async function resolveAll(win, spec) {
  // "| a" already has the current tab; "a | b" may name it.
  const taken = new Set(spec.withCurrent ? [win.gBrowser.selectedTab] : []);
  const out = [];
  for (const part of spec.parts) {
    const found = await resolve(win, part, taken);
    if (found?.tab) taken.add(found.tab);
    out.push(found);
  }
  return out;
}

// Opens the split. resolved: from resolveAll. Returns an error message or null.
export function openSplit(win, spec, resolved, splitTabs) {
  const { gBrowser } = win;
  const tabs = spec.withCurrent ? [gBrowser.selectedTab] : [];
  for (const found of resolved) {
    if (!found) continue;
    if (found.tab) tabs.push(found.tab);
    else tabs.push(gBrowser.addTrustedTab(found.url, { postData: found.postData ?? null, inBackground: true }));
  }
  const zw = win.gZenWorkspaces;
  const active = zw?.activeWorkspace;
  const away = tabs.filter(t => !t.hasAttribute("zen-essential") && t.getAttribute("zen-workspace-id") !== active);
  if (zw && active && away.length) zw.moveTabsToWorkspace(away, active);
  return splitTabs(win, tabs, layoutFor(spec, tabs.length));
}

// Opens url in Glance over the current tab.
export function openGlance(win, url) {
  const glance = win.gZenGlanceManager;
  if (!glance?.openGlance) return "Glance is not available";
  const panels = win.windowUtils.getBoundsWithoutFlushing(win.gBrowser.tabpanels);
  const size = 40;
  glance.openGlance({
    url,
    clientX: panels.width / 2 - size / 2,
    clientY: panels.height / 2 - size / 2,
    width: size,
    height: size,
    triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
  });
  return null;
}

// Section: calculator

// Numbers, + - * / % ^, parentheses, unary minus. "%" is the remainder.
// Returns the value, or null when the text isn't a sum. Plain numbers
// return null: at least one operator is needed.
export function calc(text) {
  const src = text.trim().replace(/[×x]/g, "*").replace(/÷/g, "/").replace(/,/g, "");
  if (!/^[\d\s.+\-*/%^()e]+$/i.test(src) || !/\d/.test(src)) return null;
  // A date, not a sum.
  if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(src)) return null;
  const tokens = src.match(/\d*\.?\d+(?:e[+-]?\d+)?|\*\*|[+\-*/%^()]/gi);
  if (!tokens || tokens.join("") !== src.replace(/\s+/g, "")) return null;
  // A binary operator: one right after a number or ")". "-5" alone isn't a sum.
  const isOp = t => /^(\*\*|[+\-*/%^])$/.test(t);
  if (!tokens.some((t, j) => j > 0 && isOp(t) && !isOp(tokens[j - 1]) && tokens[j - 1] !== "(")) return null;
  let i = 0;
  const peek = () => tokens[i];
  const next = () => tokens[i++];
  const expr = () => {
    let value = term();
    while (peek() === "+" || peek() === "-") value = next() === "+" ? value + term() : value - term();
    return value;
  };
  const term = () => {
    let value = power();
    while (["*", "/", "%"].includes(peek())) {
      const op = next();
      const right = power();
      value = op === "*" ? value * right : op === "/" ? value / right : value % right;
    }
    return value;
  };
  const power = () => {
    const base = unary();
    if (peek() === "^" || peek() === "**") {
      next();
      return base ** power();
    }
    return base;
  };
  const unary = () => {
    if (peek() === "-") {
      next();
      return -unary();
    }
    if (peek() === "+") {
      next();
      return unary();
    }
    return atom();
  };
  const atom = () => {
    const t = next();
    if (t === "(") {
      const value = expr();
      if (next() !== ")") throw new Error("missing )");
      return value;
    }
    const n = Number(t);
    if (t === undefined || Number.isNaN(n)) throw new Error("bad number");
    return n;
  };
  try {
    const value = expr();
    if (i !== tokens.length || !Number.isFinite(value)) return null;
    return value;
  } catch {
    return null;
  }
}

export function formatNumber(value) {
  const rounded = Math.round(value * 1e10) / 1e10;
  return Math.abs(rounded) >= 1e15 || (rounded !== 0 && Math.abs(rounded) < 1e-6)
    ? rounded.toExponential(6).replace(/\.?0+e/, "e")
    : String(rounded);
}
