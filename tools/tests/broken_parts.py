"""When part of Mantra breaks, for example after a Zen update, you can tell and
the rest keeps working.
A: a file that can't load shows a notice, and Zen itself still works.
B: when one step of the start fails, the notice names it and keys still work.
C: a command that fails says so in a toast.
D: when the palette can't open, ⌘T opens Zen's own search.
E: the diagnostics name the failures and have no addresses, titles or paths.
F: "Copy diagnostics" copies them, and "Dismiss" closes the notice.
Each case loads a broken copy of Mantra in a new window. Test profile only, in
the background. Closes its windows, deletes the copies, and keeps the
clipboard as it was."""
import os, sys, pathlib, shutil
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from harness import *

results = []
def check(name, ok, detail=""):
    ok = bool(ok); results.append(ok)
    print(("PASS " if ok else "FAIL ") + name, "" if ok else detail, flush=True)
def aex(js):
    return m.cmd("WebDriver:ExecuteAsyncScript", {"script": "const done = arguments[arguments.length - 1];\n(async () => {" + js + "})().then(done, e => done('ERR ' + e));", "args": []})["value"]

mods = pathlib.Path(ex("return PathUtils.join(PathUtils.profileDir, 'chrome', 'mods')"))
home = m.cmd("WebDriver:GetWindowHandle")["value"]
CLIP = "ChromeUtils.importESModule('chrome://sine/content/mantra/palette/query.sys.mjs').readClipboard()"
SECRET = "SecretTitle"
copies = []
opened = []

def broken(name, edits):
    """Opens a window that runs a copy of Mantra with text replaced in some files."""
    folder = mods / f"mantra-broken-{name}"
    shutil.rmtree(folder, ignore_errors=True); shutil.copytree(mods / "mantra", folder); copies.append(folder)
    for file, old, new in edits:
        path = folder / file; text = path.read_text()
        assert text.count(old) >= 1, f"{file} has no {old!r}"
        path.write_text(text.replace(old, new, 1))
    m.cmd("WebDriver:SwitchToWindow", {"handle": home, "focus": False})
    known = set(m.cmd("WebDriver:GetWindowHandles"))
    # The stub keeps the working copy from starting in the new window.
    ex("""const stub = win => {
      if (win.location.href !== 'chrome://browser/content/browser.xhtml') return;
      win.mantra = { stub: true };
      Services.obs.removeObserver(stub, 'chrome-document-global-created');
    };
    Services.obs.addObserver(stub, 'chrome-document-global-created');
    OpenBrowserWindow();""")
    end = time.time() + 20; handle = None
    while time.time() < end and not handle:
        time.sleep(0.2); handle = next(iter(set(m.cmd("WebDriver:GetWindowHandles")) - known), None)
    opened.append(handle)
    m.cmd("WebDriver:SwitchToWindow", {"handle": handle, "focus": True})
    wait_until("return document.readyState === 'complete' && window.gBrowserInit?.delayedStartupFinished && !!window.mantra?.stub", 20)
    ex(f"""delete window.mantra;
    Services.scriptloader.loadSubScriptWithOptions('chrome://sine/content/{folder.name}/mantra.uc.js', {{ target: window, ignoreCache: true }});""")
    wait_until("return !!document.getElementById('mantra-notice')", 5); time.sleep(1)
    watch_pages()

def notice():
    return ex("const n = document.getElementById('mantra-notice'); return n && !n.hidden ? n.querySelector('.mantra-notice-text').textContent : ''")
def toast():
    return ex("const t = document.getElementById('mantra-toast'); return t && !t.hidden ? t.textContent : ''")
def buttons():
    return ex("return [...document.querySelectorAll('#mantra-notice button')].map(b => b.textContent)")
def press(label):
    ex(f"[...document.querySelectorAll('#mantra-notice button')].find(b => b.textContent === {json.dumps(label)}).click()")
def diagnostics(name):
    return aex(f"return await ChromeUtils.importESModule('chrome://sine/content/mantra-broken-{name}/health.sys.mjs').copyReport(window)")

