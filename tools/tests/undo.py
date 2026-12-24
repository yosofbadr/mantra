"""Undo: one undo for each bulk change. Bulk close (Cmd+Z in the
palette), bulk move to a workspace, bulk pin, new folder, sort, close
duplicates (across workspaces), undo right after closing, and the undo
command's label. Test profile only, runs in the background and removes only
the tabs it made."""
import os, sys; sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from harness import *

def aex(js):
    return m.cmd("WebDriver:ExecuteAsyncScript", {"script": "const done = arguments[arguments.length - 1];\n(async () => {" + js + "})().then(done, e => done('ERR ' + e));", "args": []})["value"]

results = []
def check(name, ok, detail=""):
    results.append(ok)
    print(("PASS " if ok else "FAIL ") + name, detail)
def typ(text):
    a = []
    for ch in text: a += [{"type": "keyDown", "value": ch}, {"type": "keyUp", "value": ch}]
    m.cmd("WebDriver:PerformActions", {"actions": [{"type": "key", "id": "kb", "actions": a}]})
    m.cmd("WebDriver:ReleaseActions", {}); time.sleep(0.5)
def close_palette():
    for _ in range(4): act(ESC)
    time.sleep(0.3)
def page(title):
    return f"data:text/html,<title>{title}</title>{title}"
def mark_all():
    act("+" + META, "+\ue008", "a", "-\ue008", "-" + META); time.sleep(0.3)
def cmd_z():
    act("+" + META, "z", "-" + META); time.sleep(1.2)
def toast():
    return ex("const t = document.getElementById('mantra-toast'); return t && !t.hidden ? t.textContent : ''")
def undo_cmd():
    ex("mantra.run('mantra.undo')"); time.sleep(1.5)

# Where every tab is: label, workspace, pinned, folder, in list order.
LAYOUT = """return gZenWorkspaces.allStoredTabs.filter(t => !t.hasAttribute('zen-empty-tab'))
  .map(t => [t.label, (t.getAttribute('zen-workspace-id') || '').slice(1, 7), t.pinned, t.group?.label ?? '', t.muted])"""
def layout(): return ex(LAYOUT)
def order(): return ex("return gBrowser.tabs.filter(t => !t.hasAttribute('zen-empty-tab')).map(t => t.label)")

PROBES = "['UndoProbeA','UndoProbeB','UndoProbeC','UndoDup','UndoFast','UndoFastOne','UndoFastTwo']"
def cleanup():
    ex(f"""for (const f of document.querySelectorAll('zen-folder')) if (f.label === 'Undo probe' || [...f.tabs].some(t => {PROBES}.includes(t.label))) f.delete();
    gBrowser.removeTabs(gZenWorkspaces.allStoredTabs.filter(t => {PROBES}.includes(t.label)));"""); time.sleep(1.5)

