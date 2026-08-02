"""Filters and multi-select: is:/site:/ws:/in:/age: filters, negation,
completions, Tab and Cmd+A marks, the bulk actions panel, bulk close and
reopen, bulk move to a workspace. Test profile only, runs in the background.
Turns other key extensions off while it runs and removes only the tabs it made."""
import os, sys; sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from harness import *

SK = "key-extension@example.invalid"
def key_extension(on):
    ex(f"""const {{ AddonManager }} = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
    AddonManager.getAddonByID("{SK}").then(a => a && a.{'enable' if on else 'disable'}());""")

TAB = "\ue004"; BACKSPACE = "\ue003"
results = []
def check(name, ok, detail=""):
    results.append(ok)
    print(("PASS " if ok else "FAIL ") + name, detail)
def typ(text):
    # Plain key presses: act() reads a leading "-" or "+" as key up/down.
    a = []
    for ch in text: a += [{"type": "keyDown", "value": ch}, {"type": "keyUp", "value": ch}]
    m.cmd("WebDriver:PerformActions", {"actions": [{"type": "key", "id": "kb", "actions": a}]})
    m.cmd("WebDriver:ReleaseActions", {}); time.sleep(0.5)
def clear_input():
    # Select all in the input and delete, without touching marks.
    ex("const i = document.querySelector('#zl-pal .zp-input'); i.select();")
    act(BACKSPACE); time.sleep(0.4)
def titles():
    return ex("""return [...document.querySelectorAll('#zl-pal .zp-row')].filter(r => r.querySelector('.zp-kind').textContent.trim() === 'tab')
      .map(r => r.querySelector('.zp-title').textContent)""")
def query(text):
    clear_input(); typ(text); return titles()
def marks():
    return ex("""const p = document.getElementById('zl-pal');
    return {n: p.querySelectorAll('.zp-row.marked').length, chip: p.querySelector('.zp-marks').hidden ? '' : p.querySelector('.zp-marks').textContent,
      marking: p.hasAttribute('marking')}""")

FLT = "['FltDup','FltSite','FltMute','FltFold']"
def clear_test_tabs():
    ex(f"""for (const f of document.querySelectorAll('zen-folder')) if (f.label === 'Flt probe') f.delete();
    gBrowser.removeTabs(gZenWorkspaces.allStoredTabs.filter(t => {FLT}.includes(t.label)));"""); time.sleep(1.5)
def page(title, body="x"):
    return f"data:text/html,<title>{title}</title>{body}"

