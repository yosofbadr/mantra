// Mantra palette data: open tabs in every workspace, workspaces,
// history and bookmarks from the local Places database, and actions on them.
// History and bookmarks are read through Firefox's read-only database
// connection. No network code: the only pages loaded are ones you pick, and
// a web search goes to your default search engine only when you pick it.

import { logError } from "../health.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  PlacesUtils: "resource://gre/modules/PlacesUtils.sys.mjs",
});

// Section: tabs and workspaces

export function workspaces(win) {
  const zw = win.gZenWorkspaces;
  if (!zw || zw.privateWindowOrDisabled) return [];
  let list = [];
  try {
    list = zw.getWorkspaces() || [];
  } catch {
    return [];
  }
  return list.map(ws => ({
    id: ws.uuid,
    name: ws.name || "Workspace",
    icon: ws.icon || "",
    color: zw.workspaceElement?.(ws.uuid)?.style.getPropertyValue("--zen-primary-color") || "",
    active: ws.uuid === zw.activeWorkspace,
  }));
}

// Every real tab in this window, in sidebar order, with its workspace.
export function tabs(win) {
  const byId = new Map(workspaces(win).map(ws => [ws.id, ws]));
  const out = [];
  // gBrowser.tabs only holds the workspace on screen. Zen keeps the full
  // list in allStoredTabs.
  let all = null;
  try {
    all = win.gZenWorkspaces?.allStoredTabs;
  } catch {
    all = null;
  }
  if (!all?.length) all = win.gBrowser.tabs;
  for (const tab of all) {
    if (tab.closing || tab.hasAttribute("zen-empty-tab") || tab.hasAttribute("zen-glance-tab")) continue;
    const essential = tab.hasAttribute("zen-essential");
    const ws = essential ? null : byId.get(tab.getAttribute("zen-workspace-id")) ?? null;
    out.push({ tab, essential, ws });
  }
  return out;
}

export function tabUrl(tab) {
  return tab.linkedBrowser?.currentURI?.spec || "";
}

// Shows a tab that may live in another workspace. Zen first selects that
// workspace's last tab, then we select the one you picked.
export async function switchToTab(win, tab) {
  if (!tab || tab.closing || !tab.isConnected) return false;
  const zw = win.gZenWorkspaces;
  const wsId = tab.getAttribute("zen-workspace-id");
  if (zw && wsId && !tab.hasAttribute("zen-essential") && wsId !== zw.activeWorkspace) {
    await zw.changeWorkspaceWithID(wsId);
    if (zw.activeWorkspace !== wsId || tab.closing || !tab.isConnected) return false;
  }
  win.gBrowser.selectedTab = tab;
  return true;
}

export async function switchWorkspace(win, id) {
  await win.gZenWorkspaces?.changeWorkspaceWithID(id);
}

export function moveTab(win, tab, workspaceId) {
  win.gZenWorkspaces?.moveTabToWorkspace(tab, workspaceId);
}

// Shows `other` next to the selected tab in a split view. A tab from
// another workspace moves into this one first.
export function splitWithSelected(win, other, layout = "vsep") {
  const current = win.gBrowser.selectedTab;
  if (!other || other === current) return "That is the tab you're on";
  if (current.hasAttribute("zen-essential") || other.hasAttribute("zen-essential")) {
    return "Zen can't split essential tabs";
  }
  const zw = win.gZenWorkspaces;
  const active = zw?.activeWorkspace;
  if (zw && active && other.getAttribute("zen-workspace-id") !== active) moveTab(win, other, active);
  win.gZenViewSplitter?.splitTabs([current, other], layout, 1);
  return null;
}

export function iconForTab(win, tab) {
  const image = win.gBrowser.getIcon(tab) || "";
  // Icons already in memory or in the local favicon store. A plain http
  // icon URL would make a new request, so look it up by page instead.
  if (/^(data|chrome|resource|page-icon|moz-remote-image|blob):/.test(image)) return image;
  const url = tabUrl(tab);
  return /^https?:/.test(url) ? pageIcon(url) : "";
}

export function pageIcon(url) {
  return "page-icon:" + url;
}

// Section: opening pages

