import os, sys; sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from harness import *
ex("""const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
AddonManager.getAddonByID("key-extension@example.invalid").then(a => a && a.disable());""")
wsname = "return gZenWorkspaces.getWorkspaces().find(w => w.uuid == gZenWorkspaces.activeWorkspace).name"
ex("""const ws = gZenWorkspaces.getWorkspaces().find(w => w.name == 'Test');
window.__t = gBrowser.addTrustedTab('data:text/html,<title>Zebra workspace tab</title><body style=background:%23fd0><h1 style=font-size:80px>ZEBRA</h1>');
gZenWorkspaces.moveTabToWorkspace(window.__t, ws.uuid);
window.__p1 = gBrowser.addTrustedTab('data:text/html,<title>Palette test page</title><p>hello'); gBrowser.selectedTab = window.__p1""")
time.sleep(1.2); ex("gBrowser.selectedBrowser.focus()"); time.sleep(0.3)
print("ws before", ex(wsname))
cmdk(); time.sleep(0.3); act(*"zebra"); time.sleep(0.8); show("typed zebra:"); shot("p-clean-zebra")
act(ENTER); time.sleep(1.5)
print("after enter: sel", ex("return gBrowser.selectedTab.label"), "| ws", ex(wsname), "| focus", ex("return document.commandDispatcher.focusedElement?.localName"))
ex("gZenWorkspaces.changeWorkspaceWithID(gZenWorkspaces.getWorkspaces().find(w => w.name == 'Space').uuid)"); time.sleep(1)
ex("gBrowser.selectedTab = window.__p1; gBrowser.selectedBrowser.focus()"); time.sleep(0.4)
cmdk(); time.sleep(0.3); act(*"zebra"); time.sleep(0.4); act(""); time.sleep(0.3); show("→ actions:")
act(*"move"); time.sleep(0.2); act(ENTER); time.sleep(0.3); show("move flow:"); act(ENTER); time.sleep(0.6)
print("zebra ws now", ex("return gZenWorkspaces.getWorkspaces().find(w => w.uuid == window.__t.getAttribute('zen-workspace-id')).name"))
cmdk(); time.sleep(0.3); act("#"); time.sleep(0.6); show("scope #:"); act(*"you"); time.sleep(0.6); show("# you:"); act(ESC); act(ESC); act(ESC); time.sleep(0.2)
cmdk(); time.sleep(0.3); act(*"youtube"); time.sleep(0.8); show("youtube (mixed):"); shot("p-clean-mixed"); act(ESC); act(ESC); time.sleep(0.2)
cmdk(); time.sleep(0.3); act("@"); time.sleep(0.3); show("scope @:"); act(ESC); act(ESC); time.sleep(0.2)
print("closed:", ex("return document.getElementById('zl-pal').hidden"), "focus", ex("return document.commandDispatcher.focusedElement?.localName"))
