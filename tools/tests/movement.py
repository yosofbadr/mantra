"""Movement: Harpoon, marks, the jump list, opener relations, close
then go to the last used or parent tab, and normal-mode keys of the vim
layer in pages and in the browser UI. Test profile only, runs in the
background, no network (probe tabs are data: pages). Keeps mantra.json and
the saved Harpoon and marks as they were, turns other key extensions off while it runs
and closes only the tabs it opened."""
import os, sys; sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from harness import *

SK = "key-extension@example.invalid"
def aex(js):
    return m.cmd("WebDriver:ExecuteAsyncScript", {"script": "const done = arguments[arguments.length - 1];\n(async () => {" + js + "})().then(done, e => done('ERR ' + e));", "args": []})["value"]
def key_extension(on):
    aex(f"""const {{ AddonManager }} = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
    const a = await AddonManager.getAddonByID("{SK}"); if (a) await a.{'enable' if on else 'disable'}();""")

results = []
def check(name, ok, detail=""):
    results.append(ok)
    print(("PASS " if ok else "FAIL ") + name, "" if ok else detail)
def typ(text):
    a = []
    for ch in text: a += [{"type": "keyDown", "value": ch}, {"type": "keyUp", "value": ch}]
    m.cmd("WebDriver:PerformActions", {"actions": [{"type": "key", "id": "kb", "actions": a}]})
    m.cmd("WebDriver:ReleaseActions", {}); time.sleep(0.6)
CTRL = ""; SHIFT = ""
def close_palette():
    for _ in range(4): act(ESC)
    time.sleep(0.3)
def toast():
    return ex("const t = document.getElementById('zl-toast'); return t && !t.hidden ? t.textContent : ''")
def run(cid, wait=0.6):
    ex(f"mantra.run('{cid}')"); time.sleep(wait)
def sel(): return ex("return gBrowser.selectedTab.label")
def select(label, wait=0.5):
    ex(f"gBrowser.selectedTab = gBrowser.tabs.find(t => t.label.startsWith('{label}'))"); time.sleep(wait)
def page_keys(*keys, wait=0.6):
    # Keys go to the page, as if you clicked into it first.
    ex("gBrowser.selectedBrowser.focus()"); time.sleep(0.3)
    act(*keys); time.sleep(wait)

CONFIG = "ChromeUtils.importESModule('chrome://sine/content/mantra/config.sys.mjs')"
STORE = "ChromeUtils.importESModule('chrome://sine/content/mantra/store.sys.mjs')"
MOVE = "ChromeUtils.importESModule('chrome://sine/content/mantra/movement.sys.mjs')"
def set_config(name, value):
    aex(f"await {CONFIG}.setConfigValue('{name}', {json.dumps(value)})"); time.sleep(0.4)
def harpoon_titles(): return ex(f"return {MOVE}.harpoon(window).map(s => s.title)")
def marks(): return ex(f"return Object.fromEntries(Object.entries({MOVE}.marks()).map(([k, s]) => [k, s.title]))")

def page(title, body=""):
    return "data:text/html," + f"<title>{title}</title>{body}{title}".replace("#", "%23")
KEYLOG = "<script>addEventListener('keydown', e => { document.title = document.title.split(' ')[0] + ' ' + e.key })</script>"
FIELD = "<input id=i autofocus><script>i.addEventListener('blur', () => document.title = 'C1F blurred')</script>"

def add(title, body="", opener=None):
    o = f", openerBrowser: gBrowser.tabs.find(t => t.label === '{opener}').linkedBrowser" if opener else ""
    ex(f"window.__c1tabs.push(gBrowser.addTrustedTab({json.dumps(page(title, body))}, {{inBackground: true{o}}}))")

def cleanup():
    ex("gBrowser.removeTabs((window.__c1tabs || []).filter(t => t.isConnected)); gBrowser.removeTabs(gBrowser.tabs.filter(t => /^C1/.test(t.label)))")
    time.sleep(0.5)

