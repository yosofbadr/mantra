"""Page keys: scrolling with counts, link hints, visual mode, find,
moving between pages, copying, zoom, pass-through, video speed, the page
key menu, and the ⌘. p chords with vim off.
Test profile only, runs in the background. Pages come from a local server
on 127.0.0.1, so nothing leaves the machine. The audio file is silence and
never plays. Keeps mantra.json and the clipboard as they were, turns
other key extensions off while it runs and closes only the tabs it opened.

Each test page writes its state into its title as JSON (scroll position,
focus, the keys it saw, the selection, the audio speed), and the test reads
it from the tab label."""
import os, sys, tempfile, subprocess, socket, struct
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from harness import *

SK = "key-extension@example.invalid"
CTRL = ""; ALT = ""; BACKSPACE = ""
def aex(js):
    return m.cmd("WebDriver:ExecuteAsyncScript", {"script": "const done = arguments[arguments.length - 1];\n(async () => {" + js + "})().then(done, e => done('ERR ' + e));", "args": []})["value"]

results = []
def check(name, ok, detail=""):
    ok = bool(ok); results.append(ok)
    print(("PASS " if ok else "FAIL ") + name, "" if ok else detail, flush=True)
def toast():
    return ex("const t = document.getElementById('zl-toast'); return t && !t.hidden ? t.textContent : ''")
def clear_toast():
    ex("const t = document.getElementById('zl-toast'); if (t) t.hidden = true")
def wait_for(fn, timeout=4.0):
    end = time.time() + timeout
    while time.time() < end:
        v = fn()
        if v: return v
        time.sleep(0.15)
    return fn()
def sel(): return ex("return gBrowser.selectedTab.label")
def url(): return ex("return gBrowser.currentURI.spec")
def labels(): return ex("return gBrowser.tabs.map(t => t.label)")
def select(prefix, wait=0.5):
    ex(f"gBrowser.selectedTab = gBrowser.tabs.find(t => t.label.startsWith({json.dumps(prefix)}))"); time.sleep(wait)
def focus_page():
    ex("gBrowser.selectedBrowser.focus()"); time.sleep(0.2)
def keys(*k, wait=0.5):
    act(*k); time.sleep(wait)
def page():
    """The selected page's state, from its title."""
    label = sel()
    if not label.startswith("H1 main "): return {}
    try: return json.loads(label[len("H1 main "):])
    except ValueError: return {}
def y(): return page().get("y")
def settle(value_fn, timeout=3.0):
    """Waits until a value stops changing (smooth scrolling)."""
    last = object(); end = time.time() + timeout
    while time.time() < end:
        v = value_fn()
        if v == last: return v
        last = v; time.sleep(0.25)
    return value_fn()
def menu():
    return ex("""const m = document.getElementById('zl-menu');
      return m && !m.hidden ? {title: m.querySelector('.zl-title')?.textContent, keys: [...m.querySelectorAll('.zl-entry kbd')].map(k => k.textContent)} : null""")
def zoom(): return ex("return Math.round(ZoomManager.getZoomForBrowser(gBrowser.selectedBrowser) * 100)")
def go_back(prefix):
    ex("gBrowser.goBack()"); wait_for(lambda: sel().startswith(prefix)); time.sleep(0.4)

CONFIG = "ChromeUtils.importESModule('chrome://sine/content/mantra/config.sys.mjs')"
CLIP = "ChromeUtils.importESModule('chrome://sine/content/mantra/palette/query.sys.mjs').readClipboard()"
COPY = "ChromeUtils.importESModule('chrome://sine/content/mantra/palette/sources.sys.mjs').copy"
def clip(): return ex(f"return {CLIP}")
def set_config(name, value):
    aex(f"await {CONFIG}.setConfigValue('{name}', {json.dumps(value)})"); time.sleep(0.4)

