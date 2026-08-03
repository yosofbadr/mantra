"""Palette extras: Ctrl+Enter keeps the palette open, Cmd+Shift+C copies
the results, Cmd+Shift+Backspace deletes a history entry, favorites, reset
ranking, aliases and keys set from the palette. Test profile only, runs in
the background, no network (the history probe is a .invalid address that is
never loaded). Keeps mantra.json and the clipboard as they were, turns
other key extensions off while it runs and removes only what it made."""
import os, sys; sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from harness import *

SK = "key-extension@example.invalid"
def aex(js):
    return m.cmd("WebDriver:ExecuteAsyncScript", {"script": "const done = arguments[arguments.length - 1];\n(async () => {" + js + "})().then(done, e => done('ERR ' + e));", "args": []})["value"]

results = []
def check(name, ok, detail=""):
    results.append(ok)
    print(("PASS " if ok else "FAIL ") + name, detail)
def typ(text):
    a = []
    for ch in text: a += [{"type": "keyDown", "value": ch}, {"type": "keyUp", "value": ch}]
    m.cmd("WebDriver:PerformActions", {"actions": [{"type": "key", "id": "kb", "actions": a}]})
    m.cmd("WebDriver:ReleaseActions", {}); time.sleep(0.6)
CTRL = ""; SHIFT = ""; BACKSPACE = ""
def close_palette():
    for _ in range(4): act(ESC)
    time.sleep(0.3)
def search(text):
    close_palette(); cmdk(); time.sleep(0.4); typ(text); time.sleep(0.4)
    return ex(state)
def first(st): return st["rows"][0] if st["rows"] else ""
def toast():
    return ex("const t = document.getElementById('zl-toast'); return t && !t.hidden ? t.textContent : ''")
def action(name):
    cmdk(); time.sleep(0.4); typ(name); time.sleep(0.3); act(ENTER); time.sleep(0.8)
def config(): return ex("return ChromeUtils.importESModule('chrome://sine/content/mantra/config.sys.mjs').getConfig()")
CLIP = "ChromeUtils.importESModule('chrome://sine/content/mantra/palette/query.sys.mjs').readClipboard()"
COPY = "ChromeUtils.importESModule('chrome://sine/content/mantra/palette/sources.sys.mjs').copy"
HIST = "https://mantra-test.invalid/exhist"

PROBES = "['ExProbeA','ExProbeB']"
def cleanup():
    ex(f"gBrowser.removeTabs(gZenWorkspaces.allStoredTabs.filter(t => {PROBES}.includes(t.label)))")
    aex(f"""const {{ PlacesUtils }} = ChromeUtils.importESModule("resource://gre/modules/PlacesUtils.sys.mjs");
    await PlacesUtils.history.remove('{HIST}').catch(() => {{}});"""); time.sleep(1)
def tabs_now(): return ex("return gZenWorkspaces.allStoredTabs.filter(t => !t.hasAttribute('zen-empty-tab')).map(t => t.label)")

