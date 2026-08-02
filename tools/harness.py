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
        elif s[0] == "+": a.append({"type":"keyDown","value":s[1:]})
        elif s[0] == "-": a.append({"type":"keyUp","value":s[1:]})
        else: a += [{"type":"keyDown","value":s},{"type":"keyUp","value":s}]
    m.cmd("WebDriver:PerformActions", {"actions":[{"type":"key","id":"kb","actions":a}]})
    if release: m.cmd("WebDriver:ReleaseActions", {})
# Never bring the test window to the front: the user keeps working in other
# apps. focusmanager.testmode (set in the test profile's user.js, and here
# in case it is missing) makes the window act as focused so keys reach it.
m.cmd("WebDriver:ExecuteScript", {"script": "Services.prefs.setBoolPref('focusmanager.testmode', true)", "args": []})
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

