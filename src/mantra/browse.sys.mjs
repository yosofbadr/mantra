// Lists the palette can search besides tabs, history and bookmarks:
// recently closed tabs and windows, downloads, about: pages, extensions and
// containers. Each *Row function returns a palette pick row (see
// Palette#rowItem). ctx is { win, copy(text), toast(text), refresh() }.
// No network code. "Retry download" asks Firefox to download again, and only
// when the user picks it.

import * as Sources from "./palette/sources.sys.mjs";

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function ago(ms) {
  if (!ms) return "";
  const minutes = Math.max(0, Math.round((Date.now() - ms) / 60000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 1440) return `${Math.round(minutes / 60)} h ago`;
  return `${Math.round(minutes / 1440)} d ago`;
}

function shortUrl(url) {
  return (url || "").replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
}

// Section: recently closed tabs and windows

// Closed tabs of this window, newest first. SessionStore indexes shift as
// tabs close and reopen, so rows keep closedId and look the index up again.
export function closedTabs(win) {
  let data = [];
  try {
    data = win.SessionStore.getClosedTabDataForWindow(win);
  } catch {}
  return data.map(item => {
    const entries = item.state?.entries ?? [];
    const entry = entries[(item.state?.index ?? entries.length) - 1] ?? entries.at(-1);
    return {
      closedId: item.closedId,
      title: item.title || entry?.title || entry?.url || "Tab",
      url: entry?.url ?? "",
      closedAt: item.closedAt,
      image: item.image,
      ws: item.state?.zenWorkspace ?? null,
    };
  });
}

function closedTabIndex(win, closedId) {
  return win.SessionStore.getClosedTabDataForWindow(win).findIndex(item => item.closedId === closedId);
}

export async function reopenClosedTab(win, closedId) {
  const index = closedTabIndex(win, closedId);
  if (index < 0) return false;
  const tab = win.SessionStore.undoCloseTab(win, index);
  if (tab) await Sources.switchToTab(win, tab);
  return true;
}

export function forgetClosedTab(win, closedId) {
  const index = closedTabIndex(win, closedId);
  if (index >= 0) win.SessionStore.forgetClosedTab(win, index);
}

export function closedWindows(win) {
  let data = [];
  try {
    data = win.SessionStore.getClosedWindowData();
  } catch {}
  return data.map(item => ({
    closedId: item.closedId,
    title: item.title || "Window",
    tabs: item.tabs?.length ?? 0,
    closedAt: item.closedAt,
  }));
}

function closedWindowIndex(win, closedId) {
  return win.SessionStore.getClosedWindowData().findIndex(item => item.closedId === closedId);
}

export function reopenClosedWindow(win, closedId) {
  const index = closedWindowIndex(win, closedId);
  if (index >= 0) win.SessionStore.undoCloseWindow(index);
}

export function forgetClosedWindow(win, closedId) {
  const index = closedWindowIndex(win, closedId);
  if (index >= 0) win.SessionStore.forgetClosedWindow(index);
}

function workspaceName(win, id) {
  return id ? win.gZenWorkspaces?.getWorkspaces?.()?.find(ws => ws.uuid === id)?.name ?? "" : "";
}

export function closedTabRow(ctx, closed) {
  const { win } = ctx;
  const ws = workspaceName(win, closed.ws);
  return {
    key: `closed:${closed.closedId}`,
    kind: "closed",
    title: closed.title,
    sub: shortUrl(closed.url),
    subText: closed.url ? Sources.siteOf(closed.url) : "",
    icon: closed.image || (closed.url ? Sources.pageIcon(closed.url) : undefined),
    glyph: "↺",
    acc: ago(closed.closedAt),
    pv: {
      url: closed.url,
      meta: [["Closed", ago(closed.closedAt)], ["Workspace", ws]],
    },
    actions: [
      { label: "Reopen tab", hint: "↵", run: () => reopenClosedTab(win, closed.closedId) },
      { label: "Open a copy in this tab", hint: "⌘↵", run: () => closed.url && Sources.openUrl(win, closed.url, "current") },
      { label: "Copy URL", run: () => ctx.copy(closed.url) },
      { label: "Remove from closed tabs", keep: true, run: () => forgetClosedTab(win, closed.closedId) },
    ],
  };
}

export function closedWindowRow(ctx, closed) {
  const { win } = ctx;
  return {
    key: `closedwin:${closed.closedId}`,
    kind: "closed",
    title: closed.title,
    sub: `window, ${plural(closed.tabs, "tab")}`,
    glyph: "▢",
    acc: ago(closed.closedAt),
    pv: { meta: [["Kind", "Closed window"], ["Tabs", String(closed.tabs)], ["Closed", ago(closed.closedAt)]] },
    actions: [
      { label: "Reopen window", hint: "↵", run: () => reopenClosedWindow(win, closed.closedId) },
      { label: "Remove from closed windows", keep: true, run: () => forgetClosedWindow(win, closed.closedId) },
    ],
  };
}

// Section: downloads

async function downloadList() {
  const { Downloads } = ChromeUtils.importESModule("resource://gre/modules/Downloads.sys.mjs");
  return Downloads.getList(Downloads.ALL);
}

// Newest first.
export async function downloads() {
  const list = await downloadList();
  const all = await list.getAll();
  return all.sort((a, b) => (b.startTime?.getTime?.() ?? 0) - (a.startTime?.getTime?.() ?? 0));
}

function fileName(path) {
  return path ? path.split(/[\\/]/).pop() : "";
}

function bytes(n) {
  if (!n || n < 0) return "";
  const units = ["B", "KB", "MB", "GB"];
  let i = 0;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i++;
  }
  return `${n.toFixed(i && n < 10 ? 1 : 0)} ${units[i]}`;
}

