import os, sys; sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from harness import *
import time
Q = "const b = document.querySelector('#zl-pal .zp-thumb'); return b && [document.querySelector('#zl-pal .zp-row.cur .zp-title').textContent, b.className, [...b.children].map(c => c.localName + (c.width ? c.width + 'x' + c.height : ''))]"
ex("gBrowser.selectedBrowser.focus()"); time.sleep(0.2); cmdk(); time.sleep(0.6); print("empty:", ex(Q))
act(*"quokka")
for i in range(4): time.sleep(0.4); print(i, ex(Q))
act(DOWN)
for i in range(5): time.sleep(0.4); print("down", i, ex(Q))
act(ESC); act(ESC)
