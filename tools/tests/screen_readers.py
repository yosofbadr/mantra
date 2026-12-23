"""What a screen reader hears, read from Firefox's own accessibility tree.
A: the palette's field is a search box with a list. The row you are on is
   the active one, and its name says what it is.
B: arrows move the screen reader too. Typing says when nothing matches.
C: the actions panel works the same way.
D: folder rows say if they are open.
E: a live list doesn't read the same row again on every redraw.
F: messages, the chord menu, settings, the cheat sheet and browse mode speak.
Test profile only, runs in the background. No network."""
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
def typ(text, wait=0.6):
    act(*list(text)); time.sleep(wait)
CONFIG = "ChromeUtils.importESModule('chrome://sine/content/mantra/config.sys.mjs')"

# The accessibility service, and a log of what it reports: rows that get the
# screen reader's focus, and text put into an alert.
ex("""window.__a11y = Cc['@mozilla.org/accessibilityService;1'].getService(Ci.nsIAccessibilityService);
window.__heard = [];
window.__name = a => { try { return a.name; } catch { return null; } };
window.__listen = { observe(subject) {
  const e = subject.QueryInterface(Ci.nsIAccessibleEvent);
  const node = e.DOMNode;
  if (!node) return;
  if (e.eventType === Ci.nsIAccessibleEvent.EVENT_FOCUS) window.__heard.push(['focus', window.__name(e.accessible)]);
  if (e.eventType === Ci.nsIAccessibleEvent.EVENT_ALERT) window.__heard.push(['say', node.textContent || node.firstChild?.getAttribute('aria-label')]);
} };
Services.obs.addObserver(window.__listen, 'accessible-event');""")
time.sleep(0.5)

def heard(kind=None):
    out = ex("const h = window.__heard; window.__heard = []; return h")
    return [text for k, text in out if kind in (None, k)]
FIELD = """const el = document.querySelector(%s);
const a = el && window.__a11y.getAccessibleFor(el);
if (!a) return null;
const id = el.getAttribute('aria-activedescendant');
const row = id && document.getElementById(id);
const r = row && window.__a11y.getAccessibleFor(row);
const states = x => { const s = {}, e = {}; x.getState(s, e); return [...window.__a11y.getStringStates(s.value, e.value)]; };
return { role: window.__a11y.getStringRole(a.role), name: a.name, states: states(a),
  row: r && { role: window.__a11y.getStringRole(r.role), name: r.name, states: states(r), cur: row.classList.contains('cur'),
    list: window.__a11y.getStringRole(r.parent.role), listName: r.parent.name } };"""
def field(selector): return ex(FIELD % json.dumps(selector)) or {}
def row(selector): return field(selector).get("row") or {}
INPUT, ACTS = "#mantra-pal .zp-input", "#mantra-pal .zp-acts-input"

