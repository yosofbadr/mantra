"""Page pickers and media: links on the page, the outline, text
search across tabs, and the media list with play, pause, speed and seek.
Test profile only, runs in the background. Pages come from a local server
on 127.0.0.1, so nothing leaves the machine. The audio file is silence, so
nothing is heard. Keeps the clipboard as it was, turns other key extensions off while
it runs and closes only the tabs it opened."""
import os, sys, tempfile, subprocess, socket, struct
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from harness import *

SK = "key-extension@example.invalid"
def aex(js):
    return m.cmd("WebDriver:ExecuteAsyncScript", {"script": "const done = arguments[arguments.length - 1];\n(async () => {" + js + "})().then(done, e => done('ERR ' + e));", "args": []})["value"]
def key_extension(on):
    aex(f"""const {{ AddonManager }} = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
    const a = await AddonManager.getAddonByID("{SK}"); if (a) await a.{'enable' if on else 'disable'}();""")

results = []
def check(name, ok, detail=""):
    ok = bool(ok); results.append(ok)
    print(("PASS " if ok else "FAIL ") + name, "" if ok else detail)
def typ(text):
    a = []
    for ch in text: a += [{"type": "keyDown", "value": ch}, {"type": "keyUp", "value": ch}]
    m.cmd("WebDriver:PerformActions", {"actions": [{"type": "key", "id": "kb", "actions": a}]})
    m.cmd("WebDriver:ReleaseActions", {}); time.sleep(0.6)
def close_palette():
    for _ in range(4): act(ESC)
    time.sleep(0.3)
def toast():
    return ex("const t = document.getElementById('zl-toast'); return t && !t.hidden ? t.textContent : ''")
def clear_toast():
    ex("const t = document.getElementById('zl-toast'); if (t) t.hidden = true")
def run(cid, wait=1.0):
    ex(f"mantra.run('{cid}')"); time.sleep(wait)
def action(name, wait=1.0):
    # Only type into the actions panel. Typed into the palette's search,
    # Enter would run a web search.
    if not pal_open():
        print("  (skipped: palette closed)", name); return
    cmdk(); time.sleep(0.4)
    if ex(state)["acts"] is None:
        print("  (skipped: no actions panel)", name); close_palette(); return
    typ(name); time.sleep(0.3); act(ENTER); time.sleep(wait)
def find(text):
    # Filters the open list. Skips when the palette is closed, as above.
    if not pal_open():
        print("  (skipped: palette closed)", text); return False
    typ(text); return True
def rows(): return ex(state)["rows"]
def pal_open(): return ex(state)["open"]
def sel(): return ex("return gBrowser.selectedTab.label")
def labels(): return ex("return gBrowser.tabs.map(t => t.label)")
def select(prefix, wait=0.6):
    ex(f"gBrowser.selectedTab = gBrowser.tabs.find(t => t.label.startsWith({json.dumps(prefix)}))"); time.sleep(wait)
def wait_for(fn, timeout=4.0):
    end = time.time() + timeout
    while time.time() < end:
        v = fn()
        if v: return v
        time.sleep(0.2)
    return fn()

PAGE = "ChromeUtils.importESModule('chrome://sine/content/mantra/page.sys.mjs')"
CLIP = "ChromeUtils.importESModule('chrome://sine/content/mantra/palette/query.sys.mjs').readClipboard()"
COPY = "ChromeUtils.importESModule('chrome://sine/content/mantra/palette/sources.sys.mjs').copy"

# Local pages. Each page reports what happened in its title, so the test
# can read it from the tab label.
SPACER = "<p style='height:1500px'>space</p>"
PAGES = {
    "links": "<title>E1 links</title><a href='/target.html'>Target page</a> <a href='/target.html'>Target page</a> "
             "<a href='/other.html' target='_blank'>Other page</a> <a style='display:none' href='/hidden.html'>Hidden link</a> "
             "<a href='javascript:void 0'>Script link</a> <a href='mailto:x@example.invalid'>Mail link</a>"
             + SPACER + "<a href='/far.html'>Far link</a>",
    "target": "<title>E1 target</title>target",
    "other": "<title>E1 other</title>other",
    "far": "<title>E1 far</title>far",
    "outline": "<title>E1 outline top</title><style>body,h1{margin:0}</style><h1>Intro</h1><h2 id='alpha'>Alpha</h2>" + SPACER
               + "<h2 id='beta'>Beta</h2><h3><span id='gamma'>Gamma</span></h3>" + SPACER
               + "<script>addEventListener('scroll', () => document.title = 'E1 outline ' + (scrollY > 1000 ? 'down' : 'top'))</script>",
    "text": "<title>E1 text</title><p>A zebrafish swims.</p>" + SPACER + "<p>Another zebrafish here.</p>"
            "<script>document.onselectionchange = () => { const s = String(getSelection()); if (s) document.title = 'E1 text sel:' + s }</script>",
    "text2": "<title>E1 second</title><p>One zebrafish only.</p>"
             "<script>document.onselectionchange = () => { const s = String(getSelection()); if (s) document.title = 'E1 second sel:' + s }</script>",
    "media": "<title>E1 media</title><audio id='a' src='/silence.wav' loop controls></audio>"
             "<script>const a = document.getElementById('a'); const show = () => document.title = 'E1 media ' + (a.paused ? 'paused' : 'playing') + ' ' + a.playbackRate;"
             "for (const e of ['play', 'pause', 'ratechange']) a.addEventListener(e, show);</script>",
}
root = tempfile.mkdtemp(prefix="mantra-e1-")
for name, html in PAGES.items():
    open(os.path.join(root, f"{name}.html"), "w").write(html)
