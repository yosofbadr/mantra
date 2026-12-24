"""Browse mode folders: highlight and delete.
A: a highlighted folder is outlined and tinted as a whole.
B: x on a folder opens a card beside it with three choices; the preview
   card hides and browse mode stays on.
C: Esc closes the card and keeps the folder. j and k move the picked
   choice, wrapping; Enter on Cancel keeps the folder.
D: 2 deletes the folder and keeps its tabs. u puts the folder back.
E: 1 deletes the folder and closes its tabs. u reopens them in a Zen
   folder with the same name, with no plain tab group left over.
F: a click on a choice works too.
G: u right after 1, on a folder with a subfolder, loses no tab.
Test profile only, runs in the background. Tabs are data: pages."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from harness import *

results = []
def check(name, ok, detail=""):
    ok = bool(ok); results.append(ok)
    print(("PASS " if ok else "FAIL ") + name, "" if ok else detail, flush=True)
def keys(*k, wait=0.4):
    act(*k); time.sleep(wait)
def browsing(): return ex("return document.documentElement.hasAttribute('mantra-browse')")
def hl(): return ex("const e = document.querySelector('tab[mantra-hl], zen-folder[mantra-hl]'); return e ? e.label : null")
def folder(): return ex("""const f = [...document.querySelectorAll('zen-folder, tab-group')].find(g => g.label === 'M8 Folder');
return f ? { zen: !!f.isZenFolder, tag: f.localName, tabs: f.tabs.filter(t => !t.hasAttribute('zen-empty-tab')).map(t => t.label).sort() } : null""")
def plain_groups(): return ex("return [...document.querySelectorAll('tab-group')].filter(g => g.label === 'M8 Folder' && !g.isZenFolder).length")
def open_tabs(): return ex("return [...gBrowser.tabs].map(t => t.label).filter(l => l.startsWith('M8 ')).sort()")
def card(): return ex("""const c = document.getElementById('mantra-browse-confirm');
if (!c || c.hidden) return null;
const r = c.getBoundingClientRect(), side = document.getElementById('tabbrowser-tabs').getBoundingClientRect();
return { title: c.querySelector('.mantra-bp-title')?.textContent, opts: [...c.querySelectorAll('.mantra-bc-opt')].map(o => o.textContent),
  count: c.querySelector('.mantra-bp-site')?.textContent,
  cur: [...c.querySelectorAll('.mantra-bc-opt')].findIndex(o => o.classList.contains('cur')),
  beside: r.left >= side.right || r.right <= side.left,
  preview: !!document.getElementById('mantra-browse-preview') && !document.getElementById('mantra-browse-preview').hidden };""")
def toast(): return ex("return document.getElementById('mantra-toast')?.textContent ?? ''")
def page(title): return "data:text/html," + f"<title>{title}</title><h1>{title}</h1>"
def close_all():
    for _ in range(4):
        if not browsing(): return
        keys(ESC, wait=0.25)
def go(label):
    for step in ("k", "j"):
        for _ in range(60):
            if hl() == label: return True
            keys(step, wait=0.1)
    return hl() == label
def make_folder():
    ex(f"window.__m8a = gBrowser.addTrustedTab({json.dumps(page('M8 a'))}); window.__m8b = gBrowser.addTrustedTab({json.dumps(page('M8 b'))})")
    time.sleep(0.8)
    ex("gZenFolders.createFolder([window.__m8a, window.__m8b], { label: 'M8 Folder', renameFolder: false })"); time.sleep(1.0)
def browse_to_folder():
    close_all()
    ex("gBrowser.selectedBrowser.focus()"); time.sleep(0.2)
    ex("mantra.run('sidebar.browse')"); time.sleep(0.8)
    return go("M8 Folder")

ex("window.__m8Sel = gBrowser.selectedTab")
try:
    ex(f"window.__m8o = gBrowser.addTrustedTab({json.dumps(page('M8 outside'))})"); time.sleep(0.6)
    ex("gBrowser.selectedTab = window.__m8o"); time.sleep(0.6)
    make_folder()
    check("setup folder", folder() and folder()["tabs"] == ["M8 a", "M8 b"], folder())

    check("A highlight reaches the folder", browse_to_folder())
    time.sleep(0.4)
    st = ex("""const f = document.querySelector('zen-folder[mantra-hl]'); const cs = getComputedStyle(f);
