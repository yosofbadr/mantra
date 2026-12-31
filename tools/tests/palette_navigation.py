"""Exercise the palette with real keystrokes in the isolated Zen profile."""
import json
import os
import sys
from urllib.parse import quote

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from harness import *
from harness import _aex

CONFIG = "ChromeUtils.importESModule('chrome://sine/content/mantra/config.sys.mjs')"
PLACES = "const { PlacesUtils } = ChromeUtils.importESModule('resource://gre/modules/PlacesUtils.sys.mjs');"
HISTORY_URL = "https://m13-qzbb.example/notes"
TARGET = "about:blank"
failures = []


def check(label, actual, expected):
    if actual != expected:
        failures.append(label)
    print(("PASS " if actual == expected else "FAIL ") + label,
          "" if actual == expected else f"got {actual!r}, expected {expected!r}", flush=True)


def press(key):
    act("+" + META, key, "-" + META)
    time.sleep(0.15)


def query(text):
    act(*text)
    time.sleep(0.35)


def rows():
    return ex("""return [...document.querySelectorAll('#mantra-pal:not([hidden]) .zp-row')].map(row => ({
      title: row.querySelector('.zp-title').textContent,
      kind: row.querySelector('.zp-kind').textContent,
      selected: row.classList.contains('cur'),
    }));""")


def selected():
    return next((row["title"] for row in rows() if row["selected"]), None)


def close_search():
    for _ in range(5):
        if not ex("""return document.querySelector('#mantra-pal:not([hidden])') !== null || gURLBar.focused;"""):
            break
        act(ESC)
        time.sleep(0.05)
    ex("gBrowser.selectedBrowser.focus()")


saved = _aex(f"try {{ return await IOUtils.readUTF8({CONFIG}.configPath()); }} catch {{ return null; }}")
ex("window.__m13Original = gBrowser.selectedTab; window.__m13Tabs = [];")
try:
    _aex(f"await {CONFIG}.setConfigValue('newTab', 'mantra')")
    _aex(PLACES + f"""await PlacesUtils.history.insert({{
      url: {json.dumps(HISTORY_URL)}, title: 'M13 Qzbb history',
      visits: [{{ date: new Date(Date.now() - 10000) }}],
    }});""")
    for title in ("M13 Qzbb Alpha", "M13 Qzbb Beta", "M13 Dialogic"):
        url = "data:text/html," + quote(f"<title>{title}</title>")
        ex(f"window.__m13Tabs.push(gBrowser.addTrustedTab({json.dumps(url)}))")
    ex("gBrowser.selectedTab = window.__m13Tabs[0]; gBrowser.selectedBrowser.focus()")
    time.sleep(0.5)

    cmdk()
    time.sleep(0.15)
    query("qzb")
    press("a")
    check("Cmd+A selects the whole query and leaves the tabs unmarked", ex("""
      const p = document.getElementById('mantra-pal');
      const input = p.querySelector('.zp-input');
      return [input.selectionStart, input.selectionEnd, p.querySelectorAll('.zp-row.marked').length];
    """), [0, 3, 0])
    close_search()

    cmdk()
    time.sleep(0.15)
    query("qzb")
    for _ in range(10):
        if selected() == "M13 Qzbb history":
            break
        act(DOWN)
    check("History fixture is selected before editing", selected(), "M13 Qzbb history")
    query("b")
    check("Typing keeps the selected history result", selected(), "M13 Qzbb history")
    close_search()

    cmdk()
    time.sleep(0.15)
    query("dilo")
    check("Loose palette match leaves search selected", next(
        (row["kind"] for row in rows() if row["selected"]), None), "web")
    close_search()

    press("t")
    query("dilo")
    check("Cmd+T uses address-bar matching for random text", [row["kind"] for row in rows()], ["web"])
    close_search()

    press("t")
    query("qzbb histor")
    check("Cmd+T ranks matching history below web search",
          [(row["kind"], row["selected"]) for row in rows()], [("web", True), ("hist", False)])
    act(DOWN)
    query("y")
    check("Typing keeps the selected native history result", selected(), "M13 Qzbb history")
    close_search()

    before = ex("return gBrowser.tabs.length")
    press("t")
    act(*TARGET, ENTER)
    time.sleep(0.45)
    check("Cmd+T commits in a new tab", ex("return gBrowser.tabs.length"), before + 1)
    if ex("return gBrowser.tabs.length") == before + 1:
        ex("window.__m13Tabs.push(gBrowser.selectedTab)")

    ex("gBrowser.selectedTab = window.__m13Tabs[0]; gBrowser.selectedBrowser.focus()")
    full_url = "https://example.com/owner/repo?tab=1#top"
    ex(f"gURLBar.setURI({{ uri: Services.io.newURI({json.dumps(full_url)}) }}); gBrowser.selectedBrowser.focus()")
    before = ex("return gBrowser.tabs.length")
    press("l")
    opened = wait_until("return document.getElementById('mantra-pal')?.hidden === false", 3)
    check("Cmd+L opens Mantra", opened, True)
    if opened:
        check("Cmd+L shows and selects the full URL when Zen trims the bar", ex("""
          const input = document.querySelector('#mantra-pal .zp-input');
          return [input.value, input.selectionStart, input.selectionEnd];
        """), [full_url, 0, len(full_url)])
        press("a")
        query(TARGET)
        act(ENTER)
        time.sleep(0.45)
        check("Cmd+L navigates the current tab", ex("""return [
          gBrowser.tabs.length, gBrowser.selectedTab === window.__m13Tabs[0],
          gBrowser.selectedBrowser.currentURI.spec];"""), [before, True, TARGET])
        press("l")
        opened_blank = wait_until("return document.getElementById('mantra-pal')?.hidden === false", 3)
        check("Cmd+L stays empty on about:blank", ex("""
          return document.querySelector('#mantra-pal .zp-input')?.value;
        """) if opened_blank else None, "")
        close_search()

    _aex(f"await {CONFIG}.setConfigValue('newTab', 'zen')")
    press("l")
    check("The Zen setting restores its location bar", ex("""
      return [gURLBar.focused, document.getElementById('mantra-pal')?.hidden];
    """), [True, True])
finally:
    close_search()
    ex("""for (const t of window.__m13Tabs) if (t.isConnected) gBrowser.removeTab(t, {skipSessionStore: true});
          if (window.__m13Original?.isConnected) gBrowser.selectedTab = window.__m13Original;
          delete window.__m13Tabs; delete window.__m13Original;""")
    _aex(PLACES + f"await PlacesUtils.history.remove({json.dumps(HISTORY_URL)});")
    restore = ("await IOUtils.remove(p, {ignoreAbsent: true});" if saved is None
               else f"await IOUtils.writeUTF8(p, {json.dumps(saved)});")
    _aex(f"const p = {CONFIG}.configPath(); {restore} await {CONFIG}.loadConfig();")

sys.exit(bool(failures))
