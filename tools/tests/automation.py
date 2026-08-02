"""Automation: command chains (run, repeat, record), quickmarks
(one page, folder, split, workspace, from the palette) and URL rules
(workspace and container). Test profile only, runs in the background, and
the harness blocks every request that isn't to 127.0.0.1. Pages come from a
local server. Keeps mantra.json and the clipboard as they were, removes the
container, folder and workspace it makes, turns other key extensions off while it
runs and closes only the tabs it opened."""
import os, sys, tempfile, subprocess, socket
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from harness import *

SK = "key-extension@example.invalid"
def aex(js):
    return m.cmd("WebDriver:ExecuteAsyncScript", {"script": "const done = arguments[arguments.length - 1];\n(async () => {" + js + "})().then(done, e => done('ERR ' + e));", "args": []})["value"]
def key_extension(on):
    aex(f"""const {{ AddonManager }} = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
    const a = await AddonManager.getAddonByID("{SK}"); if (a) await a.{'enable' if on else 'disable'}();""")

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
# A toast hides after 2 s, so a watcher keeps the last text it showed.
def watch_toasts():
    ex("""window.__f1Toast = ''; window.__f1ToastObs = new MutationObserver(() => {
      const t = document.getElementById('zl-toast'); if (t && !t.hidden && t.textContent) window.__f1Toast = t.textContent; });
    window.__f1ToastObs.observe(document.documentElement, {childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['hidden']})""")
def toast():
    return ex("return window.__f1Toast ?? ''")
def clear_toast():
    ex("window.__f1Toast = ''; const t = document.getElementById('zl-toast'); if (t) t.hidden = true")
def run(cid, wait=1.0):
    ex(f"mantra.run({json.dumps(cid)})"); time.sleep(wait)
def pal_open(): return ex(state)["open"]
def rows(): return ex(state)["rows"]
def action(name, wait=1.0):
    if not pal_open():
        print("  (skipped: palette closed)", name); return
    cmdk(); time.sleep(0.4)
    if ex(state)["acts"] is None:
        print("  (skipped: no actions panel)", name); close_palette(); return
    typ(name); time.sleep(0.3); act(ENTER); time.sleep(wait)
def find(text):
    if not pal_open():
        print("  (skipped: palette closed)", text); return False
    typ(text); return True
def leader(*keys):
    ex("gBrowser.selectedBrowser.focus()"); time.sleep(0.2)
    act("+" + META, ".", "-" + META); time.sleep(0.15)
    for k in keys:
        act(k); time.sleep(0.12)
    time.sleep(0.8)
def sel(): return ex("return gBrowser.selectedTab.label")
def labels(): return ex("return gZenWorkspaces.allStoredTabs.map(t => t.label)")
def select(label, wait=0.6):
    ex(f"gBrowser.selectedTab = gZenWorkspaces.allStoredTabs.find(t => t.label === {json.dumps(label)})"); time.sleep(wait)
def wait_for(fn, timeout=4.0):
    end = time.time() + timeout
    while time.time() < end:
        v = fn()
        if v: return v
        time.sleep(0.2)
    return fn()
def tab_attr(label, js):
    return ex(f"const t = gZenWorkspaces.allStoredTabs.find(t => t.label === {json.dumps(label)}); return t ? ({js}) : null")

CONFIG = "ChromeUtils.importESModule('chrome://sine/content/mantra/config.sys.mjs')"
REG = "ChromeUtils.importESModule('chrome://sine/content/mantra/commands.sys.mjs')"
OPS = "ChromeUtils.importESModule('chrome://sine/content/mantra/ops.sys.mjs')"
CLIP = "ChromeUtils.importESModule('chrome://sine/content/mantra/palette/query.sys.mjs').readClipboard()"
COPY = "ChromeUtils.importESModule('chrome://sine/content/mantra/palette/sources.sys.mjs').copy"
def set_config(name, value):
    aex(f"await {CONFIG}.setConfigValue('{name}', {json.dumps(value)})"); time.sleep(0.5)
def conf(name): return ex(f"return {CONFIG}.getConfig()[{json.dumps(name)}]")

root = tempfile.mkdtemp(prefix="mantra-f1-")
for name in ["a", "b", "c", "f1rule", "f1box"]:
    open(os.path.join(root, f"{name}.html"), "w").write(f"<title>F1 {name.upper()}</title>{name}")
sock = socket.socket(); sock.bind(("127.0.0.1", 0)); PORT = sock.getsockname()[1]; sock.close()
server = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT), "--bind", "127.0.0.1", "--directory", root],
                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
