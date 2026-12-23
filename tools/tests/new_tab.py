"""New tab opens the palette: ⌘T opens Mantra's palette instead of Zen's
floating search, ⌘T again closes it, and Enter on an address opens it in a
new tab. With "newTab": "zen", ⌘T shows Zen's search again. Also checks that the
clean theme opens as a bare bar, ↓ lists the current workspace's tabs, and
> opens command search. Keyboard selection ignores a stationary pointer.
Test profile only, runs in the background. The page comes from a local
server on 127.0.0.1. Keeps mantra.json as it was and closes only its tab."""
import os, sys, tempfile, subprocess, socket
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from harness import *

def aex(js):
    return m.cmd("WebDriver:ExecuteAsyncScript", {"script": "const done = arguments[arguments.length - 1];\n(async () => {" + js + "})().then(done, e => done('ERR ' + e));", "args": []})["value"]

results = []
def check(name, ok, detail=""):
    ok = bool(ok); results.append(ok)
    print(("PASS " if ok else "FAIL ") + name, "" if ok else detail, flush=True)

CONFIG = "ChromeUtils.importESModule('chrome://sine/content/mantra/config.sys.mjs')"
def set_config(name, value):
    aex(f"await {CONFIG}.setConfigValue('{name}', {json.dumps(value)})"); time.sleep(0.4)
def pal_open(): return ex("const p = document.getElementById('mantra-pal'); return !!p && !p.hidden")
def zen_search(): return ex("return gURLBar.hasAttribute('zen-newtab')")
def tabs(): return ex("return gBrowser.tabs.length")
def new_tab(): act("+" + META, "t", "-" + META); time.sleep(0.6)
def chip():
    return ex("""const scope = document.querySelector('#mantra-pal:not([hidden]) .zp-scope');
      return scope && !scope.hidden ? scope.textContent : '';""")
def move_pointer(index):
    ex(f"""const row = document.querySelector('#mantra-pal .zp-row[data-index="{index}"]');
    row.scrollIntoView({{ block: "nearest" }});
    const rect = row.getBoundingClientRect();
    window.__i1Pointer = [rect.left + 50, rect.top + rect.height / 2];
    window.synthesizeMouseEvent('mousemove', ...window.__i1Pointer, {{}}, {{ toWindow: true }});""")
    time.sleep(0.15)

def highlighted():
    return ex("""return [...document.querySelectorAll('#mantra-pal .zp-row')].filter(row =>
      getComputedStyle(row).backgroundColor !== 'rgba(0, 0, 0, 0)').map(row => Number(row.dataset.index));""")

root = tempfile.mkdtemp(prefix="mantra-i1-")
open(os.path.join(root, "n.html"), "w").write("<meta charset=utf-8><title>I1 new</title>new")
sock = socket.socket(); sock.bind(("127.0.0.1", 0)); PORT = sock.getsockname()[1]; sock.close()
server = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT), "--bind", "127.0.0.1", "--directory", root],
                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(0.8)