# 30 seconds of silence, 8 kHz 8-bit mono.
samples = 8000 * 30
with open(os.path.join(root, "silence.wav"), "wb") as f:
    f.write(b"RIFF" + struct.pack("<I", 36 + samples) + b"WAVEfmt " + struct.pack("<IHHIIHH", 16, 1, 1, 8000, 8000, 1, 8)
            + b"data" + struct.pack("<I", samples) + b"\x80" * samples)
sock = socket.socket(); sock.bind(("127.0.0.1", 0)); PORT = sock.getsockname()[1]; sock.close()
server = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT), "--bind", "127.0.0.1", "--directory", root],
                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
BASE = f"http://127.0.0.1:{PORT}"
time.sleep(0.8)

def add(name):
    ex(f"gBrowser.addTrustedTab({json.dumps(f'{BASE}/{name}.html')}, {{inBackground: true}})")
def cleanup():
    ex("gBrowser.removeTabs(gZenWorkspaces.allStoredTabs.filter(t => t.linkedBrowser?.currentURI?.spec.includes('127.0.0.1:" + str(PORT) + "')))")
    time.sleep(0.8)

ex(f"window.__e1Clip = {CLIP}; window.__e1Sel = gBrowser.selectedTab")
key_extension(False); time.sleep(1)
try:
    for name in ["links", "outline", "text", "text2", "media"]: add(name)
    wait_for(lambda: all(any(l.startswith(p) for l in labels()) for p in ["E1 links", "E1 outline", "E1 text", "E1 second", "E1 media"]), 8)

    # A. Links on the page.
    select("E1 links")
    found = aex(f"return (await {PAGE}.links(gBrowser.selectedTab)).map(l => l.text + '|' + l.onScreen + '|' + l.newTab)")
    check("A lists rendered http links once", found[:2] == ["Target page|true|false", "Other page|true|true"] and len(found) == 3, found)
    check("A off-screen link comes last", found[-1:] == ["Far link|false|false"], found)
    run("find.links")
    r = rows()
    check("A palette lists links", pal_open() and any("Target page" in x for x in r) and any("Other page" in x and "new tab" in x for x in r), r)
    check("A on-screen tag", any("Target page" in x and "on screen" in x for x in r), r)
    act(ENTER)
    check("A Enter follows the link in this tab", wait_for(lambda: sel() == "E1 target"), sel())
    check("A Back returns to the page", ex("return gBrowser.selectedBrowser.canGoBack"))
    ex("gBrowser.goBack()"); wait_for(lambda: sel() == "E1 links")
    time.sleep(0.5)
    run("find.links")
    if find("other"): act(ENTER)
    check("A target=_blank link opens a new tab and shows it", wait_for(lambda: sel() == "E1 other"), (sel(), labels()))
    ex("gBrowser.removeTab(gBrowser.selectedTab)"); select("E1 links")
    run("find.links")
    if find("far"): action("Open in a new tab")
    check("A open in a new tab keeps this tab", wait_for(lambda: "E1 far" in labels()) and sel() == "E1 links", (sel(), labels()))
    check("A palette stays open after a background open", pal_open())
    close_palette()
    far_opener = ex("const t = gBrowser.tabs.find(t => t.label === 'E1 far'); return t?.openerTab?.label ?? null")
    check("A new tab's opener is the page", far_opener == "E1 links", far_opener)
    run("find.links")
    if find("target"): action("Copy link")
    check("A copy link", ex(f"return {CLIP}") == f"{BASE}/target.html", ex(f"return {CLIP}"))
    close_palette()

    # B. Outline.
    select("E1 outline")
    run("find.outline")
    r = rows()
    check("B outline rows", pal_open() and [x.split(" | ")[1].strip() for x in r[:4]] == ["Intro", "Alpha", "Beta", "Gamma"], r)
    check("B you are here at the top", any("Intro" in x and "you are here" in x for x in r), r)
    if find("beta"): act(ENTER)
    check("B Enter scrolls to the heading", wait_for(lambda: sel() == "E1 outline down"), sel())
    run("find.outline")
    check("B you are here moved", any("Beta" in x and "you are here" in x for x in rows()), rows())
    if find("gamma"): action("Copy link to heading")
    check("B copy link to heading", ex(f"return {CLIP}") == f"{BASE}/outline.html#gamma", ex(f"return {CLIP}"))
    close_palette()

    # C. Find text in open tabs.
    select("E1 text")
    run("find.inTabs")
    if find("zebrafish"): act(ENTER); time.sleep(1.5)
    r = rows()
    zebra = [x for x in r if "zebrafish" in x]
    check("C lists matches from both tabs", pal_open() and len(zebra) == 3, r)
    check("C first row counts the tab's matches", "2 matches" in zebra[0] if zebra else False, zebra)
    act(DOWN); act(DOWN); act(ENTER)
    check("C Enter shows the match in the other tab", wait_for(lambda: sel() == "E1 second sel:zebrafish"), sel())
    select("E1 text")
    clear_toast(); run("find.inTabs")
    if find("qqxyzzy"): act(ENTER); time.sleep(1.5)
    check("C no match: toast", toast().startswith("No loaded tab has"), toast())
    check("C no match: palette closed", not pal_open())
    close_palette()

    # D. Media.
    select("E1 media")
    clear_toast(); run("media.toggle", 1.5)
    check("D toggle plays", wait_for(lambda: sel() == "E1 media playing 1"), (sel(), toast()))
    run("media.toggle", 1.5)
    check("D toggle pauses", wait_for(lambda: sel() == "E1 media paused 1"), sel())
    run("media.hub", 1.5)
    r = rows()
    row = [x for x in r if "E1 media" in x]
    check("D media list shows the tab paused", pal_open() and row and "paused 0:0" in row[0] and "/ 0:30" in row[0], r)
    act(ENTER); time.sleep(1.5)
    check("D Enter plays and keeps the list", wait_for(lambda: sel() == "E1 media playing 1") and pal_open(), (sel(), pal_open()))
    check("D row shows playing", any("E1 media" in x and "▶" in x for x in rows()), rows())
    action("Faster", 1.5)
    check("D faster", wait_for(lambda: sel() == "E1 media playing 1.25"), sel())
    check("D row shows the speed", any("1.25×" in x for x in rows()), rows())
    action("Normal speed", 1.5)
    check("D normal speed", wait_for(lambda: sel() == "E1 media playing 1"), sel())
    t0 = aex(f"return (await {PAGE}.tabMedia(gBrowser.selectedTab)).state.time")
    action("Forward 10 seconds", 1.5)
    t = aex(f"return (await {PAGE}.tabMedia(gBrowser.selectedTab)).state.time")
    check("D forward 10 seconds", 10 <= (t - t0) % 30 < 14, (t0, t))
    action("Mute tab", 1.5)
    check("D mute", ex("return gBrowser.selectedTab.hasAttribute('muted')") and any("muted" in x for x in rows()), rows())
    action("Unmute tab", 1.5)
    check("D unmute", not ex("return gBrowser.selectedTab.hasAttribute('muted')"))
    close_palette()
    select("E1 links")
    clear_toast(); run("media.pauseAll", 1.5)
    check("D pause everything", toast() == "Paused 1 tab" and any(l == "E1 media paused 1" for l in labels()), (toast(), labels()))
    run("media.hub", 1.5)
    r = rows()
    check("D list shows the paused tab from another tab", any("E1 media" in x for x in r), r)
    close_palette()

    # E. Chords.
    keys = ex("return Object.fromEntries(['b a', 'f l', 'f o', 'f g'].map(k => [k, ChromeUtils.importESModule('chrome://sine/content/mantra/commands.sys.mjs').DEFAULT_KEYS[k]]))")
    check("E default chords", keys == {"b a": "media.hub", "f l": "find.links", "f o": "find.outline", "f g": "find.inTabs"}, keys)
finally:
    close_palette()
    cleanup()
    ex(f"{COPY}(window.__e1Clip ?? ''); if (window.__e1Sel?.isConnected) gBrowser.selectedTab = window.__e1Sel")
    key_extension(True)
    server.terminate()
    print(f"{sum(results)}/{len(results)} passed")
