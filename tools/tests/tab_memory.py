"""Tab memory on hover: the tab tooltip gets a line with the tab's memory.
A: hovering a loaded tab shows its title, then "Memory: N MB", close to
   the number the Tasks list has for it. The line fits in the tooltip.
B: an unloaded tab says "Unloaded".
C: over the sound icon the line is hidden (the tooltip says mute there).
D: with the setting off there is no line; back on, it returns.
E: Tasks counts loaded tabs in other workspaces as tabs.
F: with Firefox's tab preview card on, the card has the line instead, it
   follows the mouse to another tab, and the setting hides it.
Test profile only, runs in the background. Tabs are data: pages."""
import os, sys, re
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from harness import *

results = []
def check(name, ok, detail=""):
    ok = bool(ok); results.append(ok)
    print(("PASS " if ok else "FAIL ") + name, "" if ok else detail, flush=True)

CONFIG = "const Config = ChromeUtils.importESModule('chrome://sine/content/mantra/config.sys.mjs');"
TASKS = "const Tasks = ChromeUtils.importESModule('chrome://sine/content/mantra/tasks.sys.mjs');"
PAGE = lambda title: json.dumps(f"data:text/html,<title>{title}</title>{title}")

def hide_tip():
    ex("const t = document.getElementById('tabbrowser-tab-tooltip'); if (t.state !== 'closed') t.hidePopup();"
       "window.synthesizeMouseEvent('mousemove', 2, 2, {}, { toWindow: true });")
    time.sleep(0.4)

# Moves the mouse onto the tab, waits for the tooltip, and reads it.
def hover(var, wait=1.4):
    hide_tip()
    ex(f"""const r = window.{var}.getBoundingClientRect();
for (const dx of [30, 32]) window.synthesizeMouseEvent('mousemove', r.left + dx, r.top + r.height / 2, {{}}, {{ toWindow: true }});""")
    time.sleep(wait)
    wait_until(f"const tip = document.getElementById('tabbrowser-tab-tooltip'); return tip.state === 'open' && tip.label === window.{var}.label", 3)
    return ex("""const tip = document.getElementById('tabbrowser-tab-tooltip'); const line = tip.querySelector('.mantra-tab-memory');
const box = tip.getBoundingClientRect(), lb = line?.getBoundingClientRect();
return { state: tip.state, label: tip.label, mem: line && !line.hidden ? line.textContent : null,
  fits: !!lb && lb.height > 0 && lb.right <= box.right + 1 && lb.bottom <= box.bottom + 1 };""")

def mb(text):
    m_ = re.match(r"Memory: ([\d.]+) (MB|GB)", text or "")
    return m_ and float(m_.group(1)) * (1024 if m_.group(2) == "GB" else 1)