ex(f"window.__clip = {CLIP}")
try:
    # A. Nothing of Mantra can run.
    broken("start", [("palette/palette.sys.mjs", "export ", "export }{ ")])
    text = notice()
    check("A the notice says Mantra couldn't start", text.startswith("Mantra couldn't start, so its keys and commands are off."), text)
    check("A it offers the diagnostics", buttons() == ["Copy diagnostics", "Dismiss"], buttons())
    check("A it is announced to screen readers", ex("return document.getElementById('mantra-notice').getAttribute('role')") == "alert")
    before = ex("return gBrowser.tabs.length")
    ex("gBrowser.addTrustedTab('about:blank')")
    check("A Zen still works", ex("return gBrowser.tabs.length") == before + 1)
    shot("notice-start")
    press("Copy diagnostics"); wait_until("return document.querySelector('#mantra-notice button').textContent !== 'Copy diagnostics'", 5)
    clip = ex(f"return {CLIP}")
    check("F the button copies the diagnostics", clip.startswith("Mantra ") and "can't start: SyntaxError" in clip, clip[:400])
    check("E they name the broken file", "palette.sys.mjs:" in clip, clip)
    check("F the button says it copied", buttons()[0] == "Copied", buttons())
    press("Dismiss")
    check("F Dismiss closes the notice", notice() == "", notice())

    # B to E. Three failures in one window that otherwise works.
    broken("parts", [
        ("window.js", 'part("the jump list", () => {', 'part("the jump list", () => { window.goneInThisZen.start();'),
        ("palette/palette.sys.mjs", "  open(", f"""  open() {{
    throw new Error('no box for https://{SECRET}.invalid/page?q=1 in {mods}/{SECRET} "{SECRET} words"');
  }}
  oldOpen("""),
    ])
    text = notice()
    check("B the notice names the broken part", text.startswith("Part of Mantra didn't start: the jump list. The rest works."), text)
    ex(f"gBrowser.addTrustedTab('data:text/html,<title>{SECRET}</title>x', {{ inBackground: true }})")
    ex("window.__first = gBrowser.selectedTab; mantra.run('tab.next')"); time.sleep(0.4)
    check("B commands still run", ex("return gBrowser.selectedTab !== window.__first"), ex(state))
    act("+" + META, "t", "-" + META); time.sleep(1)
    check("D ⌘T opens Zen's search when the palette can't open", ex("return gURLBar.hasAttribute('zen-newtab')"), ex(state))
    check("D no empty palette is left open", ex("const p = document.getElementById('mantra-pal'); return !p || p.hidden"))
    check("D the notice names both parts", "the jump list, the palette" in notice(), notice())
    act(ESC); time.sleep(0.3)
    ex(f"gBrowser.selectedTab.toggleMuteAudio = () => {{ throw new Error('{SECRET}@example.com broke'); }}; mantra.run('tab.mute')"); time.sleep(0.3)
    check("C a failed command says so", toast().startswith("Couldn't run "), toast())
    report = diagnostics("parts")
    check("E every failure is named", all(w in report for w in ["didn't start: the jump list", "didn't start: the palette", "command failed: tab.mute"]), report)
    check("E no addresses, titles or paths", not any(w in report for w in [SECRET, SECRET.lower(), ".invalid", str(mods), "/Users/", "data:text"]), report)
    check("E versions and counts are there", all(w in report for w in ["Zen ", "Firefox ", "tabs, ", "Changed settings:"]), report)
    print(report.replace("\n", "\n     "))
finally:
    for handle in opened:
        if not handle: continue
        m.cmd("WebDriver:SwitchToWindow", {"handle": handle, "focus": False}); m.cmd("WebDriver:CloseChromeWindow")
    m.cmd("WebDriver:SwitchToWindow", {"handle": home, "focus": True})
    ex("Cc['@mozilla.org/widget/clipboardhelper;1'].getService(Ci.nsIClipboardHelper).copyString(window.__clip ?? '')")
    for folder in copies: shutil.rmtree(folder, ignore_errors=True)

check("The other window's Mantra has no notice", notice() == "", notice())
print(f"{sum(results)}/{len(results)} passed")
