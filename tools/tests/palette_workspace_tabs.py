import os, sys; sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from harness import *
ex("""const C = ChromeUtils.importESModule('chrome://sine/content/mantra/config.sys.mjs'); return C.setConfigValue('theme', 'clean')"""); time.sleep(0.3)
# a tab in workspace Test
ex("""const ws = gZenWorkspaces.getWorkspaces().find(w => w.name == 'Test');
window.__t = gBrowser.addTrustedTab('data:text/html,<title>Zebra workspace tab</title><h1 style=font-size:80px>ZEBRA</h1>');
gZenWorkspaces.moveTabToWorkspace(window.__t, ws.uuid); window.__wsTest = ws.uuid;""")
time.sleep(1)
ex("gBrowser.selectedTab = window.__p1; gBrowser.selectedBrowser.focus()"); time.sleep(0.4)
print("active ws before", ex("return gZenWorkspaces.getWorkspaces().find(w => w.uuid == gZenWorkspaces.activeWorkspace).name"))
cmdk(); time.sleep(0.3); act(*"zebra"); time.sleep(0.5); show("typed zebra:"); shot("p-clean-zebra")
act(ENTER); time.sleep(1.2)
print("after enter: sel", ex("return gBrowser.selectedTab.label"), "| ws", ex("return gZenWorkspaces.getWorkspaces().find(w => w.uuid == gZenWorkspaces.activeWorkspace).name"), "| focus", ex("return document.commandDispatcher.focusedElement?.localName"))
# back to space ws, then actions on the zebra tab -> move to workspace Space
ex("gZenWorkspaces.changeWorkspaceWithID(gZenWorkspaces.getWorkspaces().find(w => w.name == 'Space').uuid)"); time.sleep(1)
ex("gBrowser.selectedTab = window.__p1; gBrowser.selectedBrowser.focus()"); time.sleep(0.4)
cmdk(); time.sleep(0.3); act(*"zebra"); time.sleep(0.4); cmdk(); time.sleep(0.3); show("actions on zebra:"); shot("p-clean-actions")
act(*"move"); time.sleep(0.2); show("filtered 'move':"); act(ENTER); time.sleep(0.3); show("move flow:")
act(ENTER); time.sleep(0.6)
print("zebra ws now", ex("return gZenWorkspaces.getWorkspaces().find(w => w.uuid == window.__t.getAttribute('zen-workspace-id')).name"), "| open", ex("return !document.getElementById('zl-pal').hidden"))
# URL fallback
cmdk(); time.sleep(0.3); act(*"example.com/x"); time.sleep(0.4); show("typed url:"); act(ESC); act(ESC); time.sleep(0.2)
# scopes
cmdk(); time.sleep(0.3); act(">"); time.sleep(0.3); show("scope >:"); act(*"split"); time.sleep(0.3); show("> split:")
act(""); act(""); act(""); act(""); act(""); act(""); time.sleep(0.2); show("backspaces:"); act(ESC); time.sleep(0.2)
cmdk(); time.sleep(0.3); act("#"); time.sleep(0.6); show("scope #:"); act(ESC); act(ESC); time.sleep(0.2)
print("closed:", ex("return document.getElementById('zl-pal').hidden"))
