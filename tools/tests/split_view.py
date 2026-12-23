"""Split view: the split commands and pane resizing.
A: with one tab, ⌘. w v asks for the other tab, then splits side by side.
   In that list one row shows as selected (none look marked), ↓ and the
   mouse move the selection.
B: ⌘. w > > (one leader, two presses) makes this pane 10% wider; after a
   pause, ⌘. w < takes 5% back; ⌘. w + says there is no pane above or below;
   ⌘. w = makes the panes the same size again.
C: with two tabs ⌘-clicked, ⌘. w s splits them top and bottom at once.
D: ⌘. w g with fewer than 3 tabs ⌘-clicked does nothing but explain.
E: a command's preview shows a one-line description and its keys (no
   "Used here", no "Id"). The preview shows without ⌘Y.
Test profile only, runs in the background. Tabs are data: pages (no
network). Closes only its own tabs."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from harness import *

results = []
DOWN = "\ue015"
def check(name, ok, detail=""):
    ok = bool(ok); results.append(ok)
    print(("PASS " if ok else "FAIL ") + name, "" if ok else detail, flush=True)
def keys(*k, wait=0.4):
    act(*k); time.sleep(wait)
def typ(text, wait=0.5):
    act(*list(text)); time.sleep(wait)
def wait_for(fn, timeout=4.0):
    end = time.time() + timeout
    while time.time() < end:
        v = fn()
        if v: return v
        time.sleep(0.15)
    return fn()
def leader(*k, wait=0.6):
    act("+" + META, ".", "-" + META); time.sleep(0.25); keys(*k, wait=wait)
def is_open(): return ex("const p = document.getElementById('mantra-pal'); return !!p && !p.hidden")
def close():
    for _ in range(4):
        if not is_open(): return
        keys(ESC, wait=0.2)
SPLIT = """const s = gZenViewSplitter; const v = s.splitViewActive ? s._data[s.currentView] : null;
if (!v) return null;
const cur = gBrowser.selectedTab;
return { type: v.gridType, tabs: v.tabs.map(t => t.label), dir: v.layoutTree.direction,
  sizes: v.layoutTree.children.map(c => Math.round(c.sizeInParent)),
  mine: Math.round(v.layoutTree.children.find(c => c.tab === cur)?.sizeInParent ?? -1) };"""
def split(): return ex(SPLIT)
def unsplit():
    ex("if (gZenViewSplitter.splitViewActive) gZenViewSplitter.unsplitCurrentView()"); time.sleep(0.6)
def page(title): return "data:text/html," + f"<title>{title}</title><h1>{title}</h1>"

ex("window.__l1Sel = gBrowser.selectedTab")
try:
    # C and D only fill the list of tabs to pick from.
    for t in ("L1D", "L1C", "L1A", "L1B"):
        ex(f"window.__l1{t[-1]} = gBrowser.addTrustedTab({json.dumps(page(t))})")
    ex("gBrowser.selectedTab = window.__l1A"); time.sleep(0.8)
    ex("gBrowser.selectedBrowser.focus()"); time.sleep(0.2)

    leader("w", "v", wait=0.8)
    check("A w v with one tab asks for the other tab", is_open() and "beside" in ex("return document.querySelector('#mantra-pal .zp-input').placeholder"),
          ex("return document.querySelector('#mantra-pal .zp-input')?.placeholder"))
    ROWS = """return [...document.querySelectorAll('#mantra-pal .zp-row')].map(r => ({ cur: r.classList.contains('cur'), marked: r.classList.contains('marked'), bg: getComputedStyle(r).backgroundColor }))"""
    def shows_one(rows, at):
        others = [r["bg"] for i, r in enumerate(rows) if i != at]
        return len(rows) >= 2 and not any(r["marked"] for r in rows) and [r["cur"] for r in rows].index(True) == at and rows[at]["bg"] not in others
    rows = ex(ROWS)
    check("A the first row shows as selected, no row looks marked", shows_one(rows, 0), rows)
    keys(DOWN)
    rows = ex(ROWS)
    check("A ↓ selects the next row", shows_one(rows, 1), rows)
    ex("""const row = document.querySelectorAll('#mantra-pal .zp-row')[0]; const b = row.getBoundingClientRect();
      row.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: b.left + 20, clientY: b.top + b.height / 2 }))"""); time.sleep(0.3)
    rows = ex(ROWS)
    check("A the mouse selects the row under it", shows_one(rows, 0), rows)
    typ("L1B", wait=0.6); keys(ENTER, wait=1.0)
    s = split()
    check("A splits side by side", s and s["type"] == "vsep" and sorted(s["tabs"]) == ["L1A", "L1B"] and s["sizes"] == [50, 50], s)

    ex("gBrowser.selectedBrowser.focus()"); time.sleep(0.2)
    before = split()["mine"]
    leader("w", ">", ">", wait=0.5)
    s = split()
    check("B w > > grows this pane twice from one leader", s["mine"] == before + 10, (before, s))
    time.sleep(1.8)
    leader("w", "<", wait=0.3)
    check("B w < takes 5% back", split()["mine"] == before + 5, split())
    time.sleep(1.8)
    leader("w", "+", wait=0.4)
    check("B w + does nothing with no pane above or below", split()["mine"] == before + 5, split())
    time.sleep(1.8)
    leader("w", "=", wait=0.4)
    check("B w = makes them the same size", split()["sizes"] == [50, 50], split())

    unsplit()
    ex("gBrowser.selectedTab = window.__l1A; gBrowser.addToMultiSelectedTabs(window.__l1B)"); time.sleep(0.4)
    check("C two tabs are ⌘-clicked", ex("return gBrowser.selectedTabs.length") == 2, ex("return gBrowser.selectedTabs.map(t => t.label)"))
    ex("gBrowser.selectedBrowser.focus()"); time.sleep(0.2)
    leader("w", "s", wait=1.0)
    s = split()
    check("C w s splits them top and bottom at once", s and s["type"] == "hsep" and sorted(s["tabs"]) == ["L1A", "L1B"] and not is_open(), (s, is_open()))

    unsplit()
    ex("gBrowser.clearMultiSelectedTabs(); gBrowser.selectedTab = window.__l1A"); time.sleep(0.3)
    ex("gBrowser.selectedBrowser.focus()"); time.sleep(0.2)
    leader("w", "g", wait=0.8)
    check("D w g with one tab doesn't split", split() is None and not is_open(), (split(), is_open()))

    cmdk(); wait_for(is_open)
    typ(">split side by side", wait=0.6)
    terms = ex("return [...document.querySelectorAll('#mantra-pal .zp-prevbox dt')].map(d => d.textContent)")
    check("E command preview shows keys only", "Keys" in terms and "Used here" not in terms and "Id" not in terms and "Group" not in terms, terms)
    desc = ex("return document.querySelector('#mantra-pal .zp-prevbox .zp-pv-desc')?.textContent ?? ''")
    check("E command preview says what the command does", len(desc) > 10, desc)
    shot("preview-command")
    close()
finally:
    close()
    unsplit()
    ex("gBrowser.clearMultiSelectedTabs?.()")
    ex("for (const t of [...gBrowser.tabs]) if (/^L1[A-D]$/.test(t.label)) gBrowser.removeTab(t)")
    ex("if (window.__l1Sel?.isConnected) gBrowser.selectedTab = window.__l1Sel")
    print(f"{sum(results)}/{len(results)} passed")