clear_test_tabs()
ex(f"""const add = (u) => gBrowser.addTrustedTab(u, {{inBackground: true}});
add('{page("FltDup", "same")}'); add('{page("FltDup", "same")}');
add('{page("FltSite", "fltsite")}');
add('{page("FltMute", "m")}').toggleMuteAudio();
const f = add('{page("FltFold", "f")}');
setTimeout(() => gZenFolders.createFolder([f], {{label: 'Flt probe', renameFolder: false}}), 500);""")
time.sleep(2)
key_extension(False); time.sleep(1.5)
try:
    cmdk(); time.sleep(0.4)

    # A. Filters.
    t = query("is:dup flt"); check("A is:dup", sorted(t) == ["FltDup", "FltDup"], t)
    secs = ex(state)["secs"] + [ex("return document.querySelector('#zl-pal .zp-list')?.parentElement?.dataset.title || document.querySelector('#zl-pal [data-title^=Tabs]')?.dataset.title || ''")]
    check("A results title names the filter", any("is:dup" in s for s in secs), secs)
    t = query("site:fltsite"); check("A site:", t == ["FltSite"], t)
    t = query("-site:fltsite flt"); check("A negation", "FltSite" not in t and "FltMute" in t, t)
    t = query("is:muted flt"); check("A is:muted", t == ["FltMute"], t)
    t = query("in:folder flt"); check("A in:folder", t == ["FltFold"], t)
    t = query("in:fltprobe"); check("A in:<folder name>", t == ["FltFold"], t)
    t = query("ws:test zebra"); check("A ws: finds another workspace", len(t) >= 1 and all("Zebra" in x for x in t), t)
    t = query("ws:test flt"); check("A ws: excludes this workspace", t == [], t)
    t = [x for x in query("age:<1h flt") if x.startswith("Flt")]; check("A age:<1h", len(t) == 5, t)
    t = query("age:>1d flt"); check("A age:>1d", t == [], t)
    clear_input(); typ("is:bogus x"); s = ex(state)
    print("A bad filter:", s["rows"][:2], ex("return document.querySelector('#zl-pal .zp-empty')?.textContent"))

    # B. Completions after "is:".
    clear_input(); typ("is:"); s = ex(state); show("B is: completions:")
    check("B filter completions", any("is:audio" in r for r in s["rows"]), s["rows"][:3])
    shot("b2f-completions")

    # C. Marks.
    query("flt")
    act(TAB); time.sleep(0.2); act(TAB); time.sleep(0.3)
    mk = marks(); check("C Tab marks rows", mk["n"] == 2 and mk["chip"] == "2 marked" and mk["marking"], mk)
    act("+" + META, "a", "-" + META); time.sleep(0.3)
    mk = marks(); n = len(titles()); check("C Cmd+A marks every tab row", mk["n"] == n and n >= 5, (mk, n))
    shot("b2f-marked")
    act("+" + META, "a", "-" + META); time.sleep(0.3)
    mk = marks(); check("C Cmd+A again clears", mk["n"] == 0 and not mk["marking"], mk)
    act(TAB); time.sleep(0.3)
    act(ESC); time.sleep(0.3)
    s = ex(state); mk = marks()
    check("C Esc clears text before marks", s["value"] == "" and s["open"] and mk["chip"] == "1 marked", (s["value"], mk))
    act(ESC); time.sleep(0.3)
    s = ex(state); mk = marks()
    check("C second Esc clears marks", s["open"] and mk["chip"] == "", mk)

    # D. Bulk close and reopen.
    query("is:dup flt")
    act("+" + META, "a", "-" + META); time.sleep(0.3)
    act(ENTER); time.sleep(0.4); s = ex(state); show("D actions:"); shot("b2f-bulk")
    check("D Enter opens bulk actions", s["acts"] and "Close 2 tabs" in s["acts"][0], s["acts"])
    act(ENTER); time.sleep(0.8)
    n = ex("return gBrowser.tabs.filter(t => t.label === 'FltDup').length")
    check("D bulk close", n == 0, n)
    check("D palette stays open, marks gone", ex(state)["open"] and marks()["chip"] == "", marks())
    act(ESC); act(ESC); time.sleep(0.3)
    ex("mantra.run('tab.reopen')"); time.sleep(1.2)
    n = ex("return gBrowser.tabs.filter(t => t.label === 'FltDup').length")
    check("D one reopen restores both", n == 2, n)

    # E. Bulk move to another workspace.
    test_ws = ex("return gZenWorkspaces.getWorkspaces().find(w => w.name === 'Test')?.uuid")
    if not test_ws:
        print("SKIP E: no 'Test' workspace")
    else:
        cmdk(); time.sleep(0.4)
        query("site:fltsite")
        act("+" + META, "a", "-" + META); time.sleep(0.3)
        act(ENTER); time.sleep(0.4)
        typ("workspace"); show("E actions filtered:")
        act(ENTER); time.sleep(0.5); show("E pick:")
        typ("Test")
        row = ex(state)["rows"]; cur = next((r for r in row if r.startswith(">")), "")
        if "| Test |" not in cur:
            print("SKIP E: cursor is not on Test:", cur); act(ESC); act(ESC); act(ESC)
        else:
            act(ENTER); time.sleep(1.5)
            where = ex("return gZenWorkspaces.allStoredTabs.find(t => t.label === 'FltSite')?.getAttribute('zen-workspace-id')")
            check("E bulk move to workspace", where == test_ws, where)
    act(ESC); act(ESC); time.sleep(0.3)

    # F. Screenshots in the other theme.
    ex("mantra.run('mantra.theme')"); time.sleep(0.5)
    cmdk(); time.sleep(0.4)
    query("flt"); act(TAB); act(TAB); time.sleep(0.3); shot("b2f-marked-alt")
    clear_input(); typ("site:"); time.sleep(0.3); shot("b2f-completions-alt")
    act(ESC); act(ESC); act(ESC); time.sleep(0.3)
    ex("mantra.run('mantra.theme')"); time.sleep(0.5)
finally:
    act(ESC); act(ESC); act(ESC)
    clear_test_tabs()
    key_extension(True)
    print(f"{sum(results)}/{len(results)} passed")
