"""Cheat sheet and palette placement.
A: ⌘. ? opens the cheat sheet, centred on the whole window. It lists the
   basics, the palette keys, every chord group and the normal-mode keys.
B: typing filters the rows; Esc clears the filter, then closes the sheet.
C: ? on a page (vim layer) opens it; ? again closes it and the page has focus.
D: the palette command "Keyboard shortcuts" is found by "cheat" and opens it.
E: a key the user set in the config shows up in the sheet.
F: the palette box is centred on the whole window, about 22% from the top.
Test profile only, runs in the background. Tabs are data: pages (no
network). Closes only its own tabs and puts the config back."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from harness import *

results = []
def check(name, ok, detail=""):
    ok = bool(ok); results.append(ok)
    print(("PASS " if ok else "FAIL ") + name, "" if ok else detail, flush=True)
def keys(*k, wait=0.4):
    act(*k); time.sleep(wait)
def typ(text, wait=0.5):
    act(*list(text)); time.sleep(wait)
def leader(*k, wait=0.6):
    act("+" + META, ".", "-" + META); time.sleep(0.25); keys(*k, wait=wait)
def pal_open(): return ex("const p = document.getElementById('mantra-pal'); return !!p && !p.hidden")
def sheet_open(): return ex("const p = document.getElementById('mantra-cheat'); return !!p && !p.hidden")
def close_all():
    for _ in range(4):
        if not pal_open() and not sheet_open(): return
        keys(ESC, wait=0.2)
SHEET = """const r = document.getElementById('mantra-cheat');
const card = r.querySelector('.zc-card').getBoundingClientRect();
const vis = el => !el.hidden && !el.closest('[hidden]');
const sections = [...r.querySelectorAll('.zc-section')].filter(vis).map(s => s.querySelector('.zc-section-title > span').textContent);
const parts = [...r.querySelectorAll('.zc-part')].filter(vis).map(p => p.querySelector('.zc-part-title').textContent);
const rows = [...r.querySelectorAll('.zc-row')].filter(vis).map(x => x.dataset.text);
return { cx: Math.round(card.left + card.width / 2), cy: Math.round(card.top + card.height / 2), w: innerWidth, h: innerHeight,
  sections, parts, rows, filter: r.querySelector('.zc-input').value,
  focused: document.activeElement === r.querySelector('.zc-input') || r.contains(document.commandDispatcher.focusedElement) };"""
def sheet(): return ex(SHEET)
def page(title): return "data:text/html," + f"<title>{title}</title><h1>{title}</h1>" + "<p>x</p>" * 80

CFG = "const C = ChromeUtils.importESModule('chrome://sine/content/mantra/config.sys.mjs');"
page_keys_on()
ex("window.__m1Sel = gBrowser.selectedTab")
try:
    ex(f"window.__m1A = gBrowser.addTrustedTab({json.dumps(page('M1A'))})")
    ex("gBrowser.selectedTab = window.__m1A"); time.sleep(0.8)
    ex("gBrowser.selectedBrowser.focus()"); time.sleep(0.3)

    leader("?", wait=0.8)
    check("A ⌘. ? opens the cheat sheet", sheet_open())
    s = sheet()
    check("A centred on the whole window", abs(s["cx"] - s["w"] / 2) <= 2 and abs(s["cy"] - s["h"] / 2) <= 2, s)
    check("A has basics, chords and normal mode", len(s["parts"]) == 3 and s["parts"][0] == "Basics" and s["parts"][1].startswith("Chords") and s["parts"][2].startswith("Normal"), s["parts"])
    check("A lists chord groups", all(t in s["sections"] for t in ("Leader", "Tabs", "Find", "Split view", "In the palette")), s["sections"])
    check("A lists many rows", len(s["rows"]) > 150, len(s["rows"]))
    check("A has palette and normal-mode keys", any("⌘y" in r for r in s["rows"]) and any(r.startswith("⌃o") for r in s["rows"]), s["rows"][:12])
    check("A filter field has focus", s["focused"], s)
    shot("cheat-sheet")

    typ("close tab")
    s = sheet()
    check("B typing filters the rows", 0 < len(s["rows"]) < 25 and all("close" in r for r in s["rows"]), s["rows"])
    shot("cheat-filter")
    keys(ESC)
    check("B Esc clears the filter first", sheet_open() and sheet()["filter"] == "" and len(sheet()["rows"]) > 150)
    keys(ESC)
    check("B second Esc closes", not sheet_open())

    ex("gBrowser.selectedBrowser.focus()"); time.sleep(0.3)
    keys("?", wait=0.8)
    check("C ? on a page opens it", sheet_open())
    keys("?", wait=0.5)
    check("C ? again closes it", not sheet_open())
    check("C the page has focus again", ex("return document.commandDispatcher.focusedElement === null || document.activeElement === gBrowser.selectedBrowser"))

    cmdk(); time.sleep(0.6); typ("cheat", wait=0.8)
    title = ex("return document.querySelector('#mantra-pal .zp-row.cur .zp-title')?.textContent ?? ''")
    check("D 'cheat' finds Keyboard shortcuts", title == "Keyboard shortcuts", title)
    keys(ENTER, wait=0.8)
    check("D Enter opens the sheet", sheet_open() and not pal_open())
    close_all()

    ex(CFG + " return C.setConfigEntry('keys', 'u z', 'tab.close')"); time.sleep(0.5)
    leader("?", wait=0.8)
    s = sheet()
    check("E a config chord shows", any(r.startswith("z close") for r in s["rows"]), [r for r in s["rows"] if r.startswith("z ")])
    close_all()

    cmdk(); time.sleep(0.7)
    box = ex("""const b = document.querySelector('#mantra-pal .zp-box').getBoundingClientRect();
return { cx: Math.round(b.left + b.width / 2), top: Math.round(b.top), w: innerWidth, h: innerHeight };""")
    check("F palette centred on the window", abs(box["cx"] - box["w"] / 2) <= 2, box)
    check("F palette about 22% from the top", abs(box["top"] - 0.22 * box["h"]) <= 3, box)
    shot("pal-centred")
    close_all()
finally:
    close_all()
    ex(CFG + " return C.setConfigEntry('keys', 'u z', undefined)"); time.sleep(0.3)
    ex("for (const t of [...gBrowser.tabs]) if (t.label === 'M1A') gBrowser.removeTab(t)")
    ex("if (window.__m1Sel?.isConnected) gBrowser.selectedTab = window.__m1Sel")
    print(f"{sum(results)}/{len(results)} passed")
