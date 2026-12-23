"""Web search row placement in the palette.
A: two or more words where some only match as scattered letters: the web
   search is the first row, the loose hit comes after it.
B: the current tab never sits above the web search, even on a full match.
C: two words that both match a tab whole: the tab stays first.
D: a loose one-word match stays below the web search.
E: history with every word matching still sits below the web search.
F: one word that starts a site's name puts its history first.
G: old search result pages are left out of the results.
H: Shift+Enter searches the web even with a tab row picked.
Test profile only, runs in the background. Tabs are data: pages. History
rows are fake pages added to Places and removed at the end. H opens one
search tab; the test network guard blocks it, and the tab is closed."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from harness import *
from harness import _aex

results = []
def check(name, ok, detail=""):
    ok = bool(ok); results.append(ok)
    print(("PASS " if ok else "FAIL ") + name, "" if ok else detail, flush=True)
def pal_open(): return ex("const p = document.getElementById('mantra-pal'); return !!p && !p.hidden")
def close_all():
    for _ in range(4):
        if not pal_open(): return
        act(ESC); time.sleep(0.25)
def rows(text):
    close_all()
    ex("gBrowser.selectedBrowser.focus()"); time.sleep(0.2)
    cmdk(); time.sleep(0.5); act(*list(text)); time.sleep(0.8)
    return ex("""return [...document.querySelectorAll('#mantra-pal .zp-row')].map(r => ({
  kind: [...r.querySelector('.zp-kind')?.classList ?? []].find(c => c.startsWith('k-'))?.slice(2),
  title: r.querySelector('.zp-title')?.textContent, cur: r.classList.contains('cur') }))""")
def page(title): return "data:text/html," + f"<title>{title}</title><h1>{title}</h1>"

PLACES = "const { PlacesUtils } = ChromeUtils.importESModule('resource://gre/modules/PlacesUtils.sys.mjs');"
ex("window.__m4Sel = gBrowser.selectedTab")
SERP = _aex("return (await ChromeUtils.importESModule('moz-src:///toolkit/components/search/SearchService.sys.mjs').SearchService.getDefault()).getSubmission('m6 zebra query').uri.spec")
HIST = ["https://m6-fixit.example/sink", SERP]
try:
    _aex(PLACES + """const v = d => [{ date: new Date(Date.now() - d) }, { date: new Date(Date.now() - d - 1000) }];
await PlacesUtils.history.insertMany([
  { url: %s, title: 'M6 how to fix the sink', visits: v(60000) },
  { url: %s, title: 'm6 zebra query - Search', visits: v(120000) }]);""" % (json.dumps(HIST[0]), json.dumps(SERP)))
    ex(f"window.__m4z = gBrowser.addTrustedTab({json.dumps(page('M4 Zebra notes'))})")
    ex(f"window.__m4m = gBrowser.addTrustedTab({json.dumps(page('M4 Mattermost is an open source platform for secure collaboration'))})")
    ex("gBrowser.selectedTab = window.__m4m"); time.sleep(0.8)

    r = rows("open source notion mail")
    check("A web search first and selected", r and r[0]["kind"] == "web" and r[0]["cur"], r[:3])
    check("A loose tab still listed below", any(x["kind"] == "tab" and "Mattermost" in x["title"] for x in r[1:]), r)

    r = rows("mattermost open")
    check("B current tab below the web search", r and r[0]["kind"] == "web" and any("Mattermost" in (x["title"] or "") for x in r[1:]), r[:3])

    r = rows("zebra notes")
    check("C whole-word match stays first", r and r[0]["kind"] == "tab" and r[0]["title"] == "M4 Zebra notes" and r[0]["cur"], r[:3])

    r = rows("zbrn")
    check("D one loose word still defaults to search", r and r[0]["kind"] == "web" and any(x["title"] == "M4 Zebra notes" for x in r[1:]), r[:3])

    r = rows("m6 how to fix")
    check("E history below the web search", r and r[0]["kind"] == "web" and any(x["title"] == "M6 how to fix the sink" for x in r[1:]), r[:3])

    r = rows("m6-fixit")
    check("F site name puts its history first", r and r[0]["kind"] == "hist" and r[0]["title"] == "M6 how to fix the sink", r[:3])

    r = rows("m6 zebra query")
    check("G old search page left out", r and r[0]["kind"] == "web" and not any("zebra query - Search" in (x["title"] or "") for x in r), r[:4])

    r = rows("zebra notes")
    before = ex("return gBrowser.tabs.length")
    act("+\ue008", "\ue007", "-\ue008"); time.sleep(1.0)
    st = ex("return { n: gBrowser.tabs.length, url: gBrowser.selectedTab.linkedBrowser.currentURI.spec, pal: !document.getElementById('mantra-pal').hidden }")
    check("H Shift+Enter searches the web", r[0]["kind"] == "tab" and st["n"] == before + 1 and not st["pal"] and "zebra" in st["url"] and "notes" in st["url"], (st, r[:2]))
    if st["n"] == before + 1: ex("gBrowser.removeTab(gBrowser.selectedTab)")
finally:
    close_all()
    _aex(PLACES + f"await PlacesUtils.history.remove({json.dumps(HIST)});")
    ex("for (const t of [...gBrowser.tabs]) if (t.label.startsWith('M4 ')) gBrowser.removeTab(t)")
    ex("if (window.__m4Sel?.isConnected) gBrowser.selectedTab = window.__m4Sel")
    print(f"{sum(results)}/{len(results)} passed")
