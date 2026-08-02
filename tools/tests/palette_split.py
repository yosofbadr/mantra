import os, sys; sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from harness import *
import time
ex("gBrowser.selectedTab = window.__p1 || gBrowser.selectedTab; gBrowser.selectedBrowser.focus()"); time.sleep(0.3)
# a loaded second page to thumbnail and split with
ex("""window.__q = gBrowser.addTrustedTab('data:text/html,<title>Quokka split page</title><body style=background:%2339c><h1 style=font-size:90px;color:white>QUOKKA</h1>', {inBackground: true});""")
time.sleep(1.5)
ex("gBrowser.selectedBrowser.focus()"); time.sleep(0.2)
cmdk(); time.sleep(0.3); act(*"quokka"); time.sleep(1.0)
print("thumb:", ex("const c = document.querySelector('#zl-pal .zp-prevbox canvas'); return c ? [c.width, c.height] : null"))
shot("p-clean-thumb")
act("+"+META, ENTER, "-"+META); time.sleep(1.2)
print("split:", ex("return [gBrowser.selectedTab.label, !!gBrowser.selectedTab.splitView || gBrowser.selectedTab.hasAttribute('split-view'), window.__q.hasAttribute('split-view'), gZenViewSplitter?.splitViewActive]"))
shot("p-split")
# ⌘K with focus in the browser UI (URL bar)
ex("gURLBar.focus()"); time.sleep(0.3)
cmdk(); time.sleep(0.4); show("cmdK from urlbar:"); act(ESC); time.sleep(0.3)
print("after esc focus:", ex("return document.commandDispatcher.focusedElement?.localName"), ex("return document.getElementById('zl-pal').hidden"))
ex("gBrowser.selectedBrowser.focus()"); time.sleep(0.3)
# leader then space -> tab scope
act("+"+META, ".", "-"+META); time.sleep(0.15); act(" "); time.sleep(0.5); show("leader space:"); act(ESC); act(ESC); time.sleep(0.3)
ex("gBrowser.selectedBrowser.focus()"); time.sleep(0.3)
# ":" from a page with vim on -> commands scope
act("+", ":", "-"); time.sleep(0.5); show("colon:"); act(ESC); act(ESC); time.sleep(0.3)
# terminal theme
ex("""const C = ChromeUtils.importESModule('chrome://sine/content/mantra/config.sys.mjs'); return C.setConfigValue('theme', 'terminal')"""); time.sleep(0.5)
ex("gBrowser.selectedBrowser.focus()"); time.sleep(0.3)
cmdk(); time.sleep(0.3); act(*"youtube"); time.sleep(0.8); show("terminal:"); shot("p-terminal-mixed"); act(ESC); act(ESC)
ex("""const C = ChromeUtils.importESModule('chrome://sine/content/mantra/config.sys.mjs'); return C.setConfigValue('theme', 'clean')"""); time.sleep(0.3)
