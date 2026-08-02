"""Query syntax: calculator, Quick Split (a | b, a - b, | a), +site for
Glance, and quicklinks (bookmark keywords with %s and {clipboard}, engine
aliases). Test profile only, runs in the background, no network: every page
is a data: or about: page, and no row that would search the web is run.
Turns other key extensions off while it runs and removes only what it made."""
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
    print(("PASS " if ok else "FAIL ") + name, detail)
def typ(text):
    a = []
    for ch in text: a += [{"type": "keyDown", "value": ch}, {"type": "keyUp", "value": ch}]
    m.cmd("WebDriver:PerformActions", {"actions": [{"type": "key", "id": "kb", "actions": a}]})
    m.cmd("WebDriver:ReleaseActions", {}); time.sleep(0.6)
def close_palette():
    for _ in range(4): act(ESC)
    time.sleep(0.3)
def search(text):
    close_palette(); cmdk(); time.sleep(0.4); typ(text); time.sleep(0.4)
    return ex(state)
def first(st): return st["rows"][0] if st["rows"] else ""
def toast():
    return ex("const t = document.getElementById('zl-toast'); return t && !t.hidden ? t.textContent : ''")
def split_of(label):
    return ex(f"""const t = gBrowser.tabs.find(t => t.label === '{label}'); const d = gZenViewSplitter._data?.find(d => d.tabs.includes(t));
    return d ? {{ type: d.gridType, tabs: d.tabs.map(t => t.label) }} : null""")

PROBES = "['QsAlpha','QsBeta','QsGamma']"
KW_URL = "data:text/html,<title>KwHit</title>%s"
CLIP_URL = "data:text/html,<title>KwClip</title>{clipboard}"
def cleanup():
    aex(f"""const {{ PlacesUtils }} = ChromeUtils.importESModule("resource://gre/modules/PlacesUtils.sys.mjs");
    for (const kw of ['mqk', 'mqc']) {{ const e = await PlacesUtils.keywords.fetch(kw); if (e) await PlacesUtils.keywords.remove(kw); }}
    for (const url of ['{KW_URL}', '{CLIP_URL}']) {{ await PlacesUtils.bookmarks.fetch({{ url }}, b => PlacesUtils.bookmarks.remove(b)); }}""")
    ex(f"""if (gZenGlanceManager && gBrowser.selectedTab.hasAttribute('zen-glance-tab')) gZenGlanceManager.closeGlance();
    gBrowser.removeTabs(gZenWorkspaces.allStoredTabs.filter(t => {PROBES}.includes(t.label) || /^(KwHit|KwClip|robots)/i.test(t.label) || t.linkedBrowser?.currentURI?.spec === 'about:robots'));"""); time.sleep(1.5)
def tabs_now(): return ex("return gZenWorkspaces.allStoredTabs.filter(t => !t.hasAttribute('zen-empty-tab')).map(t => t.label)")

