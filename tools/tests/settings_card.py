"""Settings card and the tab numbers option.
A: ⌘. u , opens the card, centred, with the settings and the current values.
B: j/k move, ←/→ change a value and write it to mantra.json, ⌫ puts back
   the default (takes it out of the file), Enter flips a switch.
C: recording a shortcut: a plain key is refused, ⌘⇧L becomes the palette
   key, ⌫ turns the palette key off, the leader can't take the palette key.
D: the theme row restyles the card at once.
E: tab numbers off hides the browse-mode numbers, on shows them again,
   also through the "Tab numbers on or off" command (⌘. u n).
F: the palette finds Settings by "preferences"; Esc closes the card and the
   page has focus.
Test profile only, runs in the background. Saves mantra.json first and
puts it back at the end."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from harness import *
from harness import _aex

RIGHT, LEFT, UP, BKSP, SHIFT = "", "", "", "", ""
results = []
def check(name, ok, detail=""):
    ok = bool(ok); results.append(ok)
    print(("PASS " if ok else "FAIL ") + name, "" if ok else detail, flush=True)
def keys(*k, wait=0.4):
    act(*k); time.sleep(wait)
def leader(*k, wait=0.6):
    act("+" + META, ".", "-" + META); time.sleep(0.25); keys(*k, wait=wait)
def card_open(): return ex("const p = document.getElementById('mantra-settings'); return !!p && !p.hidden")
def pal_open(): return ex("const p = document.getElementById('mantra-pal'); return !!p && !p.hidden")
CARD = """const r = document.getElementById('mantra-settings');
const c = r.querySelector('.zs-card').getBoundingClientRect();
const rows = [...r.querySelectorAll('.zs-row')].map(x => ({ name: x.dataset.name, label: x.querySelector('.zs-label').textContent, value: x.querySelector('.zs-value').textContent, data: x.dataset.value, cur: x.classList.contains('cur') }));
return { cx: Math.round(c.left + c.width / 2), cy: Math.round(c.top + c.height / 2), w: innerWidth, h: innerHeight, cls: r.className,
  rows, cur: rows.find(x => x.cur)?.name, about: r.querySelector('.zs-about').textContent, fallback: r.querySelector('.zs-default').textContent,
  sections: [...r.querySelectorAll('.zs-section')].map(s => s.textContent) };"""
def card(): return ex(CARD)
def row(name): return next(r for r in card()["rows"] if r["name"] == name)
def cfg(): return ex("return ChromeUtils.importESModule('chrome://sine/content/mantra/config.sys.mjs').getConfig()")
def file_cfg():
    return json.loads(_aex("return await IOUtils.readUTF8(PathUtils.join(PathUtils.profileDir, 'chrome', 'mantra.json'))"))
def go(name):
    for _ in range(60):
        if card()["cur"] == name: return True
        keys("j", wait=0.15)
    return False
def page(title): return "data:text/html," + f"<title>{title}</title><h1>{title}</h1>"
def close_all():
    for _ in range(4):
        if not card_open() and not pal_open() and not ex("return document.documentElement.hasAttribute('mantra-browse')"): return
        keys(ESC, wait=0.25)

SAVED = _aex("""const p = PathUtils.join(PathUtils.profileDir, 'chrome', 'mantra.json');
return (await IOUtils.exists(p)) ? await IOUtils.readUTF8(p) : null;""")
ex("window.__m2Sel = gBrowser.selectedTab")
try:
    for n in (1, 2, 3):
        ex(f"gBrowser.addTrustedTab({json.dumps(page(f'M2 {n}'))})")
    ex("gBrowser.selectedTab = [...gBrowser.tabs].find(t => t.label === 'M2 2')"); time.sleep(0.8)
    ex("gBrowser.selectedBrowser.focus()"); time.sleep(0.3)

    leader("u", ",", wait=0.8)
    check("A ⌘. u , opens settings", card_open())
    s = card()
    check("A centred on the window", abs(s["cx"] - s["w"] / 2) <= 2 and abs(s["cy"] - s["h"] / 2) <= 2, s)
    names = [r["name"] for r in s["rows"]]
    check("A lists the settings", all(n in names for n in ("vim", "leader", "palette", "theme", "tabNumbers", "newTab", "afterClose", "snapshots", "openConfig")), names)
    check("A sections", s["sections"] == ["Keys", "Look", "Search shows", "Tabs", "Snapshots", "More"], s["sections"])
    check("A shows current values", row("leader")["value"] == "⌘." and row("vim")["data"] == str(cfg()["vim"]).lower(), (row("leader"), row("vim")))
    check("A first row picked, with its description", s["cur"] == "vim" and "Space" in s["about"] and s["fallback"] == "Default: Off", s)
    check("A card has focus", ex("return document.getElementById('mantra-settings').contains(document.commandDispatcher.focusedElement)"))
    shot("settings")

    go("menuDelay")
    before = cfg()["menuDelay"]
    keys(RIGHT, wait=0.6)
    after = cfg()["menuDelay"]
    check("B → picks the next value", after > before and file_cfg().get("menuDelay") == after, (before, after))
    check("B row shows it", row("menuDelay")["value"].strip("‹›") == f"{after} ms", row("menuDelay"))
    keys(LEFT, wait=0.6)
    check("B ← goes back", cfg()["menuDelay"] == before, cfg()["menuDelay"])
    keys(BKSP, wait=0.6)
    check("B ⌫ takes it out of the file (default)", "menuDelay" not in file_cfg() and cfg()["menuDelay"] == 400, file_cfg())
    keys("k", wait=0.2)
    check("B k moves up", card()["cur"] == "palette")

    # C: shortcuts
    keys(ENTER, wait=0.3)
    check("C Enter starts recording", "Press keys" in row("palette")["value"], row("palette"))
    keys("x", wait=0.4)
    check("C a plain key is refused", "Press keys" in row("palette")["value"] and cfg()["palette"] == "Cmd+K")
    act("+" + META, "+" + SHIFT, "l", "-" + SHIFT, "-" + META); time.sleep(0.6)
    check("C ⌘⇧L becomes the palette key", cfg()["palette"] == "Shift+Cmd+L" and row("palette")["value"] == "⇧⌘L", (cfg()["palette"], row("palette")))
    check("C still open after recording", card_open())
    keys(ENTER, wait=0.3); keys(BKSP, wait=0.6)
    check("C ⌫ while recording turns the palette key off", cfg()["palette"] == "" and row("palette")["value"] == "Off", cfg()["palette"])
    keys(BKSP, wait=0.6)
    check("C ⌫ puts back ⌘K", cfg()["palette"] == "Cmd+K" and "palette" not in file_cfg())
    keys("k", wait=0.2); keys(ENTER, wait=0.3)
    act("+" + META, "k", "-" + META); time.sleep(0.5)
    check("C the leader can't take the palette key", cfg()["leader"] in ("Cmd+.", "Cmd.") and "Press keys" in row("leader")["value"], (cfg()["leader"], row("leader")))
    keys(ESC, wait=0.3)
    check("C Esc cancels recording, card stays", card_open() and row("leader")["value"] == "⌘.")

    # D: theme
    go("theme")
    keys(ENTER, wait=0.6)
    check("D theme row restyles the card", card()["cls"] == "mantra-terminal" and cfg()["theme"] == "terminal", card()["cls"])
    shot("settings-terminal")
    keys(BKSP, wait=0.6)
    check("D ⌫ back to clean", card()["cls"] == "mantra-clean" and cfg()["theme"] == "clean")

    # E: tab numbers
    go("tabNumbers")
    keys(" ", wait=0.6)
    check("E Space flips tab numbers off", cfg()["tabNumbers"] is False and file_cfg().get("tabNumbers") is False)
    keys(ESC, wait=0.4)
    check("E Esc closes the card", not card_open())
    ex("mantra.run('sidebar.browse')"); time.sleep(0.7)
    nums = lambda: ex("return document.querySelectorAll('[mantra-rel]').length")
    check("E no numbers in browse mode", ex("return document.documentElement.hasAttribute('mantra-browse')") and nums() == 0, nums())
    shot("browse-no-numbers")
    ex("mantra.run('mantra.tabNumbers')"); time.sleep(0.8)
    check("E the command turns them on while browsing", cfg()["tabNumbers"] is True and nums() > 2, (cfg()["tabNumbers"], nums()))
    close_all()
    check("E numbers gone after leaving", nums() == 0)
    ex("gBrowser.selectedBrowser.focus()"); time.sleep(0.3)
    leader("u", "n", wait=0.8)
    check("E ⌘. u n turns them off", cfg()["tabNumbers"] is False, cfg()["tabNumbers"])
    keys(ESC, wait=0.3)

    # F: palette and focus
    ex("gBrowser.selectedBrowser.focus()"); time.sleep(0.3)
    cmdk(); time.sleep(0.6); act(*list("preferences")); time.sleep(0.8)
    title = ex("return document.querySelector('#mantra-pal .zp-row.cur .zp-title')?.textContent ?? ''")
    check("F 'preferences' finds Settings", title == "Settings", title)
    keys(ENTER, wait=0.8)
    check("F Enter opens the card", card_open() and not pal_open())
    keys(ESC, wait=0.4)
    check("F Esc closes, page has focus", not card_open() and ex("return document.activeElement === gBrowser.selectedBrowser"))
finally:
    close_all()
    restore = "await IOUtils.remove(p);" if SAVED is None else f"await IOUtils.writeUTF8(p, {json.dumps(SAVED)});"
    _aex(f"const p = PathUtils.join(PathUtils.profileDir, 'chrome', 'mantra.json'); {restore} await ChromeUtils.importESModule('chrome://sine/content/mantra/config.sys.mjs').loadConfig();")
    ex("for (const t of [...gBrowser.tabs]) if (t.label.startsWith('M2 ')) gBrowser.removeTab(t)")
    ex("if (window.__m2Sel?.isConnected) gBrowser.selectedTab = window.__m2Sel")
    print(f"{sum(results)}/{len(results)} passed")
