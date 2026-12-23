"""Compact palette (clean look) and site search.
A: the palette opens as a bare bar; ↓ shows the list; typing shows one
   ranked list with no section titles, one line per row, a type word on the
   right and keys only on the selected row. The preview shows; ⌘Y hides it.
B: "y " turns into a YouTube chip; rows are the search, then YouTube
   pages from history; Backspace on empty removes the chip. Typing "you"
   and Tab also makes the chip.
C: "⌘. s y" opens the palette with the chip; with text selected on the
   page it searches that text at once (blocked by the network guard, we
   only check the new tab's address). "⌘. s s" on a local page searches
   that site with the default engine and "site:". With no text, Enter
   opens the site's main page.
D: a confirm step is read-only; a pick that keeps its order still narrows.
Screenshots: tools/shots/compact-bar.png, compact-list.png, compact-site.png.
Test profile only, background, local server on 127.0.0.1 only."""
import os, sys, tempfile, subprocess, socket
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from harness import *
from harness import _aex

results = []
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
P = "const p = document.getElementById('mantra-pal');"
def pal(js): return ex(P + js)
def is_open(): return pal("return !!p && !p.hidden")
def compact(): return pal("return p.hasAttribute('compact')")
def body_h(): return pal("return p.querySelector('.zp-body').getBoundingClientRect().height")
def rows(): return pal("return [...p.querySelectorAll('.zp-row')].slice(0, 10).map(r => ({t: r.querySelector('.zp-title').textContent, type: r.querySelector('.zp-type')?.textContent ?? '', cur: r.classList.contains('cur'), h: Math.round(r.getBoundingClientRect().height), keys: [...r.querySelectorAll('.zp-keys')].map(k => getComputedStyle(k).display)}))")
def chip(): return pal("const s = p.querySelector('.zp-scope'); return s.hidden ? '' : s.textContent")
def close():
    for _ in range(4):
        if not is_open(): return
        keys(ESC, wait=0.2)
def leader(*k): act("+" + META, ".", "-" + META); time.sleep(0.25); keys(*k, wait=0.8)

PAGE = ("<!doctype html><meta charset=utf-8><title>K1 page</title>"
        "<p id=t>kittens and yarn</p><p>more text</p>"
        "<script>if (location.hash === '#sel') { const r = document.createRange(); r.selectNodeContents(t);"
        " getSelection().addRange(r); document.title = 'K1 selected' }</script>")
root = tempfile.mkdtemp(prefix="mantra-k1-")
open(os.path.join(root, "page.html"), "w").write(PAGE)
sock = socket.socket(); sock.bind(("127.0.0.1", 0)); PORT = sock.getsockname()[1]; sock.close()
server = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT), "--bind", "127.0.0.1", "--directory", root],
                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
BASE = f"http://127.0.0.1:{PORT}"
time.sleep(0.8)

