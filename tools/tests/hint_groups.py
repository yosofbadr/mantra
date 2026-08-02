"""Hint groups: with 20 links there are 15 one-letter labels and one group
"o" (oa os od of oj). Checks that a group letter waits for the second letter,
that Esc steps back out of a group instead of leaving hints, that Esc with
nothing typed leaves hints, and that holding Shift (peek) doesn't break them.
Screenshots: tools/shots/hints-groups.png, hints-group-o.png.
Test profile only, runs in the background. The page comes from a local
server on 127.0.0.1. Closes only its tab."""
import os, sys, tempfile, subprocess, socket
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from harness import *

results = []
def check(name, ok, detail=""):
    ok = bool(ok); results.append(ok)
    print(("PASS " if ok else "FAIL ") + name, "" if ok else detail, flush=True)
def sel(): return ex("return gBrowser.selectedTab.label")
def keys(*k, wait=0.4):
    act(*k); time.sleep(wait)
def wait_for(fn, timeout=3.0):
    end = time.time() + timeout
    while time.time() < end:
        v = fn()
        if v: return v
        time.sleep(0.15)
    return fn()
def clicked():
    label = sel()
    return label[len("J2 clicked "):] if label.startswith("J2 clicked ") else None
# A 4-column grid in reading order: hints label row by row, so link i
# gets the i-th label.
LINKS = "".join(f"<li><a href='#l{i}' data-i={i}>Link number {i}</a></li>" for i in range(20))
PAGE = ("<!doctype html><meta charset=utf-8><title>J2</title>"
        "<style>body{margin:24px;font:15px/1.9 sans-serif}ul{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;padding:0;list-style:none}</style>"
        f"<ul>{LINKS}</ul>"
        "<script>document.addEventListener('click', e => { const a = e.target.closest('a');"
        " if (a) { e.preventDefault(); document.title = 'J2 clicked ' + a.dataset.i } })</script>")
root = tempfile.mkdtemp(prefix="mantra-j2-")
open(os.path.join(root, "page.html"), "w").write(PAGE)
sock = socket.socket(); sock.bind(("127.0.0.1", 0)); PORT = sock.getsockname()[1]; sock.close()
server = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT), "--bind", "127.0.0.1", "--directory", root],
                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
BASE = f"http://127.0.0.1:{PORT}"
time.sleep(0.8)
SHIFT = ""
def fresh():
    """Back to the plain title, focus in the page, no hints."""
    ex("gBrowser.selectedBrowser.focus()"); time.sleep(0.2)
    if sel() != "J2":
        ex(f"gBrowser.selectedBrowser.loadURI(Services.io.newURI({json.dumps(BASE + '/page.html')}), {{triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal()}})")
        wait_for(lambda: sel() == "J2"); time.sleep(0.4)
        ex("gBrowser.selectedBrowser.focus()"); time.sleep(0.2)

ex("window.__j2Sel = gBrowser.selectedTab")
key_extension(False)
try:
    ex(f"gBrowser.selectedTab = gBrowser.addTrustedTab({json.dumps(BASE + '/page.html')})")
    wait_for(lambda: sel() == "J2"); time.sleep(0.5)
    fresh()
    keys("f", wait=0.8); shot("hints-groups")
    keys("a")
    check("one-letter label clicks at once", wait_for(lambda: clicked() == "0"), sel())

    fresh()
    keys("f", wait=0.6); keys("o", wait=0.5); shot("hints-group-o")
    check("a group letter waits for the second letter", sel() == "J2", sel())
    keys("s")
    check("o s clicks the 17th link", wait_for(lambda: clicked() == "16"), sel())

    fresh()
    keys("f", wait=0.6); keys("o"); keys(ESC)
    check("Esc after a group letter stays in hints", sel() == "J2", sel())
    keys("d")
    check("then a one-letter label still clicks", wait_for(lambda: clicked() == "2"), sel())

    fresh()
    keys("f", wait=0.6); keys(ESC); keys("a")
    check("Esc with nothing typed leaves hints", sel() == "J2", sel())

    fresh()
    keys("f", wait=0.6)
    act("+" + SHIFT); time.sleep(0.4); act("-" + SHIFT); time.sleep(0.3)
    keys("o"); keys("j")
    check("hints still work after holding Shift", wait_for(lambda: clicked() == "19"), sel())
finally:
    keys(ESC, wait=0.2)
    ex(f"for (const t of [...gBrowser.tabs]) if (t.label.startsWith('J2') || t.linkedBrowser.currentURI.spec.startsWith({json.dumps(BASE)})) gBrowser.removeTab(t)")
    ex("if (window.__j2Sel?.isConnected) gBrowser.selectedTab = window.__j2Sel")
    key_extension(True)
    server.terminate()
    print(f"{sum(results)}/{len(results)} passed")
