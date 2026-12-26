"""Automatic reuse of open tabs: setting, command toggle, foreground and
background duplicates, cross-workspace switching, same-container scoping,
explicit opt-outs (Duplicate tab, palette Open a new copy) and URL rules.
Test profile only, runs in the background. Pages come from a local server
on 127.0.0.1. Restores mantra.json, closes only its tabs and removes the
temporary container it creates."""
import os, sys, tempfile, subprocess, socket
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from harness import *

def aex(js):
    return m.cmd("WebDriver:ExecuteAsyncScript", {"script": "const done = arguments[arguments.length - 1];\n(async () => {" + js + "})().then(done, e => done('ERR ' + e));", "args": []})["value"]

RIGHT, BKSP = "\ue014", "\ue003"
results = []
def check(name, ok, detail=""):
    ok = bool(ok); results.append(ok)
    print(("PASS " if ok else "FAIL ") + name, "" if ok else detail, flush=True)
def until(get, ok, timeout=12):
    end = time.time() + timeout
    while not ok(value := get()) and time.time() < end: time.sleep(0.15)
    return value
def watch_toasts():
    ex("""window.__r1Toast = ''; window.__r1ToastObs = new MutationObserver(() => {
      const t = document.getElementById('mantra-toast'); if (t && !t.hidden && t.textContent) window.__r1Toast = t.textContent; });
    window.__r1ToastObs.observe(document.documentElement, {childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['hidden']})""")
def toast(): return ex("return window.__r1Toast ?? ''")
def clear_toast():
    ex("window.__r1Toast = ''; const t = document.getElementById('mantra-toast'); if (t) t.hidden = true")
def leader(*keys, wait=0.6):
    ex("gBrowser.selectedBrowser.focus()"); time.sleep(0.2)
    act("+" + META, ".", "-" + META); time.sleep(0.2)
    for k in keys:
        act(k); time.sleep(0.15)
    time.sleep(wait)
def close_all():
    for _ in range(4): act(ESC)
    time.sleep(0.3)

CONFIG = "ChromeUtils.importESModule('chrome://sine/content/mantra/config.sys.mjs')"
def cfg(name): return ex(f"return {CONFIG}.getConfig()[{json.dumps(name)}]")
def set_config(name, value):
    aex(f"await {CONFIG}.setConfigValue({json.dumps(name)}, {json.dumps(value)})"); time.sleep(0.4)

root = tempfile.mkdtemp(prefix="mantra-r1-")
for name in ["dup", "other", "rule", "pal"]:
    open(os.path.join(root, f"{name}.html"), "w").write(f"<meta charset=utf-8><title>R1 {name}</title>{name}")
sock = socket.socket(); sock.bind(("127.0.0.1", 0)); PORT = sock.getsockname()[1]; sock.close()
server = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT), "--bind", "127.0.0.1", "--directory", root],
                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
BASE = f"http://127.0.0.1:{PORT}"
time.sleep(0.8)

def url(name): return f"{BASE}/{name}.html"
def tabs_for(name):
    return ex(f"return gZenWorkspaces.allStoredTabs.filter(t => !t.closing && !t.hasAttribute('zen-empty-tab') && (t.linkedBrowser?.currentURI?.spec || '').startsWith({json.dumps(url(name))})).length")
def sel_url(): return ex("return gBrowser.selectedTab.linkedBrowser?.currentURI?.spec || ''")
def cleanup():
    ex(f"gBrowser.removeTabs(gZenWorkspaces.allStoredTabs.filter(t => (t.linkedBrowser?.currentURI?.spec || '').includes('127.0.0.1:{PORT}') || /^R1 /.test(t.label)))")
    time.sleep(0.8)

