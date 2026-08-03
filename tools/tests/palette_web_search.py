"""Web search row placement in the palette.
A: two or more words where some only match as scattered letters: the web
   search is the first row, the loose hit comes after it.
B: the current tab never sits above the web search, even on a full match.
C: two words that both match a tab whole: the tab stays first.
D: one word may match as scattered letters and still lead.
Test profile only, runs in the background. Tabs are data: pages."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from harness import *

results = []
def check(name, ok, detail=""):
    ok = bool(ok); results.append(ok)
    print(("PASS " if ok else "FAIL ") + name, "" if ok else detail, flush=True)
def pal_open(): return ex("const p = document.getElementById('zl-pal'); return !!p && !p.hidden")
def close_all():
    for _ in range(4):
        if not pal_open(): return
        act(ESC); time.sleep(0.25)
def rows(text):
    close_all()
    ex("gBrowser.selectedBrowser.focus()"); time.sleep(0.2)
    cmdk(); time.sleep(0.5); act(*list(text)); time.sleep(0.8)
    return ex("""return [...document.querySelectorAll('#zl-pal .zp-row')].map(r => ({
  kind: [...r.querySelector('.zp-kind')?.classList ?? []].find(c => c.startsWith('k-'))?.slice(2),
  title: r.querySelector('.zp-title')?.textContent, cur: r.classList.contains('cur') }))""")
def page(title): return "data:text/html," + f"<title>{title}</title><h1>{title}</h1>"

ex("window.__m4Sel = gBrowser.selectedTab")
try:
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
    check("D one loose word still leads", r and r[0]["kind"] == "tab" and r[0]["title"] == "M4 Zebra notes", r[:3])
finally:
    close_all()
    ex("for (const t of [...gBrowser.tabs]) if (t.label.startsWith('M4 ')) gBrowser.removeTab(t)")
    ex("if (window.__m4Sel?.isConnected) gBrowser.selectedTab = window.__m4Sel")
    print(f"{sum(results)}/{len(results)} passed")
