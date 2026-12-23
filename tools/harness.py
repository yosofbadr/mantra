"""Shared helpers for Mantra's Marionette tests. Test profile only, localhost only.

Start the test instance with tools/restart.sh first. Every test does
`from harness import *` and gets: m (session), ex(js), act(*keys), cmdk(),
show(tag), shot(name), and the key constants META, ESC, ENTER, DOWN.
"""
import os, sys, json, base64
HERE = os.path.dirname(os.path.abspath(__file__))
SHOTS = os.path.join(HERE, "shots"); os.makedirs(SHOTS, exist_ok=True)
sys.path.insert(0, HERE)
import time, subprocess
from mn import session
m = session("chrome")
def ex(js):
    value = m.cmd("WebDriver:ExecuteScript", {"script": js, "args": []})["value"]
    if "addTrustedTab(" in js: _wait_for_pages()
    return value
# Remembers the data: pages that tests open, so ex() can wait until they have
# loaded. On a busy computer that takes much longer than a fixed pause.
_WATCH_PAGES = """if (window.__testPages) return;
window.__testPages = new Map();
const open = gBrowser.addTrustedTab;
gBrowser.addTrustedTab = function (url, options) {
  const tab = open.call(this, url, options);
  if (String(url).startsWith('data:') && !options?.createLazyBrowser) window.__testPages.set(tab, url);
  return tab;
};"""
_LOADING = """if (!window.__testPages) return 0;
for (const tab of window.__testPages.keys()) {
  const page = tab.isConnected && !tab.hasAttribute('pending') ? tab.linkedBrowser : null;
  if (!page || (page.currentURI?.spec !== 'about:blank' && !tab.hasAttribute('busy'))) window.__testPages.delete(tab);
}
return window.__testPages.size;"""
def _wait_for_pages(timeout=20):
    end = time.time() + timeout
    while m.cmd("WebDriver:ExecuteScript", {"script": _LOADING, "args": []})["value"] and time.time() < end: time.sleep(0.05)
def act(*steps, release=True):
    a = []
    for s in steps:
        if isinstance(s, int): a.append({"type":"pause","duration":s})
        elif len(s) > 1 and s[0] == "+": a.append({"type":"keyDown","value":s[1:]})
        elif len(s) > 1 and s[0] == "-": a.append({"type":"keyUp","value":s[1:]})
        else: a += [{"type":"keyDown","value":s},{"type":"keyUp","value":s}]
    m.cmd("WebDriver:PerformActions", {"actions":[{"type":"key","id":"kb","actions":a}]})
    if release: m.cmd("WebDriver:ReleaseActions", {})
def watch_pages():
    """Makes ex() wait for pages in this window too. Call after switching to a new window."""
    m.cmd("WebDriver:ExecuteScript", {"script": _WATCH_PAGES, "args": []})
watch_pages()
# Never bring the test window to the front: the user keeps working in other
# apps. focusmanager.testmode (set in the test profile's user.js, and here
# in case it is missing) makes the window act as focused so keys reach it.
m.cmd("WebDriver:ExecuteScript", {"script": "Services.prefs.setBoolPref('focusmanager.testmode', true)", "args": []})
# Network guard: while a test runs, every request except to localhost and
# 127.0.0.1 goes to a proxy on a closed local port, so it fails. A test that
# goes wrong (say, Enter on the palette's web search row) can't reach the
# internet. The old proxy settings are put back when the test exits, and at
# the start of the next test if a test was killed first.
import atexit
_PROXY_PREFS = {"network.proxy.type": "Int", "network.proxy.http": "String", "network.proxy.http_port": "Int",
                "network.proxy.ssl": "String", "network.proxy.ssl_port": "Int", "network.proxy.no_proxies_on": "String"}