export function downloadState(d) {
  if (d.succeeded) return d.target?.exists === false ? "file deleted" : "done";
  if (d.error) return "failed";
  if (d.canceled) return "canceled";
  if (d.stopped) return "paused";
  return d.hasProgress ? `${d.progress}%` : "downloading";
}

// list: the array the pick step shows, so "Remove from list" can drop the
// row before the palette draws again.
export function downloadRow(ctx, d, list) {
  const path = d.target?.path ?? "";
  const name = fileName(path) || shortUrl(d.source?.url) || "Download";
  const state = downloadState(d);
  const started = d.startTime?.getTime?.() ?? 0;
  const ext = /\.([a-z0-9]{1,8})$/i.exec(name)?.[1] ?? "";
  const done = state === "done";
  const actions = [];
  if (done) actions.push({ label: "Open file", hint: "↵", run: () => d.launch() });
  if (path && state !== "file deleted") actions.push({ label: "Show in Finder", hint: done ? "⌘↵" : "↵", run: () => d.showContainingDirectory() });
  if (state === "failed" || state === "canceled" || state === "paused") {
    actions.push({ label: state === "paused" ? "Resume download" : "Retry download", keep: true, run: () => d.start() });
  }
  if (!d.stopped) actions.push({ label: "Cancel download", keep: true, danger: true, run: () => d.cancel() });
  actions.push(
    { label: "Copy download URL", run: () => ctx.copy(d.source?.url ?? "") },
    { label: "Copy file path", run: () => ctx.copy(path) },
    {
      label: "Remove from list",
      keep: true,
      run: async () => {
        const index = list.indexOf(d);
        if (index >= 0) list.splice(index, 1);
        await (await downloadList()).remove(d);
        ctx.refresh();
      },
    },
  );
  return {
    key: `dl:${path || d.source?.url}:${started}`,
    kind: "dl",
    title: name,
    sub: shortUrl(d.source?.url),
    icon: ext ? `moz-icon://.${ext}?size=16` : undefined,
    glyph: "↓",
    acc: done ? ago(started) : state,
    pv: {
      title: name,
      url: d.source?.url,
      meta: [["State", state], ["Size", bytes(d.totalBytes || d.target?.size)], ["Saved to", path], ["Started", ago(started)]],
    },
    actions,
  };
}

// Section: about: pages

// Short descriptions. Pages listed here come first, in this order.
const ABOUT_INFO = {
  config: "Advanced preferences",
  preferences: "Settings",
  addons: "Extensions and themes",
  downloads: "Downloads",
  processes: "Task manager: CPU and memory per tab",
  unloads: "Tab unloading and memory",
  memory: "Memory reports, free memory",
  profiles: "Profiles",
  support: "Troubleshooting information",
  debugging: "Debug extensions and service workers",
  logins: "Saved passwords",
  networking: "Network: DNS, sockets, HTTP",
  serviceworkers: "Registered service workers",
  certificate: "Certificate viewer",
  protections: "Tracking protection report",
  policies: "Enterprise policies",
  compat: "Web compatibility fixes",
  webrtc: "WebRTC connections",
  cache: "Network cache",
  logging: "Logging",
  profiling: "Profiler settings",
  telemetry: "Telemetry data",
  translations: "Translations",
  keyboard: "Keyboard shortcuts",
  buildconfig: "Build configuration",
  about: "List of about: pages",
};
const ABOUT_SKIP = new Set(["blank", "logo", "robots", "mozilla", "credits", "rights", "license", "home", "newtab", "welcome", "privatebrowsing", "firefoxview", "sync-log", "loginsimportreport", "checkerboard", "url-classifier", "webauthn", "studies", "pdf"]);

let aboutCache = null;