saved_config = aex(f"try {{ return await IOUtils.readUTF8({CONFIG}.configPath()); }} catch {{ return null; }}")
ex("window.__i1Sel = gBrowser.selectedTab; gBrowser.selectedBrowser.focus()")
try:
    set_config("newTab", "mantra")
    ex("""window.__i1Local = Array.from({ length: 7 }, (_, i) =>
      gBrowser.addTrustedTab('data:text/html,<title>I1 local ' + i + '</title>', { inBackground: true }));
    window.__i1Away = gBrowser.addTrustedTab('data:text/html,<title>I1 away</title>', { inBackground: true });
    const other = gZenWorkspaces.getWorkspaces().find(ws => ws.uuid !== gZenWorkspaces.activeWorkspace);
    if (other) gZenWorkspaces.moveTabsToWorkspace([window.__i1Away], other.uuid);""")
    wait_titles("I1 away", *(f"I1 local {i}" for i in range(7))); time.sleep(0.6)
    before = tabs()
    new_tab()
    check("A ⌘T opens the palette", pal_open())
    check("A no tab opened yet, Zen's search stays shut", tabs() == before and not zen_search(), (tabs(), before, zen_search()))
    check("A the search box has focus", ex("return document.commandDispatcher.focusedElement?.classList.contains('zp-input')"))

    check("B opens as a bare bar", ex("return document.getElementById('mantra-pal').hasAttribute('compact')"))
    act(DOWN); time.sleep(0.4)
    rows = ex("""return [...document.querySelectorAll('#mantra-pal .zp-row')].slice(0, 6).map(r => {
      const cs = getComputedStyle(r); return [cs.display, r.getBoundingClientRect().height]; })""")
    check("B ↓ shows one-line rows 40px high", rows and all(d == "flex" and h == 40 for d, h in rows), rows)
    size = ex("return getComputedStyle(document.querySelector('#mantra-pal .zp-title') || document.body).fontSize")
    check("B row titles are 14px", size == "14px", size)
    titles = ex("return [...document.querySelectorAll('#mantra-pal .zp-row .zp-title')].map(node => node.textContent)")
    check("B all seven local tabs are listed", all(f"I1 local {i}" in titles for i in range(7)), titles)
    check("B tabs in the other workspace are excluded", "I1 away" not in titles, titles)
    check("B every result is a tab", ex("""
      return [...document.querySelectorAll('#mantra-pal .zp-row')].every(row => row.querySelector('.k-tab'));
    """))
    move_pointer(1)
    check("B moving the pointer selects a row", highlighted() == [1], highlighted())
    act(DOWN)
    check("B only the keyboard selection is highlighted", highlighted() == [2], highlighted())
    ex("window.synthesizeMouseEvent('mousemove', ...window.__i1Pointer, {}, { toWindow: true });")
    check("B a pointer event at the same position keeps the keyboard selection", highlighted() == [2], highlighted())
    move_pointer(3)
    check("B moving the pointer again selects its row", highlighted() == [3], highlighted())
    ex("window.synthesizeMouseEvent('mousemove', 2, 2, {}, { toWindow: true }); delete window.__i1Pointer;")

    new_tab()
    check("C ⌘T again closes it", not pal_open() and tabs() == before, (pal_open(), tabs()))

    new_tab()
    act(DOWN)
    if "I1 local 6" in titles:
        selected = ex("return Number(document.querySelector('#mantra-pal .zp-row.cur').dataset.index)")
        offset = titles.index("I1 local 6") - selected
        act(*([DOWN if offset >= 0 else "\ue013"] * abs(offset)), ENTER)
        time.sleep(0.3)
        check("C Enter switches to the workspace tab", ex("return gBrowser.selectedTab === window.__i1Local[6]") and tabs() == before)
        new_tab()

    act(DOWN)
    act(*"I1 away")
    check("D workspace search excludes another workspace", ex("""
      return document.querySelector('#mantra-pal .zp-empty')?.textContent === 'No matching tabs in this workspace.';
    """))
    act(ESC)
    check("D Escape clears the workspace filter", ex("""
      return document.querySelector('#mantra-pal')?.hasAttribute('workspace-tree') &&
        document.querySelector('#mantra-pal .zp-input')?.value === '';
    """))
    act(ESC)
    check("D Escape from the empty workspace list returns to address search", ex("""
      return document.querySelector('#mantra-pal:not([hidden])')?.hasAttribute('compact');
    """))
    act(DOWN, *"I1 local 4")
    check("D workspace search shows the matching tab", ex("""
      const rows = [...document.querySelectorAll('#mantra-pal .zp-row')];
      return rows.length === 1 && rows[0].querySelector('.zp-title').textContent === 'I1 local 4';
    """))
    act(ENTER); time.sleep(0.3)
    check("D Enter switches to the matching tab without opening another", not pal_open() and tabs() == before and
          ex("return gBrowser.selectedTab === window.__i1Local[4]"))

    new_tab()
    act(*f"127.0.0.1:{PORT}/n.html"); time.sleep(0.8)
    act(ENTER); time.sleep(1.5)
    label = ex("return gBrowser.selectedTab.label")
    check("D Enter opens the address in a new, selected tab", tabs() == before + 1 and label == "I1 new" and not pal_open(), (tabs(), label))

    ex("""window.__i1DevPrincipal = Services.scriptSecurityManager.createContentPrincipal(gBrowser.currentURI, {});
    window.__i1DevPermission = Services.perms.getPermissionObject(window.__i1DevPrincipal, 'zen-developer-mode', true);""")
    was_dev = ex("return gBrowser.selectedTab.hasAttribute('zen-developer-mode')")
    for query, expected in [("developermod", not was_dev), ("developer mode", was_dev)]:
        new_tab()
        act(*query); time.sleep(0.4)
        found = ex("return document.querySelector('#mantra-pal .zp-row.cur .zp-title')?.textContent")
        check(f"D {query} selects the Developer Mode command", found == "Toggle Developer Mode", found)
        if found == "Toggle Developer Mode":
            act(ENTER); time.sleep(0.3)
            check("D Enter changes the Developer Mode toolbar for this site",
                  not pal_open() and tabs() == before + 1 and
                  ex("return gBrowser.selectedTab.hasAttribute('zen-developer-mode')") == expected)
        else:
            act(ESC); act(ESC)

    new_tab()
    act(">")
    check("E > shows the command list", ex("""
      const p = document.querySelector('#mantra-pal');
      return p.querySelector('.zp-scope').textContent === 'Commands' && !!p.querySelector('.k-cmd');
    """))
    act(ESC); time.sleep(0.2)
    check("E Escape returns to the empty address bar", pal_open() and ex("""
      const p = document.querySelector('#mantra-pal');
      return p.hasAttribute('compact') && p.querySelector('.zp-scope').hidden;
    """))
    act(*">list open tabs"); time.sleep(0.3)
    check("E typing finds the command", ex("""
      return document.querySelector('#mantra-pal .zp-row.cur .zp-title')?.textContent === 'List open tabs';
    """))
    act(ENTER); time.sleep(0.3)
    check("E Enter runs the command without opening a tab", pal_open() and tabs() == before + 1 and ex("""
      return document.querySelector('#mantra-pal .zp-scope').textContent === 'Tabs';
    """))
    act(ESC); act(ESC)

    new_tab()
    act("y", "\ue004", *"i1 site probe"); time.sleep(0.4)
    check("F y then Tab enters YouTube search", chip() == "YouTube", chip())
    check("F the typed text searches YouTube", ex("""
      return document.querySelector('#mantra-pal .zp-row.cur .zp-title')?.textContent === 'Search YouTube for "i1 site probe"';
    """))
    act(ESC); act(ESC); act(ESC)

    act("+" + META, "l", "-" + META); time.sleep(0.3)
    act("y", " "); time.sleep(0.3)
    check("F y then Space also enters YouTube search from ⌘L", chip() == "YouTube", chip())
    check("F site search from ⌘L keeps the current-tab destination", ex("""
      return document.querySelector('#mantra-pal .zp-row.cur .zp-title')?.textContent === 'Open YouTube' &&
        document.querySelector('#mantra-pal .zp-primary')?.textContent.includes('in this tab');
    """))
    act(ESC); act(ESC); act(ESC)

    new_tab()
    act(*"settings"); time.sleep(0.4)
    found_settings = ex("""
      return [...document.querySelectorAll('#mantra-pal .zp-row .zp-title')].slice(0, 2).map(row => row.textContent);
    """)
    check("G plain settings shows Zen and Mantra Settings before web results",
          found_settings == ["Zen Settings", "Mantra Settings"], found_settings)
    if found_settings[0:1] == ["Zen Settings"]:
        ex("window.__i1BeforeSettings = gBrowser.selectedTab")
        act(ENTER); time.sleep(0.6)
        check("G Enter opens Zen Settings", ex("return gBrowser.currentURI.spec.startsWith('about:preferences')"))
        ex("""if (gBrowser.selectedTab !== window.__i1BeforeSettings &&
          gBrowser.currentURI.spec.startsWith('about:preferences')) {
          gBrowser.removeTab(gBrowser.selectedTab, { skipSessionStore: true });
        }
        delete window.__i1BeforeSettings;""")
    else:
        act(ESC); act(ESC)

    new_tab()
    act(*"mantra settings"); time.sleep(0.4)
    mantra_settings = ex("""
      return document.querySelector('#mantra-pal .zp-row.cur .zp-title')?.textContent === 'Mantra Settings';
    """)
    check("G mantra settings selects the Mantra Settings command", mantra_settings)
    if mantra_settings:
        act(ENTER)
        check("G Enter opens Mantra Settings", ex("return !!document.querySelector('#mantra-settings:not([hidden])')"))
    act(ESC); act(ESC)

    set_config("newTab", "zen")
    new_tab()
    check("F with newTab zen, ⌘T shows Zen's search", zen_search() and not pal_open(), (zen_search(), pal_open()))
    act(ESC); time.sleep(0.6)
    check("F Esc closes Zen's search", not zen_search())