saved = _aex(f"try {{ return await IOUtils.readUTF8({CONFIG}.configPath()); }} catch {{ return null; }}")
ex("window.__srSel = gBrowser.selectedTab")
try:
    ex("""window.__srTabs = ['SR One', 'SR Two', 'SR Three'].map(t => gBrowser.addTrustedTab('data:text/html,<title>' + t + '</title>x', { inBackground: true }));
      gBrowser.selectedTab = window.__srTabs[0]; gBrowser.selectedBrowser.focus();"""); time.sleep(0.6)

    heard(); cmdk(); time.sleep(0.6)
    f = field(INPUT)
    check("A the field is a combo box with a name", "combobox" in f.get("role", "") and f.get("name"), f)
    typ("sr t")
    r = row(INPUT)
    check("A the current row is a list option", r.get("role") == "listbox option" and r.get("list") == "listbox" and r.get("listName"), r)
    check("A it is the row you see selected", r.get("cur") and "selected" in r.get("states", []), r)
    check("A its name has the title and the kind", r.get("name", "").startswith("SR T") and "Tab" in r["name"], r)
    check("A nothing unnamed or doubled", "undefined" not in r.get("name", "undefined") and "null" not in r["name"], r)

    heard(); keys(DOWN)
    r2 = row(INPUT)
    check("B Down moves the screen reader to the next row", r2.get("name") and r2["name"] != r.get("name") and r2["name"] in heard("focus"), r2)
    check("B only one row is selected", ex("return document.querySelectorAll('#mantra-pal .zp-list [aria-selected=true]').length") == 1)
    check("B every row in the list is an option with a name", ex("""return [...document.querySelectorAll('#mantra-pal .zp-row')].every(r =>
      r.getAttribute('role') === 'option' && window.__a11y.getAccessibleFor(r)?.name)"""))

    keys(ESC); keys(ESC)
    ex("mantra.run('find.tabs')"); time.sleep(0.5)
    heard(); typ("zzqqxxzzqq")
    f = field(INPUT)
    said = heard("say")
    check("B it says when nothing matches", any("othing" in (s or "") or "No " in (s or "") for s in said), (said, f))
    check("B and there is no active row", not f.get("row"), f)
    for _ in range(4): keys(ESC, wait=0.2)

    cmdk(); time.sleep(0.4); typ("sr two"); keys("+" + META, "k", "-" + META, wait=0.6)
    f = field(ACTS); r = f.get("row") or {}
    check("C the actions field says whose actions they are", "SR Two" in (f.get("name") or ""), f)
    check("C the first action is the active row", r.get("role") == "listbox option" and r.get("name") and "selected" in r.get("states", []), f)
    heard(); keys(DOWN)
    r2 = row(ACTS)
    check("C Down moves to the next action", r2.get("name") != r.get("name") and r2.get("name") in heard("focus"), r2)
    for _ in range(4): keys(ESC, wait=0.2)

    _aex(f"await {CONFIG}.setConfigValue('newTab', 'mantra')")
    ex("""window.__srFolder = gZenFolders.createFolder([window.__srTabs[2]], { label: 'SR Folder', renameFolder: false });"""); time.sleep(0.5)
    act("+" + META, "t", "-" + META); time.sleep(0.4); keys(DOWN)
    name = lambda: ex("""const r = [...document.querySelectorAll('#mantra-pal .zp-row')].find(r => r.querySelector('.zp-title')?.textContent === 'SR Folder');
      return r ? window.__a11y.getAccessibleFor(r)?.name : null""") or ""
    check("D an open folder says so", "SR Folder" in name() and "open" in name(), name())
    ex("window.__srFolder.collapsed = true; ")
    for _ in range(4): keys(ESC, wait=0.2)
    act("+" + META, "t", "-" + META); time.sleep(0.4); keys(DOWN)
    check("D a closed folder says so", "SR Folder" in name() and "closed" in name(), name())
    for _ in range(4): keys(ESC, wait=0.2)

    ex("mantra.run('window.tasks')"); time.sleep(2)
    keys(DOWN); live = row(INPUT); heard(); time.sleep(5)
    again = heard("focus")
    check("E the task list has an active row", live.get("name"), live)
    check("E and it isn't read again on every redraw", len(again) == 0, (live.get('name'), again))
    for _ in range(4): keys(ESC, wait=0.2)

    heard(); ex("mantra.run('mantra.theme')"); time.sleep(0.5)
    said = heard("say"); check("F a message is spoken", any("theme" in (s or "").lower() for s in said), said)
    ex("mantra.run('mantra.theme')"); time.sleep(0.3)
    heard(); act("+" + META, ".", "-" + META); time.sleep(1.2)
    said = heard("say"); check("F the chord menu is spoken", any("Tabs" in (s or "") for s in said), said)
    keys(ESC)

    heard(); ex("mantra.run('mantra.settings')"); time.sleep(0.6)
    S = "#mantra-settings .zs-body"
    r = row(S)
    check("F settings: the row says its name and value", r.get("role") == "listbox option" and ":" in (r.get("name") or "") and "selected" in r["states"], field(S))
    heard(); keys(DOWN)
    r2 = row(S); check("F settings: Down reads the next one", r2.get("name") != r.get("name") and r2.get("name") in heard("focus"), r2)
    keys(ESC)

    ex("mantra.run('mantra.cheatsheet')"); time.sleep(0.6); heard(); typ("close tab")
    said = heard("say"); check("F the cheat sheet says how many shortcuts match", any("shortcut" in (s or "") for s in said), said)
    keys(ESC); keys(ESC)

    ex("gBrowser.selectedTab = window.__srTabs[0]"); time.sleep(0.3)
    heard(); ex("mantra.run('sidebar.browse')"); time.sleep(0.6)
    said = heard("say"); check("F browse mode says the tab it starts on", any("SR One" in (s or "") for s in said), said)
    typ("k"); said = heard("say")
    check("F and each tab you move to, once", len(said) == 1 and "SR One" not in said[0], said)
    keys(ESC)
finally:
    ex("""Services.obs.removeObserver(window.__listen, 'accessible-event');
      gBrowser.selectedTab = window.__srSel?.isConnected ? window.__srSel : gBrowser.tabs[0];
      window.__srFolder?.delete?.(); gBrowser.removeTabs(window.__srTabs.filter(t => t.isConnected));
      delete window.__a11y; delete window.__listen; delete window.__heard; delete window.__name;""")
    if saved is None: _aex(f"await IOUtils.remove({CONFIG}.configPath(), {{ignoreAbsent: true}}); await {CONFIG}.loadConfig()")
    else: _aex(f"await IOUtils.writeUTF8({CONFIG}.configPath(), {json.dumps(saved)}); await {CONFIG}.loadConfig()")
print(f"{sum(results)}/{len(results)} passed")
sys.exit(0 if all(results) else 1)
