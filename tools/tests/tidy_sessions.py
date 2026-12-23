"""Tidy and sessions: stash, cleanup lists (old tabs, sites, memory),
sessions, snapshots, sort and group previews, and the duplicate notice.
Test profile only, runs in the background. Pages come from data: URLs and
a local server on 127.0.0.1, so nothing leaves the machine. Keeps
mantra.json and the saved stash, sessions and snapshots as they were and closes only the tabs it opened."""
import os, sys, tempfile, subprocess, socket
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from harness import *

def aex(js):
    return m.cmd("WebDriver:ExecuteAsyncScript", {"script": "const done = arguments[arguments.length - 1];\n(async () => {" + js + "})().then(done, e => done('ERR ' + e));", "args": []})["value"]

results = []
def check(name, ok, detail=""):
    ok = bool(ok); results.append(ok)
    print(("PASS " if ok else "FAIL ") + name, "" if ok else detail)
def typ(text):
    a = []
    for ch in text: a += [{"type": "keyDown", "value": ch}, {"type": "keyUp", "value": ch}]
    m.cmd("WebDriver:PerformActions", {"actions": [{"type": "key", "id": "kb", "actions": a}]})
    m.cmd("WebDriver:ReleaseActions", {}); time.sleep(0.6)
def close_palette():
    for _ in range(4): act(ESC)
    time.sleep(0.3)
def toast():
    return ex("const t = document.getElementById('mantra-toast'); return t && !t.hidden ? t.textContent : ''")
def until(get, ok, timeout=12):
    """Polls, so a busy Mac gets more time and a quick one doesn't wait."""
    end = time.time() + timeout
    while not ok(value := get()) and time.time() < end: time.sleep(0.15)
    return value
def clear_toast():
    ex("const t = document.getElementById('mantra-toast'); if (t) t.hidden = true")
def run(cid, wait=0.8):
    ex(f"mantra.run('{cid}')"); time.sleep(wait)
def action(name):
    cmdk(); time.sleep(0.4); typ(name); time.sleep(0.3); act(ENTER); time.sleep(1)
def rows(): return ex(state)["rows"]
def pal_open(): return ex(state)["open"]
def sel(): return ex("return gBrowser.selectedTab.label")
def labels(): return ex("return gZenWorkspaces.allStoredTabs.map(t => t.label)")
def tab_info(label):
    return ex(f"const t = gZenWorkspaces.allStoredTabs.find(t => t.label === {json.dumps(label)}); return t ? {{pending: t.hasAttribute('pending'), url: t.linkedBrowser.currentURI.spec, ws: t.getAttribute('zen-workspace-id')}} : null")

CONFIG = "ChromeUtils.importESModule('chrome://sine/content/mantra/config.sys.mjs')"
STORE = "ChromeUtils.importESModule('chrome://sine/content/mantra/store.sys.mjs')"
TIDY = "ChromeUtils.importESModule('chrome://sine/content/mantra/tidy.sys.mjs')"
OPS = "ChromeUtils.importESModule('chrome://sine/content/mantra/ops.sys.mjs')"
KEYS = ["stash", "sessions", "snapshots"]
def set_config(name, value):
    aex(f"await {CONFIG}.setConfigValue('{name}', {json.dumps(value)})"); time.sleep(0.4)
def stash_names(): return ex(f"return {TIDY}.stashes().map(s => s.name + ':' + s.tabs.map(t => t.title).join(','))")

def page(title):
    return f"data:text/html,<title>{title}</title>{title}"

# A local server for http pages (sites, duplicates). 127.0.0.1 only.
root = tempfile.mkdtemp(prefix="mantra-d1-")
for name in ["dup", "s1", "s2", "s3"]:
    open(os.path.join(root, f"{name}.html"), "w").write(f"<title>D1H {name}</title>{name}")
sock = socket.socket(); sock.bind(("127.0.0.1", 0)); PORT = sock.getsockname()[1]; sock.close()
server = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT), "--bind", "127.0.0.1", "--directory", root],
                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
BASE = f"http://127.0.0.1:{PORT}"
time.sleep(0.8)

def add(url, background=True):
    ex(f"gBrowser.addTrustedTab({json.dumps(url)}, {{inBackground: {str(background).lower()}}})")
def select(label, wait=0.5):
    ex(f"gBrowser.selectedTab = gBrowser.tabs.find(t => t.label === {json.dumps(label)})"); time.sleep(wait)
def cleanup():
    ex("gBrowser.removeTabs(gZenWorkspaces.allStoredTabs.filter(t => /^D1/.test(t.label) || t.linkedBrowser?.currentURI?.spec.includes('127.0.0.1:" + str(PORT) + "')))")
    time.sleep(0.8)

