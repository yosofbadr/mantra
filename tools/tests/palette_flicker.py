"""The palette doesn't flicker while typing.
A MutationObserver on the palette records each state the DOM passes
through, so a list or preview that empties for a moment is caught.
A: history rows stay on screen while the next history search runs.
B: the preview picture of a loaded tab never shows an empty box.
C: an unloaded tab's preview shows "Not loaded" at once, every key.
Test profile only, runs in the background. History rows are fake pages
added to Places and removed at the end; nothing is fetched."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from harness import *
from harness import _aex

results = []
def check(name, ok, detail=""):
    ok = bool(ok); results.append(ok)
    print(("PASS " if ok else "FAIL ") + name, "" if ok else detail, flush=True)
def pal_open(): return ex("const p = document.getElementById('mantra-pal'); return !!p && !p.hidden")
def close_all():
    for _ in range(4):
        if not pal_open(): return
        act(ESC); time.sleep(0.25)
def page(title): return "data:text/html," + f"<title>{title}</title><h1>{title}</h1>"

URLS = [f"https://m5-flicker.example/{n}" for n in range(6)]
WATCH = """window.__m5log = [];
window.__m5obs?.disconnect();
const p = document.getElementById('mantra-pal');
window.__m5obs = new MutationObserver(() => {
  const hist = p.querySelectorAll('.zp-row .zp-kind.k-hist, .zp-row .zp-kind.k-book').length;
  const t = p.querySelector('.zp-thumb');
  window.__m5log.push({ hist, thumb: t ? (t.querySelector('canvas') ? 'canvas' : t.querySelector('.zp-nothumb-text') ? 'none' : t.childElementCount ? 'icon' : 'empty') : null });
});
window.__m5obs.observe(p, { childList: true, subtree: true });"""
def watch(): ex(WATCH)
def log():
    return ex("window.__m5obs?.disconnect(); return window.__m5log")

ex("window.__m5Sel = gBrowser.selectedTab")
try:
    _aex("""const { PlacesUtils } = ChromeUtils.importESModule('resource://gre/modules/PlacesUtils.sys.mjs');
await PlacesUtils.history.insertMany(%s.map((url, i) => ({ url, title: 'M5 Flicker page ' + i, visits: [{ date: new Date(Date.now() - i * 60000) }] })));""" % json.dumps(URLS))
    ex(f"window.__m5a = gBrowser.addTrustedTab({json.dumps(page('M5 Loaded tab'))})")
    ex("gBrowser.selectedTab = window.__m5a"); time.sleep(0.8)
    ex(f"window.__m5b = gBrowser.addTrustedTab({json.dumps(page('M5 Other tab'))})")
    ex("gBrowser.selectedTab = window.__m5b"); time.sleep(0.8)
    ex("gBrowser.selectedBrowser.focus()"); time.sleep(0.3)

    # A: history rows while typing
    cmdk(); time.sleep(0.5); act(*list("m5 fl")); time.sleep(1.0)
    first = ex("return document.querySelectorAll('#mantra-pal .zp-kind.k-hist').length")
    check("A history rows found", first >= 3, first)
    watch()
    for ch in "icker":
        act(ch); time.sleep(0.25)
    time.sleep(0.5)
    L = log()
    counts = [x["hist"] for x in L]
    check("A history rows never vanish while typing", counts and min(counts) >= 3, counts)
    close_all()

    # B: preview of a loaded tab
    ex("gBrowser.selectedBrowser.focus()"); time.sleep(0.2)
    cmdk(); time.sleep(0.5); act(*list("m5 loaded")); time.sleep(1.0)
    top = ex("return document.querySelector('#mantra-pal .zp-row.cur .zp-title')?.textContent")
    check("B loaded tab picked", top == "M5 Loaded tab", top)
    time.sleep(5.5)  # past the 5 s picture cache
    watch()
    for ch in " ta":
        act(ch); time.sleep(0.3)
    for _ in range(2):
        act("\ue003"); time.sleep(0.3)  # Backspace
    still_open = pal_open()
    L = log()
    thumbs = [x["thumb"] for x in L if x["thumb"]]
    check("B picture never empty", thumbs and all(t == "canvas" for t in thumbs), [thumbs, L, still_open])
    close_all()

    # C: unloaded tab
    ex("gBrowser.discardBrowser(window.__m5a)"); time.sleep(0.8)
    pending = ex("return window.__m5a.hasAttribute('pending')")
    check("C tab unloaded", pending)
    ex("gBrowser.selectedBrowser.focus()"); time.sleep(0.2)
    cmdk(); time.sleep(0.5); act(*list("m5 loaded")); time.sleep(0.8)
    watch()
    for ch in " t":
        act(ch); time.sleep(0.3)
    act("\ue003"); time.sleep(0.3)
    L = log()
    thumbs = [x["thumb"] for x in L if x["thumb"]]
    check("C 'Not loaded' at once", thumbs and all(t == "none" for t in thumbs), thumbs)
finally:
    close_all()
    _aex("""const { PlacesUtils } = ChromeUtils.importESModule('resource://gre/modules/PlacesUtils.sys.mjs');
await PlacesUtils.history.remove(%s);""" % json.dumps(URLS))
    ex("for (const t of [...gBrowser.tabs]) if (t.label.startsWith('M5 ')) gBrowser.removeTab(t)")
    ex("if (window.__m5Sel?.isConnected) gBrowser.selectedTab = window.__m5Sel")
    print(f"{sum(results)}/{len(results)} passed")
