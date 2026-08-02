import os, sys; sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from harness import *
lab = "return gBrowser.selectedTab.label"
ex("""const mk = n => gBrowser.addTrustedTab('data:text/html,<title>' + n + ':</title><script>for (const t of ["keydown","keyup"]) addEventListener(t, e => document.title += (t == "keydown" ? "v" : "^") + (e.key == " " ? "SP" : e.key) + " ", true)</script>');
window.__a = mk('A'); window.__b = mk('B'); gBrowser.selectedTab = window.__b;"""); time.sleep(0.8)
ex("gBrowser.selectedTab = window.__a"); time.sleep(0.8); ex("gBrowser.selectedBrowser.focus()"); time.sleep(0.3)
comp = "return document.documentElement.getAttribute('zen-compact-mode')"
c = [ex(comp)]
act("+ ", 60, "e", 150, release=False); c.append(ex(comp)); act("e", 150, release=False); c.append(ex(comp)); act("- "); time.sleep(0.4)
print("␣ held + e e: sidebar states", c, "page saw", repr(ex(lab)), "chord", ex("return mantra.chordActive"))
for trial in range(3):
    act("+ ", 60, "`", 300, "`", 300, "`", 300, release=False); act("- "); time.sleep(0.4)
    print(f"trial {trial} ␣ held + ` ` `: now", ex(lab), "| A", ex("return window.__a.label"), "| B", ex("return window.__b.label"), "| chord", ex("return mantra.chordActive"))
act("q"); time.sleep(0.3); print("plain q after release:", repr(ex(lab)))
act(" "); time.sleep(0.3); print("Space tap after:", repr(ex(lab)))