ex("window.__k1Sel = gBrowser.selectedTab")
# Add a YouTube history visit, so the site search has a page to show.
_aex("""const { PlacesUtils } = ChromeUtils.importESModule("resource://gre/modules/PlacesUtils.sys.mjs");
await PlacesUtils.history.insert({ url: "https://www.youtube.com/watch?v=k1kittens", title: "K1 kittens playing", visits: [{ date: new Date() }] });""")
try:
    ex("gBrowser.selectedBrowser.focus()")
    cmdk(); wait_for(is_open)
    check("A opens as a bare bar", compact() and body_h() == 0, (compact(), body_h()))
    shot("compact-bar")
    keys(DOWN)
    check("A ↓ shows the list", not compact() and len(rows()) > 0, rows())
    check("A no section titles at rest", pal("return p.querySelectorAll('.zp-sec').length") == 0)
    close()
    cmdk(); wait_for(is_open)
    typ("tab")
    r = rows()
    check("A typing shows one-line rows", r and all(x["h"] == 40 for x in r), r)
    check("A every row has a type word", r and all(x["type"] for x in r), r)
    check("A keys show only on the selected row", all((k == "none") != x["cur"] for x in r for k in x["keys"]), r)
    check("A no section titles", pal("return p.querySelectorAll('.zp-sec').length") == 0)
    shot("compact-list")
    check("A the preview shows by default", pal("return getComputedStyle(p.querySelector('.zp-prevbox')).display") != "none")
    act("+" + META, "y", "-" + META); time.sleep(0.4)
    check("A ⌘Y hides the preview", pal("return getComputedStyle(p.querySelector('.zp-prevbox')).display") == "none")
    act("+" + META, "y", "-" + META); time.sleep(0.3)
    close()

    cmdk(); wait_for(is_open)
    typ("y ")
    check("B 'y ' makes a YouTube chip", chip() == "YouTube" and pal("return p.querySelector('.zp-input').value") == "", chip())
    typ("k1 kittens", wait=0.9)
    r = rows()
    check("B first row is the search", r and r[0]["t"] == 'Search YouTube for "k1 kittens"', r)
    check("B then YouTube history", any(x["t"] == "K1 kittens playing" for x in r[1:]), r)
    shot("compact-site")
    for _ in range(10): act("\ue003")
    time.sleep(0.3); keys("\ue003")
    check("B Backspace on empty removes the chip", chip() == "", chip())
    typ("you")
    r = rows()
    check("B 'you' lists Search YouTube", any(x["t"] == "Search YouTube" for x in r), r)
    for _ in range(12):
        if next((x for x in rows() if x["cur"]), {}).get("t") == "Search YouTube": break
        keys(DOWN, wait=0.1)
    keys("\ue004")
    check("B Tab makes the chip", chip() == "YouTube", chip())
    close()

    ex(f"gBrowser.selectedTab = gBrowser.addTrustedTab({json.dumps(BASE + '/page.html')})")
    wait_for(lambda: ex("return gBrowser.selectedTab.label") == "K1 page"); time.sleep(0.5)
    ex("gBrowser.selectedBrowser.focus()"); time.sleep(0.3)
    leader("s", "y")
    check("C ⌘. s y opens the palette with the chip", is_open() and chip() == "YouTube", (is_open(), chip()))
    close()
    leader("s", "s")
    check("C ⌘. s s searches this site", is_open() and chip() == "127.0.0.1", (is_open(), chip()))
    r = rows()
    check("C with no text the row opens the site", r and r[0]["t"] == "Open 127.0.0.1", r)
    ex("""window.__k1Seen = []; window.__k1Listen = e => window.__k1Seen.push(e.target);
      gBrowser.tabContainer.addEventListener('TabOpen', window.__k1Listen)""")
    keys(ENTER, wait=0.3)
    home = wait_for(lambda: ex("const t = window.__k1Seen.at(-1); return t ? t.linkedBrowser.currentURI.spec : ''") == BASE + "/" and BASE + "/", 4)
    ex("gBrowser.tabContainer.removeEventListener('TabOpen', window.__k1Listen)")
    check("C Enter with no text opens the site's main page", home and not is_open(), (ex("return window.__k1Seen.map(t => t.linkedBrowser.currentURI.spec)"), is_open()))
    ex("const t = window.__k1Seen.at(-1); if (t?.isConnected) gBrowser.removeTab(t)"); time.sleep(0.3)
    ex("gBrowser.selectedBrowser.focus()"); time.sleep(0.3)
    leader("s", "s")
    typ("yarn")
    r = rows()
    check("C its row names the site", r and r[0]["t"] == 'Search 127.0.0.1 for "yarn"', r)
    close()
    # A page that selects its own text, then ⌘. s y searches it at once.
    ex(f"gBrowser.selectedTab = gBrowser.addTrustedTab({json.dumps(BASE + '/page.html#sel')})")
    wait_for(lambda: ex("return gBrowser.selectedTab.label") == "K1 selected"); time.sleep(0.4)
    ex("gBrowser.selectedBrowser.focus()"); time.sleep(0.3)
    # YouTube's cached offline page rewrites its address to "/" a moment
    # after it opens, so record the first address of each new tab.
    ex("""window.__k1Seen = []; window.__k1Listen = e => window.__k1Seen.push(e.target);
      gBrowser.tabContainer.addEventListener('TabOpen', window.__k1Listen)""")
    act("+" + META, ".", "-" + META); time.sleep(0.25); act("s"); time.sleep(0.25); act("y")
    url = None
    end = time.time() + 4
    while time.time() < end and not (url and "results" in url):
        url = ex("""const t = window.__k1Seen.at(-1); if (!t) return '';
          window.__k1Tab = t; return t.linkedBrowser.currentURI.spec || t.linkedBrowser.userTypedValue || ''""")
        time.sleep(0.05)
    ex("gBrowser.tabContainer.removeEventListener('TabOpen', window.__k1Listen)")
    check("C selected text is searched at once", "youtube.com/results" in (url or "") and "kittens" in (url or ""), url)
    check("C palette stays closed", not is_open())
    # The search tab can't load offline and takes focus when it gives up,
    # which would close the next palette. Close it now.
    ex("if (window.__k1Tab?.isConnected) gBrowser.removeTab(window.__k1Tab)"); time.sleep(0.5)

    # D: a confirm step has nothing to search, so its field takes no text.
    # (Esc backs out; Enter is never pressed here.)
    ex("gBrowser.selectedBrowser.focus()")
    cmdk(); wait_for(is_open)
    typ(">reset palette ranking", wait=0.6)
    r = rows()
    check("D finds Reset palette ranking", r and r[0]["t"] == "Reset palette ranking", r)
    keys(ENTER, wait=0.5)
    check("D Enter opens its confirm step", pal("return p.querySelector('.zp-input').readOnly"), rows())
    typ("abc")
    check("D typing in a confirm step does nothing", pal("return p.querySelector('.zp-input').value") == "", pal("return p.querySelector('.zp-input').value"))
    check("D the confirm rows are still there", [x["t"] for x in rows()][:2] == ["Forget how often each row was picked", "Cancel"], rows())
    keys(ESC, wait=0.3)
    check("D Esc goes back to a field that takes text", is_open() and not pal("return p.querySelector('.zp-input').readOnly"))
    close()
    # A pick that keeps its order (Tidy) still narrows when you type.
    cmdk(); wait_for(is_open)
    typ(">tidy tabs", wait=0.6)
    keys(ENTER, wait=0.5)
    typ("dup")
    r = rows()
    check("D typing narrows the Tidy menu", r and r[0]["t"] == "Close duplicate tabs" and len(r) < 4, r)
    close()
finally:
    close()
    ex(f"for (const t of [...gBrowser.tabs]) {{ const u = t.linkedBrowser.currentURI.spec; if (t.label.startsWith('K1') || u.startsWith({json.dumps(BASE)}) || u.includes('youtube.com/results')) gBrowser.removeTab(t) }}")
    ex("if (window.__k1Tab?.isConnected) gBrowser.removeTab(window.__k1Tab)")
    ex("if (window.__k1Sel?.isConnected) gBrowser.selectedTab = window.__k1Sel")
    _aex("""const { PlacesUtils } = ChromeUtils.importESModule("resource://gre/modules/PlacesUtils.sys.mjs");
await PlacesUtils.history.remove("https://www.youtube.com/watch?v=k1kittens");""")
    server.terminate()
    print(f"{sum(results)}/{len(results)} passed")