// The pages about:about lists (it hides the rest), useful ones first.
export function aboutPages() {
  if (aboutCache) return aboutCache;
  const prefix = "@mozilla.org/network/protocol/about;1?what=";
  const names = [];
  for (const contract of Object.keys(Cc)) {
    if (!contract.startsWith(prefix)) continue;
    const name = contract.slice(prefix.length);
    if (!name || ABOUT_SKIP.has(name)) continue;
    try {
      const module = Cc[contract].getService(Ci.nsIAboutModule);
      const flags = module.getURIFlags(Services.io.newURI(`about:${name}`));
      if (flags & Ci.nsIAboutModule.HIDE_FROM_ABOUTABOUT) continue;
    } catch {
      continue;
    }
    names.push(name);
  }
  const order = Object.keys(ABOUT_INFO);
  const rank = name => (order.includes(name) ? order.indexOf(name) : order.length);
  names.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  aboutCache = names.map(name => ({ name, url: `about:${name}`, info: ABOUT_INFO[name] ?? "" }));
  return aboutCache;
}

export function aboutRow(ctx, page) {
  const { win } = ctx;
  return {
    key: `about:${page.name}`,
    kind: "page",
    title: page.url,
    sub: page.info,
    glyph: "⚙",
    pv: { title: page.url, meta: [["Page", page.info]] },
    actions: [
      { label: "Open in new tab", hint: "↵", run: () => Sources.openUrl(win, page.url, "tab") },
      { label: "Open in this tab", hint: "⌘↵", run: () => Sources.openUrl(win, page.url, "current") },
      { label: "Copy URL", run: () => ctx.copy(page.url) },
    ],
  };
}

// Section: extensions

function addonManager() {
  return ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs").AddonManager;
}

// Extensions the user installed. Hidden and built-in ones are left out.
export async function extensions() {
  const list = await addonManager().getAddonsByTypes(["extension"]);
  return list.filter(a => !a.hidden && !a.isBuiltin && !a.isSystem).sort((a, b) => a.name.localeCompare(b.name));
}

export function extensionRow(ctx, addon) {
  const { win } = ctx;
  const detail = `addons://detail/${encodeURIComponent(addon.id)}`;
  const AM = addonManager();
  const actions = [
    {
      label: addon.isActive ? "Turn off" : "Turn on",
      hint: "↵",
      keep: true,
      run: async () => {
        const on = !addon.isActive;
        await (on ? addon.enable() : addon.disable());
        ctx.toast(`${addon.name} ${on ? "on" : "off"}`);
        ctx.refresh();
      },
    },
  ];
  if (addon.isActive && addon.optionsURL) {
    actions.push({
      label: "Open its settings",
      hint: "⌘↵",
      run: () => (addon.optionsType === AM.OPTIONS_TYPE_TAB
        ? Sources.openUrl(win, addon.optionsURL, "tab")
        : win.BrowserAddonUI.openAddonsMgr(`${detail}/preferences`)),
    });
  }
  actions.push(
    { label: "Manage in Add-ons", run: () => win.BrowserAddonUI.openAddonsMgr(detail) },
    { label: "Copy extension id", run: () => ctx.copy(addon.id) },
    { label: "Remove…", danger: true, run: () => win.BrowserAddonUI.removeAddon(addon.id) },
  );
  return {
    key: `ext:${addon.id}`,
    kind: "ext",
    title: addon.name,
    sub: addon.isActive ? "" : "off",
    icon: addon.iconURL || undefined,
    glyph: "⧉",
    acc: addon.isActive ? "on" : "off",
    pv: { title: addon.name, meta: [["State", addon.isActive ? "on" : "off"], ["Version", addon.version], ["Id", addon.id]] },
    actions,
  };
}

// Section: containers

const CONTAINER_COLORS = {
  blue: "#37adff", turquoise: "#00c79a", green: "#51cd00", yellow: "#ffcb00",
  orange: "#ff9f00", red: "#ff613d", pink: "#ff4bda", purple: "#af51f5",
};

export function containers(win) {
  const service = win.ContextualIdentityService;
  if (!service || !Services.prefs.getBoolPref("privacy.userContext.enabled", false)) return [];
  return service.getPublicIdentities().map(identity => ({
    id: identity.userContextId,
    name: service.getUserContextLabel(identity.userContextId),
    color: CONTAINER_COLORS[identity.color] ?? "",
  }));
}

export function containerRow(ctx, container) {
  const { win } = ctx;
  const newTab = () => win.openTrustedLinkIn(win.BROWSER_NEW_TAB_URL ?? "about:newtab", "tab", { userContextId: container.id });
  const reopen = () => {
    const current = win.gBrowser.selectedTab;
    const tab = win.gBrowser.addTrustedTab(Sources.tabUrl(current), { userContextId: container.id, index: current._tPos + 1 });
    win.gBrowser.selectedTab = tab;
  };
  return {
    key: `container:${container.id}`,
    kind: "opt",
    title: container.name,
    glyph: "▣",
    acc: "container",
    color: container.color,
    actions: [
      { label: `New tab in ${container.name}`, hint: "↵", run: newTab },
      { label: `Reopen this tab in ${container.name}`, hint: "⌘↵", run: reopen },
    ],
  };
}
