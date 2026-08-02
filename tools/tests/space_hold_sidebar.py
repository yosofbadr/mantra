import os, sys; sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from harness import *
# open a page tab with a key logger, focus its content
ex("const t = gBrowser.addTrustedTab('data:text/html,<title>hold</title><p>x</p><script>window.k=[];addEventListener(\"keydown\",e=>k.push(e.key),true)</script>'); gBrowser.selectedTab = t;")
time.sleep(1); ex("gBrowser.selectedBrowser.focus()"); time.sleep(0.3)
print("start", ex(st), "compact", ex(compact))
act("+ ", 60, "e", 150, release=False); print("after ␣+e", ex(compact), ex(st))
act("e", 150, release=False); print("after e", ex(compact), ex(st))
act("e", 150, release=False); print("after e", ex(compact), ex(st))
act("- "); time.sleep(0.3); print("released", ex(compact), ex(st))
act("e"); time.sleep(0.2); print("plain e after release (page should get it)", ex(compact), ex(st))
# tab switching while held: b n twice
i0 = ex("return gBrowser.tabs.indexOf(gBrowser.selectedTab)")
act("+ ", 60, "b", 40, "n", 300, release=False); print("after ␣+b n", ex(st))
act("b", 40, "n", 300, release=False); print("after b n", ex(st))
act("- "); time.sleep(0.3); print("released", ex(st))
