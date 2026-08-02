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
def ex(js): return m.cmd("WebDriver:ExecuteScript", {"script": js, "args": []})["value"]
def act(*steps, release=True):
    a = []
    for s in steps:
        if isinstance(s, int): a.append({"type":"pause","duration":s})
        elif len(s) > 1 and s[0] == "+": a.append({"type":"keyDown","value":s[1:]})
        elif len(s) > 1 and s[0] == "-": a.append({"type":"keyUp","value":s[1:]})
        else: a += [{"type":"keyDown","value":s},{"type":"keyUp","value":s}]
    m.cmd("WebDriver:PerformActions", {"actions":[{"type":"key","id":"kb","actions":a}]})
    if release: m.cmd("WebDriver:ReleaseActions", {})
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

# Another key extension: off while a test runs, then back to how it was before. It is
# retired in the test profile (disabled), so normally it stays off.
SK_ID = "key-extension@example.invalid"
_sk_before = []
def _aex(js):
    return m.cmd("WebDriver:ExecuteAsyncScript", {"script": "const done = arguments[arguments.length - 1];\n(async () => {" + js + "})().then(done, e => done('ERR ' + e));", "args": []})["value"]
def key_extension(on):
    get = f"""const {{ AddonManager }} = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
    const a = await AddonManager.getAddonByID("{SK_ID}");"""
    if not on:
        _sk_before.append(_aex(get + " return !!a && a.isActive;"))
        _aex(get + " if (a) await a.disable();")
    elif _sk_before and _sk_before[0] is True:
        _aex(get + " if (a) await a.enable();")

compact = "return document.documentElement.getAttribute('zen-compact-mode')"
st = "return {chord: mantra.chordActive, tab: gBrowser.tabs.indexOf(gBrowser.selectedTab), focus: (document.commandDispatcher.focusedElement||document.activeElement)?.localName}"
META=""; ESC=""; ENTER=""; DOWN=""
def cmdk(): act("+"+META, "k", "-"+META)
state = """const p = document.getElementById('zl-pal'); const f = document.commandDispatcher.focusedElement;
return {open: p ? !p.hidden : null, cls: p?.className, focus: f?.className || f?.localName, value: p?.querySelector('.zp-input')?.value,
 rows: p ? [...p.querySelectorAll('.zp-row')].slice(0, 8).map(r => (r.classList.contains('cur') ? '>' : ' ') + r.querySelector('.zp-kind').textContent + ' | ' + r.querySelector('.zp-title').textContent + ' | ' + (r.querySelector('.zp-acc')?.textContent||'')) : [],
 secs: p ? [...p.querySelectorAll('.zp-sec')].map(s => s.textContent) : [], acts: p && !p.querySelector('.zp-acts').hidden ? [...p.querySelectorAll('.zp-act')].map(a => a.textContent) : null,
 foot: p?.querySelector('.zp-foot')?.textContent, tabs: gBrowser.tabs.length, sel: gBrowser.selectedTab.label}"""
def show(tag): print(tag, json.dumps(ex(state), ensure_ascii=False, indent=0)); 
def shot(name):
    png = m.cmd("WebDriver:TakeScreenshot", {"full": False})["value"]; open(os.path.join(SHOTS, f"{name}.png"),"wb").write(base64.b64decode(png)); print("shot", name)