_GUARD_ON = """const P = Services.prefs; const prefs = %s;
if (!P.prefHasUserValue('mantra.test.savedProxy')) {
  const saved = {};
  for (const [name, type] of Object.entries(prefs)) saved[name] = P.prefHasUserValue(name) ? [type, P['get' + type + 'Pref'](name)] : null;
  P.setStringPref('mantra.test.savedProxy', JSON.stringify(saved));
}
P.setIntPref('network.proxy.type', 1);
P.setStringPref('network.proxy.http', '127.0.0.1'); P.setIntPref('network.proxy.http_port', 9);
P.setStringPref('network.proxy.ssl', '127.0.0.1'); P.setIntPref('network.proxy.ssl_port', 9);
P.setStringPref('network.proxy.no_proxies_on', 'localhost, 127.0.0.1');""" % json.dumps(_PROXY_PREFS)
_GUARD_OFF = """const P = Services.prefs; if (!P.prefHasUserValue('mantra.test.savedProxy')) return;
const saved = JSON.parse(P.getStringPref('mantra.test.savedProxy'));
for (const [name, value] of Object.entries(saved)) { if (value) P['set' + value[0] + 'Pref'](name, value[1]); else P.clearUserPref(name); }
P.clearUserPref('mantra.test.savedProxy');"""
m.cmd("WebDriver:ExecuteScript", {"script": _GUARD_ON, "args": []})
def _guard_off():
    try: m.cmd("WebDriver:ExecuteScript", {"script": _GUARD_OFF, "args": []})
    except Exception as e: print("network guard: couldn't restore proxy settings:", e)
atexit.register(_guard_off)

def wait_until(js, timeout=15):
    """Waits for a script to return something true. Returns the last value."""
    end = time.time() + timeout
    while True:
        value = ex(js)
        if value or time.time() > end: return value
        time.sleep(0.1)
def wait_titles(*titles, timeout=15):
    """Waits until a tab with each title exists in some workspace, so its page has loaded."""
    return wait_until(f"const all = gZenWorkspaces.allStoredTabs.map(t => t.label); return {json.dumps(titles)}.every(t => all.includes(t))", timeout)

def page_keys_on():
    """Turns on the vim keys for pages, which are off by default."""
    _aex("await ChromeUtils.importESModule('chrome://sine/content/mantra/config.sys.mjs').setConfigValue('vim', true)"); time.sleep(0.5)
def _aex(js):
    return m.cmd("WebDriver:ExecuteAsyncScript", {"script": "const done = arguments[arguments.length - 1];\n(async () => {" + js + "})().then(done, e => done('ERR ' + e));", "args": []})["value"]

compact = "return document.documentElement.getAttribute('zen-compact-mode')"
st = "return {chord: mantra.chordActive, tab: gBrowser.tabs.indexOf(gBrowser.selectedTab), focus: (document.commandDispatcher.focusedElement||document.activeElement)?.localName}"
META=""; ESC=""; ENTER=""; DOWN=""
def cmdk(): act("+"+META, "k", "-"+META)
state = """const p = document.getElementById('mantra-pal'); const f = document.commandDispatcher.focusedElement;
return {open: p ? !p.hidden : null, cls: p?.className, focus: f?.className || f?.localName, value: p?.querySelector('.zp-input')?.value,
 rows: p ? [...p.querySelectorAll('.zp-row')].slice(0, 8).map(r => (r.classList.contains('cur') ? '>' : ' ') + r.querySelector('.zp-kind').textContent + ' | ' + r.querySelector('.zp-title').textContent + ' | ' + (r.querySelector('.zp-acc')?.textContent||'')) : [],
 secs: p ? [...p.querySelectorAll('.zp-sec')].map(s => s.textContent) : [], acts: p && !p.querySelector('.zp-acts').hidden ? [...p.querySelectorAll('.zp-act')].map(a => a.textContent) : null,
 foot: p?.querySelector('.zp-foot')?.textContent, tabs: gBrowser.tabs.length, sel: gBrowser.selectedTab.label}"""
def show(tag): print(tag, json.dumps(ex(state), ensure_ascii=False, indent=0)); 
def shot(name):
    png = m.cmd("WebDriver:TakeScreenshot", {"full": False})["value"]; open(os.path.join(SHOTS, f"{name}.png"),"wb").write(base64.b64decode(png)); print("shot", name)