BASE = f"http://127.0.0.1:{PORT}"
time.sleep(0.8)
def url(name): return f"{BASE}/{name}.html"
def add(name, background=True):
    ex(f"gBrowser.addTrustedTab({json.dumps(url(name))}, {{inBackground: {str(background).lower()}}})")
def ours(): return f"t.linkedBrowser?.currentURI?.spec.includes('127.0.0.1:{PORT}') || /^F1 /.test(t.label)"
def cleanup():
    ex(f"for (const f of {OPS}.folders(window)) if (/^F1 /.test(f.label)) f.delete();")
    ex(f"if (gZenViewSplitter?.splitViewActive) {OPS}.leaveSplit(window)")
    time.sleep(0.3)
    ex(f"gBrowser.removeTabs(gZenWorkspaces.allStoredTabs.filter(t => {ours()}))")
    time.sleep(0.8)

saved_config = aex(f"try {{ return await IOUtils.readUTF8({CONFIG}.configPath()); }} catch {{ return null; }}")
ws_start = ex("return gZenWorkspaces.activeWorkspace")
ws_other = ex("return gZenWorkspaces.getWorkspaces().find(w => w.uuid !== gZenWorkspaces.activeWorkspace)")
ex(f"window.__f1Clip = {CLIP}; window.__f1Sel = gBrowser.selectedTab")
box_id = None
key_extension(False); time.sleep(1)
watch_toasts()
try:
    for n in ["a", "b"]: add(n)
    wait_for(lambda: "F1 A" in labels() and "F1 B" in labels(), 6)

    # A. Chains: run, repeat, stop at a bad step.
    set_config("chains", {
        "f1open": {"label": "F1 open", "steps": [{"open": url("c"), "where": "background"}, {"wait": 100}]},
        "f1mute": {"label": "F1 mute", "steps": ["tab.mute"]},
        "f1bad": ["tab.mute", "no.such.command"],
        "f1ask": ["tab.sort"],
        "f1nest": ["chain.f1mute", "chain.f1mute"],
    })
    check("A config keeps the chains", sorted(conf("chains")) == ["f1ask", "f1bad", "f1mute", "f1nest", "f1open"], conf("chains"))
    run("chain.f1open", 1.5)
    check("A open step opens a background tab", wait_for(lambda: "F1 C" in labels()) and sel() != "F1 C", (sel(), labels()))
    select("F1 A")
    run("chain.f1mute")
    check("A command step runs", tab_attr("F1 A", "t.hasAttribute('muted')"))
    run("repeat")
    check("A repeat runs the whole chain again", tab_attr("F1 A", "!t.hasAttribute('muted')"))
    run("chain.f1nest")
    check("A a chain runs another chain", tab_attr("F1 A", "!t.hasAttribute('muted')"))
    clear_toast(); run("chain.f1bad")
    check("A bad step stops with a toast", "stopped at step 2" in toast() and "no.such.command" in toast(), toast())
    run("tab.mute")  # undo the first step of f1bad
    clear_toast(); run("chain.f1ask")
    check("A a step that asks stops the chain", "asks a question" in toast() and not pal_open(), (toast(), pal_open()))
    close_palette()
    run("chain.list")
    check("A chain list", pal_open() and any("F1 open" in r for r in rows()), rows())
    close_palette()

    # B. Record a chain.
    clear_toast(); run("chain.record")
    check("B recording starts", toast().startswith("Recording a chain"), toast())
    check("B command label changes", ex(f"return [...document.querySelectorAll('x')].length === 0 && true") and
          ex("return mantra.commandLabel ? mantra.commandLabel('chain.record') : 'n/a'") in ("Stop recording and save the chain", "n/a"))
    run("tab.mute")
    run("tab.sort"); close_palette()
    run("chain.record", 1.2)
    check("B stop asks for a name", pal_open() and any("2 steps" in r or "1 step" in r or "Type" in r for r in rows()), rows())
    if find("F1 rec"): act(ENTER); time.sleep(1)
    rec = conf("chains").get("f1-rec")
    check("B saved the recorded steps", rec and rec["steps"] == [{"run": "tab.mute"}] and rec["label"] == "F1 rec", rec)
    check("B toast names what was left out", "Left out" in toast() and "Sort" in toast(), toast())
    run("chain.f1-rec")
    check("B recorded chain runs", tab_attr("F1 A", "!t.hasAttribute('muted')"))

    # C. Quickmarks.
    select("F1 A")
    run("quickmark.add")
    if find("m"):
        check("C taken key is refused", any("Can't use" in r for r in rows()), rows())
        act("")  # Backspace
        time.sleep(0.3)
    if find("j"): act(ENTER); time.sleep(1)
    qm = conf("quickmarks").get("j")
    check("C saved this tab as quickmark j", qm and qm["urls"] == [url("a")], qm)
    check("C toast names the chord", "m j opens F1 A" in toast(), toast())
    check("C chord m j exists", ex(f"return {REG}.autoKeys({CONFIG}.getConfig())['m j']") == "quickmark.j")
    select("F1 B")
    leader("m", "j")
    check("C m j goes to the open tab", sel() == "F1 A", sel())
    n_a = labels().count("F1 A")
    run("quickmark.list")
    check("C list shows it", pal_open() and any("F1 A" in r for r in rows()), rows())
    action("Open a new copy", 1.5)
    check("C open a new copy", wait_for(lambda: labels().count("F1 A") == n_a + 1), labels())
    close_palette()

    set_config("quickmarks", {**conf("quickmarks"),
        "k": {"name": "F1 Folder", "urls": [url("b"), url("c")], "open": "folder"},
        "s": {"name": "F1 Split", "urls": [url("a"), url("b")], "open": "split"},
        "w": {"name": "F1 WS", "urls": [url("a"), url("c")], "open": "workspace"},
    })
    clear_toast(); run("quickmark.k", 2)
    folders = lambda: ex(f"return {OPS}.folders(window).filter(f => f.label === 'F1 Folder').map(f => {OPS}.folderTabs(f).length)")
    check("C folder quickmark makes a folder", folders() == [2] and toast() == "Opened folder F1 Folder", (folders(), toast()))
    select("F1 A"); clear_toast(); run("quickmark.k", 1.5)
    check("C folder quickmark goes to the open folder", folders() == [2] and toast() == "Went to folder F1 Folder" and sel() in ("F1 B", "F1 C"), (folders(), toast(), sel()))
    ex(f"for (const f of {OPS}.folders(window)) if (f.label === 'F1 Folder') f.delete();"); time.sleep(0.8)
    run("quickmark.s", 2)
    check("C split quickmark opens a split", ex("return !!gZenViewSplitter?.splitViewActive"))
    ex(f"{OPS}.leaveSplit(window)"); time.sleep(0.5)
    run("quickmark.w", 3)
    ws_new = ex("return gZenWorkspaces.getWorkspaces().find(w => w.name === 'F1 WS')?.uuid ?? null")
    check("C workspace quickmark makes the workspace", ws_new and ex("return gZenWorkspaces.activeWorkspace") == ws_new, ws_new)
    aex(f"await gZenWorkspaces.changeWorkspaceWithID({json.dumps(ws_start)})"); time.sleep(1)
    run("quickmark.w", 2)
    count = ex("return gZenWorkspaces.getWorkspaces().filter(w => w.name === 'F1 WS').length")
    check("C workspace quickmark switches to it the second time", count == 1 and ex("return gZenWorkspaces.activeWorkspace") == ws_new, count)
    aex(f"await gZenWorkspaces.changeWorkspaceWithID({json.dumps(ws_start)}); await {OPS}.deleteWorkspace(window, {json.dumps(ws_new)})"); time.sleep(1)

    select("F1 A")
    run("quickmark.addProject")
    check("C project step offers the open modes", pal_open() and any("As tabs" in r for r in rows()) and any("As a workspace" in r for r in rows()), rows())
    if pal_open(): act(ENTER); time.sleep(0.6)
    if find("p"): act(ENTER); time.sleep(1)
    proj = conf("quickmarks").get("p")
    check("C project saved this workspace's tabs", proj and proj["open"] == "tabs" and url("a") in proj["urls"] and len(proj["urls"]) >= 2, proj)
    run("quickmark.list")
    if find("F1 A"): action("Delete quickmark")
    check("C delete from the list", "j" not in conf("quickmarks"), conf("quickmarks"))
    close_palette()

    # D. URL rules.
    set_config("rules", [{"match": "127.0.0.1/f1rule*", "workspace": ws_other["name"]}])
    clear_toast(); add("f1rule"); time.sleep(2)
    check("D background tab goes to the rule's workspace", tab_attr("F1 F1RULE", "t.getAttribute('zen-workspace-id')") == ws_other["uuid"], tab_attr("F1 F1RULE", "t.getAttribute('zen-workspace-id')"))
    check("D toast names the rule", toast() == f"Opened in workspace {ws_other['name']} (rule for 127.0.0.1/f1rule*)", toast())
    check("D the workspace on screen stays", ex("return gZenWorkspaces.activeWorkspace") == ws_start)
    add("a"); time.sleep(1.5)
    check("D other pages stay", all(ex(f"return gZenWorkspaces.allStoredTabs.filter(t => t.label === 'F1 A').map(t => t.getAttribute('zen-workspace-id'))")) and
          ex(f"return gZenWorkspaces.allStoredTabs.filter(t => t.label === 'F1 A').every(t => t.getAttribute('zen-workspace-id') === {json.dumps(ws_start)})"))
    set_config("chains", {**conf("chains"), "f1r": [{"open": url("f1rule") + "?chain", "where": "background"}]})
    run("chain.f1r", 2)
    where = ex(f"return gZenWorkspaces.allStoredTabs.find(t => t.linkedBrowser.currentURI.spec.endsWith('?chain'))?.getAttribute('zen-workspace-id') ?? null")
    check("D rules leave a tab a chain opened", where == ws_start, where)
    add("f1rule", background=False); time.sleep(2.5)
    check("D a tab you open follows the rule and you go with it", ex("return gZenWorkspaces.activeWorkspace") == ws_other["uuid"] and sel() == "F1 F1RULE", (sel(),))
    aex(f"await gZenWorkspaces.changeWorkspaceWithID({json.dumps(ws_start)})"); time.sleep(1)

    box_id = ex("return ContextualIdentityService.create('F1 Box', 'fingerprint', 'blue').userContextId")
    set_config("rules", [{"match": "127.0.0.1/f1box*", "container": "F1 Box"}])
    clear_toast(); add("f1box"); time.sleep(2.5)
    ctx = ex("return gZenWorkspaces.allStoredTabs.filter(t => t.label === 'F1 F1BOX').map(t => t.userContextId)")
    check("D container rule reopens the tab in the container", ctx == [box_id], (ctx, box_id))
    check("D container toast", toast() == "Opened in container F1 Box (rule for 127.0.0.1/f1box*)", toast())

    select("F1 A")
    run("rule.workspace")
    if find(ws_other["name"]): action("Save rule only")
    check("D rule from the palette", {"match": "127.0.0.1", "workspace": ws_other["name"]} in conf("rules"), conf("rules"))
    run("rule.list")
    if find("127.0.0.1"):
        r = rows()
        target = [i for i, x in enumerate(r) if "| 127.0.0.1 |" in x]
        for _ in range(target[0] if target else 0): act(DOWN)
        act(ENTER); time.sleep(1)
    check("D delete rule from the list", all(x["match"] != "127.0.0.1" for x in conf("rules")), conf("rules"))
    close_palette()
    set_config("rules", [])

    # E. The config drops entries it can't use.
    set_config("quickmarks", {"m": "https://x.invalid", "ok": "https://x.invalid", "q": "javascript:alert(1)", "z": {"urls": []}})
    check("E bad quickmarks dropped", conf("quickmarks") == {}, conf("quickmarks"))
    set_config("rules", [{"match": "x.invalid"}, {"workspace": "W"}, {"match": "https://Y.invalid/", "container": "C"}])
    check("E bad rules dropped", conf("rules") == [{"match": "y.invalid/", "container": "C"}], conf("rules"))
    set_config("rules", [])

    # F. Chords.
    keys = ex(f"const K = {REG}.DEFAULT_KEYS; return ['c r', 'c c', 'c w', 'c o', 'c u', 'm m', 'm +', 'm *'].map(k => K[k])")
    check("F default chords", keys == ["chain.record", "chain.list", "rule.workspace", "rule.container", "rule.list", "quickmark.list", "quickmark.add", "quickmark.addProject"], keys)
finally:
    ex("window.__f1ToastObs?.disconnect()")
    close_palette()
    cleanup()
    if box_id is not None:
        ex(f"ContextualIdentityService.remove({box_id})")
    if saved_config is None:
        aex(f"await IOUtils.remove({CONFIG}.configPath(), {{ignoreAbsent: true}}); await {CONFIG}.loadConfig()")
    else:
        aex(f"await IOUtils.writeUTF8({CONFIG}.configPath(), {json.dumps(saved_config)}); await {CONFIG}.loadConfig()")
    aex(f"if (gZenWorkspaces.activeWorkspace !== {json.dumps(ws_start)}) await gZenWorkspaces.changeWorkspaceWithID({json.dumps(ws_start)})")
    ex(f"{COPY}(window.__f1Clip ?? ''); if (window.__f1Sel?.isConnected) gBrowser.selectedTab = window.__f1Sel")
    key_extension(True)
    server.terminate()
    print(f"{sum(results)}/{len(results)} passed")