saved_config = aex(f"try {{ return await IOUtils.readUTF8({CONFIG}.configPath()); }} catch {{ return null; }}")
saved_state = ex(f"const S = {STORE}; return {{{', '.join(f'{k}: S.get({json.dumps(k)})' for k in KEYS)}}}")
ws_start = ex("return gZenWorkspaces.activeWorkspace")
ex("window.__d1sel = gBrowser.selectedTab")
time.sleep(1)
try:
    ex(f"const S = {STORE}; " + " ".join(f"S.set({json.dumps(k)}, undefined);" for k in KEYS))
    set_config("duplicates", "notify")
    for t in ["D1A", "D1B", "D1C"]: add(page(t))
    time.sleep(1.5)

    # A. Stash a tab, undo it, stash again, restore from the list.
    select("D1A"); run("tidy.stashTab")
    check("A stash closes the tab", "D1A" not in labels(), labels())
    check("A stash saved it", any(s.endswith(":D1A") for s in stash_names()), stash_names())
    check("A toast says where", toast().startswith("Stashed 1 tab in"), toast())
    ex("mantra.run('mantra.undo')"); time.sleep(1.5)
    check("A undo reopens the tab", "D1A" in labels(), labels())
    check("A undo drops the stash", stash_names() == [], stash_names())
    select("D1A"); run("tidy.stashTab")
    run("tidy.stashes")
    check("A list shows the stash", len(rows()) == 1 and pal_open(), rows())
    act(ENTER); time.sleep(1)
    info = tab_info("D1A")
    check("A restore makes an unloaded tab", info and info["pending"], info)
    check("A restored tab has its page", info and info["url"].startswith("data:"), info)
    check("A restore removes the list", stash_names() == [], stash_names())
    check("A restored tab is in this workspace", info and info["ws"] == ws_start, info)

    # B. Bulk stash from the palette: search, mark all, Stash.
    close_palette(); cmdk(); time.sleep(0.4); typ("@D1B"); time.sleep(0.4)
    act("+" + META, "+\ue008", "a", "-\ue008", "-" + META); time.sleep(0.3)
    cmdk(); time.sleep(0.4); acts = ex(state)["acts"] or []
    check("B bulk actions have Stash", any(a.startswith("Stash") for a in acts), acts)
    typ("Stash"); act(ENTER); time.sleep(1)
    close_palette()
    check("B bulk stash closed the tab", "D1B" not in labels(), labels())
    check("B bulk stash saved it", any("D1B" in s for s in stash_names()), stash_names())

    # C. Sites: restored http tabs stay unloaded but still have their site.
    ex(f"""{TIDY}.restoreTabs(window, [
      {{url: '{BASE}/s1.html', title: 'D1H s1'}}, {{url: '{BASE}/s2.html', title: 'D1H s2'}}, {{url: '{BASE}/s3.html', title: 'D1H s3'}}])""")
    time.sleep(1)
    site = ex(f"return {OPS}.siteOf(gZenWorkspaces.allStoredTabs.find(t => t.label === 'D1H s1'))")
    check("C unloaded tab knows its site", site == "127.0.0.1", site)
    groups = ex(f"return {TIDY}.siteGroups(window).map(g => g.site + ':' + g.tabs.length)")
    check("C site group has 3 tabs", "127.0.0.1:3" in groups, groups)

    # D. Group-by-site preview lists the tabs with their site, no trimming.
    if ex("return !!window.gZenFolders"):
        run("tab.groupBySite")
        st = ex(state)
        check("D preview opens", st["open"] and any("D1H s1" in r for r in st["rows"]), st["rows"])
        check("D rows show the site", any("D1H s1" in r and "127.0.0.1" in r for r in st["rows"]), st["rows"])
        act(DOWN); time.sleep(0.2); cmdk(); time.sleep(0.4); acts = ex(state)["acts"] or []
        check("D no 'Leave this tab out'", acts and not any("Leave" in a for a in acts), acts)
        close_palette()

    # E. Sites list: Stash a site's tabs.
    run("tidy.sites"); typ("127.0.0.1")
    check("E site row", any("127.0.0.1" in r and "| 3" in r for r in rows()), rows())
    action("Stash 3")
    close_palette()
    check("E site tabs closed", not any(l.startswith("D1H s") for l in labels()), labels())
    check("E stash named after the site", any(s.startswith("127.0.0.1:") for s in stash_names()), stash_names())

    # F. Old tabs: confirm lists them with "used N days ago"; unload works.
    # The selected tab never counts as old, so show another one first.
    ex("gBrowser.selectedTab = window.__d1sel"); time.sleep(0.4)
    ex("for (const t of gBrowser.tabs.filter(t => t.label === 'D1C')) t.updateLastAccessed(Date.now() - 2.5 * 86400000)")
    old = ex(f"return {TIDY}.oldTabs(window, 86400000).map(t => t.label)")
    check("F D1C counts as old", "D1C" in old, old)
    run("tidy.old"); act(DOWN); time.sleep(0.2); act(ENTER); time.sleep(0.8)
    st = ex(state)
    check("F confirm lists D1C with its age", any("D1C" in r and "used 3 days ago" in r for r in st["rows"]) or any("D1C" in r and "days ago" in r for r in st["rows"]), st["rows"])
    close_palette()
    check("F nothing closed by Esc", "D1C" in labels(), labels())
    clear_toast(); run("tidy.unload"); until(rows, len); act(DOWN); time.sleep(0.2); act(ENTER)
    said = until(toast, lambda t: t.startswith(("Unloaded", "Nothing to unload")))
    check("F unload toast", said.startswith(("Unloaded", "Nothing to unload")), said)
    info = until(lambda: tab_info("D1C"), lambda i: i["pending"])
    check("F D1C unloaded", info["pending"], info)

    # G. Memory list shows sizes. F may have unloaded every web tab, so load one.
    add(page("D1Mem")); time.sleep(1)
    run("tidy.memory", 1.5)
    r = rows()
    check("G memory rows have sizes", r and ("MB" in r[0] or "GB" in r[0]), (r[:3], pal_open(), toast()))
    close_palette()

    # H. Sort preview shows the new order without trimming.
    ex("gBrowser.removeTabs(gBrowser.tabs.filter(t => /^D1/.test(t.label)))"); time.sleep(0.5)
    for t in ["D1Z", "D1M", "D1N"]: add(page(t))
    time.sleep(1)
    run("tab.sort"); act(DOWN); time.sleep(0.2); act(ENTER); time.sleep(0.8)
    st = ex(state)
    names = [r.split(" | ")[1] for r in st["rows"] if " | D1" in r]
    expected = ex("return gBrowser.tabs.filter(t => !t.hidden && !t.pinned && !t.group && !t.hasAttribute('zen-essential') && !t.hasAttribute('zen-empty-tab') && !t.hasAttribute('zen-glance-tab')).map(t => t.label).sort((a, b) => a.localeCompare(b)).filter(l => /^D1/.test(l))")
    check("H preview is in title order", names == expected[:len(names)] and names, (names, expected))
    before = ex("return gBrowser.tabs.map(t => t.label).filter(l => /^D1/.test(l))")
    close_palette()
    check("H Esc leaves the order", ex("return gBrowser.tabs.map(t => t.label).filter(l => /^D1/.test(l))") == before)

    # I. Sessions: save this workspace by name, restore a saved one as a new workspace.
    run("session.save")
    check("I ask is filled with the workspace name", ex(state)["value"] == ex("return gZenWorkspaces.getWorkspaces().find(w => w.uuid === gZenWorkspaces.activeWorkspace)?.name"), ex(state)["value"])
    act("+" + META, "a", "-" + META); typ("D1 Session"); act(ENTER); time.sleep(0.8)
    check("I saved toast", toast().startswith("Saved") and '"D1 Session"' in toast(), toast())
    saved = ex(f"return {TIDY}.sessions().map(s => s.name + ':' + s.tabs.length)")
    check("I session stored", any(s.startswith("D1 Session:") for s in saved), saved)
    ex(f"""const S = {STORE}; S.set('sessions', [{{id: 'd1small', name: 'D1 Small', created: Date.now(), workspace: 'X', icon: '',
      tabs: [{{url: {json.dumps(page('D1S1'))}, title: 'D1S1'}}, {{url: {json.dumps(page('D1S2'))}, title: 'D1S2'}}]}}, ...{TIDY}.sessions()])""")
    run("session.list"); typ("D1 Small"); act(ENTER); time.sleep(2)
    ws_new = ex("return gZenWorkspaces.activeWorkspace")
    ws_name = ex("return gZenWorkspaces.getWorkspaces().find(w => w.uuid === gZenWorkspaces.activeWorkspace)?.name")
    check("I restore made a workspace", ws_new != ws_start and ws_name == "D1 Small", ws_name)
    check("I its tabs are there", tab_info("D1S1") and tab_info("D1S1")["ws"] == ws_new and tab_info("D1S2")["ws"] == ws_new, (tab_info("D1S1"), tab_info("D1S2")))
    if ws_new != ws_start:
        aex(f"await gZenWorkspaces.changeWorkspaceWithID({json.dumps(ws_start)}); await {OPS}.deleteWorkspace(window, {json.dumps(ws_new)})")
        time.sleep(1)
    check("I back in the first workspace", ex("return gZenWorkspaces.activeWorkspace") == ws_start)

    # J. Snapshots: take one, skip an unchanged one, list and open it.
    clear_toast(); run("session.snapshotNow")
    check("J snapshot saved", toast() == "Snapshot saved", toast())
    clear_toast(); run("session.snapshotNow")
    check("J unchanged is skipped", toast() == "Nothing changed since the last snapshot", toast())
    run("session.snapshots")
    check("J list has the snapshot", len(rows()) >= 1 and "Today" in rows()[0], rows())
    act(ENTER); time.sleep(0.8)
    # A snapshot leaves out workspaces without tabs.
    names = ex("""return gZenWorkspaces.getWorkspaces().filter(w => gZenWorkspaces.allStoredTabs.some(t =>
      !t.hasAttribute('zen-empty-tab') && t.getAttribute('zen-workspace-id') === w.uuid)).map(w => w.name)""")
    check("J workspace step lists the workspaces", ex(state)["open"] and all(any(f"| {n} |" in r for r in rows()) for n in names[:3]), (rows(), names))
    close_palette()
    snaps = aex(f"""const T = {TIDY}; T.scheduleSnapshots({{minutes: 5, keep: 3}}); return T.snapshots().length""")
    check("J one snapshot kept", snaps == 1, snaps)

    # K. Duplicate notice and "other tabs with this page".
    def dups(n):
        """Waits until n copies of the page have loaded."""
        got = until(lambda: labels().count("D1H dup"), lambda c: c >= n, 60)
        check(f"K page loaded in {n} tabs", got == n, (got, ex("return gBrowser.tabs.map(t => [t.label, t.hasAttribute('busy'), t.linkedBrowser.currentURI.spec.slice(0, 60)])")))
    clear_toast(); add(f"{BASE}/dup.html"); dups(1); time.sleep(1.5)
    check("K first copy: no notice", "Also open" not in toast(), toast())
    clear_toast(); add(f"{BASE}/dup.html"); dups(2)
    said = until(toast, lambda t: t.startswith("Also open in this workspace"))
    check("K second copy: notice", said.startswith("Also open in this workspace"), said)
    ex(f"gBrowser.selectedTab = gBrowser.tabs.filter(t => t.label === 'D1H dup').at(-1)"); time.sleep(0.5)
    first = ex("return gBrowser.tabs.indexOf(gBrowser.tabs.find(t => t.label === 'D1H dup'))")
    run("tab.otherCopies")
    at = until(lambda: ex("return gBrowser.tabs.indexOf(gBrowser.selectedTab)"), lambda i: i == first)
    check("K g d goes to the other copy", at == first, (at, first))
    clear_toast(); ex(f"{TIDY}.restoreTabs(window, [{{url: '{BASE}/dup.html', title: 'D1H dup'}}])"); time.sleep(0.5)
    ex("gBrowser.selectedTab = gBrowser.tabs.filter(t => t.label === 'D1H dup').at(-1)"); time.sleep(1.5)
    check("K restored copy: no notice", "Also open" not in toast(), toast())
    set_config("duplicates", "off")
    clear_toast(); add(f"{BASE}/dup.html"); time.sleep(1.5)
    check("K off: no notice", "Also open" not in toast(), toast())

    # L. Tidy menu lists every tidy list.
    run("tidy.menu")
    r = rows()
    check("L tidy menu rows", len(r) == 8 and any("Close duplicate tabs" in x for x in r), r)
    caps = ex("return [...document.querySelectorAll('#mantra-pal .zp-row')].map(r => [...r.querySelectorAll('kbd')].map(k => k.textContent))")
    check("L one key cap per key", caps[:1] == [["⌘.", "t", "d"]] and all(c.strip() for row in caps for c in row), caps)
    close_palette()
finally:
    close_palette()
    cleanup()
    ex(f"const S = {STORE}; const saved = {json.dumps(saved_state)}; for (const [k, v] of Object.entries(saved)) S.set(k, v ?? undefined); S.flush()")
    if saved_config is None:
        aex(f"await IOUtils.remove({CONFIG}.configPath(), {{ignoreAbsent: true}}); await {CONFIG}.loadConfig()")
    else:
        aex(f"await IOUtils.writeUTF8({CONFIG}.configPath(), {json.dumps(saved_config)}); await {CONFIG}.loadConfig()")
    aex(f"const c = {CONFIG}.getConfig(); {TIDY}.scheduleSnapshots({{minutes: c.snapshotMinutes, keep: c.snapshots}})")
    ex(f"if (gZenWorkspaces.activeWorkspace !== {json.dumps(ws_start)}) gZenWorkspaces.changeWorkspaceWithID({json.dumps(ws_start)})")
    ex("if (window.__d1sel?.isConnected) gBrowser.selectedTab = window.__d1sel")
    server.terminate()
    print(f"\n{sum(results)}/{len(results)} passed")