export function fixupUrl(text) {
  const value = text.trim();
  if (!value || /\s/.test(value)) return null;
  const looksLikeUrl =
    /^[a-z][a-z0-9+.-]*:\/\//i.test(value) ||
    /^(about|view-source|file):/i.test(value) ||
    /^(localhost|\[[0-9a-f:]+\]|[\w-]+(\.[\w-]+)+)(:\d+)?([/?#]\S*)?$/i.test(value);
  if (!looksLikeUrl) return null;
  try {
    return Services.uriFixup.getFixupURIInfo(value, Ci.nsIURIFixup.FIXUP_FLAG_FIX_SCHEME_TYPOS).preferredURI?.spec ?? null;
  } catch {
    return null;
  }
}

// where: "tab" (new tab, shown), "current", or "split" (new tab beside the
// selected one). allowCopy returns the created tab so callers can mark it
// exempt from duplicate reuse.
export function openUrl(win, url, where = "tab", postData = null, { allowCopy = false } = {}) {
  if (where === "split") {
    const tab = win.gBrowser.addTrustedTab(url, { postData });
    const error = splitWithSelected(win, tab);
    if (error) win.gBrowser.selectedTab = tab;
    return tab;
  }
  if (where === "tab" && allowCopy) {
    const tab = win.gBrowser.addTrustedTab(url, {
      postData,
      inBackground: false,
      relatedToCurrent: true,
      userContextId: win.gBrowser.selectedTab?.userContextId ?? 0,
    });
    win.gBrowser.selectedTab = tab;
    return tab;
  }
  win.openTrustedLinkIn(url, where, { postData, inBackground: false });
  return null;
}

function searchService() {
  try {
    return ChromeUtils.importESModule("moz-src:///toolkit/components/search/SearchService.sys.mjs").SearchService;
  } catch {
    return Services.search;
  }
}

let engine = null;
export async function defaultEngine() {
  try {
    const service = searchService();
    engine = (await service.getDefault?.()) ?? service.defaultEngine ?? null;
  } catch (error) {
    logError("can't read the default search engine", error);
  }
  return engine;
}

// True for a results page of an installed search engine, such as an old
// Google search in history.
export function isSearchPage(url) {
  for (const service of [Services.search, searchService()]) {
    try {
      if (service?.parseSubmissionURL?.(url)?.engine) return true;
    } catch {}
  }
  return false;
}

// The site name without "www.", or "" when the URL has none.
export function hostOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}

// The engine read last time, so results can show its name without waiting.
export function cachedEngine() {
  return engine;
}

export function webSearch(win, text, where = "tab") {
  if (!engine) return false;
  const submission = engine.getSubmission(text);
  if (!submission) return false;
  openUrl(win, submission.uri.spec, where, submission.postData);
  return true;
}

export function copy(text) {
  Cc["@mozilla.org/widget/clipboardhelper;1"].getService(Ci.nsIClipboardHelper).copyString(text);
}

// Section: history and bookmarks

function likePattern(word) {
  return "%" + word.replace(/[/%_]/g, "/$&") + "%";
}

// scope: null (both), "#" (history only) or "*" (bookmarks only).
// host: only pages on this site (with or without "www."). Every word must
// appear in the title or the URL. Returns up to `limit` rows:
// { url, title, visits, lastVisit (ms), frecency, bookmarked }.
export async function searchPlaces(query, scope = null, limit = 30, host = null) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 6);
  // Sqlite.sys.mjs refuses LIKE with literal text, so every pattern is bound.
  const params = { limit, place: "place:%", js: "javascript:%", data: "data:%", ext: "moz-extension:%" };
  const where = [
    "h.hidden = 0",
    "h.url NOT LIKE :place",
    "h.url NOT LIKE :js",
    "h.url NOT LIKE :data",
    "h.url NOT LIKE :ext",
  ];
  if (host) {
    // moz_places keeps the host reversed, with a dot at the end.
    const rev = h => [...h].reverse().join("") + ".";
    params.r1 = rev(host);
    params.r2 = rev(`www.${host}`);
    where.push("h.rev_host IN (:r1, :r2)");
  }
  if (scope === "*") where.push("b.fk IS NOT NULL");
  else if (scope === "#") where.push("h.visit_count > 0");
  else where.push("(h.visit_count > 0 OR b.fk IS NOT NULL)");
  words.forEach((word, i) => {
    params[`w${i}`] = likePattern(word);
    where.push(`(COALESCE(b.title, h.title, '') LIKE :w${i} ESCAPE '/' OR h.url LIKE :w${i} ESCAPE '/')`);
  });
  const order = words.length
    ? "h.frecency DESC"
    : scope === "*" ? "b.added DESC" : "h.last_visit_date DESC";
  const sql = `
    SELECT h.url, COALESCE(NULLIF(b.title, ''), h.title) AS title, h.visit_count AS visits,
           h.last_visit_date AS last_visit, h.frecency, b.fk IS NOT NULL AS bookmarked
    FROM moz_places h
    LEFT JOIN (SELECT fk, MAX(title) AS title, MAX(dateAdded) AS added
               FROM moz_bookmarks WHERE type = 1 GROUP BY fk) b ON b.fk = h.id
    WHERE ${where.join(" AND ")}
    ORDER BY ${order}
    LIMIT :limit`;
  const db = await lazy.PlacesUtils.promiseDBConnection();
  const rows = await db.executeCached(sql, params);
  return rows.map(row => ({
    url: row.getResultByName("url"),
    title: row.getResultByName("title") || "",
    visits: row.getResultByName("visits") || 0,
    lastVisit: Math.floor((row.getResultByName("last_visit") || 0) / 1000),
    frecency: row.getResultByName("frecency") || 0,
    bookmarked: !!row.getResultByName("bookmarked"),
  }));
}

// Removes every visit to url from history. A bookmark for it stays.
export async function deleteHistory(url) {
  await lazy.PlacesUtils.history.remove(url);
}

// Section: tab thumbnails

// A small picture of a tab's page, drawn from memory. Only for tabs that
// are loaded. Resolves to an ImageBitmap or null.
export async function snapshot(tab, width) {
  const browser = tab.linkedBrowser;
  if (!tab.linkedPanel || tab.hasAttribute("pending") || !browser) return null;
  const wgp = browser.browsingContext?.currentWindowGlobal;
  if (!wgp) return null;
  try {
    // ownerGlobal is undefined from this module, so go through the document.
    const win = browser.ownerDocument.defaultView;
    const fullWidth = browser.getBoundingClientRect().width || win.innerWidth;
    const scale = Math.min(1, width / Math.max(1, fullWidth)) * (win.devicePixelRatio || 1);
    return await wgp.drawSnapshot(null, scale, "white");
  } catch {
    return null;
  }
}

// What a row shows under its title: just the site. The full address stays
// in the preview, and search still matches it.
export function siteOf(url) {
  try {
    const u = new URL(url);
    if (u.protocol === "http:" || u.protocol === "https:") return u.hostname.replace(/^www\./, "");
    if (u.protocol === "about:") return url.replace(/[?#].*$/, "");
    if (u.protocol === "data:") return "";
    return u.protocol.replace(/:$/, "");
  } catch {
    return url;
  }
}
