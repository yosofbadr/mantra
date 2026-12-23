"""Apps: popular web apps by name in the main search.
A: "slack" lists Slack first, above the web search, with its address.
B: history decides the address: the Outlook address visited last wins.
C: a word inside the name matches ("cal"), and so does an alias ("gcal").
D: one letter lists no apps.
E: an app that is open in a tab switches to that tab; the tab isn't listed
   twice.
F: the actions offer opening in a new tab.
G: the "Search shows > Apps" setting turns them off.
Test profile only, runs in the background. History visits are added
locally and removed after; no page loads."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from harness import *
import harness as h

results = []
def check(name, ok, detail=""):
    ok = bool(ok); results.append(ok)
    print(("PASS " if ok else "FAIL ") + name, "" if ok else detail, flush=True)
def view(): return ex("""const p = document.getElementById('mantra-pal');
if (!p || p.hidden) return null;
return [...p.querySelectorAll('.zp-row')].map(r => ({ title: r.querySelector('.zp-title')?.textContent,
  sub: r.querySelector('.zp-sub')?.textContent ?? '', kind: r.querySelector('.zp-kind')?.textContent ?? '' }));""")
def search(text):
    ex(f"""const p = document.getElementById('mantra-pal'); const i = p.querySelector('.zp-input');
i.value = {json.dumps(text)}; i.dispatchEvent(new Event('input', {{ bubbles: true }}));""")
    time.sleep(0.6)
    return view() or []
def titles(rows): return [r["title"] for r in rows]
def close_all():
    for _ in range(4):
        if not view(): return
        act(ESC); time.sleep(0.25)

APPS = "ChromeUtils.importESModule('chrome://sine/content/mantra/palette/apps.sys.mjs')"
CONFIG = "ChromeUtils.importESModule('chrome://sine/content/mantra/config.sys.mjs')"
OLD = "https://outlook.office.com/mail/m10"
NEW = "https://outlook.live.com/mail/0/m10"
ex("window.__m10Sel = gBrowser.selectedTab")
try:
    h._aex(f"""await PlacesUtils.history.insert({{ url: {json.dumps(OLD)}, visits: [{{ date: new Date(Date.now() - 30 * 86400000) }}] }});
await PlacesUtils.history.insert({{ url: {json.dumps(NEW)}, visits: [{{ date: new Date() }}] }});
{APPS}.forget();""")
    close_all()
    ex("gBrowser.selectedBrowser.focus()"); time.sleep(0.2)
    cmdk(); time.sleep(0.5)

    rows = search("slack")
    check("A Slack is first", rows and rows[0]["title"] == "Slack" and rows[0]["kind"] == "app", rows[:3])
    check("A it shows its address", rows and rows[0]["sub"] == "app.slack.com", rows[:1])
    web = next((i for i, r in enumerate(rows) if r["title"].startswith("Search ")), 99)
    check("A above the web search", web > 0, titles(rows))
    shot("apps")

    rows = search("outlook")
    check("B Outlook uses the address visited last", rows and rows[0]["title"] == "Outlook" and rows[0]["sub"] == "outlook.live.com", rows[:3])

    rows = search("cal")
    check("C a word in the name matches", "Google Calendar" in titles(rows), titles(rows))
    rows = search("gcal")
    check("C an alias matches", rows and rows[0]["title"] == "Google Calendar", titles(rows))

    rows = search("s")
    check("D one letter lists no apps", not any(r["kind"] == "app" for r in rows), rows[:4])

    ex("window.__m10t = gBrowser.addTrustedTab('https://app.slack.com/client/m10', { createLazyBrowser: true, inBackground: true, lazyTabTitle: 'M10 Slack' })")
    time.sleep(0.4)
    rows = search("slack")
    check("E the app row points at the open tab", rows and rows[0]["title"] == "Slack" and rows[0]["sub"].startswith("Open tab"), rows[:3])
    check("E the tab isn't listed again", "M10 Slack" not in titles(rows), titles(rows))
    act("+" + META, "k", "-" + META); time.sleep(0.4)
    labels = ex("return [...document.querySelectorAll('#mantra-pal .zp-act .zp-act-label')].map(n => n.textContent)")
    check("E its first action switches to the tab", labels and labels[0] == "Switch to tab", labels)
    act(ESC); time.sleep(0.3)
    ex("gBrowser.removeTab(window.__m10t)"); time.sleep(0.3)
    # Closing a tab closes the palette; open it again.
    if not view(): cmdk(); time.sleep(0.5)

    rows = search("trello")
    act("+" + META, "k", "-" + META); time.sleep(0.4)
    labels = ex("return [...document.querySelectorAll('#mantra-pal .zp-act .zp-act-label')].map(n => n.textContent)")
    check("F it opens in a new tab", labels and labels[0] == "Open in new tab", labels)
    act(ESC); time.sleep(0.3)

    h._aex(f"await {CONFIG}.setConfigEntry('search', 'apps', false)")
    time.sleep(0.3)
    rows = search("slack")
    check("G the setting turns them off", not any(r["kind"] == "app" for r in rows), rows[:3])
finally:
    h._aex(f"await {CONFIG}.setConfigEntry('search', 'apps', true)")
    close_all()
    h._aex(f"await PlacesUtils.history.remove([{json.dumps(OLD)}, {json.dumps(NEW)}]); {APPS}.forget();")
    ex("for (const t of [...gBrowser.tabs]) if (t.label.startsWith('M10 ')) gBrowser.removeTab(t)")
    ex("if (window.__m10Sel?.isConnected) gBrowser.selectedTab = window.__m10Sel")
    print(f"{sum(results)}/{len(results)} passed")
