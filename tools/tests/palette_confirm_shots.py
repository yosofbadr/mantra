"""Screenshots of a confirm step (close tabs below) in both themes.
Test profile only. Never brings the window to the front."""
import os, sys; sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from harness import *

ex("""window.__a = gBrowser.addTrustedTab('data:text/html,<title>Anchor</title>x');
window.__z = ['Zz1','Zz2','Zz3'].map(n => gBrowser.addTrustedTab('data:text/html,<title>' + n + '</title>' + n, {inBackground: true}));
gBrowser.moveTabsAfter(window.__z, gBrowser.tabs[gBrowser.tabs.length - 1]);
gBrowser.moveTabBefore(window.__a, window.__z[0]); gBrowser.selectedTab = window.__a;""")
time.sleep(1)
start = ex("return mantra && Services.prefs && 0") or None
try:
    for _ in range(2):
        theme = ex("return document.getElementById('zl-pal')?.className || 'unknown'")
        ex("mantra.run('tab.closeRight')"); time.sleep(0.5)
        act(DOWN); act(DOWN); time.sleep(0.4)
        theme = ex("return document.getElementById('zl-pal').className")
        show(f"confirm {theme}:"); shot(f"b2-confirm-{theme}")
        act(ESC); act(ESC); time.sleep(0.3)
        ex("mantra.run('mantra.theme')"); time.sleep(0.6)
finally:
    act(ESC); act(ESC)
    ex("gBrowser.removeTabs([window.__a, ...window.__z].filter(t => t.isConnected))")
