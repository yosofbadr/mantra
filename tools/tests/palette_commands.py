"""Command parity: steps in the palette (pick, ask, confirm with a tab
list), bulk close and reopen, duplicates, folders, workspaces, split view.
Test profile only. Turns other key extensions off while it runs."""
import os, sys; sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from harness import *

SK = "key-extension@example.invalid"
def key_extension(on):
    ex(f"""const {{ AddonManager }} = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
    AddonManager.getAddonByID("{SK}").then(a => a && a.{'enable' if on else 'disable'}());""")

TAB = ""; UP = ""; SHIFT = ""
def leader(*keys):
    ex("gBrowser.selectedBrowser.focus()"); time.sleep(0.2)
    act("+" + META, ".", "-" + META); time.sleep(0.15)
    for k in keys:
        act(k); time.sleep(0.12)
    time.sleep(0.5)
def typ(text):
    act(*text); time.sleep(0.4)
def page(title, body="x"):
    return f"data:text/html,<title>{title}</title>{body}"
def check(name, ok, detail=""):
    print(("PASS " if ok else "FAIL ") + name, detail)

TEST_TABS = "['Anchor','Zz1','Zz2','Zz3','Dupe','SplitA','SplitB','B2FolderTab']"
PROBE_NAMES = "['B2 probe','Renamed probe']"
def clear_test_tabs():
    # Only things this test creates, matched by name. Never other workspaces.
    ex(f"""for (const f of document.querySelectorAll('zen-folder')) if ({PROBE_NAMES}.includes(f.label)) f.delete();
    const ws = gZenWorkspaces.getWorkspaces().filter(w => {PROBE_NAMES}.includes(w.name));
    if (ws.length && gZenWorkspaces.getWorkspaces().length > ws.length) {{
      if (ws.some(w => w.uuid === gZenWorkspaces.activeWorkspace))
        gZenWorkspaces.changeWorkspaceWithID(gZenWorkspaces.getWorkspaces().find(w => !{PROBE_NAMES}.includes(w.name)).uuid);
      for (const w of ws) gZenWorkspaces.removeWorkspace(w.uuid);
    }}
    gBrowser.removeTabs(gZenWorkspaces.allStoredTabs.filter(t => {TEST_TABS}.includes(t.label)));"""); time.sleep(1.5)
def current_row():
    rows = ex(state)["rows"]
    return next((r for r in rows if r.startswith(">")), "")
def make_probe_folder():
    ex("""const t = gBrowser.addTrustedTab('data:text/html,<title>B2FolderTab</title>f', {inBackground: true});
    gZenFolders.createFolder([t], {label: 'B2 probe', renameFolder: false});"""); time.sleep(1)

