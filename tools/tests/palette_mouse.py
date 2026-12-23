"""The palette with the mouse: click a row, right-click it, click outside."""
import os, sys; sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from harness import *

failed = 0
def check(name, got, want):
    global failed
    failed += got != want
    print(("PASS " if got == want else "FAIL ") + name, "" if got == want else f"got {got!r}, expected {want!r}", flush=True)

is_open = "return document.getElementById('mantra-pal')?.hidden === false"
def mouse(find, *types, button=0):
    ex(f"""const el = {find}; const o = {{bubbles: true, cancelable: true, view: window, button: {button}}};
      for (const t of {json.dumps(types)}) el.dispatchEvent(new MouseEvent(t, o));"""); time.sleep(0.3)
ROW = "[...document.querySelectorAll('#mantra-pal .zp-row')].find(r => r.querySelector('.zp-title').textContent === 'Mousetarget')"
CLICK = ("mousedown", "mouseup", "click")

ex("window.__mouseOriginal = gBrowser.selectedTab; window.__mouseTab = gBrowser.addTrustedTab('data:text/html,<title>Mousetarget</title>')")
try:
    wait_titles("Mousetarget")
    ex("gBrowser.selectedBrowser.focus()"); time.sleep(0.2)
    cmdk(); time.sleep(0.3); act(*"mousetarget"); wait_until(f"return !!{ROW}", 5)
    mouse(ROW, "mousemove", "contextmenu", button=2)
    check("Right-click on a row opens its actions", ex("return !document.querySelector('#mantra-pal .zp-acts').hidden"), True)
    act(ESC); time.sleep(0.2)
    check("Esc closes the actions and keeps the palette", ex("return [!document.querySelector('#mantra-pal .zp-acts').hidden, !document.getElementById('mantra-pal').hidden]"), [False, True])
    mouse(ROW, *CLICK); wait_until("return gBrowser.selectedTab === __mouseTab", 3)
    check("A click on a tab row goes to that tab", ex("return gBrowser.selectedTab === __mouseTab"), True)
    check("The click closes the palette", ex(is_open), False)
    ex("gBrowser.selectedBrowser.focus()"); time.sleep(0.2); cmdk(); time.sleep(0.3)
    check("The palette opens again", ex(is_open), True)
    mouse("document.querySelector('#mantra-pal .zp-back')", *CLICK)
    check("A click outside closes the palette", ex(is_open), False)
finally:
    if ex(is_open): act(ESC); act(ESC)
    ex("""if (__mouseTab.isConnected) gBrowser.removeTab(__mouseTab, {skipSessionStore: true});
      if (__mouseOriginal.isConnected) gBrowser.selectedTab = __mouseOriginal;
      delete window.__mouseTab; delete window.__mouseOriginal;""")
sys.exit(bool(failed))
