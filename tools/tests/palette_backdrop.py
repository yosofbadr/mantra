import os, sys; sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from harness import *
import time
ex("gBrowser.selectedBrowser.focus()"); time.sleep(0.2); cmdk(); time.sleep(0.3)
ex("""const p = document.querySelector('#zl-pal .zp-back'); const o = {bubbles: true, cancelable: true, view: window, button: 0};
for (const t of ['mousedown', 'mouseup', 'click']) p.dispatchEvent(new MouseEvent(t, o));"""); time.sleep(0.3)
print("backdrop click closed:", ex("return document.getElementById('zl-pal').hidden"), ex("return document.commandDispatcher.focusedElement?.localName"))
