"""A private window leaves nothing behind in Mantra's files.
A: Mantra works there: the palette opens and runs a command.
B: picking a tab, a page or a command isn't counted for the ranking.
C: commands that would save its tabs aren't offered.
D: automatic snapshots skip it, and still save the normal window.
E: the normal window still counts what you pick.
Test profile only, in the background. Opens and closes its own private
window. Keeps the saved data as it was."""
import os, sys, pathlib
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from harness import *

results = []
def check(name, ok, detail=""):
    ok = bool(ok); results.append(ok)
    print(("PASS " if ok else "FAIL ") + name, "" if ok else detail, flush=True)
def aex(js):
    return m.cmd("WebDriver:ExecuteAsyncScript", {"script": "const done = arguments[arguments.length - 1];\n(async () => {" + js + "})().then(done, e => done('ERR ' + e));", "args": []})["value"]
def typ(text):
    act(*text); time.sleep(0.6)

MOD = "chrome://sine/content/mantra/"
STORE = f"ChromeUtils.importESModule('{MOD}store.sys.mjs')"
TIDY = f"ChromeUtils.importESModule('{MOD}tidy.sys.mjs')"
chrome = pathlib.Path(ex("return PathUtils.join(PathUtils.profileDir, 'chrome')"))
def on_disk(word):
    """Mantra's files that contain word, once waiting writes are done."""
    aex(f"await {STORE}.flush()"); time.sleep(2.6)
    return [p.name for p in chrome.glob("mantra*") if p.is_file() and word in p.read_text(errors="replace")]
def pick(text):
    cmdk(); wait_until("const p = document.getElementById('mantra-pal'); return p && !p.hidden", 5)
    typ(text); wait_until("return document.querySelectorAll('#mantra-pal .zp-row').length > 0", 5)
    now = ex(state); act(ENTER); time.sleep(0.8); return [now["sel"], now["rows"]]

home = m.cmd("WebDriver:GetWindowHandle")["value"]
saved = ex(f"return {STORE}.get('snapshots')")
private = None
ex("gBrowser.addTrustedTab('data:text/html,<title>NormHome</title>NormHome', { inBackground: true })"); wait_titles("NormHome")
try:
    known = set(m.cmd("WebDriver:GetWindowHandles"))
    ex("window.__priv = OpenBrowserWindow({ private: true })")
    end = time.time() + 20
    while time.time() < end and not private:
        time.sleep(0.3); private = next(iter(set(m.cmd("WebDriver:GetWindowHandles")) - known), None)
    m.cmd("WebDriver:SwitchToWindow", {"handle": private, "focus": True})
    ready = wait_until("return !!window.mantra && document.readyState === 'complete' && PrivateBrowsingUtils.isWindowPrivate(window)", 20)
    check("A Mantra loads in a private window", ready)
    watch_pages()
    time.sleep(1.5)
    ex("""for (const t of ['PrivAlpha', 'PrivBeta']) gBrowser.addTrustedTab(`data:text/html,<title>${t}</title>${t}`, { inBackground: true })""")
    wait_until("return gBrowser.tabs.filter(t => t.label.startsWith('Priv')).length === 2", 10)
    # While the window starts, Zen can select a tab the test just opened. The
    # palette puts the tab on screen below the web search.
    ex("gBrowser.selectedTab = gBrowser.tabs.find(t => !t.label.startsWith('Priv'))")
    # A new window can open with the address box, where ⌘K shows actions.
    if ex(state)["open"]: act(ESC)
    check("A the palette is closed to begin with", wait_until("return document.getElementById('mantra-pal')?.hidden !== false", 5), ex(state))
    row = pick("PrivAlpha")
    check("A the palette switches to a tab", ex("return gBrowser.selectedTab.label") == "PrivAlpha", [row, ex("return gBrowser.tabs.map(t => t.label)")])
    pick("@PrivBeta")
    pick(">Previous visited tab")
    ex("mantra.run('find.tabs')"); time.sleep(0.8)
    listed = [r["title"] if isinstance(r, dict) else r for r in ex(state)["rows"]]
    check("A the tab list shows its tabs", all(any(t in str(r) for r in listed) for t in ("PrivAlpha", "PrivBeta")), listed)
    for _ in range(3): act(ESC)
    check("B a picked tab isn't written to disk", on_disk("Priv") == [], on_disk("Priv"))

    offered = ex("return mantra.available()")
    check("A other commands work there", "tab.close" in offered and "mantra.settings" in offered, len(offered))
    never = [c for c in offered if c in ("tidy.stashTab", "tidy.stashAll", "session.save", "session.snapshotNow", "harpoon.add", "mark.set", "quickmark.add", "quickmark.addProject")]
    check("C nothing that saves its tabs is offered", never == [], never)

    ex(f"{STORE}.set('snapshots', undefined)")
    # The timer's own step, with the private window in front.
    ran = ex(f"const T = {TIDY}; if (!T.autoSnapshot) return 'no autoSnapshot'; return T.autoSnapshot(5)")
    snaps = ex(f"return JSON.stringify({STORE}.get('snapshots') ?? [])")
    check("D a snapshot has no private tabs", "Priv" not in snaps, snaps[:300])
    check("D it saved the normal window", ran is True and "NormHome" in snaps, [ran, snaps[:300]])
finally:
    if private:
        m.cmd("WebDriver:SwitchToWindow", {"handle": private, "focus": False}); m.cmd("WebDriver:CloseChromeWindow")
    m.cmd("WebDriver:SwitchToWindow", {"handle": home, "focus": True}); time.sleep(0.5)
    ex(f"{STORE}.set('snapshots', {json.dumps(saved)} ?? undefined)")

ex("gBrowser.addTrustedTab('data:text/html,<title>NormGamma</title>NormGamma', { inBackground: true })")
wait_titles("NormGamma"); pick("NormGamma")
check("E a normal window still ranks what you pick", "mantra-usage.json" in on_disk("NormGamma"), on_disk("NormGamma"))
ex("gBrowser.removeTabs(gBrowser.tabs.filter(t => ['NormGamma', 'NormHome'].includes(t.label)))")
print(f"{sum(results)}/{len(results)} passed")
