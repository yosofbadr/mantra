import os, sys; sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from harness import *
import time
ex("""const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
AddonManager.getAddonByID("key-extension@example.invalid").then(a => a && a.disable());""")
ex("""window.__p = gBrowser.addTrustedTab('data:text/html,<title>Front page</title><p>front'); gBrowser.selectedTab = window.__p;
window.__q = gBrowser.addTrustedTab('data:text/html,<title>Quokka background page</title><body style=background:%2339c><h1 style=font-size:90px;color:white>QUOKKA</h1>', {inBackground: true});""")
time.sleep(1.5); ex("gBrowser.selectedBrowser.focus()"); time.sleep(0.3)
cmdk(); time.sleep(0.3); act(*"quokka"); time.sleep(1.0)
print("thumb:", ex("const c = document.querySelector('#zl-pal .zp-prevbox canvas'); return c ? [c.width, c.height] : null"))
shot("p-clean-thumb"); act(ESC); act(ESC); time.sleep(0.3)
ex("gBrowser.selectedBrowser.focus()"); time.sleep(0.3)
def leader(*keys):
    act("+"+META, ".", "-"+META); time.sleep(0.15)
    for k in keys:
        if k == ":": act("+", ":", "-")
        else: act(k)
        time.sleep(0.1)
    time.sleep(0.4)
leader(":"); show("leader colon:"); act(ESC); act(ESC); time.sleep(0.3); ex("gBrowser.selectedBrowser.focus()"); time.sleep(0.2)
leader("f", "f"); show("leader f f:"); act(ESC); act(ESC); time.sleep(0.3); ex("gBrowser.selectedBrowser.focus()"); time.sleep(0.2)
leader("f", "b"); show("leader f b:"); act(ESC); act(ESC); time.sleep(0.3)