ex("window.__m12Sel = gBrowser.selectedTab")
was_on = ex(CONFIG + "return Config.getConfig().tabMemory")
try:
    ex(f"window.__m12a = gBrowser.addTrustedTab({PAGE('M12 one')}, {{ inBackground: true }});"
       f"window.__m12u = gBrowser.addTrustedTab({PAGE('M12 unloaded')}, {{ inBackground: true }});")
    time.sleep(1.5)
    ex("gBrowser.discardBrowser(window.__m12u)"); time.sleep(0.5)

    v = hover("__m12a")
    check("A tooltip opens on hover", v["state"] == "open", v)
    check("A title stays in the tooltip", v["label"] == "M12 one", v)
    check("A memory line", mb(v["mem"]), v)
    tasks = ex(TASKS + "return Tasks.sample(window).then(d => d.tabs.find(t => t.tab === window.__m12a)?.mem / 1024 / 1024)")
    check("A same number as Tasks", tasks and abs(mb(v["mem"]) - tasks) <= max(3, tasks * 0.15), [v["mem"], tasks])
    check("A line fits in the tooltip", v["fits"], v)

    v = hover("__m12u")
    check("B unloaded tab says so", v["state"] == "open" and v["mem"] == "Unloaded", v)

    # The tab sets this flag on every mouse move, so pin it for the check.
    ex("Object.defineProperty(window.__m12a, '_overAudioButton', { get: () => true, set() {}, configurable: true })")
    v = hover("__m12a")
    ex("delete window.__m12a._overAudioButton")
    check("C no line over the sound icon", v["state"] == "open" and v["label"] != "M12 one" and v["mem"] is None, v)

    ex(CONFIG + "return Config.setConfigValue('tabMemory', false)"); time.sleep(0.3)
    v = hover("__m12a")
    check("D setting off: no line", v["state"] == "open" and v["mem"] is None, v)
    ex(CONFIG + "return Config.setConfigValue('tabMemory', true)"); time.sleep(0.3)
    v = hover("__m12a")
    check("D setting on: line back", mb(v["mem"]), v)

    # F: Firefox's preview card, which replaces the tooltip when it is on.
    ex("window.__m12b = gBrowser.addTrustedTab(%s, { inBackground: true });"
       "Services.prefs.setBoolPref('browser.tabs.hoverPreview.enabled', true)" % PAGE('M12 two'))
    time.sleep(1.5)
    def card(var):
        ex(f"""const r = window.{var}.getBoundingClientRect();
for (const dx of [30, 32]) window.synthesizeMouseEvent('mousemove', r.left + dx, r.top + r.height / 2, {{}}, {{ toWindow: true }});""")
        time.sleep(1.4)
        return ex("""const p = document.getElementById('tab-preview-panel'); const l = p?.querySelector('.mantra-tab-memory');
return { state: p?.state, title: p?.querySelector('.tab-preview-title')?.textContent, mem: l && !l.hidden ? l.textContent : null,
  tip: document.getElementById('tabbrowser-tab-tooltip').state };""")
    hide_tip()
    v = card("__m12a")
    check("F card shows the memory line", v["state"] == "open" and v["title"] == "M12 one" and mb(v["mem"]) and v["tip"] == "closed", v)
    v = card("__m12b")
    check("F line follows the mouse to the next tab", v["state"] == "open" and v["title"] == "M12 two" and mb(v["mem"]), v)
    ex(CONFIG + "return Config.setConfigValue('tabMemory', false)"); time.sleep(0.3)
    ex("document.getElementById('tab-preview-panel').hidePopup()"); hide_tip()
    v = card("__m12a")
    check("F setting off: no line in the card", v["state"] == "open" and v["mem"] is None, v)
    ex(CONFIG + "return Config.setConfigValue('tabMemory', true)")
    ex("document.getElementById('tab-preview-panel').hidePopup(); Services.prefs.clearUserPref('browser.tabs.hoverPreview.enabled')")
    hide_tip()

    # E: move the loaded tab to another workspace; Tasks still lists it.
    hide_tip()
    other = ex("const id = gZenWorkspaces.activeWorkspace; return gZenWorkspaces.getWorkspaces().find(w => w.uuid !== id)?.uuid ?? null")
    if other:
        ex(f"gZenWorkspaces.moveTabsToWorkspace([window.__m12a], {json.dumps(other)})"); time.sleep(0.5)
        found = ex(TASKS + "return Tasks.sample(window).then(d => [d.tabs.some(t => t.tab === window.__m12a), gBrowser.tabs.includes(window.__m12a)])")
        check("E Tasks lists a tab from another workspace", found[0] and not found[1], found)
    else:
        check("E needs a second workspace", False, "only one workspace")
finally:
    ex("document.getElementById('tab-preview-panel')?.hidePopup(); Services.prefs.clearUserPref('browser.tabs.hoverPreview.enabled')")
    hide_tip()
    ex(CONFIG + f"return Config.getConfig().tabMemory === {json.dumps(was_on)} || Config.setConfigValue('tabMemory', {json.dumps(was_on)})")
    ex("""for (const t of [...gZenWorkspaces.allStoredTabs]) if (/<title>M12 /.test(decodeURIComponent(t.linkedBrowser?.currentURI?.spec || '')) || /^M12 /.test(t.label)) gBrowser.removeTab(t, { animate: false });
if (window.__m12Sel?.isConnected) gBrowser.selectedTab = window.__m12Sel;""")
    print(f"{sum(results)}/{len(results)} passed")