cleanup()
time.sleep(1)
start = layout()
ws_start = ex("return gZenWorkspaces.activeWorkspace")
ex(f"""const add = t => gBrowser.addTrustedTab('data:text/html,<title>' + t + '</title>' + t, {{inBackground: true}});
add('UndoProbeA'); add('UndoProbeB'); add('UndoProbeC');""")
wait_titles("UndoProbeA", "UndoProbeB", "UndoProbeC"); time.sleep(1)
try:
    base = layout()

    # A. Bulk close, then Cmd+Z in the palette.
    cmdk(); time.sleep(0.4); typ("undoprobe"); mark_all(); act(ENTER); time.sleep(0.4); act(ENTER); time.sleep(1.2)
    gone = ex(f"return gBrowser.tabs.filter(t => {PROBES}.includes(t.label)).length")
    check("A bulk close", gone == 0, gone)
    check("A toast names Cmd+Z", "⌘Z undoes" in toast(), toast())
    cmd_z()
    check("A Cmd+Z reopens them in place", layout() == base, (order(), [b[0] for b in base]))
    check("A toast says what it undid", toast().startswith("Undone: Close 3 tabs"), toast())
    check("A palette still open", ex(state)["open"])
    shot("b2u-undone")
    close_palette()

    # B. Bulk move to the Test workspace, then the undo command.
    test_ws = ex("return gZenWorkspaces.getWorkspaces().find(w => w.name === 'Test')?.uuid")
    if not test_ws:
        print("SKIP B: no 'Test' workspace")
    else:
        cmdk(); time.sleep(0.4); typ("undoprobe"); mark_all(); act(ENTER); time.sleep(0.4)
        typ("workspace"); act(ENTER); time.sleep(0.5); typ("Test"); act(ENTER); time.sleep(1.5)
        moved = ex(f"return gZenWorkspaces.allStoredTabs.filter(t => {PROBES}.includes(t.label)).every(t => t.getAttribute('zen-workspace-id') === '{test_ws}')")
        check("B bulk move to Test", moved is True, moved)
        cmdk(); time.sleep(0.4); typ(">undo"); time.sleep(0.3)
        cur = next((r for r in ex(state)["rows"] if r.startswith(">")), "")
        check("B undo row names the change", "Undo: Move 3 tabs to Test" in cur, cur)
        shot("b2u-row")
        act(ENTER); time.sleep(1.5)
        check("B undo puts them back", layout() == base, (layout()[-6:], base[-6:]))
        close_palette()

    # C. Bulk pin, Cmd+Z.
    cmdk(); time.sleep(0.4); typ("undoprobe"); mark_all(); act(ENTER); time.sleep(0.4); typ("pin 3"); act(ENTER); time.sleep(0.8)
    pinned = ex(f"return gBrowser.tabs.filter(t => {PROBES}.includes(t.label)).map(t => t.pinned)")
    check("C bulk pin", pinned == [True, True, True], pinned)
    cmd_z()
    check("C Cmd+Z unpins them in place", layout() == base, order())
    close_palette()

    # D. New folder with the 3 tabs, then the undo command.
    cmdk(); time.sleep(0.4); typ("undoprobe"); mark_all(); act(ENTER); time.sleep(0.4); typ("new folder"); act(ENTER); time.sleep(1.2)
    act(ESC); time.sleep(0.3)  # Zen's rename box
    infolder = ex(f"return gBrowser.tabs.filter(t => {PROBES}.includes(t.label)).map(t => !!t.group?.isZenFolder)")
    check("D new folder", infolder == [True, True, True], infolder)
    nfolders = ex("return document.querySelectorAll('zen-folder').length")
    undo_cmd()
    check("D undo takes them out, unpinned, in place", layout() == base, layout()[-6:])
    check("D undo deletes the folder", ex("return document.querySelectorAll('zen-folder').length") == nfolders - 1)

    # E. Sort Z to A, then the undo command.
    before = order()
    ex("mantra.run('tab.sort')"); time.sleep(0.5); typ("Z to A"); act(ENTER); time.sleep(0.6); act(ENTER); time.sleep(1)
    check("E sort changed the order", order() != before, order())
    undo_cmd()
    check("E undo restores the order", order() == before, order())

    # F. Close duplicates, one copy in the Test workspace, then undo. The
    # selected copy stays; the other two close.
    ex(f"""const add = () => gBrowser.addTrustedTab('{page('UndoDup')}', {{inBackground: true}});
    window.__selBefore = gBrowser.selectedTab; const keep = add(); add(); const away = add();
    setTimeout(() => {{ gBrowser.selectedTab = keep; if ('{test_ws}') gZenWorkspaces.moveTabsToWorkspace([away], '{test_ws}'); }}, 600);"""); time.sleep(2)
    wait_until("return gZenWorkspaces.allStoredTabs.filter(t => t.label === 'UndoDup').length === 3", 15)
    before = layout()
    ex("mantra.run('tab.dedup')"); time.sleep(0.5); act(ENTER); time.sleep(1.5)
    left = ex("return gZenWorkspaces.allStoredTabs.filter(t => t.label === 'UndoDup').length")
    check("F dedup closed 2 copies", left == 1, left)
    undo_cmd()
    after = layout()
    check("F undo reopens both, one in Test", after == before, (before, after))
    check("F undo stays in this workspace", ex("return gZenWorkspaces.activeWorkspace") == ws_start, ex("return gZenWorkspaces.activeWorkspace"))
    ex("if (window.__selBefore?.isConnected) gBrowser.selectedTab = window.__selBefore")

    # G. Cmd+Z leaves older changes alone (the palette opened after them).
    ex("gBrowser.removeTabs(gBrowser.tabs.filter(t => t.label === 'UndoDup'))"); time.sleep(1)
    cmdk(); time.sleep(0.4); typ("abc"); cmd_z()
    check("G Cmd+Z after reopening the palette doesn't undo", ex("return gBrowser.tabs.filter(t => t.label === 'UndoDup').length") == 0)
    close_palette()

    # I. Undo right after closing, before Firefox has saved the closed tab:
    # a tab that just loaded, and one that just went to another page.
    def undo_at_once(title, then=None):
        ex(f"window.__fast = gBrowser.addTrustedTab(\"{page(title)}\", {{inBackground: false}})")
        wait_titles(title)
        if then:
            ex(f"window.__fast.linkedBrowser.fixupAndLoadURIString(\"{page(then)}\", {{triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal()}})")
            wait_titles(then)
        ex("mantra.run('tab.close'); mantra.run('mantra.undo')")
        # Not the toast: it can still say "Undone" from the check before.
        wait_until(f"return gBrowser.tabs.some(t => t !== window.__fast && !t.closing && t.label === '{then or title}')", 10)
        n = ex(f"return gBrowser.tabs.filter(t => !t.closing && t.label === '{then or title}').length")
        ex(f"gBrowser.removeTabs(gBrowser.tabs.filter(t => ['{title}', '{then}'].includes(t.label)))"); time.sleep(0.5)
        return n
    n = undo_at_once("UndoFast"); check("I undo right after closing a new tab", n == 1, n)
    n = undo_at_once("UndoFastOne", "UndoFastTwo"); check("I undo right after a tab changed page", n == 1, n)
    ex("if (window.__selBefore?.isConnected) gBrowser.selectedTab = window.__selBefore")

    # H. Terminal theme screenshot of the undo row.
    ex("mantra.run('mantra.theme')"); time.sleep(0.5)
    cmdk(); time.sleep(0.4); typ(">undo"); time.sleep(0.4); shot("b2u-row-alt")
    close_palette()
    ex("mantra.run('mantra.theme')"); time.sleep(0.5)
finally:
    close_palette()
    cleanup()
    end = layout()
    print("layout back to start:", end == start, "" if end == start else (start, end))
    print(f"{sum(results)}/{len(results)} passed")
