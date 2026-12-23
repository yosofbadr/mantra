"""Sidebar browse mode. Moving with counts, relative numbers, Esc
back to the start tab, peek, open, select, close and undo, move tabs with
y and p, folders with h and l, workspaces with H and L, actions, marks,
and the ways in and out (⌘. e, Ctrl-h with the vim layer, Ctrl-l, the
leader). Test profile only, in the background. Pages come from a local
server on 127.0.0.1. Keeps mantra.json and the clipboard as they were and
closes only the tabs and folder it made."""
import os, sys, tempfile, subprocess, socket
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from harness import *

CTRL = ""
SHIFT = ""
def aex(js):
    return m.cmd("WebDriver:ExecuteAsyncScript", {"script": "const done = arguments[arguments.length - 1];\n(async () => {" + js + "})().then(done, e => done('ERR ' + e));", "args": []})["value"]

results = []
def check(name, ok, detail=""):
    ok = bool(ok); results.append(ok)
    print(("PASS " if ok else "FAIL ") + name, "" if ok else detail)
def keys(*names, wait=0.25):
    for k in names:
        act(k); time.sleep(0.08)
    time.sleep(wait)
def close_palette():
    for _ in range(4): act(ESC)
    time.sleep(0.3)
def active(): return ex("return document.documentElement.hasAttribute('mantra-browse')")
def hl(): return ex("const e = document.querySelector('tab[mantra-hl], zen-folder[mantra-hl]'); return e ? e.label : null")
def rel(label):
    return ex(f"""const e = [...document.querySelectorAll('tab, zen-folder')].find(x => x.label === {json.dumps(label)});
      if (!e) return null; const box = e.localName === 'tab' ? e.querySelector('.tab-content') : e.querySelector(':scope > .tab-group-label-container');
      return box?.getAttribute('mantra-rel') ?? null""")
def selected(): return ex("return [...document.querySelectorAll('tab[mantra-sel], zen-folder[mantra-sel]')].map(e => e.label)")
def hud(): return ex("const h = document.getElementById('mantra-browse'); return h && !h.hidden ? h.textContent : ''")
def leftovers(): return ex("return document.querySelectorAll('[mantra-hl], [mantra-sel], [mantra-yank], [mantra-rel]').length")
def sel(): return ex("return gBrowser.selectedTab.label")
def order(prefix="G1 "):
    return ex(f"return gBrowser.visibleTabs.map(t => t.label).filter(l => l.startsWith({json.dumps(prefix)}))")
def select(label, wait=0.5):
    ex(f"gBrowser.selectedTab = [...gBrowser.tabs].find(t => t.label === {json.dumps(label)})"); time.sleep(wait)
def enter():
    run_cmd("sidebar.browse")
def run_cmd(cid, wait=0.6):
    ex(f"mantra.run({json.dumps(cid)})"); time.sleep(wait)
def go_to(label):
    """Moves the highlight to a row with gg then j."""
    keys("g", "g")
    for _ in range(60):
        if hl() == label: return True
        keys("j", wait=0.05)
    return hl() == label
def leader(*ks):
    ex("gBrowser.selectedBrowser.focus()"); time.sleep(0.2)
    act("+" + META, ".", "-" + META); time.sleep(0.15)
    for k in ks:
        act(k); time.sleep(0.12)
    time.sleep(0.8)
def wait_for(fn, timeout=4.0):
    end = time.time() + timeout
    while time.time() < end:
        v = fn()
        if v: return v
        time.sleep(0.2)
    return fn()

CONFIG = "ChromeUtils.importESModule('chrome://sine/content/mantra/config.sys.mjs')"
OPS = "ChromeUtils.importESModule('chrome://sine/content/mantra/ops.sys.mjs')"
CLIP = "ChromeUtils.importESModule('chrome://sine/content/mantra/palette/query.sys.mjs').readClipboard()"
COPY = "ChromeUtils.importESModule('chrome://sine/content/mantra/palette/sources.sys.mjs').copy"