# The main page. Hint order, top to bottom: Go B (a), Press (s), the field
# (d), Pick (f), Next › (j). Pick selects the word "bravo".
REPORT = """<script>
const S = { btn: 0, keys: '', n: (sessionStorage.n = (+sessionStorage.n || 0) + 1) };
addEventListener('keydown', e => { if (['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return; S.keys = (S.keys + (e.key.length === 1 ? e.key : '#')).slice(-12) });
const a = document.getElementById('a');
function show() {
  document.title = 'H1 main ' + JSON.stringify({ y: Math.round(scrollY), max: scrollMaxY, h: innerHeight, btn: S.btn, keys: S.keys, n: S.n,
    focus: document.activeElement?.id || '', sel: String(getSelection()).slice(0, 40), rate: a.playbackRate });
}
setInterval(show, 100); show();
</script>"""
MAIN = ("<!doctype html><meta charset=utf-8><title>H1 main</title><link rel=prev href='/prev.html'>"
        "<style>body{margin:8px;font:16px/1.4 sans-serif} div{margin:6px 0}</style>"
        "<p id=text>Alpha <span id=bravo>bravo</span> charlie</p>"
        "<div><a href='/b.html'>Go B</a></div>"
        "<div><button id=press onclick='S.btn++'>Press</button></div>"
        "<div><input id=field></div>"
        "<div><button id=pick onclick=\"getSelection().selectAllChildren(document.getElementById('bravo'))\">Pick</button></div>"
        "<div><a href='/next.html'>Next ›</a></div>"
        "<audio id=a src='/silence.wav' loop></audio>"
        "<p style='height:1500px'>space</p><p>zulu one</p>"
        "<p style='height:1500px'>space</p><p>zulu two, and bravo again</p>"
        "<p style='height:3000px'>space</p>" + REPORT)
PAGES = {
    "main.html": MAIN,
    "b.html": "<title>H1 B</title>Page B, no next link.",
    "next.html": "<title>H1 next</title>next",
    "prev.html": "<title>H1 prev</title>prev",
    "sub/deep/page.html": "<title>H1 deep</title>deep",
}
root = tempfile.mkdtemp(prefix="mantra-h1-")
for name, html in PAGES.items():
    path = os.path.join(root, name); os.makedirs(os.path.dirname(path), exist_ok=True)
    open(path, "w").write(html)
samples = 8000 * 5
with open(os.path.join(root, "silence.wav"), "wb") as f:
    f.write(b"RIFF" + struct.pack("<I", 36 + samples) + b"WAVEfmt " + struct.pack("<IHHIIHH", 16, 1, 1, 8000, 8000, 1, 8)
            + b"data" + struct.pack("<I", samples) + b"\x80" * samples)
sock = socket.socket(); sock.bind(("127.0.0.1", 0)); PORT = sock.getsockname()[1]; sock.close()
server = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT), "--bind", "127.0.0.1", "--directory", root],
                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
BASE = f"http://127.0.0.1:{PORT}"
time.sleep(0.8)
def add(name, background=True):
    ex(f"gBrowser.addTrustedTab({json.dumps(f'{BASE}/{name}')}, {{inBackground: {str(background).lower()}}})")
def main(wait=0.4):
    select("H1 main"); focus_page(); time.sleep(wait)
def top():
    main(); ex("gBrowser.selectedBrowser.focus()"); keys("g", "g"); settle(y)

