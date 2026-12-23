"""Scopes: recently closed tabs ("<" and the main search), about: pages,
downloads, extensions, containers. Test profile only, runs in the background.
Makes its own closed tab, a download from a data: URL (no network) and a
container, and removes them at the end. Never picks "Open file" or "Show in
Finder": those bring another app to the front."""
import json, os, shutil, sys, tempfile; sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from harness import *

PROBE_ADDON = "mantra-probe@example.invalid"
def aex(js):
    return m.cmd("WebDriver:ExecuteAsyncScript", {"script": "const done = arguments[arguments.length - 1];\n(async () => {" + js + "})().then(done, e => done('ERR ' + e));", "args": []})["value"]
def probe_active():
    return aex(f"""const {{ AddonManager }} = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
    return (await AddonManager.getAddonByID("{PROBE_ADDON}"))?.isActive;""")

TAB = ""; BACKSPACE = ""
results = []
def check(name, ok, detail=""):
    results.append(ok)
    print(("PASS " if ok else "FAIL ") + name, detail)
def typ(text):
    a = []
    for ch in text: a += [{"type": "keyDown", "value": ch}, {"type": "keyUp", "value": ch}]
    m.cmd("WebDriver:PerformActions", {"actions": [{"type": "key", "id": "kb", "actions": a}]})
    m.cmd("WebDriver:ReleaseActions", {}); time.sleep(0.5)
def cur():
    return next((r for r in ex(state)["rows"] if r.startswith(">")), "")
def close_palette():
    for _ in range(4): act(ESC)
    time.sleep(0.3)
def page(title, body="x"):
    return f"data:text/html,<title>{title}</title>{body}"

PROBE_FILE = "PathUtils.join(PathUtils.tempDir, 'mantra-probe.txt')"
def cleanup():
    ex("""gBrowser.removeTabs(gZenWorkspaces.allStoredTabs.filter(t => ['ScopeClosed'].includes(t.label) || t.userContextId && ContextualIdentityService.getPublicIdentities().find(i => i.userContextId === t.userContextId && i.name === 'Mantra probe')));
    for (const t of gZenWorkspaces.allStoredTabs.filter(t => /^about:(processes|config)$/.test(t.linkedBrowser?.currentURI?.spec) && t.label !== '')) if (t._mantraTest) gBrowser.removeTab(t);""")
    aex(f"""const {{ Downloads }} = ChromeUtils.importESModule('resource://gre/modules/Downloads.sys.mjs');
    const list = await Downloads.getList(Downloads.ALL);
    for (const d of await list.getAll()) if (d.target.path === {PROBE_FILE}) await list.remove(d);
    await IOUtils.remove({PROBE_FILE}, {{ ignoreAbsent: true }});""")
    ex("""for (const i of ContextualIdentityService.getPublicIdentities()) if (i.name === 'Mantra probe') ContextualIdentityService.remove(i.userContextId);""")
    time.sleep(1)

