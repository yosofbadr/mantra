"""The "Search shows" settings pick what the palette's main search lists.
A: the settings card has a switch for each kind, all on by default.
B: Enter on History turns it off: saved as search.history = false.
C: with History off, the main search shows no history rows, but the web
   search and tabs still show.
D: the # prefix still finds history with History off.
E: Backspace puts History back to its default (on), and the history row
   comes back in the main search.
F: Tabs off hides tabs from the main search; @ still finds them.
Test profile only, runs in the background. The history row is a fake page
added to Places and removed at the end. Saves mantra.json first and puts
it back at the end."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from harness import *
from harness import _aex

results = []
def check(name, ok, detail=""):
    ok = bool(ok); results.append(ok)
    print(("PASS " if ok else "FAIL ") + name, "" if ok else detail, flush=True)
def keys(*k, wait=0.4):
    act(*k); time.sleep(wait)
def pal_open(): return ex("const p = document.getElementById('mantra-pal'); return !!p && !p.hidden")
def card_open(): return ex("const p = document.getElementById('mantra-settings'); return !!p && !p.hidden")
def close_all():
    for _ in range(4):
        if not pal_open() and not card_open(): return
        keys(ESC, wait=0.25)
def cfg(): return ex("return ChromeUtils.importESModule('chrome://sine/content/mantra/config.sys.mjs').getConfig()")
def file_cfg():
    return json.loads(_aex("return await IOUtils.readUTF8(PathUtils.join(PathUtils.profileDir, 'chrome', 'mantra.json'))"))
def rows(text):
    close_all()
    ex("gBrowser.selectedBrowser.focus()"); time.sleep(0.2)
    cmdk(); time.sleep(0.5); act(*list(text)); time.sleep(0.9)
    return ex("""return [...document.querySelectorAll('#mantra-pal .zp-row')].map(r => ({
  kind: [...r.querySelector('.zp-kind')?.classList ?? []].find(c => c.startsWith('k-'))?.slice(2),
  title: r.querySelector('.zp-title')?.textContent }))""")
CARD = """return [...document.querySelectorAll('#mantra-settings .zs-row')].map(x => ({ name: x.dataset.name,
  label: x.querySelector('.zs-label').textContent, data: x.dataset.value, cur: x.classList.contains('cur') }))"""
def card(): return ex(CARD)
def go(name):
    for _ in range(60):
        if next((r for r in card() if r["cur"]), {}).get("name") == name: return True
        keys("j", wait=0.12)
    return False
def page(title): return "data:text/html," + f"<title>{title}</title><h1>{title}</h1>"
def has(r, kind, title): return any(x["kind"] == kind and x["title"] == title for x in r)

BKSP = "\ue003"
URL = "https://m6-kumquat.example/recipes"
HIST = "M6 Kumquat jam recipes"
TABT = "M6 Kumquat notes"
PLACES = "const { PlacesUtils } = ChromeUtils.importESModule('resource://gre/modules/PlacesUtils.sys.mjs');"
SAVED = _aex("""const p = PathUtils.join(PathUtils.profileDir, 'chrome', 'mantra.json');
return (await IOUtils.exists(p)) ? await IOUtils.readUTF8(p) : null;""")
ex("window.__m6Sel = gBrowser.selectedTab")
try:
    _aex(PLACES + f"await PlacesUtils.history.insertMany([{{ url: {json.dumps(URL)}, title: {json.dumps(HIST)}, visits: [{{ date: new Date(Date.now() - 60000) }}] }}]);")
    ex(f"gBrowser.addTrustedTab({json.dumps(page(TABT))})"); time.sleep(0.8)

    r = rows("m6 kumquat")
    check("C0 history row shows by default", has(r, "hist", HIST) and has(r, "tab", TABT), r)
    close_all()

    # A: the switches
    ex("gBrowser.selectedBrowser.focus()"); time.sleep(0.2)
    ex("mantra.run('mantra.settings')"); time.sleep(0.7)
    c = {x["name"]: x for x in card()}
    kinds = ["tabs", "commands", "workspaces", "bookmarks", "history", "closed"]
    check("A a switch per kind", all(f"search.{k}" in c for k in kinds), list(c))
    check("A all on", all(c.get(f"search.{k}", {}).get("data") == "true" for k in kinds), [c.get(f"search.{k}") for k in kinds])
    check("A History label", c.get("search.history", {}).get("label") == "History", c.get("search.history"))

    # B: turn History off
    go("search.history")
    keys(ENTER, wait=0.7)
    check("B Enter turns History off", cfg()["search"]["history"] is False and file_cfg().get("search", {}).get("history") is False, (cfg()["search"], file_cfg().get("search")))
    check("B other kinds stay on", all(cfg()["search"][k] for k in kinds if k != "history"), cfg()["search"])
    shot("search-shows")
    close_all()

    # C: no history in the main search
    r = rows("m6 kumquat")
    check("C no history rows", not any(x["kind"] == "hist" for x in r), r)
    check("C tab and web search still show", has(r, "tab", TABT) and any(x["kind"] == "web" for x in r), r)

    # D: # prefix still finds it
    r = rows("#m6 kumquat")
    check("D # still finds history", has(r, "hist", HIST), r)
    close_all()

    # E: Backspace restores the default
    ex("gBrowser.selectedBrowser.focus()"); time.sleep(0.2)
    ex("mantra.run('mantra.settings')"); time.sleep(0.7)
    go("search.history")
    keys(BKSP, wait=0.7)
    check("E Backspace puts History back on", cfg()["search"]["history"] is True and "history" not in file_cfg().get("search", {}), file_cfg())
    close_all()
    r = rows("m6 kumquat")
    check("E history row is back", has(r, "hist", HIST), r)

    # F: tabs off
    _aex("await ChromeUtils.importESModule('chrome://sine/content/mantra/config.sys.mjs').setConfigEntry('search', 'tabs', false)")
    r = rows("m6 kumquat")
    check("F no tab rows", not any(x["kind"] == "tab" for x in r) and has(r, "hist", HIST), r)
    r = rows("@m6 kumquat")
    check("F @ still finds the tab", has(r, "tab", TABT), r)
finally:
    close_all()
    restore = "await IOUtils.remove(p);" if SAVED is None else f"await IOUtils.writeUTF8(p, {json.dumps(SAVED)});"
    _aex(f"const p = PathUtils.join(PathUtils.profileDir, 'chrome', 'mantra.json'); {restore} await ChromeUtils.importESModule('chrome://sine/content/mantra/config.sys.mjs').loadConfig();")
    _aex(PLACES + f"await PlacesUtils.history.remove({json.dumps([URL])});")
    ex("for (const t of [...gBrowser.tabs]) if (t.label.startsWith('M6 ')) gBrowser.removeTab(t)")
    ex("if (window.__m6Sel?.isConnected) gBrowser.selectedTab = window.__m6Sel")
    print(f"{sum(results)}/{len(results)} passed")