# The clipboard is shared with whatever you are doing meanwhile: keep it.
CLIP_SAVE = "window.__qsClip = ChromeUtils.importESModule('chrome://sine/content/mantra/palette/query.sys.mjs').readClipboard()"
CLIP_BACK = "ChromeUtils.importESModule('chrome://sine/content/mantra/palette/sources.sys.mjs').copy(window.__qsClip ?? '')"
cleanup()
ex(CLIP_SAVE)
key_extension(False); time.sleep(1)
start = tabs_now()
sel_start = ex("window.__qsSel = gBrowser.selectedTab; return gBrowser.selectedTab.label")
ex(f"""const add = t => gBrowser.addTrustedTab('data:text/html,<title>' + t + '</title>' + t, {{inBackground: true}});
{PROBES}.forEach(add);""")
aex(f"""const {{ PlacesUtils }} = ChromeUtils.importESModule("resource://gre/modules/PlacesUtils.sys.mjs");
await PlacesUtils.bookmarks.insert({{ parentGuid: PlacesUtils.bookmarks.unfiledGuid, url: '{KW_URL}', title: 'Mantra kw test' }});
await PlacesUtils.keywords.insert({{ keyword: 'mqk', url: '{KW_URL}' }});
await PlacesUtils.bookmarks.insert({{ parentGuid: PlacesUtils.bookmarks.unfiledGuid, url: '{CLIP_URL}', title: 'Mantra clip test' }});
await PlacesUtils.keywords.insert({{ keyword: 'mqc', url: '{CLIP_URL}' }});""")
time.sleep(1.5)
try:
    # A. Calculator.
    st = search("2*(3+4)")
    check("A calc is the top hit", "calc | = 14" in first(st), first(st))
    act(ENTER); time.sleep(0.5)
    clip = ex("const Q = ChromeUtils.importESModule('chrome://sine/content/mantra/palette/query.sys.mjs'); return Q.readClipboard()")
    check("A Enter copies the result", clip == "14", clip)
    st = search("2026-11-29")
    check("A a date isn't a sum", "calc" not in first(st), first(st))

    # B. Quick Split with "|": both parts name open tabs.
    st = search("qsalpha | qsbeta")
    check("B split row is the top hit", "split | Split: QsAlpha | QsBeta" in first(st), first(st))
    shot("b2q-split")
    act(ENTER); time.sleep(1.5)
    sp = split_of("QsAlpha")
    check("B opens a side by side split", sp == {"type": "vsep", "tabs": ["QsAlpha", "QsBeta"]}, sp)
    ex("gZenViewSplitter.removeTabFromSplit?.({shiftKey:false}, gBrowser.tabs.find(t => t.label === 'QsBeta').linkedBrowser.closest('.browserSidebarContainer'))"); time.sleep(0.8)
    ex("gBrowser.selectedTab = window.__qsSel"); time.sleep(0.8)

    # C. "a - b" is one above the other, and the split is not the top hit.
    st = search("qsgamma - qsbeta")
    rows = st["rows"]
    check("C split row listed", any("Split: QsGamma / QsBeta" in r for r in rows), rows)
    check("C Split view section", "Split view" in st["secs"], st["secs"])
    idx = next(i for i, r in enumerate(rows) if "split |" in r)
    for _ in range(idx): act(DOWN)
    act(ENTER); time.sleep(1.5)
    sp = split_of("QsGamma")
    check("C opens one above the other", sp and sp["type"] == "hsep" and sp["tabs"] == ["QsGamma", "QsBeta"], sp)
    ex("for (const l of ['QsGamma','QsBeta']) { const t = gBrowser.tabs.find(t => t.label === l); const c = t?.linkedBrowser.closest('.browserSidebarContainer'); if (t?.splitView && c) gZenViewSplitter.removeTabFromSplit({shiftKey:false}, c); }"); time.sleep(0.8)

    # C2. "a | b" may name the current tab.
    ex("gBrowser.selectedTab = gBrowser.tabs.find(t => t.label === 'QsAlpha')"); time.sleep(0.8)
    st = search("qsalpha | qsgamma")
    time.sleep(0.5); st = ex(state)
    check("C2 current tab can be a part", "Split: QsAlpha | QsGamma" in first(st), first(st))
    close_palette()

    # D. "| a" splits the current tab with a URL, opened as a new tab.
    ex("gBrowser.selectedTab = gBrowser.tabs.find(t => t.label === 'QsAlpha')"); time.sleep(0.8)
    st = search("| about:robots")
    check("D | a row", "Split: QsAlpha | about:robots" in first(st), first(st))
    act(ENTER); time.sleep(2)
    sp = split_of("QsAlpha")
    check("D opens current + new tab", sp and len(sp["tabs"]) == 2 and sp["tabs"][0] == "QsAlpha", sp)
    ex("const t = gBrowser.tabs.find(t => t.label === 'QsAlpha'); const c = t?.linkedBrowser.closest('.browserSidebarContainer'); if (t?.splitView && c) gZenViewSplitter.removeTabFromSplit({shiftKey:false}, c);"); time.sleep(0.8)
    ex("gBrowser.removeTabs(gBrowser.tabs.filter(t => t.linkedBrowser?.currentURI?.spec === 'about:robots'))"); time.sleep(1)

    # E. +site opens Glance.
    st = search("+about:robots")
    check("E glance row is the top hit", "glance | Glance: about:robots" in first(st), first(st))
    act(ENTER); time.sleep(2)
    g = ex("return gBrowser.selectedTab.hasAttribute('zen-glance-tab') ? gBrowser.selectedTab.linkedBrowser.currentURI.spec : null")
    check("E Glance open on the page", g == "about:robots", g)
    shot("b2q-glance")
    ex("gZenGlanceManager.closeGlance()"); time.sleep(1.2)
    check("E Glance closed again", not ex("return gBrowser.selectedTab.hasAttribute('zen-glance-tab')"))

    # F. Bookmark keyword with %s: user keyword, so the top hit.
    st = search("mqk hello world")
    check("F quicklink is the top hit", "link | Mantra kw test: hello world" in first(st), first(st))
    shot("b2q-link")
    act(ENTER); time.sleep(1.5)
    url = ex("return gBrowser.selectedTab.linkedBrowser.currentURI.spec")
    check("F opens with the text filled in", url.endswith("KwHit</title>hello%20world"), url)
    ex("gBrowser.removeTabs([gBrowser.selectedTab])"); time.sleep(1)

    # G. Keyword alone asks for the text.
    st = search("mqk")
    check("G keyword alone asks for text", "type what to search for" in first(st), first(st))
    act(ENTER); time.sleep(0.5)
    check("G Enter puts the keyword in the search", ex(state)["value"] == "mqk ", ex(state)["value"])

    # H. {clipboard}.
    ex("const Sources = ChromeUtils.importESModule('chrome://sine/content/mantra/palette/sources.sys.mjs'); Sources.copy('from clip')")
    st = search("mqc")
    check("H clipboard link opens without text", "Open Mantra clip test" in first(st), first(st))
    act(ENTER); time.sleep(1.5)
    url = ex("return gBrowser.selectedTab.linkedBrowser.currentURI.spec")
    check("H fills {clipboard}", url.endswith("KwClip</title>from%20clip"), url)
    ex("gBrowser.removeTabs([gBrowser.selectedTab])"); time.sleep(1)

    # I. Engine alias without "@", and completion. Not run: it would search the web.
    st = search("ddg kittens")
    check("I engine alias row", any("Search DuckDuckGo for \"kittens\"" in r for r in st["rows"]), st["rows"])
    check("I Quicklinks section", "Quicklinks" in st["secs"], st["secs"])
    st = search("wiki")
    check("I completes a keyword", any("wikipedia" in r for r in st["rows"]), st["rows"])

    # J. Terminal theme screenshot.
    ex("mantra.run('mantra.theme')"); time.sleep(0.5)
    search("qsalpha | qsbeta"); shot("b2q-split-alt")
    search("12*12"); shot("b2q-calc-alt")
    close_palette()
    ex("mantra.run('mantra.theme')"); time.sleep(0.5)
finally:
    close_palette()
    cleanup()
    ex("if (window.__qsSel?.isConnected) gBrowser.selectedTab = window.__qsSel")
    ex(CLIP_BACK)
    key_extension(True)
    end = tabs_now()
    print("tabs back to start:", end == start, "" if end == start else (start, end))
    print(f"{sum(results)}/{len(results)} passed")