cleanup()
time.sleep(1); folder = None
tabs_before = ex("return gBrowser.tabs.length")
try:
    # A. Recently closed: "<" scope, reopen, main search, remove from list.
    ex(f"const t = gBrowser.addTrustedTab('{page('ScopeClosed')}', {{inBackground: true}}); window.probe = t;")
    for _ in range(40):
        if ex("return window.probe.label") == "ScopeClosed": break
        time.sleep(0.25)
    time.sleep(1); ex("gBrowser.removeTab(window.probe)"); time.sleep(1)
    cmdk(); time.sleep(0.4); typ("<"); typ("scopeclosed"); show("A closed scope:")
    check("A < lists the closed tab", "closed | ScopeClosed" in cur(), cur())
    shot("b2s-closed")
    act(ENTER); time.sleep(1.2)
    check("A Enter reopens and selects it", ex("return gBrowser.selectedTab.label") == "ScopeClosed")
    ex("gBrowser.removeTab(gBrowser.selectedTab)"); time.sleep(1)
    cmdk(); time.sleep(0.4); typ("scopeclosed"); s = ex(state)
    check("A main search shows it as closed", any("closed | ScopeClosed" in r for r in s["rows"]), s["rows"][:4])
    # Move to the closed row, then remove it from the list through the actions panel.
    for _ in range(8):
        if "closed | ScopeClosed" in cur(): break
        act(DOWN); time.sleep(0.1)
    act("+" + META, "k", "-" + META); time.sleep(0.3); typ("remove"); act(ENTER); time.sleep(0.6)
    left = ex("return SessionStore.getClosedTabDataForWindow(window).filter(t => t.title === 'ScopeClosed').length")
    check("A Remove from closed tabs", left == 0, left)
    close_palette()

    # B. about: pages in the main search and the step.
    cmdk(); time.sleep(0.4); typ("about:pro"); show("B about:pro:")
    check("B about:pro top hit is about:processes", "about:processes" in cur(), cur())
    ex("window.__selBefore = gBrowser.selectedTab")
    act(ENTER); time.sleep(1.2)
    url = ex("return gBrowser.selectedBrowser.currentURI.spec")
    check("B Enter opens it in a new tab", url == "about:processes", url)
    if url == "about:processes": ex("gBrowser.removeTab(gBrowser.selectedTab); gBrowser.selectedTab = window.__selBefore")
    time.sleep(0.5)
    ex("mantra.run('find.about')"); time.sleep(0.5); typ("config"); show("B about step:")
    check("B about step finds about:config", "about:config" in cur(), cur())
    close_palette()

    # C. Downloads, opened from the palette (an async step command).
    r = aex(f"""const {{ Downloads }} = ChromeUtils.importESModule('resource://gre/modules/Downloads.sys.mjs');
    const d = await Downloads.createDownload({{ source: 'data:text/plain,mantra probe', target: {PROBE_FILE} }});
    const list = await Downloads.getList(Downloads.ALL); await list.add(d); await d.start(); return d.succeeded;""")
    print("probe download:", r)
    cmdk(); time.sleep(0.4); typ(">downloads"); act(ENTER); time.sleep(1)
    s = ex(state); show("C downloads step:")
    check("C palette stays open on the downloads step", s["open"] and any("mantra-probe.txt" in r for r in s["rows"]), s["rows"][:3])
    typ("mantra-probe"); shot("b2s-downloads")
    act("+" + META, "k", "-" + META); time.sleep(0.4); acts = ex(state)["acts"] or []
    check("C download actions", any("Open file" in a for a in acts) and any("Show in Finder" in a for a in acts), acts)
    typ("remove from"); act(ENTER); time.sleep(1)
    n = aex(f"""const {{ Downloads }} = ChromeUtils.importESModule('resource://gre/modules/Downloads.sys.mjs');
    return (await (await Downloads.getList(Downloads.ALL)).getAll()).filter(d => d.target.path === {PROBE_FILE}).length;""")
    check("C Remove from list", n == 0, n)
    check("C row gone from the step", not any("mantra-probe" in r for r in ex(state)["rows"]), ex(state)["rows"][:2])
    close_palette()

    # D. Extensions: turn an empty probe extension off and on from the step.
    folder = tempfile.mkdtemp(prefix="mantra-probe-")
    with open(os.path.join(folder, "manifest.json"), "w") as f:
        json.dump({"manifest_version": 2, "name": "Mantra probe", "version": "1",
                   "browser_specific_settings": {"gecko": {"id": PROBE_ADDON}}}, f)
    aex(f"""const {{ AddonManager }} = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
    const dir = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile); dir.initWithPath({json.dumps(folder)});
    await AddonManager.installTemporaryAddon(dir);""")
    ex("mantra.run('find.extensions')"); time.sleep(1); typ("mantra probe"); show("D extensions:")
    check("D the extension is listed as on", "Mantra probe" in cur() and cur().rstrip().endswith("on"), cur())
    act(ENTER); time.sleep(1.5)
    check("D Enter turns it off", probe_active() is False and cur().rstrip().endswith("off"), cur())
    shot("b2s-extensions")
    act(ENTER); time.sleep(1.5)
    check("D Enter again turns it on", probe_active() is True, probe_active())
    close_palette()

    # E. Containers: a probe container, new tab in it.
    check("E container command hidden without containers", "tab.container" not in ex("return mantra.available()"))
    cid = ex("return ContextualIdentityService.create('Mantra probe', 'fingerprint', 'green').userContextId")
    time.sleep(0.5)
    ex("mantra.run('tab.container')"); time.sleep(0.5); typ("mantra probe"); show("E containers:")
    check("E container listed", "Mantra probe" in cur(), cur())
    act(ENTER); time.sleep(1.2)
    uc = ex("return gBrowser.selectedTab.userContextId")
    check("E new tab in the container", uc == cid, (uc, cid))
    close_palette()

    # F. Terminal theme screenshot of the closed scope.
    ex("mantra.run('mantra.theme')"); time.sleep(0.5)
    cmdk(); time.sleep(0.4); typ("<"); time.sleep(0.4); shot("b2s-closed-alt")
    close_palette()
    ex("mantra.run('mantra.theme')"); time.sleep(0.5)
finally:
    close_palette()
    cleanup()
    aex(f"""const {{ AddonManager }} = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
    await (await AddonManager.getAddonByID("{PROBE_ADDON}"))?.uninstall();""")
    if folder: shutil.rmtree(folder, ignore_errors=True)
    print("tabs before/after:", tabs_before, ex("return gBrowser.tabs.length"))
    print(f"{sum(results)}/{len(results)} passed")
