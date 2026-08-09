// Tasks: memory and CPU per tab, from the same data as about:processes.
//
// ChromeUtils.requestProcInfo() gives each process its CPU time and memory,
// and lists the pages it holds. A page's outer window id maps it back to its
// tab. CPU % is the CPU time a process used since the last sample, over the
// wall time between them, so the first sample has no CPU % yet. Tabs from the
// same site can share a process; their numbers can't be split, so each of
// those rows shows the shared total and says so.

let last = null; // { at, cpu: Map(pid -> ns) }

// One sample. Returns { tabs, browser, total, unloaded } where
//   tabs:    [{ tab, mem, cpu, shared }] busiest first (cpu is null on the
//            first sample)
//   browser: [{ id, title, sub, mem, cpu }] Zen itself, graphics, extensions
//            and pages that aren't tabs (frames, workers)
//   total:   { mem, cpu, gpu }
export async function sample(win) {
  const info = await ChromeUtils.requestProcInfo();
  const at = Date.now();
  const prev = last;
  const cpuNow = new Map();
  const percent = (pid, ns) => {
    cpuNow.set(pid, ns);
    const before = prev?.cpu.get(pid);
    if (before === undefined || at <= prev.at) return null;
    return Math.max(0, ((ns - before) / 1e6 / (at - prev.at)) * 100);
  };

  const tabsById = new Map();
  let unloaded = 0;
  for (const tab of everyTab()) {
    if (tab.hasAttribute("pending")) {
      unloaded++;
      continue;
    }
    const id = pageId(tab);
    if (id) tabsById.set(id, tab);
  }

  const tabs = [];
  const other = { mem: 0, cpu: null, sites: new Set() };
  const exts = { mem: 0, cpu: null, names: new Set() };
  const gpu = { mem: 0, cpu: null };
  const main = { mem: info.memory, cpu: percent(info.pid, info.cpuTime) };
  const add = (box, cpu) => {
    if (cpu !== null) box.cpu = (box.cpu ?? 0) + cpu;
  };
  for (const proc of info.children) {
    const cpu = percent(proc.pid, proc.cpuTime);
    if (proc.type === "gpu") {
      gpu.mem += proc.memory;
      add(gpu, cpu);
      continue;
    }
    if (proc.type === "extension") {
      exts.mem += proc.memory;
      add(exts, cpu);
      for (const w of proc.windows) {
        try {
          const name = WebExtensionPolicy.getByHostname(w.documentURI.host)?.name;
          if (name) exts.names.add(name);
        } catch {}
      }
      continue;
    }
    const mine = [...new Set(proc.windows.map(w => tabsById.get(w.outerWindowId)).filter(Boolean))];
    if (mine.length) {
      for (const tab of mine) tabs.push({ tab, pid: proc.pid, mem: proc.memory, cpu, shared: mine.length - 1 });
      continue;
    }
    other.mem += proc.memory;
    add(other, cpu);
    const site = proc.origin?.replace(/^https?:\/\//, "").replace(/\^.*$/, "");
    if (site) other.sites.add(site);
  }
  last = { at, cpu: cpuNow };

  const rank = (a, b) => (b.cpu ?? 0) - (a.cpu ?? 0) || b.mem - a.mem;
  tabs.sort(rank);
  const browser = [
    { id: "main", title: "Zen itself", sub: "window, sidebar, mods", ...main },
    { id: "gpu", title: "Graphics", sub: "drawing pages and video", ...gpu },
  ];
  if (exts.names.size || exts.mem) browser.push({ id: "ext", title: "Extensions", sub: [...exts.names].join(", "), mem: exts.mem, cpu: exts.cpu });
  if (other.mem) browser.push({ id: "other", title: "Frames and workers", sub: [...other.sites].slice(0, 4).join(", "), mem: other.mem, cpu: other.cpu });

  const procs = [main, gpu, exts, other, ...dedupe(tabs)];
  const total = {
    mem: procs.reduce((sum, p) => sum + p.mem, 0),
    cpu: prev ? procs.reduce((sum, p) => sum + (p.cpu ?? 0), 0) : null,
    gpu: gpu.cpu,
  };
  return { tabs, browser, total, unloaded };
}

// Every tab in every window. gBrowser.tabs only has the tabs of the
// workspace on screen, so Zen's own list comes first.
function* everyTab() {
  for (const w of Services.wm.getEnumerator("navigator:browser")) {
    for (const tab of w.gZenWorkspaces?.allStoredTabs ?? w.gBrowser?.tabs ?? []) {
      if (!tab.hasAttribute("zen-empty-tab")) yield tab;
    }
  }
}

const pageId = tab => tab.linkedBrowser?.browsingContext?.currentWindowGlobal?.outerWindowId;

// Memory for one tab, counted the same way as in the list: the process
// that holds the tab's page. Returns { unloaded: true }, { mem, shared }
// where shared is how many other tabs use that process, or null.
export async function tabMemory(tab) {
  if (tab.hasAttribute("pending")) return { unloaded: true };
  const pid = tab.linkedBrowser?.browsingContext?.currentWindowGlobal?.osPid;
  if (!pid) return null;
  const info = await ChromeUtils.requestProcInfo();
  const proc = info.children.find(p => p.pid === pid);
  if (!proc) return null;
  const ids = new Set(proc.windows.map(w => w.outerWindowId));
  let shared = 0;
  for (const other of everyTab()) {
    if (other !== tab && !other.hasAttribute("pending") && ids.has(pageId(other))) shared++;
  }
  return { mem: proc.memory, shared };
}

// Tabs that share a process count once in the totals.
function dedupe(tabs) {
  const seen = new Set();
  return tabs.filter(t => !seen.has(t.pid) && seen.add(t.pid));
}

export function forget() {
  last = null;
}

export function size(bytes) {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
  return `${Math.round(bytes / 1024 ** 2)} MB`;
}

export function pct(value) {
  if (value === null || value === undefined) return "…";
  if (value >= 10) return `${Math.round(value)}%`;
  if (value >= 0.1) return `${value.toFixed(1)}%`;
  return value > 0 ? "<0.1%" : "0%";
}