root = tempfile.mkdtemp(prefix="mantra-g1-")
NAMES = ["a", "b", "c", "d", "e", "f", "p", "q", "w"]
for name in NAMES:
    open(os.path.join(root, f"{name}.html"), "w").write(f"<title>G1 {name.upper()}</title>{name}")
sock = socket.socket(); sock.bind(("127.0.0.1", 0)); PORT = sock.getsockname()[1]; sock.close()
server = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT), "--bind", "127.0.0.1", "--directory", root],
                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
BASE = f"http://127.0.0.1:{PORT}"
time.sleep(0.8)
def url(name): return f"{BASE}/{name}.html"
def add(name):
    ex(f"gBrowser.addTrustedTab({json.dumps(url(name))}, {{inBackground: true}})")
def labels(): return ex("return gZenWorkspaces.allStoredTabs.map(t => t.label)")
def arrange(names="abcdef"):
    """Puts the test tabs at the end of this workspace's loose tabs, in order."""
    for n in names:
        ex(f"""const t = [...gBrowser.tabs].find(t => t.label === 'G1 {n.upper()}'); const last = gBrowser.visibleTabs.filter(x => !x.pinned && !x.group).at(-1);
          if (t && last && t !== last) gBrowser.moveTabAfter(t, last)""")
    time.sleep(0.4)

