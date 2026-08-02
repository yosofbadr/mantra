import os, sys; sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from harness import *
ex("""const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
AddonManager.getAddonByID("key-extension@example.invalid").then(a => a && a.disable());""")
print("workspaces", ex("return gZenWorkspaces.getWorkspaces().map(w => w.name)"))
ex("window.__p1 = gBrowser.addTrustedTab('data:text/html,<title>Palette test page</title><p>hello'); gBrowser.selectedTab = window.__p1"); time.sleep(1)
ex("gBrowser.selectedBrowser.focus()"); time.sleep(0.3)
cmdk(); time.sleep(0.4); show("after cmd-k from page:"); shot("p-clean-empty")
act(*"palette"); time.sleep(0.5); show("typed 'palette':")
act(ESC); time.sleep(0.2); show("esc once (clears):")
act(ESC); time.sleep(0.2); show("esc twice (closes):")
print("focus after close", ex("return document.commandDispatcher.focusedElement?.localName"))