saved_config = aex(f"try {{ return await IOUtils.readUTF8({CONFIG}.configPath()); }} catch {{ return null; }}")
saved_state = ex(f"const S = {STORE}; return {{harpoon: S.get('harpoon'), marks: S.get('marks')}}")
ex("window.__c1sel = gBrowser.selectedTab; window.__c1tabs = []")
key_extension(False); time.sleep(1)
try:
    ex(f"const S = {STORE}; S.set('harpoon', undefined); S.set('marks', undefined)")
    set_config("vim", True)
    set_config("afterClose", "zen")
    for t in ["C1A", "C1B", "C1C", "C1D", "C1E"]: add(t)
    add("C1K", KEYLOG)
    time.sleep(1.5)

    # A. Harpoon
    select("C1A"); run("harpoon.add")
    check("A add says slot 1", toast().startswith("Harpoon 1"), toast())
    select("C1B"); run("harpoon.add")
    check("A two slots", harpoon_titles() == ["C1A", "C1B"], harpoon_titles())
    select("C1A"); run("harpoon.add")
    check("A adding again says where it is", toast() == "Already in Harpoon as 1", toast())
    select("C1E"); run("harpoon.2")
    check("A harpoon.2 goes to its tab", sel() == "C1B", sel())
    run("harpoon.1"); check("A harpoon.1 goes to its tab", sel() == "C1A", sel())
    run("harpoon.3"); check("A empty slot says so", toast() == "Harpoon 3 is empty", toast())
    ex(f"{MOVE}.harpoonMove(window, 2, -1)")
    check("A move swaps slots", harpoon_titles() == ["C1B", "C1A"], harpoon_titles())
    ex(f"{MOVE}.harpoonMove(window, 1, 1)")
    # A closed tab: the slot opens its page again and points at the new tab.
    select("C1E"); ex("gBrowser.removeTab(gBrowser.tabs.find(t => t.label === 'C1B'))"); time.sleep(0.5)
    run("harpoon.2", wait=1.5)
    check("A closed slot opens the page again", sel() == "C1B", sel())
    ex("window.__c1tabs.push(gBrowser.selectedTab)")
    reopened = ex(f"return {MOVE}.findTabById(window, {MOVE}.harpoon(window)[1].id) === gBrowser.selectedTab")
    check("A slot points at the new tab", reopened is True, reopened)
    count = ex("return gBrowser.tabs.filter(t => t.label === 'C1B').length")
    run("harpoon.2")
    check("A no second copy", ex("return gBrowser.tabs.filter(t => t.label === 'C1B').length") == count == 1, count)
    run("harpoon.menu", wait=0.8)
    st = ex(state)
    check("A menu lists the slots in order", st["open"] and len(st["rows"]) == 2 and "C1A" in st["rows"][0] and "C1B" in st["rows"][1], st["rows"])
    check("A menu shows slot numbers", st["rows"][0].strip().endswith(("1", "1 · ␣ 1")) or " 1" in st["rows"][0], st["rows"])
    close_palette()
    # Saved to disk.
    aex(f"await {STORE}.flush()")
    disk = aex(f"return (await IOUtils.readJSON({STORE}.filePath())).harpoon")
    check("A saved in mantra-state.json", any([s["title"] for s in v] == ["C1A", "C1B"] for v in disk.values()), disk)

    # B. Marks: m a in a page marks it, ' a goes back. From the palette too.
    select("C1C"); page_keys("m", "a")
    check("B m a marks the tab", marks().get("a") == "C1C", marks())
    select("C1D"); page_keys("'", "a")
    check("B ' a goes back to it", sel() == "C1C", sel())
    select("C1D"); page_keys("'", "z")
    check("B unknown mark says so", sel() == "C1D" and "No tab is marked 'z" in toast(), (sel(), toast()))
    run("mark.set", wait=0.8); typ("b"); act(ENTER); time.sleep(0.6)
    check("B palette mark asks for a letter", marks().get("b") == "C1D", marks())
    run("mark.jump", wait=0.8)
    st = ex(state)
    check("B mark list shows both", st["open"] and len(st["rows"]) == 2 and "'a" in st["rows"][0], st["rows"])
    close_palette()
    page_keys("m", ESC, "a")
    check("B Esc cancels the mark letter", marks().get("a") == "C1C", marks())

    # C. Jump list
    for t in ["C1A", "C1B", "C1C"]: select(t, wait=0.45)
    run("jump.back"); check("C back once", sel() == "C1B", sel())
    run("jump.back"); check("C back twice", sel() == "C1A", sel())
    run("jump.forward"); check("C forward", sel() == "C1B", sel())
    select("C1D", wait=0.05); select("C1E", wait=0.45)
    lst = ex(f"return {MOVE}.jumps(window).list.map(t => t.label)")
    check("C a tab you pass through isn't a visit", "C1D" not in lst[lst.index("C1B"):] and lst[-1] == "C1E", lst)
    check("C a new visit drops the forward part", lst[-3:] == ["C1A", "C1B", "C1E"], lst)
    c1 = [t for t in lst if t.startswith("C1")]
    check("C each tab once", len(c1) == len(set(c1)), lst)
    run("jump.list", wait=0.8)
    st = ex(state)
    check("C jump list picker, newest first", st["open"] and "C1E" in st["rows"][0] and "you are here" in st["rows"][0], st["rows"])
    close_palette()

    # D. Opener relations
    add("C1P"); time.sleep(0.6)
    add("C1Q", opener="C1P"); add("C1R", opener="C1P"); time.sleep(1)
    select("C1Q"); run("tab.parent")
    check("D parent", sel() == "C1P", sel())
    run("tab.children", wait=0.8)
    st = ex(state)
    check("D children picker", st["open"] and len(st["rows"]) == 2 and all("C1Q" in r or "C1R" in r for r in st["rows"]), st["rows"])
    close_palette()
    select("C1Q"); run("tab.siblings")
    check("D one sibling switches to it", sel() == "C1R", sel())
    stored = ex(f"""return SessionStore.getCustomTabValue(gBrowser.selectedTab, 'mantraOpener') === {MOVE}.tabId(gBrowser.tabs.find(t => t.label === 'C1P'))""")
    check("D opener saved for restarts", stored is True, stored)
    select("C1A"); run("tab.parent")
    check("D no parent says so", "No tab opened this one" in toast(), toast())

    # E. Close, then go to the parent or the last used tab.
    select("C1A", wait=0.3); select("C1R", wait=0.3); run("tab.closeToParent")
    check("E close to parent", sel() == "C1P", sel())
    select("C1C", wait=0.3); select("C1Q", wait=0.3); run("tab.closeToLast")
    check("E close to last used", sel() == "C1C", sel())
    set_config("afterClose", "last")
    add("C1X"); time.sleep(0.6)
    select("C1A", wait=0.3); select("C1X", wait=0.3)
    page_keys("x", wait=0.8)
    check("E x closes, afterClose last", sel() == "C1A" and not ex("return gBrowser.tabs.some(t => t.label === 'C1X')"), sel())
    set_config("afterClose", "zen")

    # F. Normal-mode keys in a page.
    select("C1K"); i = ex("return gBrowser.tabs.indexOf(gBrowser.selectedTab)")
    page_keys("q")
    check("F unmapped key reaches the page", sel() == "C1K q", sel())
    page_keys("H")
    check("F H goes to the previous tab", ex("return gBrowser.tabs.indexOf(gBrowser.selectedTab)") == i - 1, sel())
    page_keys("L")
    check("F L goes to the next tab", ex("return gBrowser.tabs.indexOf(gBrowser.selectedTab)") == i, sel())
    check("F mapped key is hidden from the page", sel() == "C1K q", sel())
    page_keys("g", "0")
    first = ex("return gBrowser.visibleTabs.find(t => !t.pinned && !t.hasAttribute('zen-essential') && !t.hasAttribute('zen-empty-tab'))?.label")
    check("F g0 goes to the first tab", sel() == first, (sel(), first))
    select("C1K")
    # Config: drop L, add gn.
    set_config("vimKeys", {"L": None, "gn": "tab.next"})
    page_keys("L")
    check("F config removes a key", sel() == "C1K L", sel())
    page_keys("g", "n")
    check("F config adds a key", ex("return gBrowser.tabs.indexOf(gBrowser.selectedTab)") == i + 1, sel())
    set_config("vimKeys", {})
    # Esc leaves a text field, then keys work again.
    add("C1F", FIELD); time.sleep(1); select("C1F", wait=0.8)
    page_keys("x", "y")
    check("F keys type in a field", ex("return gBrowser.tabs.some(t => t.label === 'C1F')"), sel())
    act(ESC); time.sleep(0.6)
    check("F Esc leaves the field", sel() == "C1F blurred", sel())
    # Vim off: keys go to the page.
    select("C1K"); set_config("vim", False)
    page_keys("H")
    check("F vim off: keys reach the page", sel() == "C1K H", sel())
    set_config("vim", True)

    # G. Normal-mode keys in the browser UI (nothing has focus, as after
    # clicking the sidebar).
    select("C1K"); ex("gBrowser.selectedBrowser.blur(); document.commandDispatcher.focusedElement?.blur()"); time.sleep(0.3)
    f = ex("return document.commandDispatcher.focusedElement?.localName ?? null")
    check("G focus is in the browser UI", f is None, f)
    i = ex("return gBrowser.tabs.indexOf(gBrowser.selectedTab)")
    act("H"); time.sleep(0.6)
    j = ex("return gBrowser.tabs.indexOf(gBrowser.selectedTab)")
    check("G H works from the sidebar", j == i - 1, (i, j, sel()))
    act("m", "c"); time.sleep(0.4)
    check("G m c works from the sidebar", marks().get("c") == sel(), (marks(), sel()))

    # H. The parent only runs bound commands.
    r = ex("return [mantra.runVimKey('tab.closeOthers'), mantra.runVimKey('mark.jump', 'ab'), mantra.runVimKey('tab.next', 'a'), mantra.runVimKey('mark.jump', 'a')]")
    check("H unbound or bad args are refused", r[:3] == [False, False, False], r)
    check("H bound command runs", r[3] is True and sel() == "C1C", (r, sel()))

    # I. Key list.
    run("mantra.keymaps", wait=0.8)
    typ("harpoon 1"); time.sleep(0.3)
    st = ex(state)
    check("I key list finds chords", any("Go to Harpoon 1" in r for r in st["rows"]), st["rows"])
    close_palette()
    run("mantra.keymaps", wait=0.8); typ("previous tab"); time.sleep(0.3)
    st = ex(state)
    check("I key list shows vim keys", any(r.rstrip().endswith("| H") for r in st["rows"]), st["rows"])
    close_palette()
finally:
    close_palette()
    cleanup()
    ex(f"const S = {STORE}; const v = {json.dumps(saved_state)}; S.set('harpoon', v.harpoon ?? undefined); S.set('marks', v.marks ?? undefined)")
    aex(f"await {STORE}.flush()")
    if saved_config is None:
        aex(f"await IOUtils.remove({CONFIG}.configPath()); await {CONFIG}.loadConfig()")
    else:
        aex(f"await IOUtils.writeUTF8({CONFIG}.configPath(), {json.dumps(saved_config)}); await {CONFIG}.loadConfig()")
    ex("if (window.__c1sel?.isConnected) gBrowser.selectedTab = window.__c1sel")
    key_extension(True)
    print(f"{sum(results)}/{len(results)} passed")