saved_config = aex(f"try {{ return await IOUtils.readUTF8({CONFIG}.configPath()); }} catch {{ return null; }}")
ws_start = ex("return gZenWorkspaces.activeWorkspace")
ws_other = ex("return gZenWorkspaces.getWorkspaces().find(w => w.uuid !== gZenWorkspaces.activeWorkspace)")
ex(f"window.__g1Clip = {CLIP}; window.__g1Sel = gBrowser.selectedTab")
time.sleep(1)
try:
    for n in ["a", "b", "c", "d", "e", "f"]:
        add(n); time.sleep(0.15)
    wait_for(lambda: all(f"G1 {n.upper()}" in labels() for n in "abcdef"), 8)
    arrange()
    check("start order", order() == ["G1 A", "G1 B", "G1 C", "G1 D", "G1 E", "G1 F"], order())
    select("G1 C")

    # A. In, moving, numbers, out.
    enter()
    check("A browse mode starts", active() and "Browse" in hud(), (active(), hud()))
    FIT = """const h = document.getElementById('mantra-browse').getBoundingClientRect(), t = document.getElementById('tabbrowser-tabs').getBoundingClientRect();
      const lines = [...document.querySelectorAll('#mantra-browse .mantra-browse-keys > span')].map(s => s.getClientRects().length);
      return { at: [h.left, h.right, t.left, t.right].map(Math.round), inside: Math.abs(h.left - t.left) < 1 && Math.abs(h.right - t.right) < 1, whole: lines.length > 0 && lines.every(n => n === 1) }"""
    # The sidebar may still be sliding in; the card follows it.
    wait_for(lambda: ex(FIT)["inside"], 2)
    fit = ex(FIT)
    check("A the key card lines up with the tab rows, no hint breaks across lines", fit["inside"] and fit["whole"], fit)
    check("A highlight starts on this tab", hl() == "G1 C", hl())
    pos = rel("G1 C")
    check("A this row shows its position", pos and pos.isdigit() and int(pos) >= 3, pos)
    check("A rows around show their distance", rel("G1 D") == "1" and rel("G1 E") == "2" and rel("G1 B") == "1", (rel("G1 D"), rel("G1 E"), rel("G1 B")))
    keys("j")
    check("A j moves down", hl() == "G1 D", hl())
    keys("2", "j")
    check("A 2j moves two", hl() == "G1 F", hl())
    keys("3", "k")
    check("A 3k moves up three", hl() == "G1 C", hl())
    check("A numbers follow the highlight", rel("G1 F") == "3", rel("G1 F"))
    keys("G")
    last = hl()
    check("A G goes to the last row", last == ex("return gBrowser.visibleTabs.at(-1).label"), last)
    keys("g", "g")
    check("A gg goes to the first row", hl() == ex("return gBrowser.visibleTabs[0].label"), hl())
    keys(*pos, "G")
    check("A count then G goes to that row", hl() == "G1 C", hl())
    check("A moving doesn't switch tabs", sel() == "G1 C", sel())
    keys("j", "l")
    check("A l shows the tab and keeps browsing", sel() == "G1 D" and active(), (sel(), active()))
    keys("j", ESC, wait=0.8)
    check("A Esc goes back to the start tab", sel() == "G1 C" and not active(), (sel(), active()))
    check("A Esc removes every mark it drew", leftovers() == 0 and hud() == "", leftovers())
    check("A keys go back to the page", ex("return document.commandDispatcher.focusedElement?.localName ?? 'none'") in ("browser", "none") and ex("return Services.focus.focusedWindow !== window || !!gBrowser.selectedBrowser.matches(':focus') || document.activeElement === gBrowser.selectedBrowser"), ex("return document.activeElement?.localName"))

    enter(); keys("j", "j", ENTER, wait=0.8)
    check("A Enter opens the highlighted tab and leaves", sel() == "G1 E" and not active(), (sel(), active()))

    # B. Select, close, undo.
    select("G1 B"); enter()
    keys("v", "j", "v")
    check("B v selects rows", selected() == ["G1 B", "G1 C"], selected())
    check("B HUD counts the selection", "2 selected" in hud(), hud())
    keys("x", wait=1.0)
    check("B x closes the selected tabs", "G1 B" not in labels() and "G1 C" not in labels() and active(), labels())
    check("B highlight moves to a row that's still there", hl() is not None, hl())
    keys("u", wait=2.0)
    check("B u brings them back", wait_for(lambda: "G1 B" in labels() and "G1 C" in labels(), 4), labels())
    check("B still browsing after undo", active(), active())
    arrange()
    go_to("G1 D"); keys("2", "x", wait=1.0)
    check("B 2x closes two tabs from the highlight", "G1 D" not in labels() and "G1 E" not in labels() and "G1 F" in labels(), order())
    keys("u", wait=2.0)
    check("B u brings the two back", wait_for(lambda: "G1 D" in labels() and "G1 E" in labels(), 4), labels())
    arrange()
    go_to("G1 A"); keys("J", "J")
    check("B J selects while moving", selected() == ["G1 A", "G1 B", "G1 C"] and hl() == "G1 C", (selected(), hl()))
    keys("K")
    check("B K back unselects the row you left", selected() == ["G1 A", "G1 B"], selected())
    keys(ESC)
    check("B first Esc clears the selection and stays", selected() == [] and active(), (selected(), active()))
    keys(ESC, wait=0.6)

    # C. Move tabs with y and p.
    arrange()
    before = order()
    check("C start order", before == ["G1 A", "G1 B", "G1 C", "G1 D", "G1 E", "G1 F"], before)
    enter(); go_to("G1 A"); keys("y")
    check("C y marks the tab to move", "1 to move" in hud() and ex("return !!document.querySelector('tab[mantra-yank]')"), hud())
    go_to("G1 D"); keys("p", wait=0.8)
    check("C p puts it after the highlight", order() == ["G1 B", "G1 C", "G1 D", "G1 A", "G1 E", "G1 F"], order())
    check("C highlight follows the moved tab", hl() == "G1 A", hl())
    go_to("G1 E"); keys("v", "j", "v", "y")
    go_to("G1 B"); keys("P", wait=0.8)
    check("C P puts several before, in order", order() == ["G1 E", "G1 F", "G1 B", "G1 C", "G1 D", "G1 A"], order())
    keys("u", wait=1.5)
    check("C u undoes the move", order() == ["G1 B", "G1 C", "G1 D", "G1 A", "G1 E", "G1 F"], order())
    keys(ESC, wait=0.6)

    # D. Folders.
    add("p"); add("q")
    wait_for(lambda: "G1 P" in labels() and "G1 Q" in labels(), 6)
    ex("const tabs = ['G1 P', 'G1 Q'].map(l => [...gBrowser.tabs].find(t => t.label === l)); gZenFolders.createFolder(tabs, {label: 'G1 Folder', renameFolder: false})")
    time.sleep(1.2)
    select("G1 A"); enter()
    ok = go_to("G1 Folder")
    check("D the folder is a row", ok, hl())
    check("D HUD names the folder", "folder, 2 tabs" in hud(), hud())
    keys("l")
    check("D l on an open folder steps into it", hl() == "G1 P", hl())
    keys("h")
    check("D h goes to the folder", hl() == "G1 Folder", hl())
    keys("h", wait=0.8)
    collapsed = ex("return [...document.querySelectorAll('zen-folder')].find(f => f.label === 'G1 Folder').collapsed")
    check("D h on an open folder closes it", collapsed, collapsed)
    keys("j")
    check("D closed folder's tabs are skipped", hl() not in ("G1 P", "G1 Q"), hl())
    keys("k", "l", wait=0.8)
    check("D l opens a closed folder", not ex("return [...document.querySelectorAll('zen-folder')].find(f => f.label === 'G1 Folder').collapsed"))
    keys(ENTER, wait=0.8)
    check("D Enter on a folder closes it and keeps browsing", ex("return [...document.querySelectorAll('zen-folder')].find(f => f.label === 'G1 Folder').collapsed") and active())
    keys("z", "R", wait=0.8)
    check("D zR opens every folder", not ex("return [...document.querySelectorAll('zen-folder')].find(f => f.label === 'G1 Folder').collapsed"))
    go_to("G1 Q"); keys("z", "M", wait=0.8)
    check("D zM closes every folder and goes to its row", ex("return [...document.querySelectorAll('zen-folder')].find(f => f.label === 'G1 Folder').collapsed") and hl() == "G1 Folder", hl())
    keys("z", "R", wait=0.6)
    go_to("G1 F"); keys("y"); go_to("G1 Folder"); keys("p", wait=1.0)
    in_folder = ex("return [...gBrowser.tabs].find(t => t.label === 'G1 F')?.group?.label ?? null")
    check("D p on a folder puts the tab in it", in_folder == "G1 Folder", in_folder)
    keys("x", wait=0.6)
    check("D x on a folder explains instead of deleting", ex("return [...document.querySelectorAll('zen-folder')].some(f => f.label === 'G1 Folder')"))
    keys(ESC, ESC, wait=0.6)

    # E. Workspaces.
    if ws_other:
        select("G1 A"); enter()
        keys("L", wait=1.5)
        check("E L goes to the next workspace and keeps browsing", ex("return gZenWorkspaces.activeWorkspace") != ws_start and active(), active())
        check("E the card says an empty workspace has no tabs", "no tabs here" in hud(), hud())
        keys("j", "x", ENTER, wait=0.4)
        check("E keys that need a tab do nothing there", active() and ex("return gZenWorkspaces.activeWorkspace") != ws_start)
        keys("H", wait=1.5)
        check("E H comes back", ex("return gZenWorkspaces.activeWorkspace") == ws_start and active())
        go_to("G1 D"); keys("y", "L", wait=1.5); keys("p", wait=1.2)
        there = ex("return gZenWorkspaces.allStoredTabs.find(t => t.label === 'G1 D')?.getAttribute('zen-workspace-id')")
        check("E p moves a tab into an empty workspace", there == ws_other["uuid"] and hl() == "G1 D" and active(), (there, hl(), active()))
        keys("u", wait=1.2); keys("H", wait=1.5)
        check("E u moves it back", active() and "G1 D" in order(), order())
        keys(ESC, wait=0.8)
        check("E Esc after a switch goes back to the start tab", sel() == "G1 A" and ex("return gZenWorkspaces.activeWorkspace") == ws_start, sel())

    # F. Actions, marks, other keys.
    select("G1 A"); enter(); go_to("G1 B"); keys("v", "j", "v", "a", wait=0.8)
    st = ex(state)
    check("F a opens the palette's actions for the selection", st["open"] and st["acts"] is not None and not active(), st)
    check("F actions name the tabs", st["acts"] and any("Close 2 tabs" in a for a in st["acts"]), st["acts"])
    close_palette()
    enter(); go_to("G1 C"); keys("m", "z", wait=0.5)
    go_to("G1 A"); keys("'", "z")
    check("F m and ' set and find a mark", hl() == "G1 C", hl())
    keys(ESC, wait=0.6)
    ex("const s = ChromeUtils.importESModule('chrome://sine/content/mantra/store.sys.mjs'); const m = {...s.get('marks', {})}; delete m.z; s.set('marks', m)")
    enter(); keys("?")
    check("F ? shows every key", "zM zR" in hud(), hud())
    keys("/", wait=0.8)
    check("F / opens tab search", ex(state)["open"] and not active())
    close_palette()

    # G. Ways in and out.
    leader("e")
    check("G ⌘. e starts browse mode", active(), active())
    act("+" + CTRL, "l", "-" + CTRL); time.sleep(0.6)
    check("G Ctrl-l goes back to the page", not active())
    enter(); act("+" + META, ".", "-" + META); time.sleep(0.4)
    check("G the leader leaves browse mode for a chord", not active() and ex("return mantra.chordActive"), (active(),))
    act(ESC); time.sleep(0.4)
    aex(f"await {CONFIG}.setConfigValue('vim', true)"); time.sleep(0.6)
    select("G1 A", 0.8)
    ex("gBrowser.selectedBrowser.focus()"); time.sleep(0.4)
    act("+" + CTRL, "h", "-" + CTRL); time.sleep(0.8)
    check("G vim layer: Ctrl-h from the page starts browse mode", active(), active())
    keys(ESC, wait=0.6)
    aex(f"await {CONFIG}.setConfigValue('vim', false)"); time.sleep(0.4)
    select("G1 D"); enter(); go_to("G1 E")
    check("G setup: highlight on E", hl() == "G1 E", hl())
    ex("gBrowser.removeTab([...gBrowser.tabs].find(t => t.label === 'G1 E'))"); time.sleep(0.8)
    check("G a closed tab's row is dropped and the highlight moves on", active() and hl() not in (None, "G1 E"), hl())
    keys(ESC, wait=0.6)