clear_test_tabs()
make_probe_folder()
key_extension(False); time.sleep(1.5)
try:
    # A. Commands are searchable and a step command opens a step.
    cmdk(); time.sleep(0.3); typ(">sort tabs"); show("A palette >sort:")
    act(ENTER); time.sleep(0.4); show("A sort step:")
    st_ = ex(state); check("A sort step lists orders", any("title" in r.lower() for r in st_["rows"]), st_["rows"][:3])
    act(ESC); time.sleep(0.2); act(ESC); act(ESC); time.sleep(0.3)

    # B. Close tabs below, with the list, leave one out, then reopen.
    ex(f"""window.__a = gBrowser.addTrustedTab('{page("Anchor")}');
    window.__z = ['Zz1','Zz2','Zz3'].map(n => gBrowser.addTrustedTab('data:text/html,<title>' + n + '</title>' + n, {{inBackground: true}}));
    gBrowser.moveTabsAfter(window.__z, gBrowser.tabs[gBrowser.tabs.length - 1]);
    gBrowser.moveTabBefore(window.__a, window.__z[0]); gBrowser.selectedTab = window.__a;""")
    time.sleep(1)
    below = ex("return gBrowser.tabs.slice(gBrowser.tabs.indexOf(gBrowser.selectedTab) + 1).map(t => t.label)")
    print("tabs below anchor:", below)
    leader("b", "r"); show("B confirm:"); shot("b2-confirm")
    act(DOWN); act(DOWN); time.sleep(0.2); act(ENTER); time.sleep(0.4); show("B after leaving one out:")
    act(UP); act(UP); time.sleep(0.2)
    s = ex(state); print("cursor rows:", s["rows"][:2])
    act(ENTER); time.sleep(0.8)
    left = ex("return gBrowser.tabs.map(t => t.label)")
    check("B closed the others, kept the left-out tab", "Zz1" in left and "Zz2" not in left and "Zz3" not in left, left[-4:])
    print("toast:", ex("return document.getElementById('zl-toast')?.textContent"))
    leader("b", "u"); time.sleep(1)
    left = ex("return gBrowser.tabs.map(t => t.label)")
    check("B one reopen restores the batch", "Zz2" in left and "Zz3" in left, left[-4:])

    # C. Duplicates.
    ex(f"""for (let i = 0; i < 2; i++) gBrowser.addTrustedTab('{page("Dupe")}', {{inBackground: true}});""")
    time.sleep(1)
    leader("b", "x"); show("C dedup confirm:")
    act(ENTER); time.sleep(0.8)
    n = ex("return gBrowser.tabs.filter(t => t.label === 'Dupe').length")
    check("C one Dupe tab left", n == 1, n)

    # D. Rename a folder: pick, then type over the old name.
    leader("z", "r"); typ("B2 probe"); show("D folder pick:")
    act(ENTER); time.sleep(0.4); show("D folder ask:"); shot("b2-ask")
    typ("Renamed probe"); act(ENTER); time.sleep(0.5)
    label = ex("return [...document.querySelectorAll('zen-folder')].map(f => f.label)")
    check("D folder renamed", "Renamed probe" in label, label)

    # E. Rename the workspace, then put the name back.
    old = ex("return gZenWorkspaces.getActiveWorkspaceFromCache().name")
    leader(TAB, "r"); show("E ws ask:")
    typ("Space X"); act(ENTER); time.sleep(0.5)
    new = ex("return gZenWorkspaces.getActiveWorkspaceFromCache().name")
    check("E workspace renamed", new == "Space X", new)
    ex(f"const ws = gZenWorkspaces.getActiveWorkspaceFromCache(); ws.name = {old!r}; gZenWorkspaces.saveWorkspace(ws);")

    # F. Split view commands.
    ex(f"""window.__s = ['SplitA','SplitB'].map(n => gBrowser.addTrustedTab('data:text/html,<title>' + n + '</title>' + n));
    gBrowser.selectedTab = window.__s[0]; gZenViewSplitter.splitTabs(window.__s, 'vsep', 0);""")
    time.sleep(1.2)
    av = ex("return mantra.available()")
    check("F split commands show in a split", all(c in av for c in ["split.rotate", "split.flip", "split.even", "split.leave", "split.off"]))
    d0 = ex("const s = gZenViewSplitter; return s._data[s.currentView].layoutTree.direction")
    ex("mantra.run('split.flip')"); time.sleep(0.5)
    d1 = ex("const s = gZenViewSplitter; return s._data[s.currentView].layoutTree.direction")
    check("F flip", d0 != d1, f"{d0} -> {d1}"); shot("b2-flip")
    o0 = ex("const s = gZenViewSplitter; return s._data[s.currentView].layoutTree.children.map(c => c.tab?.label)")
    ex("mantra.run('split.rotate')"); time.sleep(0.5)
    o1 = ex("const s = gZenViewSplitter; return s._data[s.currentView].layoutTree.children.map(c => c.tab?.label)")
    check("F rotate", o0 != o1, f"{o0} -> {o1}")
    ex("mantra.run('split.even')"); time.sleep(0.3)
    ex("mantra.run('split.leave')"); time.sleep(0.8)
    check("F leave split", not ex("return gZenViewSplitter.splitViewActive"))

    # G. Sort unpinned tabs by title through the step.
    # The step shows the new order first; Enter sorts.
    leader("b", "s"); typ("a to z"); act(ENTER); time.sleep(0.6); act(ENTER); time.sleep(0.6)
    # Tabs in a split view keep their place, so they are not checked.
    loose = ex("return gBrowser.tabs.filter(t => !t.pinned && !t.hidden && !t.splitView && !t.hasAttribute('zen-empty-tab')).map(t => t.label)")
    check("G sorted A to Z", loose == sorted(loose, key=lambda x: x.lower()) or loose == sorted(loose), loose)

    # H. Folder to workspace, then delete that workspace through the step.
    before = ex("return gZenWorkspaces.getWorkspaces().length")
    leader("z", "W"); typ("Renamed probe"); act(ENTER); time.sleep(2.5)
    names = ex("return gZenWorkspaces.getWorkspaces().map(w => w.name)")
    made = len(names) == before + 1 and "Renamed probe" in names
    check("H folder became a workspace", made, names)
    check("H on the new workspace", ex("return gZenWorkspaces.getActiveWorkspaceFromCache().name") == "Renamed probe")
    if not made:
        print("SKIP H delete: no probe workspace to delete")
    else:
        leader(TAB, "d"); typ("Renamed probe"); show("H delete pick:")
        if "| Renamed probe |" not in current_row():
            print("SKIP H delete: cursor is not on the probe workspace:", current_row()); act(ESC); act(ESC)
        else:
            act(ENTER); time.sleep(0.4); show("H delete confirm:")
            if '"Renamed probe"' not in current_row():
                print("SKIP H delete: confirm row names another workspace:", current_row()); act(ESC); act(ESC)
            else:
                act(ENTER); time.sleep(2.5)
                names = ex("return gZenWorkspaces.getWorkspaces().map(w => w.name)")
                check("H workspace deleted, others kept", "Renamed probe" not in names and len(names) == before, names)
finally:
    act(ESC); act(ESC)
    clear_test_tabs()
    key_extension(True)