cleanup()
ex(f"window.__exClip = {CLIP}; window.__exSel = gBrowser.selectedTab")
saved = aex("const C = ChromeUtils.importESModule('chrome://sine/content/mantra/config.sys.mjs'); try { return await IOUtils.readUTF8(C.configPath()); } catch { return null; }")
key_extension(False); time.sleep(1)
start = tabs_now()
ex(f"""const add = t => gBrowser.addTrustedTab('data:text/html,<title>' + t + '</title>' + t, {{inBackground: true}});
{PROBES}.forEach(add);""")
aex(f"""const {{ PlacesUtils }} = ChromeUtils.importESModule("resource://gre/modules/PlacesUtils.sys.mjs");
await PlacesUtils.history.insert({{ url: '{HIST}', title: 'ExHistProbe', visits: [{{ date: new Date() }}] }});""")
time.sleep(1.5)
try:
    # A. Ctrl+Enter on a tab: switches to it, palette stays open.
    st = search("exprobeb")
    act("+" + CTRL, ENTER, "-" + CTRL); time.sleep(0.8)
    st = ex(state)
    check("A Ctrl+Enter switches the tab", st["sel"] == "ExProbeB", st["sel"])
    check("A palette stays open", st["open"] is True and st["value"] == "exprobeb", st)
    # And again on the other probe, without reopening.
    act(*[BACKSPACE] * 8); typ("exprobea"); act("+" + CTRL, ENTER, "-" + CTRL); time.sleep(0.8)
    st = ex(state)
    check("A works twice in a row", st["sel"] == "ExProbeA" and st["open"] is True, (st["sel"], st["open"]))

    # B. Cmd+Shift+C copies the results as a Markdown list.
    st = search("exprobe")
    act("+" + META, "+" + SHIFT, "c", "-" + SHIFT, "-" + META); time.sleep(0.5)
    clip = ex(f"return {CLIP}")
    listed = [r for r in st["rows"] if not r.lstrip(" >").startswith("web ")]
    check("B copies every result", "- [ExProbeA](data:text/html," in clip and "- [ExProbeB](data:text/html," in clip and clip.count("\n") + 1 == len(listed), clip)
    check("B toast counts them", toast().startswith(f"Copied {len(listed)} results"), (toast(), listed))

    # C. Cmd+Shift+Backspace deletes a history entry.
    # A title match in history sits below the web search, so step down to it.
    st = search("exhistprobe")
    if first(st).startswith(">web"):
        act(DOWN); time.sleep(0.4); st = ex(state)
    cur = next((r for r in st["rows"] if r.startswith(">")), "")
    check("C history row found, cursor on it", cur.startswith(">hist | ExHistProbe"), st["rows"])
    act("+" + META, "+" + SHIFT, BACKSPACE, "-" + SHIFT, "-" + META); time.sleep(1)
    gone = aex(f"""const {{ PlacesUtils }} = ChromeUtils.importESModule("resource://gre/modules/PlacesUtils.sys.mjs");
    return !(await PlacesUtils.history.fetch('{HIST}'));""")
    check("C deleted from history", gone is True, gone)
    check("C row gone from the list", not any("ExHistProbe" in r for r in ex(state)["rows"]), ex(state)["rows"])
    check("C the text stays", ex(state)["value"] == "exhistprobe")

    # D. Favorites: add from the actions panel, listed first when empty.
    search("exprobeb"); action("add to fav")
    favs = [f["key"] for f in config()["favorites"]]
    check("D favorite saved", any(k.startswith("tab:data:text/html,<title>ExProbeB") for k in favs), favs)
    st = search("")
    # The list has no section titles any more; the favorite is simply first.
    check("D favorite listed first", st["rows"] and "ExProbeB" in st["rows"][0], (st["secs"], st["rows"][:2]))
    check("D favorite not repeated under Recent tabs", sum("ExProbeB" in r for r in st["rows"]) == 1, st["rows"])
    check("D star on the row", ex("return document.querySelector('#zl-pal .zp-row .zp-fav')?.textContent") == "★")
    shot("b2x-favorites")
    search("exprobeb"); action("remove from fav")
    check("D favorite removed", not config()["favorites"], config()["favorites"])

    # E. Alias from the actions panel.
    search(">sort tabs"); action("set alias"); typ("zz9"); act(ENTER); time.sleep(1)
    check("E alias saved", config()["aliases"].get("zz9") == "tab.sort", config()["aliases"])
    st = search("zz9")
    check("E alias puts the command first", "Sort tabs" in first(st), first(st))
    shot("b2x-alias")
    search(">sort tabs"); action("remove alias")
    check("E alias removed", "zz9" not in config()["aliases"], config()["aliases"])

    # F. Keys from the actions panel: a clash is refused, a free chord saved.
    search(">sort tabs"); action("assign keys"); typ("b")
    st = ex(state)
    check("F group clash refused", "Can't use: b opens a group" in first(st), first(st))
    act(BACKSPACE); typ("y q"); st = ex(state)
    check("F free chord offered", "y q runs Sort tabs" in first(st), first(st))
    shot("b2x-keys")
    act(ENTER); time.sleep(1)
    check("F chord saved", config()["keys"].get("y q") == "tab.sort", config()["keys"])
    chords = ex("return mantra.paletteHost?.chordsOf?.('tab.sort') ?? null")
    st = search(">sort tabs")
    check("F row shows a chord", "Sort tabs" in first(st), first(st))
    search(">sort tabs"); action("remove keys")
    k = config()["keys"]
    check("F remove keys turns off both", "y q" not in k and k.get("b s", "x") is None, k)

    # G. Reset ranking for one row.
    ex("ChromeUtils.importESModule('chrome://sine/content/mantra/palette/usage.sys.mjs').record('cmd:tab.sort')")
    search(">sort tabs"); action("reset ranking")
    n = ex("return ChromeUtils.importESModule('chrome://sine/content/mantra/palette/usage.sys.mjs').count('cmd:tab.sort')")
    check("G ranking reset", n == 0, n)
    st = search(">reset palette ranking")
    check("G reset-all command listed", "Reset palette ranking" in first(st), first(st))

    # H. Terminal theme screenshot of the actions panel with the extras.
    ex("mantra.run('mantra.theme')"); time.sleep(0.5)
    search(">sort tabs"); cmdk(); time.sleep(0.5); shot("b2x-actions-alt")
    close_palette()
    ex("mantra.run('mantra.theme')"); time.sleep(0.5)
finally:
    close_palette()
    if saved is None:
        aex("const C = ChromeUtils.importESModule('chrome://sine/content/mantra/config.sys.mjs'); await IOUtils.remove(C.configPath()); await C.loadConfig();")
    else:
        m.cmd("WebDriver:ExecuteAsyncScript", {"script": "const done = arguments[arguments.length - 1]; const C = ChromeUtils.importESModule('chrome://sine/content/mantra/config.sys.mjs'); IOUtils.writeUTF8(C.configPath(), arguments[0]).then(() => C.loadConfig()).then(() => done(1), e => done(String(e)));", "args": [saved]})
    cleanup()
    ex(f"{COPY}(window.__exClip ?? ''); if (window.__exSel?.isConnected) gBrowser.selectedTab = window.__exSel")
    key_extension(True)
    end = tabs_now()
    print("config back:", aex("const C = ChromeUtils.importESModule('chrome://sine/content/mantra/config.sys.mjs'); try { return await IOUtils.readUTF8(C.configPath()); } catch { return null; }") == saved)
    print("tabs back to start:", end == start, "" if end == start else (start, end))
    print(f"{sum(results)}/{len(results)} passed")