saved_config = aex(f"try {{ return await IOUtils.readUTF8({CONFIG}.configPath()); }} catch {{ return null; }}")
ws_start = ex("return gZenWorkspaces.activeWorkspace")
ws_other = ex("return gZenWorkspaces.getWorkspaces().find(w => w.uuid !== gZenWorkspaces.activeWorkspace)")
ex("window.__r1Sel = gBrowser.selectedTab")
box_id = None
time.sleep(1)
watch_toasts()
try:
    set_config("duplicates", "notify")
    set_config("rules", [])

    # A. Settings card and command toggle.
    leader("u", ",", wait=0.8)
    for _ in range(60):
        if ex("return document.querySelector('#mantra-settings .zs-row.cur')?.dataset.name") == "duplicates": break
        act("j"); time.sleep(0.1)
    row_info = ex("const r = document.querySelector('#mantra-settings .zs-row.cur'); return r ? {name: r.dataset.name, label: r.querySelector('.zs-label').textContent, value: r.querySelector('.zs-value').textContent} : null")
    check("A settings card shows Duplicate tabs (Notice)", row_info and row_info["name"] == "duplicates" and row_info["label"] == "Duplicate tabs" and "Notice" in row_info["value"], row_info)
    act(RIGHT); time.sleep(0.5)
    check("A → switches duplicates to reuse", cfg("duplicates") == "reuse", cfg("duplicates"))
    act(RIGHT); time.sleep(0.5)
    check("A → switches duplicates to off", cfg("duplicates") == "off", cfg("duplicates"))
    act(BKSP); time.sleep(0.5)
    check("A ⌫ restores default notify", cfg("duplicates") == "notify", cfg("duplicates"))
    act(ESC); time.sleep(0.3)

    clear_toast(); leader("u", "d", wait=0.6)
    check("A ⌘. u d turns reuse on", cfg("duplicates") == "reuse" and toast() == "Reuse open tabs on", (cfg("duplicates"), toast()))
    clear_toast(); leader("u", "d", wait=0.6)
    check("A ⌘. u d turns reuse off back to notify", cfg("duplicates") == "notify" and toast() == "Reuse open tabs off", (cfg("duplicates"), toast()))

    set_config("duplicates", "off")
    ex("mantra.run('mantra.reuseTabs')"); time.sleep(0.5)
    check("A command turns reuse on from off", cfg("duplicates") == "reuse", cfg("duplicates"))
    ex("mantra.run('mantra.reuseTabs')"); time.sleep(0.5)
    check("A command restores off when started from off", cfg("duplicates") == "off", cfg("duplicates"))

    cmdk(); time.sleep(0.4); act(*"reuse open tabs"); time.sleep(0.5)
    title = ex("return document.querySelector('#mantra-pal .zp-row.cur .zp-title')?.textContent ?? ''")
    check("A palette finds Reuse open tabs command", title == "Reuse open tabs on or off", title)
    act(ENTER); time.sleep(0.5)
    check("A running it from palette turns reuse on", cfg("duplicates") == "reuse", cfg("duplicates"))
    close_all()

    # B. Foreground reuse in the same workspace (no reload, no closed-tab entry).
    ex(f"window.__r1First = gBrowser.addTrustedTab({json.dumps(url('dup'))}, {{inBackground: false}});")
    until(lambda: ex("return window.__r1First?.label"), lambda l: l == "R1 dup")
    inner_before = ex("return window.__r1First.linkedBrowser.browsingContext.currentWindowGlobal.innerWindowId")
    ex(f"window.__r1Other = gBrowser.addTrustedTab({json.dumps(url('other'))}, {{inBackground: false}});")
    until(lambda: ex("return window.__r1Other?.label"), lambda l: l == "R1 other")
    closed_before = ex("return SessionStore.getClosedTabDataForWindow(window).length")

    clear_toast()
    ex(f"openTrustedLinkIn({json.dumps(url('dup'))}, 'tab', {{inBackground: false}});")
    said = until(toast, lambda t: t == "Switched to open tab")
    check("B foreground duplicate switches to open tab", said == "Switched to open tab" and ex("return gBrowser.selectedTab === window.__r1First"), (said, sel_url()))
    check("B duplicate tab closed, only 1 copy", until(lambda: tabs_for("dup"), lambda n: n == 1) == 1, tabs_for("dup"))
    inner_after = ex("return window.__r1First.linkedBrowser.browsingContext.currentWindowGlobal.innerWindowId")
    check("B existing tab was not reloaded", inner_after == inner_before, (inner_before, inner_after))
    closed_after = ex("return SessionStore.getClosedTabDataForWindow(window).length")
    check("B closed duplicate skipped SessionStore", closed_after == closed_before, (closed_before, closed_after))

    # Fragment URL still matches the open tab.
    ex("gBrowser.selectedTab = window.__r1Other"); time.sleep(0.3)
    clear_toast()
    ex(f"openTrustedLinkIn({json.dumps(url('dup') + '#section')}, 'tab', {{inBackground: false}});")
    said = until(toast, lambda t: t == "Switched to open tab")
    check("B #fragment URL reuses open tab", said == "Switched to open tab" and ex("return gBrowser.selectedTab === window.__r1First") and tabs_for("dup") == 1, (said, tabs_for("dup")))

    # Unloaded existing tab is also reused.
    ex("gBrowser.selectedTab = window.__r1Other"); time.sleep(0.3)
    aex("await ChromeUtils.importESModule('chrome://sine/content/mantra/ops.sys.mjs').unloadTabs(window, [window.__r1First])")
    until(lambda: ex("return window.__r1First.hasAttribute('pending')"), bool)
    clear_toast()
    ex(f"openTrustedLinkIn({json.dumps(url('dup'))}, 'tab', {{inBackground: false}});")
    said = until(toast, lambda t: t == "Switched to open tab")
    check("B unloaded existing tab is reused", said == "Switched to open tab" and ex("return gBrowser.selectedTab === window.__r1First") and tabs_for("dup") == 1, (said, tabs_for("dup")))

    # C. Cross-workspace reuse.
    if ws_other:
        ex(f"gBrowser.selectedTab = window.__r1Other; gZenWorkspaces.moveTabsToWorkspace([window.__r1First], {json.dumps(ws_other['uuid'])});")
        time.sleep(0.6)
        check("C still on starting workspace", ex("return gZenWorkspaces.activeWorkspace") == ws_start)
        clear_toast()
        ex(f"openTrustedLinkIn({json.dumps(url('dup'))}, 'tab', {{inBackground: false}});")
        said = until(toast, lambda t: t.startswith("Switched to open tab in workspace "))
        check("C switches workspace to existing tab",
              ex("return gZenWorkspaces.activeWorkspace") == ws_other["uuid"]
              and ex("return gBrowser.selectedTab === window.__r1First")
              and tabs_for("dup") == 1
              and ws_other["name"] in said,
              (said, ex("return gZenWorkspaces.activeWorkspace"), tabs_for("dup")))
        aex(f"await gZenWorkspaces.changeWorkspaceWithID({json.dumps(ws_start)}); gZenWorkspaces.moveTabsToWorkspace([window.__r1First], {json.dumps(ws_start)});")
        time.sleep(0.6)

    # D. Background duplicate tab closes without pulling focus away.
    ex("gBrowser.selectedTab = window.__r1Other"); time.sleep(0.3)
    clear_toast()
    ex(f"gBrowser.addTrustedTab({json.dumps(url('dup'))}, {{inBackground: true}});")
    said = until(toast, lambda t: t.startswith("Already open in "))
    check("D background duplicate closes and keeps focus",
          said.startswith("Already open in ")
          and ex("return gBrowser.selectedTab === window.__r1Other")
          and until(lambda: tabs_for("dup"), lambda n: n == 1) == 1,
          (said, sel_url(), tabs_for("dup")))

    # E. Same container only.
    box_id = ex("return ContextualIdentityService.create('R1 Box', 'fingerprint', 'blue').userContextId")
    clear_toast()
    ex(f"window.__r1Box = gBrowser.addTrustedTab({json.dumps(url('dup'))}, {{userContextId: {box_id}, inBackground: false}});")
    until(lambda: ex("return window.__r1Box?.label"), lambda l: l == "R1 dup")
    time.sleep(0.8)
    check("E different container keeps its own copy",
          tabs_for("dup") == 2 and ex("return gBrowser.selectedTab === window.__r1Box"),
          (tabs_for("dup"), sel_url()))
    ex("gBrowser.selectedTab = window.__r1Other"); time.sleep(0.3)
    clear_toast()
    ex(f"gBrowser.addTrustedTab({json.dumps(url('dup'))}, {{userContextId: {box_id}, inBackground: false}});")
    said = until(toast, lambda t: t == "Switched to open tab")
    check("E duplicate in same container reuses that container's tab",
          said == "Switched to open tab" and ex("return gBrowser.selectedTab === window.__r1Box") and tabs_for("dup") == 2,
          (said, tabs_for("dup")))
    ex("if (window.__r1Box?.isConnected) gBrowser.removeTab(window.__r1Box, {skipSessionStore: true});")
    time.sleep(0.4)

    # F. Explicit new copy opt-outs: tab.duplicate, native duplicateTab, palette.
    ex("gBrowser.selectedTab = window.__r1First"); time.sleep(0.3)
    ex("mantra.run('tab.duplicate')"); time.sleep(1.2)
    check("F tab.duplicate opens a second copy", tabs_for("dup") == 2, tabs_for("dup"))
    ex("gBrowser.removeTab(gBrowser.selectedTab, {skipSessionStore: true}); gBrowser.selectedTab = window.__r1First"); time.sleep(0.4)
    ex("gBrowser.selectedTab = gBrowser.duplicateTab(window.__r1First)"); time.sleep(1.2)
    check("F native gBrowser.duplicateTab opens a second copy", tabs_for("dup") == 2, tabs_for("dup"))
    ex("gBrowser.removeTab(gBrowser.selectedTab, {skipSessionStore: true}); gBrowser.selectedTab = window.__r1Other"); time.sleep(0.4)

    # Palette: typing an already-open URL offers Switch to open tab (Enter) and Open a new copy (Cmd+Enter).
    ex(f"window.__r1Pal = gBrowser.addTrustedTab({json.dumps(url('pal'))}, {{inBackground: true}});")
    until(lambda: ex("return window.__r1Pal?.label"), lambda l: l == "R1 pal")
    ex("gBrowser.selectedTab = window.__r1Other"); time.sleep(0.3)
    act("+" + META, "t", "-" + META); time.sleep(0.5)
    act(*f"127.0.0.1:{PORT}/pal.html"); time.sleep(0.8)
    primary = ex("return document.querySelector('#mantra-pal .zp-primary')?.textContent ?? ''")
    check("F palette primary switches to open tab", "Switch to" in primary, primary)
    act(ENTER); time.sleep(0.6)
    check("F palette Enter switches without duplicating", ex("return gBrowser.selectedTab === window.__r1Pal") and tabs_for("pal") == 1, (sel_url(), tabs_for("pal")))

    ex("gBrowser.selectedTab = window.__r1Other"); time.sleep(0.3)
    act("+" + META, "t", "-" + META); time.sleep(0.5)
    act(*f"127.0.0.1:{PORT}/pal.html"); time.sleep(0.8)
    cmdk(); time.sleep(0.4)
    acts = ex(state)["acts"] or []
    want = next((label for label in ("Open a new copy", "Duplicate tab") if any(a.startswith(label) for a in acts)), None)
    check("F palette actions offer a new copy", bool(want), acts)
    if want:
        act(*want); time.sleep(0.3); act(ENTER); time.sleep(1.2)
        check("F palette new copy action opens a second tab", until(lambda: tabs_for("pal"), lambda n: n == 2) == 2, tabs_for("pal"))
    close_all()

    # Palette Cmd+Enter opens a new copy directly when an open tab matches.
    ex("gBrowser.removeTabs(gZenWorkspaces.allStoredTabs.filter(t => t !== window.__r1Pal && (t.linkedBrowser?.currentURI?.spec || '').startsWith(" + json.dumps(url('pal')) + "))); gBrowser.selectedTab = window.__r1Other"); time.sleep(0.4)
    act("+" + META, "t", "-" + META); time.sleep(0.5)
    act(*f"127.0.0.1:{PORT}/pal.html"); time.sleep(0.8)
    act("+" + META, ENTER, "-" + META); time.sleep(1.2)
    check("F palette ⌘↵ opens a new copy directly", until(lambda: tabs_for("pal"), lambda n: n == 2) == 2, tabs_for("pal"))
    close_all()

    # G. URL rule + auto-reuse reuses the tab in the rule's workspace.
    if ws_other:
        set_config("rules", [{"match": "127.0.0.1/rule.html*", "workspace": ws_other["name"]}])
        ex("gBrowser.selectedTab = window.__r1Other"); time.sleep(0.3)
        ex(f"gBrowser.addTrustedTab({json.dumps(url('rule'))}, {{inBackground: true}});")
        until(lambda: ex(f"return gZenWorkspaces.allStoredTabs.some(t => t.label === 'R1 rule' && t.getAttribute('zen-workspace-id') === {json.dumps(ws_other['uuid'])})"), bool)
        clear_toast()
        ex(f"openTrustedLinkIn({json.dumps(url('rule'))}, 'tab', {{inBackground: false}});")
        said = until(toast, lambda t: t.startswith("Switched to open tab in workspace "))
        check("G URL rule + reuse switches to rule workspace copy",
              ex("return gZenWorkspaces.activeWorkspace") == ws_other["uuid"]
              and tabs_for("rule") == 1
              and ws_other["name"] in said,
              (said, tabs_for("rule")))
        aex(f"await gZenWorkspaces.changeWorkspaceWithID({json.dumps(ws_start)})"); time.sleep(0.5)
        set_config("rules", [])

    # H. Toggling reuse off lets duplicates open normally again.
    set_config("duplicates", "notify")
    ex("gBrowser.selectedTab = window.__r1Other"); time.sleep(0.3)
    clear_toast()
    ex(f"openTrustedLinkIn({json.dumps(url('dup'))}, 'tab', {{inBackground: false}});")
    said = until(toast, lambda t: t.startswith("Also open in "))
    check("H notify mode keeps the new tab and shows toast", said.startswith("Also open in ") and tabs_for("dup") == 2, (said, tabs_for("dup")))
finally:
    ex("window.__r1ToastObs?.disconnect()")
    close_all()
    cleanup()
    if box_id is not None:
        ex(f"ContextualIdentityService.remove({box_id})")
    if saved_config is None:
        aex(f"await IOUtils.remove({CONFIG}.configPath(), {{ignoreAbsent: true}}); await {CONFIG}.loadConfig()")
    else:
        aex(f"await IOUtils.writeUTF8({CONFIG}.configPath(), {json.dumps(saved_config)}); await {CONFIG}.loadConfig()")
    aex(f"if (gZenWorkspaces.activeWorkspace !== {json.dumps(ws_start)}) await gZenWorkspaces.changeWorkspaceWithID({json.dumps(ws_start)})")
    ex("if (window.__r1Sel?.isConnected) gBrowser.selectedTab = window.__r1Sel")
    ex("delete window.__r1First; delete window.__r1Other; delete window.__r1Box; delete window.__r1Pal; delete window.__r1Sel; delete window.__r1Toast; delete window.__r1ToastObs;")
    server.terminate()
    print(f"\n{sum(results)}/{len(results)} passed")
sys.exit(not all(results))