saved_config = aex(f"try {{ return await IOUtils.readUTF8({CONFIG}.configPath()); }} catch {{ return null; }}")
ex(f"window.__h1Clip = {CLIP}; window.__h1Sel = gBrowser.selectedTab")
key_extension(False); time.sleep(1)
try:
    set_config("vim", True)
    add("main.html")
    check("setup main page loads", wait_for(lambda: any(l.startswith("H1 main ") for l in labels()), 8), labels())
    main(0.8)

    # A. Scrolling.
    check("A starts at the top", y() == 0, page())
    keys("j"); check("A j scrolls 70px", settle(y) == 70, page())
    keys("5", "j"); check("A 5j scrolls 350px more", settle(y) == 420, page())
    keys("k"); check("A k scrolls back 70px", settle(y) == 350, page())
    keys("G"); check("A G goes to the bottom", settle(y) == page().get("max") and y() > 4000, page())
    keys("g", "g"); check("A gg goes to the top", settle(y) == 0, page())
    keys("d"); half = page().get("h", 0) // 2
    check("A d scrolls half a page", abs(settle(y) - half) <= 2, (page(), half))
    keys("u"); check("A u scrolls back", settle(y) == 0, page())
    keys("+" + CTRL, "d", "-" + CTRL); check("A Ctrl-d scrolls half a page", abs(settle(y) - half) <= 2, page())
    keys("+" + CTRL, "u", "-" + CTRL); check("A Ctrl-u scrolls back", settle(y) == 0, page())
    act("+j", 30, "+j", 30, "+j", 30, "+j", "-j"); time.sleep(0.4)
    check("A a held j keeps scrolling", settle(y) >= 210, page())
    keys("g", "g"); settle(y)
    check("A the page saw none of those keys", page().get("keys") == "", page())

    # B. Counts for window commands, and the key menu for g.
    after = []
    for _ in range(2):
        ex("mantra.run('tab.next')"); time.sleep(0.3); after.append(sel())
    main()
    keys("2", "L", wait=0.6)
    check("B 2L moves two tabs on", sel() == after[-1], (sel(), after))
    main()
    keys("g", wait=1.2)
    mn = menu()
    check("B g shows the page key menu", mn and mn["title"] == "Page keys" and all(k in mn["keys"] for k in ["g", "i", "u", "U", "f", "0"]), mn)
    keys(ESC, wait=0.4)
    check("B Esc hides the menu", menu() is None, menu())
    check("B the page didn't get g", "g" not in page().get("keys", ""), page())

    # C. Hints.
    keys("f", "s"); check("C f s presses the button", wait_for(lambda: page().get("btn") == 1), page())
    keys("f", "d"); check("C f d focuses the field", wait_for(lambda: page().get("focus") == "field"), page())
    keys(ESC, wait=0.6); check("C Esc leaves the field", page().get("focus") == "", page())
    keys("i"); check("C i with one field focuses it", wait_for(lambda: page().get("focus") == "field"), page())
    keys(ESC, wait=0.6)
    keys("g", "i"); check("C gi focuses the first field", wait_for(lambda: page().get("focus") == "field"), page())
    keys(ESC, wait=0.6)
    keys("f", ESC, wait=0.3); keys("s", wait=0.4)
    check("C Esc cancels hints and s isn't a hint any more", page().get("btn") == 1, page())
    keys("f", "q", "s", wait=0.4)
    check("C a key that matches no hint is ignored", wait_for(lambda: page().get("btn") == 2), page())
    keys("f", "x", BACKSPACE, "s", wait=0.4)
    check("C Backspace in hints", wait_for(lambda: page().get("btn") == 3), page())
    before = len(labels())
    keys("F", "a", wait=1.0)
    check("C F a opens the link in a new tab and shows it", wait_for(lambda: sel() == "H1 B") and len(labels()) == before + 1, (sel(), labels()))
    ex("const t = gBrowser.selectedTab; if (t.label === 'H1 B') gBrowser.removeTab(t)"); main()
    keys("g", "f", "a", wait=1.0)
    check("C gf a opens the link in a background tab", wait_for(lambda: "H1 B" in labels()) and sel().startswith("H1 main"), (sel(), labels()))
    ex("const t = gBrowser.tabs.find(t => t.label === 'H1 B'); if (t) gBrowser.removeTab(t)"); main()
    keys("f", "a", wait=1.0)
    check("C f a follows the link here", wait_for(lambda: sel() == "H1 B"), sel())
    go_back("H1 main"); focus_page()
    clear_toast()
    keys("y", "a", "s", wait=0.6)
    check("C ya copies a link (Next is the second http link)", clip() == f"{BASE}/next.html", clip())
    check("C ya says so", toast() == "Copied link", toast())

    # D. Visual mode.
    top()
    keys("v", "l", "l", "l", "y", wait=0.5)
    check("D v l l l y copies three letters", clip() == "Alp", repr(clip()))
    check("D y says so", toast() == "Copied text", toast())
    keys("V", "y", wait=0.5)
    check("D V y copies the line", clip().strip() == "Alpha bravo charlie", repr(clip()))
    keys("v", "w", ESC, wait=0.3); keys("j", wait=0.2)
    check("D Esc leaves visual mode", settle(y) == 70, page())
    keys("g", "g"); settle(y)

    # E. Find.
    keys("/", wait=0.6)
    found = ex("return !!gFindBar && !gFindBar.hidden && document.activeElement?.closest?.('findbar') != null")
    check("E / opens the find bar", found, found)
    act(*"zulu"); time.sleep(0.6); act(ENTER); time.sleep(0.5)
    first = settle(y)
    check("E typing finds the word", page().get("sel") == "zulu" and first > 1000, page())
    keys(ESC, wait=0.4); focus_page()
    # Right after the find bar closes, Firefox's own first find-again lands
    # on the current match. Mantra's n skips it.
    keys("n", wait=0.8); second = settle(y)
    check("E n goes to the other match", abs(second - first) > 1000, (first, second))
    keys("N", wait=0.6)
    check("E N goes back", abs(settle(y) - first) < 100, (page(), first))
    top()
    keys("f", "f", wait=0.5)
    check("E Pick selects bravo", wait_for(lambda: page().get("sel") == "bravo"), page())
    keys("*", wait=0.8)
    fv = ex("return gFindBar?._findField?.value ?? null")
    check("E * searches for the selection", fv == "bravo", fv)
    check("E * goes to the next bravo", wait_for(lambda: (y() or 0) > 1000), page())
    ex("gFindBar?.close()"); top()

    # F. Moving between pages.
    keys("]", "]", wait=1.0)
    check("F ]] follows the Next › link", wait_for(lambda: sel() == "H1 next"), sel())
    go_back("H1 main"); focus_page()
    keys("[", "[", wait=1.0)
    check("F [[ follows rel=prev", wait_for(lambda: sel() == "H1 prev"), sel())
    go_back("H1 main")
    add("b.html", background=False); wait_for(lambda: sel() == "H1 B"); focus_page(); time.sleep(0.4)
    clear_toast(); keys("]", "]", wait=0.6)
    check("F ]] with no next link says so", toast() == "No next page link", toast())
    clear_toast(); keys("=", wait=0.6)
    check("J speed on a page without media says so", toast() == "No video or audio on this page", toast())
    ex(f"gBrowser.loadURI(Services.io.newURI('{BASE}/sub/deep/page.html?x=1#top'), {{triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal()}})")
    wait_for(lambda: sel() == "H1 deep"); focus_page(); time.sleep(0.3)
    keys("g", "u"); check("F gu drops the #hash", wait_for(lambda: url() == f"{BASE}/sub/deep/page.html?x=1"), url())
    focus_page(); keys("g", "u"); check("F gu drops the query", wait_for(lambda: url() == f"{BASE}/sub/deep/page.html"), url())
    focus_page(); keys("g", "u"); check("F gu goes up a folder", wait_for(lambda: url() == f"{BASE}/sub/deep/"), url())
    focus_page(); keys("g", "U"); check("F gU goes to the site root", wait_for(lambda: url() == f"{BASE}/"), url())
    time.sleep(0.5); focus_page(); clear_toast(); keys("g", "u")
    check("F gu at the root says so", wait_for(lambda: toast() == "Already at the top of the site"), toast())
    ex("const t = gBrowser.selectedTab; if (!t.label.startsWith('H1 main')) gBrowser.removeTab(t)")

    # G. Copy.
    main()
    keys("y", "y"); check("G yy copies the URL", clip() == f"{BASE}/main.html", clip())
    keys("y", "h"); check("G yh copies the site", clip() == "127.0.0.1", clip())
    keys("y", "l"); check("G yl copies the title", clip().startswith("H1 main"), clip())
    keys("y", "m"); check("G ym copies a Markdown link", clip().startswith("[H1 main") and clip().endswith(f"]({BASE}/main.html)"), clip())

    # H. Zoom.
    keys("z", "i", wait=0.6); check("H zi zooms in", zoom() > 100, zoom())
    keys("z", "r", wait=0.6); check("H zr resets the zoom", zoom() == 100, zoom())
    keys("z", "o", wait=0.6); check("H zo zooms out", zoom() < 100, zoom())
    keys("z", "r", wait=0.6)

    # I. Pass-through.
    top(); s0 = page().get("keys", "")
    keys("p", "j", "k", wait=0.6)
    check("I p gives the page j and k", page().get("keys", "").endswith("jk") and y() == 0, page())
    keys(ESC, wait=0.3); keys("j")
    check("I Esc ends pass-through, j scrolls again", settle(y) == 70 and page().get("keys", "").endswith("jk"), page())
    keys("+" + ALT, "i", "-" + ALT, wait=0.3); keys("j", wait=0.4)
    check("I Alt-i passes one key", page().get("keys", "").endswith("jkj") and settle(y) == 70, page())
    keys("j"); check("I the key after that is Mantra's again", settle(y) == 140, page())

    # J. Video speed.
    clear_toast()
    keys("="); check("J = speeds up", page().get("rate") == 1.25 and toast() == "Speed 1.25×", (page().get("rate"), toast()))
    keys("++", "-+"); check("J + sets the preferred speed", page().get("rate") == 2 and toast() == "Speed 2×", (page().get("rate"), toast()))
    keys("+-", "--"); check("J - slows down", page().get("rate") == 1.75, page().get("rate"))
    keys("_"); check("J _ sets normal speed", page().get("rate") == 1 and toast() == "Speed 1×", (page().get("rate"), toast()))

    # K. Reload.
    n0 = page().get("n")
    keys("r", wait=1.2)
    check("K r reloads", wait_for(lambda: page().get("n") == n0 + 1), (n0, page()))

    # L. Chords with vim off.
    top(); set_config("vim", False); main()
    keys("j", wait=0.5)
    check("L with vim off, j goes to the page", page().get("keys", "").endswith("j") and settle(y) == 0, page())
    b0 = page().get("btn")
    keys("+" + META, ".", "-" + META, "p", "f", wait=0.8); keys("s", wait=0.5)
    check("L ⌘. p f starts hints with vim off", wait_for(lambda: page().get("btn") == b0 + 1), page())
    keys("+" + META, ".", "-" + META, "y", "h", wait=0.6)
    check("L ⌘. y h copies the site", clip() == "127.0.0.1", clip())
    clear_toast()
    keys("+" + META, ".", "-" + META, "p", "=", wait=0.8)
    check("L ⌘. p = speeds up", page().get("rate") == 1.25, (page(), toast()))
    set_config("vim", True)
finally:
    try: ex("gFindBar?.close()")
    except Exception: pass
    act(ESC); time.sleep(0.2)
    ex(f"gBrowser.removeTabs(gZenWorkspaces.allStoredTabs.filter(t => t.linkedBrowser?.currentURI?.spec.includes('127.0.0.1:{PORT}') || /^H1 /.test(t.label)))")
    if saved_config is None:
        aex(f"await IOUtils.remove({CONFIG}.configPath(), {{ignoreAbsent: true}}); await {CONFIG}.loadConfig()")
    else:
        aex(f"await IOUtils.writeUTF8({CONFIG}.configPath(), {json.dumps(saved_config)}); await {CONFIG}.loadConfig()")
    ex(f"{COPY}(window.__h1Clip ?? ''); if (window.__h1Sel?.isConnected) gBrowser.selectedTab = window.__h1Sel")
    key_extension(True)
    server.terminate()
    print(f"{sum(results)}/{len(results)} passed")