finally:
    if ex("return document.documentElement.hasAttribute('mantra-browse')"): act(ESC); act(ESC); time.sleep(0.5)
    close_palette()
    aex(f"if (gZenWorkspaces.activeWorkspace !== {json.dumps(ws_start)}) await gZenWorkspaces.changeWorkspaceWithID({json.dumps(ws_start)})")
    ex(f"for (const f of {OPS}.folders(window)) if (f.label === 'G1 Folder') f.delete();")
    time.sleep(0.5)
    ex(f"gBrowser.removeTabs(gZenWorkspaces.allStoredTabs.filter(t => t.linkedBrowser?.currentURI?.spec.includes('127.0.0.1:{PORT}') || /^G1 /.test(t.label)))")
    if saved_config is None:
        aex(f"await IOUtils.remove({CONFIG}.configPath(), {{ignoreAbsent: true}}); await {CONFIG}.loadConfig()")
    else:
        aex(f"await IOUtils.writeUTF8({CONFIG}.configPath(), {json.dumps(saved_config)}); await {CONFIG}.loadConfig()")
    ex(f"{COPY}(window.__g1Clip ?? ''); if (window.__g1Sel?.isConnected) gBrowser.selectedTab = window.__g1Sel")
    server.terminate()
    print(f"{sum(results)}/{len(results)} passed")