return { outline: cs.outlineStyle, width: cs.outlineWidth, bg: cs.backgroundColor }""")
    check("A folder outlined and tinted", st["outline"] == "solid" and st["width"] == "2px" and st["bg"] not in ("rgba(0, 0, 0, 0)", "transparent"), st)
    shot("folder-highlight")

    keys("x", wait=0.5)
    c = card()
    check("B card opens beside the folder", c and "M8 Folder" in c["title"] and len(c["opts"]) == 3 and c["beside"], c)
    check("B header shows the tab count, close is picked", c and c["count"] == "2 tabs" and "close tabs" in c["opts"][0] and c["cur"] == 0, c)
    check("B preview hidden, still browsing", c and not c["preview"] and browsing(), c)
    shot("folder-delete")

    keys(ESC, wait=0.4)
    check("C Esc closes the card", card() is None and browsing() and folder() is not None, (card(), browsing()))
    keys("x", wait=0.4); keys("j", wait=0.3)
    check("C j moves the pick down", (card() or {}).get("cur") == 1, card())
    keys("k", wait=0.3); keys("k", wait=0.3)
    check("C k wraps to Cancel", (card() or {}).get("cur") == 2, card())
    keys(ENTER, wait=0.5)
    check("C Enter on Cancel keeps the folder", card() is None and browsing() and folder() is not None, (card(), folder()))

    keys("x", wait=0.4); keys("2", wait=1.0)
    check("D 2 deletes the folder", folder() is None, folder())
    check("D its tabs stay open", open_tabs() == ["M8 a", "M8 b", "M8 outside"], open_tabs())
    check("D toast", "u undoes it" in toast(), toast())
    keys("u", wait=1.5)
    f = folder()
    check("D u puts the folder back", f and f["zen"] and f["tabs"] == ["M8 a", "M8 b"], f)

    check("E browse to folder", browse_to_folder())
    keys("x", wait=0.4); keys("1", wait=1.2)
    check("E 1 deletes the folder and its tabs", folder() is None and open_tabs() == ["M8 outside"], (folder(), open_tabs()))
    keys("u", wait=2.0)
    f = folder()
    check("E u reopens them in a Zen folder", f and f["zen"] and f["tabs"] == ["M8 a", "M8 b"], f)
    check("E no plain tab group left over", plain_groups() == 0, plain_groups())

    check("F browse to folder", browse_to_folder())
    keys("x", wait=0.4)
    ex("[...document.querySelectorAll('#mantra-browse-confirm .mantra-bc-opt')].find(o => o.textContent.includes('keep')).click()"); time.sleep(1.0)
    check("F click keeps the tabs", folder() is None and open_tabs() == ["M8 a", "M8 b", "M8 outside"] and card() is None, (folder(), open_tabs()))

    # G. Delete a folder with a subfolder, and undo before Firefox has saved
    # the closed tabs.
    close_all()
    ex("""for (const x of [...document.querySelectorAll('zen-folder')]) if (x.label === 'M8 Folder') x.unpackTabs();
for (const t of [...gBrowser.tabs]) if (['M8 a', 'M8 b'].includes(t.label)) gBrowser.removeTab(t)"""); time.sleep(0.8)
    make_folder()
    ex(f"window.__m8c = gBrowser.addTrustedTab({json.dumps(page('M8 c'))})"); wait_titles("M8 c")
    ex("""const f = [...document.querySelectorAll('zen-folder')].find(x => x.label === 'M8 Folder');
gBrowser.pinTab(window.__m8c);
gZenFolders.createFolder([window.__m8c], { label: 'M8 Sub', renameFolder: false, insertAfter: f.groupContainer.lastElementChild })"""); time.sleep(0.8)
    nested = ex("return [...document.querySelectorAll('zen-folder zen-folder')].map(x => x.label)")
    check("G setup subfolder", nested == ["M8 Sub"], nested)
    check("G browse to folder", browse_to_folder())
    keys("x", wait=0.4)
    t0 = time.time(); keys("1", "u", wait=0)
    wait_until("return document.getElementById('mantra-toast')?.textContent.startsWith('Undone')", 10); took = time.time() - t0; time.sleep(0.8)
    check("G undo right after deleting reopens every tab", open_tabs() == ["M8 a", "M8 b", "M8 c", "M8 outside"], open_tabs())
    check("G undo doesn't wait for nothing", took < 4, round(took, 1))
finally:
    close_all()
    ex("for (const f of [...document.querySelectorAll('zen-folder, tab-group')]) if (f.label === 'M8 Folder') f.isZenFolder ? f.delete() : gBrowser.removeTabGroup(f)")
    time.sleep(0.8)
    ex("for (const t of [...gBrowser.tabs]) if (t.label.startsWith('M8 ')) gBrowser.removeTab(t)")
    ex("if (window.__m8Sel?.isConnected) gBrowser.selectedTab = window.__m8Sel")
    print(f"{sum(results)}/{len(results)} passed")
