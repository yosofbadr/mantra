"""Browse mode r: load a tab without switching to it.
A: r on an unloaded tab loads it. The current tab, the highlight and
   browse mode stay as they were.
B: the preview card swaps "Not loaded" for a picture once it has loaded.
C: 2r loads two unloaded tabs from the highlight down.
D: r on a loaded tab reloads it.
Test profile only, runs in the background. Tabs are data: pages."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from harness import *
from harness import _aex

results = []
def check(name, ok, detail=""):
    ok = bool(ok); results.append(ok)
    print(("PASS " if ok else "FAIL ") + name, "" if ok else detail, flush=True)
def keys(*k, wait=0.4):
    act(*k); time.sleep(wait)
def browsing(): return ex("return document.documentElement.hasAttribute('mantra-browse')")
def hl(): return ex("const e = document.querySelector('tab[mantra-hl], zen-folder[mantra-hl]'); return e ? e.label : null")
def pending(n): return ex(f"return window.__m7t{n}.hasAttribute('pending')")
def selected(): return ex("return gBrowser.selectedTab.label")
def card(): return ex("""const c = document.getElementById('mantra-browse-preview');
if (!c || c.hidden) return null;
return { title: c.querySelector('.mantra-bp-title')?.textContent, canvas: !!c.querySelector('canvas'), none: (c.textContent || '').includes('Not loaded') };""")
def page(title, color): return "data:text/html," + f"<title>{title}</title><body style='background:{color}'><h1>{title}</h1></body>"
def close_all():
    for _ in range(4):
        if not browsing(): return
        keys(ESC, wait=0.25)
def go(label):
    for step in ("k", "j"):
        for _ in range(40):
            if hl() == label: return True
            keys(step, wait=0.12)
    return hl() == label

ex("window.__m7Sel = gBrowser.selectedTab")
try:
    for n, color in ((1, "rgb(204,51,51)"), (2, "rgb(51,170,51)"), (3, "rgb(51,102,204)")):
        ex(f"window.__m7t{n} = gBrowser.addTrustedTab({json.dumps(page(f'M7 {n}', color))})")
        ex(f"gBrowser.selectedTab = window.__m7t{n}"); wait_titles(f"M7 {n}"); time.sleep(0.8)
    ex("gBrowser.discardBrowser(window.__m7t1); gBrowser.discardBrowser(window.__m7t2)"); time.sleep(0.6)
    check("setup tabs 1 and 2 unloaded", pending(1) and pending(2) and selected() == "M7 3")
    ex("gBrowser.selectedBrowser.focus()"); time.sleep(0.3)

    ex("mantra.run('sidebar.browse')"); time.sleep(0.8)
    go("M7 2"); time.sleep(0.6)
    c = card()
    check("B card says Not loaded first", c and c["title"] == "M7 2" and c["none"], c)
    keys("r", wait=0.4)
    for _ in range(20):
        if not pending(2): break
        time.sleep(0.2)
    check("A r loads the tab", not pending(2))
    check("A stays on the current tab", selected() == "M7 3", selected())
    check("A still browsing, highlight unchanged", browsing() and hl() == "M7 2", (browsing(), hl()))
    check("A other tab untouched", pending(1))
    time.sleep(1.5)
    c = card()
    check("B card shows a picture after loading", c and c["canvas"] and not c["none"] and c["title"] == "M7 2", c)
    shot("browse-load")

    # Saves the tab's title first, as Mantra's own unload does.
    _aex("await gBrowser.explicitUnloadTabs([window.__m7t2])"); wait_titles("M7 1", "M7 2"); time.sleep(0.6)
    # Zen lists new tabs at the top: 3, 2, 1. 2r on M7 2 covers 2 and 1.
    check("C highlight on the unloaded tab", go("M7 2") and pending(1) and pending(2), (hl(), pending(1), pending(2)))
    keys("2", "r", wait=0.5)
    wait_until("return !window.__m7t1.hasAttribute('pending') && !window.__m7t2.hasAttribute('pending')")
    check("C 2r loads two tabs", not pending(1) and not pending(2), (pending(1), pending(2)))
    check("C still on the current tab", selected() == "M7 3" and browsing(), selected())

    go("M7 1")
    before = ex("return window.__m7t1.linkedBrowser.innerWindowID")
    keys("r", wait=1.2)
    after = ex("return window.__m7t1.linkedBrowser.innerWindowID")
    check("D r reloads a loaded tab", before and after and before != after and selected() == "M7 3", (before, after))
finally:
    close_all()
    ex("for (const t of [...gBrowser.tabs]) if (t.label.startsWith('M7 ')) gBrowser.removeTab(t)")
    ex("if (window.__m7Sel?.isConnected) gBrowser.selectedTab = window.__m7Sel")
    print(f"{sum(results)}/{len(results)} passed")
