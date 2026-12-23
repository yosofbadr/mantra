"""Held Space: several chords in one hold, and nothing leaks to the page."""
import os, sys; sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from harness import *
from harness import _aex

CONFIG = "ChromeUtils.importESModule('chrome://sine/content/mantra/config.sys.mjs')"
failed = 0
def check(name, got, want):
    global failed
    failed += got != want
    print(("PASS " if got == want else "FAIL ") + name, "" if got == want else f"got {got!r}, expected {want!r}", flush=True)

saved = _aex(f"try {{ return await IOUtils.readUTF8({CONFIG}.configPath()); }} catch {{ return null; }}")
ex("window.__holdOriginal = gBrowser.selectedTab")
try:
    page_keys_on()
    # The page puts every key it sees in its title.
    ex("""const page = name => 'data:text/html,' + encodeURIComponent('<title>' + name + ':</title><script>addEventListener("keydown", e => document.title += e.key, true)</script>');
      window.__holdTabs = ['HoldA', 'HoldB'].map(name => gBrowser.addTrustedTab(page(name)));""")
    wait_titles("HoldA:", "HoldB:")
    ex("gBrowser.selectedTab = __holdTabs[1]"); time.sleep(0.4)
    ex("gBrowser.selectedTab = __holdTabs[0]; gBrowser.selectedBrowser.focus()"); time.sleep(0.4)
    here = "return __holdTabs.indexOf(gBrowser.selectedTab)"
    seen = [ex(here)]
    act("+ ", 60, "`", 300, release=False); seen.append(ex(here))
    act("`", 300, release=False); seen.append(ex(here))
    act("`", 300, release=False); seen.append(ex(here))
    act("- "); time.sleep(0.4)
    check("Each ` while Space is held goes to the last tab", seen, [0, 1, 0, 1])
    check("Letting go of Space ends the chord", ex("return !!mantra.chordActive"), False)
    check("The pages saw none of those keys", ex("return __holdTabs.map(t => t.label)"), ["HoldA:", "HoldB:"])
    act("q"); wait_until("return __holdTabs[1].label === 'HoldB:q'", 3)
    check("A plain key after that goes to the page", ex("return __holdTabs[1].label"), "HoldB:q")
finally:
    ex("""for (const t of window.__holdTabs || []) if (t.isConnected) gBrowser.removeTab(t, {skipSessionStore: true});
      if (window.__holdOriginal?.isConnected) gBrowser.selectedTab = window.__holdOriginal;
      delete window.__holdTabs; delete window.__holdOriginal;""")
    restore = ("await IOUtils.remove(p, {ignoreAbsent: true});" if saved is None else f"await IOUtils.writeUTF8(p, {json.dumps(saved)});")
    _aex(f"const p = {CONFIG}.configPath(); {restore} await {CONFIG}.loadConfig();")
sys.exit(bool(failed))
