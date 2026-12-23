"""Mantra stays fast with 500 open tabs.
Each step is one key press, timed from the key until the new layout is
ready. It is repeated, and the middle time counts, so one pause on a busy
computer doesn't fail the test. Limits: 200 ms to open something and 50 ms
for a key in an open list. On an idle M-series Mac, opening takes 10 to 70
ms and a key 2 to 20 ms.
Test profile only, runs in the background. The tabs are restored but never
loaded, so nothing uses the network."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from harness import *
from harness import _aex

TABS, OPEN_MS, KEY_MS = 500, 200, 50
CONFIG = "ChromeUtils.importESModule('chrome://sine/content/mantra/config.sys.mjs')"
results = []
def check(name, ok, detail=""):
    ok = bool(ok); results.append(ok)
    print(("PASS " if ok else "FAIL ") + name, "" if ok else detail, flush=True)
def limit(name, times, ms):
    middle = sorted(times)[len(times) // 2]
    check(f"{name}: {middle:.0f} ms (slowest {max(times):.0f}, limit {ms})", middle <= ms, times)

# press() sends a real key to the window and returns how long it took,
# with the layout done.
ex("""window.__speed = {
  tip: Cc['@mozilla.org/text-input-processor;1'].createInstance(Ci.nsITextInputProcessor),
  press(key, code, mods = []) {
    const tip = this.tip; tip.beginInputTransactionForTests(window);
    const held = mods.map(m => new KeyboardEvent('', { key: m }));
    for (const m of held) tip.keydown(m);
    const event = new KeyboardEvent('', { key, code });
    const start = performance.now();
    tip.keydown(event);
    document.documentElement.getBoundingClientRect();
    const time = performance.now() - start;
    tip.keyup(event);
    for (const m of held) tip.keyup(m);
    return time;
  },
  time(run) {
    const start = performance.now();
    run();
    document.documentElement.getBoundingClientRect();
    return performance.now() - start;
  },
}""")
def press(key, code, *mods): return ex(f"return window.__speed.press({json.dumps(key)}, {json.dumps(code)}, {json.dumps(mods)})")
def timed(js): return ex(f"return window.__speed.time(() => {{ {js} }})")
def open_palette():
    """⌘K until the palette is on screen. The key can go through the page first, so this waits."""
    return _aex("""const start = performance.now();
      const isOpen = () => { const p = document.getElementById('mantra-pal'); return !!p && !p.hidden; };
      const opened = new Promise((done, fail) => {
        const seen = new MutationObserver(() => { if (isOpen()) { seen.disconnect(); done(); } });
        seen.observe(document.documentElement, { subtree: true, childList: true, attributeFilter: ['hidden'] });
        setTimeout(() => fail(new Error("the palette didn't open")), 5000);
      });
      window.__speed.press('k', 'KeyK', ['Meta']);
      if (!isOpen()) await opened;
      document.documentElement.getBoundingClientRect();
      return performance.now() - start;""")
def rows(): return ex("return document.querySelectorAll('#mantra-pal .zp-list .zp-row').length")
def close():
    for _ in range(4):
        if ex("const p = document.getElementById('mantra-pal'); return !p || p.hidden"): break
        press("Escape", "Escape")
    time.sleep(0.1)

saved = _aex(f"try {{ return await IOUtils.readUTF8({CONFIG}.configPath()); }} catch {{ return null; }}")
ex("window.__speedSel = gBrowser.selectedTab")
try:
    _aex(f"await {CONFIG}.setConfigValue('newTab', 'mantra')")
    ex("""const words = ['Release notes', 'Pull request', 'Weather', 'Meeting agenda', 'Train times', 'Recipe', 'Invoice', 'Holiday plans', 'Keyboard review', 'Flight search'];
      const { restoreTabs } = ChromeUtils.importESModule('chrome://sine/content/mantra/tidy.sys.mjs');
      window.__speedRestore = window.__speed.time(() => {
        window.__speedTabs = restoreTabs(window, Array.from({ length: %d }, (_, i) => ({ url: `https://site${i %% 60}.example/${i}`, title: `${words[i %% 10]} ${i}` })));
      });
      window.__speedFolders = [];
      for (let i = 0; i < 10; i++) window.__speedFolders.push(gZenFolders.createFolder(window.__speedTabs.slice(i * 10, i * 10 + 10), { label: `Folder ${i}`, renameFolder: false }));""" % TABS)
    time.sleep(1)
    n = ex("return gBrowser.tabs.length"); check(f"{TABS} tabs are open", n > TABS, n)
    check("they have their titles", ex("return window.__speedTabs.every(t => /^[A-Z][a-z]+.* \\d+$/.test(t.label) && t.label !== 'New Tab')"), ex("return window.__speedTabs[0].label"))
    limit(f"restoring {TABS} saved tabs", [ex("return window.__speedRestore")], 3000)

    times = []
    for _ in range(7): times.append(open_palette()); time.sleep(0.05); close()
    limit("⌘K opens", times, OPEN_MS)

    press("k", "KeyK", "Meta"); time.sleep(0.3)
    typed = {}
    for _ in range(5):
        for i, c in enumerate("release"):
            typed.setdefault(i, []).append(press(c, "Key" + c.upper()))
        time.sleep(0.2)
        ex("const i = document.querySelector('#mantra-pal .zp-input'); i.select()"); press("Backspace", "Backspace"); time.sleep(0.05)
    limit("typing the first letter", typed[0], KEY_MS)
    limit("typing the second letter", typed[1], KEY_MS)
    limit("typing more letters", sum((typed[i] for i in range(2, 7)), []), KEY_MS)
    close()

    times = []
    for _ in range(5): times.append(timed("mantra.run('find.tabs')")); time.sleep(0.1); found = rows(); close()
    check("the tab list has every tab", found >= TABS, found)
    limit("the tab list opens", times, OPEN_MS)
    ex("mantra.run('find.tabs')"); time.sleep(0.3)
    limit("moving in the tab list", [press("ArrowDown", "ArrowDown") for _ in range(15)], KEY_MS)
    limit("filtering the tab list", [press(c, "Key" + c.upper()) for c in "invoice"], KEY_MS)
    close()

    times = []
    for _ in range(5):
        press("t", "KeyT", "Meta"); time.sleep(0.15); times.append(press("ArrowDown", "ArrowDown")); time.sleep(0.1); found = rows(); close()
    check("⌘T ↓ lists every tab outside folders", found >= TABS - 100, found)
    limit("⌘T ↓ shows the workspace", times, OPEN_MS)

    times = []
    for _ in range(5): times.append(timed("mantra.run('sidebar.browse')")); time.sleep(0.1); press("Escape", "Escape"); time.sleep(0.1)
    limit("browse mode starts", times, OPEN_MS)
    ex("mantra.run('sidebar.browse')"); time.sleep(0.5)
    limit("moving in browse mode", [press("k", "KeyK") for _ in range(15)], KEY_MS)
    press("Escape", "Escape")

finally:
    ex("""gBrowser.selectedTab = window.__speedSel?.isConnected ? window.__speedSel : gBrowser.tabs[0];
      for (const f of window.__speedFolders ?? []) f.delete?.();
      gBrowser.removeTabs((window.__speedTabs ?? []).filter(t => t.isConnected), { animate: false });
      delete window.__speed;""")
    if saved is None: _aex(f"await IOUtils.remove({CONFIG}.configPath(), {{ignoreAbsent: true}}); await {CONFIG}.loadConfig()")
    else: _aex(f"await IOUtils.writeUTF8({CONFIG}.configPath(), {json.dumps(saved)}); await {CONFIG}.loadConfig()")
print(f"{sum(results)}/{len(results)} passed")
sys.exit(0 if all(results) else 1)
