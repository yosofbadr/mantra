"""Mantra's keys work on keyboards that aren't US.
R: Russian. Letters are matched by where they are on the keyboard: chords,
   Cmd shortcuts, vim keys in the browser UI and in a page, browse mode, link
   hints and marks.
G: Greek and Arabic chords.
F: French. Number keys work without Shift, and a key's own character wins.
D: German. Brackets typed with Option work, and ö is still text.
T: typing in the palette is never changed.
Test profile only, in the background. Pages come from data: addresses.
Keeps mantra.json as it was and closes only its tabs."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from harness import *

results = []
def check(name, ok, detail=""):
    ok = bool(ok); results.append(ok)
    print(("PASS " if ok else "FAIL ") + name, "" if ok else detail, flush=True)

CONFIG = "ChromeUtils.importESModule('chrome://sine/content/mantra/config.sys.mjs')"
MOVE = "ChromeUtils.importESModule('chrome://sine/content/mantra/movement.sys.mjs')"
def set_config(name, value):
    m.cmd("WebDriver:ExecuteAsyncScript", {"script": f"const done = arguments[arguments.length - 1]; {CONFIG}.setConfigValue('{name}', {json.dumps(value)}).then(done, e => done('ERR ' + e))", "args": []}); time.sleep(0.4)

def press(key, code, *mods):
    """One real key press with this character on this key. mods: Shift, Alt, Control, Meta."""
    ex(f"""const tip = Cc["@mozilla.org/text-input-processor;1"].createInstance(Ci.nsITextInputProcessor);
    if (!tip.beginInputTransactionForTests(window, () => true)) throw new Error("no input");
    const mods = {json.dumps(mods)}.map(name => new KeyboardEvent("", {{ key: name, code: name + "Left" }}));
    const key = new KeyboardEvent("", {{ key: {json.dumps(key)}, code: {json.dumps(code)} }});
    for (const mod of mods) tip.keydown(mod);
    tip.keydown(key); tip.keyup(key);
    for (const mod of mods.reverse()) tip.keyup(mod);""")
    time.sleep(0.12)
def leader(key=".", code="Period"): press(key, code, "Meta")
def selected(): return ex("return gBrowser.selectedTab.label")
def chord_open(): return ex("return mantra.chordActive")
def focus_page(): ex("gBrowser.selectedBrowser.focus()"); time.sleep(0.3)
# Not the tab strip: from there, Firefox counts "next tab" from the focused tab.
def focus_ui(): ex("Services.focus.clearFocus(window)"); time.sleep(0.3)
def palette(): return ex("const p = document.getElementById('mantra-pal'); return p && !p.hidden ? p.querySelector('.zp-input').value : null")

PAGE = "data:text/html,<title>{0}</title><body style='height:5000px'><a href='%23hinted'>one</a>"
saved_config = m.cmd("WebDriver:ExecuteAsyncScript", {"script": f"const done = arguments[arguments.length - 1]; IOUtils.readUTF8({CONFIG}.configPath()).then(done, () => done(null))", "args": []})["value"]
try:
    set_config("keys", {"k q": "tab.last", "k 2": "tab.first", "k ]": "tab.next", "k [": "tab.previous", "k ;": "tab.lastInList"})
    for t in ["LayA", "LayB", "LayC"]: ex(f"""gBrowser.addTrustedTab(`{PAGE.format(t)}`, {{ inBackground: true }})""")
    ex("""window.__go = label => { gBrowser.selectedTab = gBrowser.tabs.find(t => t.label === label); }; window.__go('LayB')"""); time.sleep(0.5)
    at = ex("return gBrowser.tabs.filter(t => !t.hasAttribute('zen-empty-tab')).map(t => t.label)")
    after = lambda label: at[(at.index(label) + 1) % len(at)]
    before = lambda label: at[at.index(label) - 1]
    def go(label): ex(f"window.__go('{label}')"); time.sleep(0.3)

    for where, focus in [("the browser UI", focus_ui), ("a page", focus_page)]:
        # R. ⌘ю is ⌘. and л is k, ъ is ], ж is ;
        go("LayB"); focus(); leader("ю"); check(f"R ⌘ю starts a chord in {where}", chord_open())
        press("л", "KeyK"); press("ъ", "BracketRight"); time.sleep(0.4)
        check(f"R л ъ runs k ] in {where}", selected() == after("LayB"), selected()); act(ESC)
        go("LayB"); focus(); leader("ю"); press("л", "KeyK"); press("ж", "Semicolon"); time.sleep(0.4)
        check(f"R л ж runs k ; in {where}", selected() == at[-1], selected()); act(ESC)
        # G. κ is k on a Greek keyboard, ن is k on an Arabic one.
        go("LayB"); focus(); leader(); press("κ", "KeyK"); press("]", "BracketRight"); time.sleep(0.4)
        check(f"G Greek κ is k in {where}", selected() == after("LayB"), selected()); act(ESC)
        go("LayB"); focus(); leader(); press("ن", "KeyK"); press("د", "BracketRight"); time.sleep(0.4)
        check(f"G Arabic ن د is k ] in {where}", selected() == after("LayB"), selected()); act(ESC)
        # F. é is on the 2 key. A physical A that types q is q.
        go("LayB"); focus(); leader(); press("k", "KeyK"); press("é", "Digit2"); time.sleep(0.4)
        check(f"F é is 2 in {where}", selected() == at[0], selected()); act(ESC)
        go("LayA"); go("LayB"); focus(); leader(); press("k", "KeyK"); press("q", "KeyA"); time.sleep(0.4)
        check(f"F the letter on the key wins in {where}", selected() == "LayA", selected()); act(ESC)
        # D. Option+5 is [ on a German keyboard.
        go("LayB"); focus(); leader(); press("k", "KeyK"); press("[", "Digit5", "Alt"); time.sleep(0.4)
        check(f"D Option+5 is [ in {where}", selected() == before("LayB"), selected()); act(ESC)

    go("LayB"); focus_page(); press("л", "KeyK", "Meta"); time.sleep(0.6)
    check("R ⌘л opens the palette", palette() == "", palette())
    for k, c in [("п", "KeyG"), ("р", "KeyH"), ("é", "Digit2"), ("ö", "Semicolon"), ("ن", "KeyK")]: press(k, c)
    check("T typing in the palette keeps its characters", palette() == "прéöن", palette())
    act(ESC); time.sleep(0.2); act(ESC); time.sleep(0.3)
    if palette() is not None: act(ESC)

    page_keys_on()
    for where, focus in [("the browser UI", focus_ui), ("a page", focus_page)]:
        go("LayB"); focus(); press("Д", "KeyL", "Shift"); time.sleep(0.4)
        check(f"R vim: Shift+д is L in {where}", selected() == after("LayB"), selected())
        go("LayB"); focus(); press("п", "KeyG"); press("à", "Digit0"); time.sleep(0.4)
        check(f"F vim: g à is g0 in {where}", selected() == at[0], selected())
    go("LayB"); focus_page(); press("ь", "KeyM"); press("ф", "KeyA"); time.sleep(0.4); go("LayA"); focus_page()
    press("э", "Quote"); press("a", "KeyA"); time.sleep(0.5)
    check("R vim: a mark set with ф is mark a", selected() == "LayB", selected())
    go("LayB"); ex("mantra.run('sidebar.browse')"); time.sleep(0.6)
    press("о", "KeyJ"); press("щ", "KeyO"); time.sleep(0.5)
    check("R browse mode: о щ is j o", selected() == after("LayB"), selected())
    go("LayB"); focus_page(); press("а", "KeyF"); time.sleep(0.6)
    press("ф", "KeyA")
    check("R vim: link hints take Russian letters", wait_until("return gBrowser.currentURI.ref === 'hinted'", 3), selected())
finally:
    act(ESC)
    ex("gBrowser.removeTabs(gBrowser.tabs.filter(t => ['LayA', 'LayB', 'LayC'].includes(t.label)))")
    path = ex(f"return {CONFIG}.configPath()")
    if saved_config is None:
        if os.path.exists(path): os.remove(path)
    else: open(path, "w").write(saved_config)
print(f"{sum(results)}/{len(results)} passed")
