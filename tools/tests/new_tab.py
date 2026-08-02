"""New tab opens the palette: ⌘T opens Mantra's palette instead of Zen's
floating search, ⌘T again closes it, and Enter on an address opens it in a
new tab. With "newTab": "zen", ⌘T shows Zen's search again. Also checks that the
clean theme opens as a bare bar and ↓ shows one-line rows.
Test profile only, runs in the background. The page comes from a local
server on 127.0.0.1. Keeps mantra.json as it was and closes only its tab."""
import os, sys, tempfile, subprocess, socket
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from harness import *

def aex(js):
    return m.cmd("WebDriver:ExecuteAsyncScript", {"script": "const done = arguments[arguments.length - 1];\n(async () => {" + js + "})().then(done, e => done('ERR ' + e));", "args": []})["value"]

results = []
def check(name, ok, detail=""):
    ok = bool(ok); results.append(ok)
    print(("PASS " if ok else "FAIL ") + name, "" if ok else detail, flush=True)

CONFIG = "ChromeUtils.importESModule('chrome://sine/content/mantra/config.sys.mjs')"
def set_config(name, value):
    aex(f"await {CONFIG}.setConfigValue('{name}', {json.dumps(value)})"); time.sleep(0.4)
def pal_open(): return ex("const p = document.getElementById('zl-pal'); return !!p && !p.hidden")
def zen_search(): return ex("return gURLBar.hasAttribute('zen-newtab')")
def tabs(): return ex("return gBrowser.tabs.length")
def new_tab(): act("+" + META, "t", "-" + META); time.sleep(0.6)

root = tempfile.mkdtemp(prefix="mantra-i1-")
open(os.path.join(root, "n.html"), "w").write("<meta charset=utf-8><title>I1 new</title>new")
sock = socket.socket(); sock.bind(("127.0.0.1", 0)); PORT = sock.getsockname()[1]; sock.close()
server = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT), "--bind", "127.0.0.1", "--directory", root],
                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(0.8)
saved_config = aex(f"try {{ return await IOUtils.readUTF8({CONFIG}.configPath()); }} catch {{ return null; }}")
ex("window.__i1Sel = gBrowser.selectedTab; gBrowser.selectedBrowser.focus()")
key_extension(False)
try:
    set_config("newTab", "mantra")
    before = tabs()
    new_tab()
    check("A ⌘T opens the palette", pal_open())
    check("A no tab opened yet, Zen's search stays shut", tabs() == before and not zen_search(), (tabs(), before, zen_search()))
    check("A the search box has focus", ex("return document.commandDispatcher.focusedElement?.classList.contains('zp-input')"))

    check("B opens as a bare bar", ex("return document.getElementById('zl-pal').hasAttribute('compact')"))
    act(DOWN); time.sleep(0.4)
    rows = ex("""return [...document.querySelectorAll('#zl-pal .zp-row')].slice(0, 6).map(r => {
      const cs = getComputedStyle(r); return [cs.display, r.getBoundingClientRect().height]; })""")
    check("B ↓ shows one-line rows 38px high", rows and all(d == "flex" and h == 38 for d, h in rows), rows)
    size = ex("return getComputedStyle(document.querySelector('#zl-pal .zp-title') || document.body).fontSize")
    check("B row titles are 14px", size == "14px", size)

    new_tab()
    check("C ⌘T again closes it", not pal_open() and tabs() == before, (pal_open(), tabs()))

    new_tab()
    act(*f"127.0.0.1:{PORT}/n.html"); time.sleep(0.8)
    act(ENTER); time.sleep(1.5)
    label = ex("return gBrowser.selectedTab.label")
    check("D Enter opens the address in a new, selected tab", tabs() == before + 1 and label == "I1 new" and not pal_open(), (tabs(), label))

    set_config("newTab", "zen")
    new_tab()
    check("E with newTab zen, ⌘T shows Zen's search", zen_search() and not pal_open(), (zen_search(), pal_open()))
    act(ESC); time.sleep(0.6)
    check("E Esc closes Zen's search", not zen_search())
finally:
    if pal_open(): act(ESC); act(ESC)
    if zen_search(): act(ESC)
    ex("for (const t of [...gBrowser.tabs]) if (t.label === 'I1 new') gBrowser.removeTab(t)")
    if saved_config is None:
        aex(f"await IOUtils.remove({CONFIG}.configPath(), {{ignoreAbsent: true}}); await {CONFIG}.loadConfig()")
    else:
        aex(f"await IOUtils.writeUTF8({CONFIG}.configPath(), {json.dumps(saved_config)}); await {CONFIG}.loadConfig()")
    ex("if (window.__i1Sel?.isConnected) gBrowser.selectedTab = window.__i1Sel")
    key_extension(True)
    server.terminate()
    print(f"{sum(results)}/{len(results)} passed")
