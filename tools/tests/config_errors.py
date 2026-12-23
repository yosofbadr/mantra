"""Mistakes in mantra.json are named, and don't reset your settings.
A: a typo: Reload says where it is, the settings stay, a notice stays up.
B: a new start with a typo uses the last working settings.
C: fixing the file takes the notice away.
D: a wrong value, an unknown setting and an unknown command are named.
E: two settings changed at the same moment are both saved.
F: a missing file still means defaults, with no notice.
G: saving a setting never overwrites a file with a typo.
Test profile only, in the background. Puts mantra.json back."""
import os, sys, pathlib
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from harness import *

results = []
def check(name, ok, detail=""):
    ok = bool(ok); results.append(ok)
    print(("PASS " if ok else "FAIL ") + name, "" if ok else detail, flush=True)
def aex(js):
    return m.cmd("WebDriver:ExecuteAsyncScript", {"script": "const done = arguments[arguments.length - 1];\n(async () => {" + js + "})().then(done, e => done('ERR ' + e));", "args": []})["value"]

MOD = "chrome://sine/content/mantra/"
CONFIG = f"ChromeUtils.importESModule('{MOD}config.sys.mjs')"
path = pathlib.Path(ex(f"return {CONFIG}.configPath()"))
chrome = path.parent
def toast(): return ex("const t = document.getElementById('mantra-toast'); return t && !t.hidden ? t.textContent : ''")
def notice(): return ex("const n = document.getElementById('mantra-notice'); return n && !n.hidden ? n.querySelector('.mantra-notice-text').textContent : ''")
def reload():
    ex("const t = document.getElementById('mantra-toast'); if (t) t.hidden = true; mantra.run('mantra.reloadConfig')")
    wait_until("const t = document.getElementById('mantra-toast'); return t && !t.hidden", 4)
    return toast()
def config(*names): return ex(f"const c = {CONFIG}.getConfig(); return {json.dumps(names)}.map(n => c[n])")

before = {p.name: p.read_text() for p in chrome.glob("mantra.*json*")}
GOOD = {"theme": "terminal", "menuDelay": 700, "keys": {"b x": "tab.close"}}
TYPO = '{\n  "theme": "terminal",\n  "menuDelay": 700\n  "keys": { "b x": "tab.close" }\n}\n'
try:
    path.write_text(json.dumps(GOOD)); said = reload()
    check("a good file loads", said == "Config reloaded" and config("theme", "menuDelay") == ["terminal", 700], [said, config("theme", "menuDelay")])
    check("no notice for a good file", notice() == "", notice())

    path.write_text(TYPO); said = reload()
    check("A reload says which line is wrong", "line 4" in said, said)
    check("A the settings stay as they were", config("theme", "menuDelay", "keys") == ["terminal", 700, {"b x": "tab.close"}], config("theme", "menuDelay", "keys"))
    check("A a notice stays up", "mantra.json" in notice() and "line 4" in notice(), notice())
    focus = ex("return document.activeElement?.closest?.('#mantra-notice') ? 'notice' : 'other'")
    check("A the notice doesn't take focus", focus == "other", focus)

    got = aex(f"const C = ChromeUtils.importESModule('{MOD}config.sys.mjs?run=1'); await C.ready(); const c = C.getConfig(); return [c.theme, c.menuDelay, c.keys]")
    check("B a new start uses the last working settings", got == ["terminal", 700, {"b x": "tab.close"}], got)
    aex(f"await {CONFIG}.loadConfig()")

    got = aex(f"try {{ await {CONFIG}.setConfigValue('vim', true); return 'saved'; }} catch (e) {{ return e.message; }}")
    check("G saving is refused and says where the mistake is", "line 4" in got, got)
    check("G the file is untouched", path.read_text() == TYPO, path.read_text())

    path.write_text(json.dumps(GOOD)); said = reload()
    check("C a fixed file loads again", said == "Config reloaded", said)
    check("C the notice is gone", notice() == "", notice())

    for name, raw, words in [
        ("a wrong word", {"theme": "dark"}, ["theme", "clean", "terminal"]),
        ("text for a number", {"menuDelay": "fast"}, ["menuDelay", "number"]),
        ("a number out of range", {"snapshotMinutes": 1}, ["snapshotMinutes", "5"]),
        ("a misspelled setting", {"themee": "clean"}, ["themee"]),
        ("a wrong shortcut", {"palette": "Cmdd+K"}, ["palette"]),
        ("a list where a group goes", {"keys": []}, ["keys"]),
        ("an unknown command", {"keys": {"b x": "tab.nope"}}, ["b x", "tab.nope"]),
        ("a bad search entry", {"search": {"tabz": True}}, ["tabz"]),
        ("a bad rule", {"rules": [{"match": "example.com"}]}, ["rules"]),
        ("a bad quickmark", {"quickmarks": {"g": "not an address"}}, ["quickmarks", "g"]),
    ]:
        path.write_text(json.dumps(raw)); said = reload()
        check(f"D {name} is named", all(w in said for w in words), said)
        check(f"D {name}: the other settings load", config("theme", "vim") == ["clean", False], config("theme", "vim"))
    path.write_text(json.dumps({"$schema": "x", "_note": "mine", "vim": False})); said = reload()
    check("D notes that start with _ or $ are fine", said == "Config reloaded", said)
    path.write_text(json.dumps({"theme": "dark", "vim": "yes", "themee": 1})); said = reload()
    check("D more than one mistake is counted", "2 more" in said, said)

    path.write_text(json.dumps(GOOD)); reload()
    aex(f"const C = {CONFIG}; await Promise.all([C.setConfigValue('tabNumbers', false), C.setConfigValue('snapshots', 20), C.setConfigEntry('aliases', 'zz', 'tab.close'), C.setConfigEntry('keys', 'b y', 'tab.close')])")
    raw = json.loads(path.read_text())
    check("E every change is saved", [raw.get("tabNumbers"), raw.get("snapshots"), raw.get("aliases"), raw["keys"]] == [False, 20, {"zz": "tab.close"}, {"b x": "tab.close", "b y": "tab.close"}], raw)

    path.unlink(); said = reload()
    check("F a missing file means defaults", said == "Config reloaded" and config("theme", "menuDelay") == ["clean", 400], [said, config("theme", "menuDelay")])
    check("F and no notice", notice() == "", notice())
finally:
    for p in chrome.glob("mantra.*json*"): p.unlink()
    for name, text in before.items(): (chrome / name).write_text(text)
    aex(f"await {CONFIG}.loadConfig()")
print(f"{sum(results)}/{len(results)} passed")
