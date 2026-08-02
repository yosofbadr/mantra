import os, sys; sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from harness import *
import time
ex("gBrowser.selectedTab = gBrowser.tabs[0]; gBrowser.selectedBrowser.focus()"); time.sleep(0.3)
cmdk(); time.sleep(0.3); act(*"quokka back"); time.sleep(0.6)
print("rows:", ex("return [...document.querySelectorAll('#zl-pal .zp-row')].map(r => r.querySelector('.zp-title').textContent)"))
print(ex("""const r = document.querySelector('#zl-pal .zp-row'); const o = {bubbles: true, cancelable: true, view: window, button: 2};
r.dispatchEvent(new MouseEvent('mousemove', o)); r.dispatchEvent(new MouseEvent('contextmenu', o));
return !document.querySelector('#zl-pal .zp-acts').hidden"""), "<- right-click opened actions"); time.sleep(0.2)
act(ESC); time.sleep(0.2)
ex("""const r = document.querySelector('#zl-pal .zp-row'); const o = {bubbles: true, cancelable: true, view: window, button: 0};
for (const t of ['mousedown', 'mouseup', 'click']) r.dispatchEvent(new MouseEvent(t, o));"""); time.sleep(0.8)
print("click row -> sel:", ex("return gBrowser.selectedTab.label"), "| closed", ex("return document.getElementById('zl-pal').hidden"))
ex("gBrowser.selectedBrowser.focus()"); time.sleep(0.2); cmdk(); time.sleep(0.3)
ex("""const p = document.getElementById('zl-pal'); const o = {bubbles: true, cancelable: true, view: window, button: 0};
for (const t of ['mousedown', 'mouseup', 'click']) p.dispatchEvent(new MouseEvent(t, o));"""); time.sleep(0.3)
print("backdrop click closed:", ex("return document.getElementById('zl-pal').hidden"))
ex("""const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
AddonManager.getAddonByID("key-extension@example.invalid").then(a => a && a.enable());"""); time.sleep(1)
print("key extension:", ex("""return (async () => { const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs"); const a = await AddonManager.getAddonByID("key-extension@example.invalid"); return a && a.isActive })()"""))
