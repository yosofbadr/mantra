"""Tab list and the browse-mode preview.
A: "List open tabs" is found in the palette, opens the Tabs view on the
   current tab, with the preview pane showing that tab.
B: browse mode shows a preview card beside the sidebar for the highlighted
   tab, level with it; j moves the card to the next tab.
C: Tab turns the card off and on, and the choice is saved.
D: the settings card has the Browse preview switch.
E: leaving browse mode hides the card.
Test profile only, runs in the background. Saves mantra.json first and
puts it back at the end."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from harness import *
from harness import _aex

TAB = ""
results = []
def check(name, ok, detail=""):
    ok = bool(ok); results.append(ok)
    print(("PASS " if ok else "FAIL ") + name, "" if ok else detail, flush=True)
def keys(*k, wait=0.4):
    act(*k); time.sleep(wait)
def cfg(): return ex("return ChromeUtils.importESModule('chrome://sine/content/mantra/config.sys.mjs').getConfig()")
def browsing(): return ex("return document.documentElement.hasAttribute('mantra-browse')")
def pal_open(): return ex("const p = document.getElementById('mantra-pal'); return !!p && !p.hidden")
CARD = """const c = document.getElementById('mantra-browse-preview');
if (!c || c.hidden) return null;
const r = c.getBoundingClientRect(), side = document.getElementById('tabbrowser-tabs').getBoundingClientRect();
const hl = document.querySelector('tab[mantra-hl], zen-folder[mantra-hl]');
const h = hl?.getBoundingClientRect();
return { title: c.querySelector('.mantra-bp-title')?.textContent, canvas: !!c.querySelector('canvas'), left: r.left, right: r.right,
  sideLeft: side.left, sideRight: side.right, mid: r.top + r.height / 2, hlMid: h ? h.top + h.height / 2 : null, hl: hl?.label,
  top: r.top, bottom: r.bottom, h: innerHeight, attr: document.documentElement.hasAttribute('mantra-browse-preview') };"""
def card(): return ex(CARD)
def page(title, color): return "data:text/html," + f"<title>{title}</title><body style='background:{color}'><h1>{title}</h1></body>"
def close_all():
    for _ in range(4):
        if not pal_open() and not browsing() and not ex("const p = document.getElementById('mantra-settings'); return !!p && !p.hidden"): return
        keys(ESC, wait=0.25)

SAVED = _aex("""const p = PathUtils.join(PathUtils.profileDir, 'chrome', 'mantra.json');
return (await IOUtils.exists(p)) ? await IOUtils.readUTF8(p) : null;""")
ex("window.__m3Sel = gBrowser.selectedTab")
try:
    # No "#" in data: URLs, it starts the fragment and cuts the page off.
    for n, color in ((1, "rgb(204,51,51)"), (2, "rgb(51,170,51)"), (3, "rgb(51,102,204)")):
        ex(f"window.__m3t{n} = gBrowser.addTrustedTab({json.dumps(page(f'M3 {n}', color))})")
        ex(f"gBrowser.selectedTab = window.__m3t{n}"); time.sleep(0.8)
    ex("gBrowser.selectedTab = window.__m3t2"); time.sleep(0.8)
    ex("gBrowser.selectedBrowser.focus()"); time.sleep(0.3)

    # A: tab list
    cmdk(); time.sleep(0.6); act(*list("list tabs")); time.sleep(0.8)
    title = ex("return document.querySelector('#mantra-pal .zp-row.cur .zp-title')?.textContent ?? ''")
    check("A 'list tabs' finds List open tabs", title == "List open tabs", title)
    keys(ENTER, wait=0.9)
    st = ex("""const p = document.getElementById('mantra-pal');
return { cur: p.querySelector('.zp-row.cur .zp-title')?.textContent, secs: [...p.querySelectorAll('.zp-sec')].map(s => s.textContent),
  thumb: !!p.querySelector('.zp-thumb canvas'), pv: p.hasAttribute('preview') };""")
    check("A opens the tab list on the current tab", st["cur"] == "M3 2", st)
    check("A tabs grouped by workspace", len(st["secs"]) >= 1, st["secs"])
    check("A preview pane shows the tab", st["pv"] and st["thumb"], st)
    shot("tab-list")
    close_all()

    # B: browse preview
    ex("mantra.run('sidebar.browse')"); time.sleep(1.0)
    c = card()
    check("B card shows for the highlighted tab", c and c["title"] == "M3 2" and c["hl"] == "M3 2", c)
    check("B has a picture", c and c["canvas"], c)
    side_ok = c and (c["left"] >= c["sideRight"] or c["right"] <= c["sideLeft"])
    check("B beside the sidebar", side_ok, c)
    check("B level with the row", c and (abs(c["mid"] - c["hlMid"]) <= 3 or c["top"] <= 9 or c["bottom"] >= c["h"] - 9), c)
    check("B hides Firefox's hover preview", c and c["attr"])
    shot("browse-preview")
    keys("j", wait=0.6)
    c = card()
    check("B j moves the card to the next tab", c and c["title"] == c["hl"] and c["title"] != "M3 2", c)

    # C: Tab toggles
    keys(TAB, wait=0.6)
    check("C Tab hides the card", card() is None and cfg()["browsePreview"] is False and browsing())
    check("C attribute removed", not ex("return document.documentElement.hasAttribute('mantra-browse-preview')"))
    keys("k", wait=0.5)
    check("C stays hidden while moving", card() is None)
    keys(TAB, wait=0.7)
    c = card()
    check("C Tab shows it again", c and cfg()["browsePreview"] is True and c["title"] == c["hl"], c)

    # E: leave
    keys(ESC, wait=0.5)
    check("E leaving hides the card", not browsing() and card() is None)

    # D: settings row
    ex("mantra.run('mantra.settings')"); time.sleep(0.6)
    names = ex("return [...document.querySelectorAll('#mantra-settings .zs-row')].map(r => r.dataset.name)")
    check("D settings has Browse preview", "browsePreview" in names, names)
    close_all()
finally:
    close_all()
    restore = "await IOUtils.remove(p);" if SAVED is None else f"await IOUtils.writeUTF8(p, {json.dumps(SAVED)});"
    _aex(f"const p = PathUtils.join(PathUtils.profileDir, 'chrome', 'mantra.json'); {restore} await ChromeUtils.importESModule('chrome://sine/content/mantra/config.sys.mjs').loadConfig();")
    ex("for (const t of [...gBrowser.tabs]) if (t.label.startsWith('M3 ')) gBrowser.removeTab(t)")
    ex("if (window.__m3Sel?.isConnected) gBrowser.selectedTab = window.__m3Sel")
    print(f"{sum(results)}/{len(results)} passed")
