"""Tab sections: normal tabs don't stay inside the pinned tabs.
Firefox finds where the pinned tabs end by counting pinned tabs from the
top, so one normal tab in a pinned container makes new tabs open there.
A: with a normal tab among the pinned tabs, opening a new tab moves both
   to the normal tabs, and the pinned tabs stay pinned and in order.
B: several stray tabs keep their order.
C: tabs in a pinned folder stay where they are.
D: afterwards a new tab opens with the normal tabs.
Test profile only, runs in the background. about: pages only."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from harness import *

results = []
def check(name, ok, detail=""):
    ok = bool(ok); results.append(ok)
    print(("PASS " if ok else "FAIL ") + name, "" if ok else detail, flush=True)

# name/box per tab: "P1*/PIN" is pinned and in the pinned container.
def layout():
    return ex("""
const name = t => { const m = (t.linkedBrowser?.currentURI?.spec || '').match(/\\?m11(\\w+)$/); return m ? m[1] : null; };
const box = t => t.closest('.zen-workspace-pinned-tabs-section') ? 'PIN' : t.closest('.zen-workspace-normal-tabs-section') ? 'nor' : '?';
return gBrowser.tabs.filter(name).map(t => name(t) + (t.pinned ? '*' : '') + '/' + box(t));""")
def strays(rows): return [r for r in rows if not r.split("/")[0].endswith("*") and r.endswith("/PIN")]
def names(rows): return [r.split("/")[0].rstrip("*") for r in rows]

MK = "const mk = u => gBrowser.addTrustedTab('about:robots?m11' + u, { inBackground: true, skipAnimation: true });"
ex("window.__m11Sel = gBrowser.selectedTab")
try:
    ex(MK + """
const P1 = mk('P1'), P2 = mk('P2'), P3 = mk('P3'); for (const t of [P1, P2, P3]) gBrowser.pinTab(t);
const f = [mk('F1'), mk('F2')]; for (const t of f) gBrowser.pinTab(t);
gZenFolders.createFolder(f, { label: 'M11', renameFolder: false });
mk('N1');
window.__m11 = { P2, B1: mk('B1'), B2: mk('B2') };""")
    # Opening tabs runs the check, so break the layout after it has run.
    time.sleep(0.8)
    ex("""const { P2, B1, B2 } = window.__m11;
// What Zen sometimes ends up with: normal tabs between pinned tabs.
P2.parentNode.insertBefore(B1, P2); P2.parentNode.insertBefore(B2, P2);
gBrowser.tabContainer._invalidateCachedTabs();""")
    time.sleep(0.3)
    before = layout()
    check("setup has stray tabs", len(strays(before)) == 2, before)

    ex(MK + "mk('X1')"); time.sleep(0.8)
    rows = layout()
    check("A no normal tab left among the pinned tabs", not strays(rows), rows)
    check("A the new tab is with the normal tabs", "X1/nor" in rows, rows)
    pinned = [r for r in rows if r.endswith("/PIN")]
    check("A pinned tabs stay pinned, in order", names(pinned)[:3] == ["P1", "P2", "P3"] or names([r for r in pinned if not r.startswith("F")]) == ["P1", "P2", "P3"], pinned)
    n = names(rows)
    check("B stray tabs keep their order", n.index("B1") < n.index("B2"), rows)
    check("C folder tabs stay pinned in the pinned tabs", "F1*/PIN" in rows and "F2*/PIN" in rows, rows)
    count = ex("return [gBrowser.pinnedTabCount, gBrowser.tabs.filter(t => t.pinned).length]")
    check("D Firefox counts every pinned tab again", count[0] == count[1], count)
    ex(MK + "mk('X2')"); time.sleep(0.8)
    rows = layout()
    check("D the next new tab opens with the normal tabs", "X2/nor" in rows and not strays(rows), rows)
finally:
    ex("""for (const f of [...document.querySelectorAll('zen-folder')]) if (f.label === 'M11') { try { f.delete(); } catch (e) {} }
for (const t of [...gBrowser.tabs]) if (/\\?m11\\w+$/.test(t.linkedBrowser?.currentURI?.spec || '')) gBrowser.removeTab(t, { animate: false });
if (window.__m11Sel?.isConnected) gBrowser.selectedTab = window.__m11Sel;""")
    print(f"{sum(results)}/{len(results)} passed")
