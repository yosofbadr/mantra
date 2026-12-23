"""Split arrange card (⌘. w a).
A: the card opens over the split, focused, with the current pane picked.
B: → picks the other pane; ⇧← swaps it to the left; 5 gives it the left
   two thirds; r rotates the tabs.
C: Tab shows the cells. Space, arrows and Enter place the pane in a box.
   While the box is drawn, the card shows where the other pane would go
   and the split stays as it is. Esc first drops the box, then goes back
   to panes. A box that leaves two gaps turns red and says why. A box the
   other pane can't fill shakes and changes nothing.
D: with 3 panes, 1 puts the picked pane on the left half and stacks the
   other two on the right.
E: dragging a pane onto another swaps them.
F: Enter closes the card and selects the picked pane. Undo (⌘. U) puts
   back the layout from before the card opened. Focus leaving closes it.
Screenshots: tools/shots/arrange-panes.png, arrange-cells.png, arrange-gaps.png.
Test profile only, runs in the background. Tabs are data: pages (no
network). Closes only its own tabs."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from harness import *

results = []
def check(name, ok, detail=""):
    ok = bool(ok); results.append(ok)
    print(("PASS " if ok else "FAIL ") + name, "" if ok else detail, flush=True)
def keys(*k, wait=0.35):
    act(*k); time.sleep(wait)
def leader(*k, wait=0.6):
    act("+" + META, ".", "-" + META); time.sleep(0.25); keys(*k, wait=wait)
SHIFT = ""; LEFT = ""; RIGHT = ""; UP = ""; DOWN_ = ""; TAB = ""
CARD = "const r = document.getElementById('mantra-arrange');"
def card():
    return ex(CARD + """if (!r || r.hidden) return null;
      return { focused: document.activeElement === r, cells: r.hasAttribute('cells'), nope: r.hasAttribute('nope'),
        sel: r.querySelector('.za-pane[sel]')?.textContent ?? null, panes: r.querySelectorAll('.za-pane').length,
        box: r.querySelectorAll('.za-cell[in]').length, preview: r.hasAttribute('preview'), bad: r.hasAttribute('bad'),
        hint: r.querySelector('.za-hint').textContent, other: r.querySelector('.za-pane:not([sel])')?.style.left ?? null, cursor: [...r.querySelectorAll('.za-cell')].findIndex(c => c.hasAttribute('cursor')) }""")
LAYOUT = """const s = gZenViewSplitter; const v = s.splitViewActive ? s._data[s.currentView] : null;
if (!v) return null;
const show = n => n.children?.length ? (n.direction === 'row' ? 'row' : 'col') + '(' + n.children.map(c => show(c) + ':' + Math.round(c.sizeInParent)).join(' ') + ')' : n.tab.label.slice(-1);
const order = v.tabs.map(t => [t.label, s.getSplitNodeFromTab(t)?.positionToRoot]).sort((a, b) => a[1].left - b[1].left || a[1].top - b[1].top).map(x => x[0].slice(-1)).join('');
return { tree: show(v.layoutTree), order };"""
def layout(): return ex(LAYOUT)
def unsplit():
    ex("if (gZenViewSplitter.splitViewActive) gZenViewSplitter.unsplitCurrentView()"); time.sleep(0.6)
def page(title): return "data:text/html," + f"<title>{title}</title><h1>{title}</h1>"
def shift(key):
    act("+" + SHIFT, key, "-" + SHIFT); time.sleep(0.35)

ex("window.__l2Sel = gBrowser.selectedTab")
try:
    for t in ("L2A", "L2B", "L2C"):
        ex(f"window.__l2{t[-1]} = gBrowser.addTrustedTab({json.dumps(page(t))})")
    time.sleep(0.6)
    ex("gBrowser.selectedTab = window.__l2A; gZenViewSplitter.splitTabs([window.__l2A, window.__l2B], 'vsep', 0)"); time.sleep(1.0)
    ex("gBrowser.selectedTab = window.__l2A; gBrowser.selectedBrowser.focus()"); time.sleep(0.3)
    start = layout()

    leader("w", "a")
    c = card()
    check("A ⌘. w a opens the card, focused", c and c["focused"] and c["panes"] == 2, c)
    check("A the current pane is picked", c and c["sel"] == "L2A", c)
    shot("arrange-panes")

    keys(RIGHT)
    check("B → picks the other pane", card()["sel"] == "L2B" and layout() == start, (card(), layout()))
    shift(LEFT)
    check("B ⇧← swaps it to the left", layout()["order"] == "BA" and card()["sel"] == "L2B", (layout(), card()))
    keys("5")
    check("B 5 gives it the left two thirds", layout()["tree"] == "row(B:67 A:33)", layout())
    keys("r")
    check("B r rotates the tabs", layout()["order"] == "AB", layout())

    keys(TAB)
    c = card()
    check("C Tab shows the cells", c["cells"] and c["cursor"] == 0, c)
    keys(" "); keys(RIGHT); keys(RIGHT); keys(DOWN_); keys(DOWN_); keys(DOWN_)
    c = card(); shot("arrange-cells")
    check("C Space and arrows draw a box", c["box"] == 12, c)
    check("C the card shows the other pane on the right, the split is unchanged", c["preview"] and c["other"] == "50%" and layout()["tree"] in ("row(A:67 B:33)", "row(B:67 A:33)"), (c, layout()))
    keys(ENTER, wait=0.5)
    c = card()
    check("C Enter places the pane and goes back to panes", not c["cells"] and layout()["tree"] in ("row(A:50 B:50)", "row(B:50 A:50)") and layout()["order"][0] == c["sel"][-1], (c, layout()))
    before = layout()
    keys(TAB); keys(RIGHT); keys(RIGHT); keys(" "); keys(DOWN_); keys(DOWN_); keys(DOWN_)
    c = card(); shot("arrange-gaps")
    check("C a box in the middle turns red and says why", c["bad"] and not c["preview"] and c["hint"] == "Leaves 2 gaps for 1 pane" and layout() == before, (c, layout()))
    keys(ESC)
    c = card()
    check("C Esc drops the box first", c["cells"] and c["box"] == 0, c)
    keys(ESC)
    check("C a second Esc goes back to panes", card() and not card()["cells"], card())
    keys(TAB); keys(ENTER, wait=0.3)
    c = card()
    check("C a box the other pane can't fill shakes and changes nothing", c["cells"] and c["nope"] and c["hint"] == "The other pane can't fill the space left" and layout() == before, (c, layout()))
    keys(ESC); keys(ESC); keys(ESC)
    check("C Esc drops the box, leaves cells, then closes the card", card() is None, card())

    # D: three panes.
    unsplit()
    ex("gBrowser.selectedTab = window.__l2A; gZenViewSplitter.splitTabs([window.__l2A, window.__l2B, window.__l2C], 'grid', 0)"); time.sleep(1.0)
    ex("gBrowser.selectedTab = window.__l2C; gBrowser.selectedBrowser.focus()"); time.sleep(0.3)
    d_start = layout()
    leader("w", "a")
    check("D the card shows 3 panes", card() and card()["panes"] == 3 and card()["sel"] == "L2C", card())
    keys("1")
    t = layout()["tree"]
    check("D 1 puts it on the left half, the others stacked right", t.startswith("row(C:50 col(") and t.endswith("):50)"), t)

    # E: drag pane 0 onto pane 1.
    before = layout()["order"]
    ex(CARD + """const map = r.querySelector('.za-map'); const panes = [...r.querySelectorAll('.za-pane')];
      const sel = panes.find(p => p.hasAttribute('sel')); const other = panes.find(p => !p.hasAttribute('sel'));
      const mid = el => { const b = el.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; };
      const [x0, y0] = mid(sel), [x1, y1] = mid(other);
      const o = (x, y) => ({ bubbles: true, cancelable: true, view: window, button: 0, clientX: x, clientY: y });
      map.dispatchEvent(new MouseEvent('mousedown', o(x0, y0)));
      window.dispatchEvent(new MouseEvent('mousemove', o((x0 + x1) / 2, (y0 + y1) / 2)));
      window.dispatchEvent(new MouseEvent('mousemove', o(x1, y1)));
      window.dispatchEvent(new MouseEvent('mouseup', o(x1, y1)));"""); time.sleep(0.4)
    after = layout()["order"]
    check("E dragging a pane onto another swaps them", after != before and sorted(after) == sorted(before) and card() and card()["focused"], (before, after, card()))

    # F: Enter selects the picked pane; Undo restores the 3-pane grid.
    pick = card()["sel"]
    keys(ENTER, wait=0.5)
    check("F Enter closes the card and selects the picked pane", card() is None and ex("return gBrowser.selectedTab.label") == pick, (card(), ex("return gBrowser.selectedTab.label")))
    ex("gBrowser.selectedBrowser.focus()"); time.sleep(0.2)
    leader("U", wait=0.8)
    check("F ⌘. U puts back the layout from before", layout() == d_start, (d_start, layout()))

    leader("w", "a")
    ex("gBrowser.selectedBrowser.focus()"); time.sleep(0.4)
    check("F focus leaving closes the card", card() is None, card())
finally:
    ex("gBrowser.selectedBrowser.focus()"); time.sleep(0.2)
    unsplit()
    ex("for (const t of [...gBrowser.tabs]) if (/^L2[ABC]$/.test(t.label)) gBrowser.removeTab(t)")
    ex("if (window.__l2Sel?.isConnected) gBrowser.selectedTab = window.__l2Sel")
    print(f"{sum(results)}/{len(results)} passed")