finally:
    if pal_open(): act(ESC); act(ESC)
    if zen_search(): act(ESC)
    ex("""const principal = window.__i1DevPrincipal, permission = window.__i1DevPermission;
      if (permission) Services.perms.addFromPrincipal(principal, permission.type,
        permission.capability, permission.expireType, permission.expireTime);
      else if (principal) Services.perms.removeFromPrincipal(principal, 'zen-developer-mode');
      delete window.__i1DevPrincipal; delete window.__i1DevPermission;""")
    ex("""for (const t of [...(window.__i1Local ?? []), window.__i1Away, ...gBrowser.tabs]) {
      if (t?.isConnected && /^I1 (local |away$|new$)/.test(t.label)) gBrowser.removeTab(t, { skipSessionStore: true });
    }
    delete window.__i1Local; delete window.__i1Away;""")
    if saved_config is None:
        aex(f"await IOUtils.remove({CONFIG}.configPath(), {{ignoreAbsent: true}}); await {CONFIG}.loadConfig()")
    else:
        aex(f"await IOUtils.writeUTF8({CONFIG}.configPath(), {json.dumps(saved_config)}); await {CONFIG}.loadConfig()")
    ex("if (window.__i1Sel?.isConnected) gBrowser.selectedTab = window.__i1Sel")
    server.terminate()
    print(f"{sum(results)}/{len(results)} passed")
sys.exit(not all(results))
