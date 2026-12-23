"""Check the workspace tab tree with real Zen folders and an unloaded tab."""
import json
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from harness import META, DOWN, ENTER, ESC, act, ex, wait_titles, wait_until
from harness import _aex

CONFIG = "ChromeUtils.importESModule('chrome://sine/content/mantra/config.sys.mjs')"
failures = []


def check(label, ok, detail=""):
    print(("PASS " if ok else "FAIL ") + label, "" if ok else detail, flush=True)
    if not ok:
        failures.append(label)


def rows():
    return ex("""const list = document.querySelector('#mantra-pal .zp-list');
      let section;
      const rows = {};
      for (const node of list.children) {
        if (node.classList.contains('zp-sec')) section = node.textContent;
        const title = node.querySelector('.zp-title')?.textContent;
        if (!title?.startsWith('M14 ')) continue;
        rows[title.slice(4)] = {
          section, index: Number(node.dataset.index),
          indent: parseInt(getComputedStyle(node).paddingInlineStart),
          expanded: node.getAttribute('aria-expanded'),
          label: node.querySelector('.zp-acc').textContent,
        };
      }
      return rows;""")


def choose(title):
    index = rows().get(title, {}).get("index")
    if index is None:
        return
    selected = ex("return Number(document.querySelector('#mantra-pal .zp-row.cur').dataset.index)")
    up = "\ue013"
    step = DOWN if index >= selected else up
    act(*([step] * abs(index - selected)), ENTER)
    time.sleep(0.3)


saved = _aex(f"try {{ return await IOUtils.readUTF8({CONFIG}.configPath()); }} catch {{ return null; }}")
ex("window.__m14Start = gBrowser.selectedTab")
try:
    _aex(f"await {CONFIG}.setConfigValue('newTab', 'mantra'); await {CONFIG}.setConfigValue('theme', 'clean');")
    ex("""window.__m14Tabs = ['Ordinary', 'Pinned', 'Loaded', 'Unloaded'].map(title =>
      gBrowser.addTrustedTab('data:text/html,<title>M14 ' + title + '</title>' +
        (title === 'Pinned' ? '#m14-workspace-url' : ''), { inBackground: true }));
      window.__m14Fill = Array.from({ length: 22 }, () =>
        gBrowser.addTrustedTab('about:blank', { inBackground: true, createLazyBrowser: true }));
      gBrowser.selectedTab = window.__m14Tabs[0];
      gBrowser.selectedBrowser.focus();""")
    wait_titles("M14 Ordinary", "M14 Pinned", "M14 Loaded", "M14 Unloaded"); time.sleep(0.6)
    ex("""const [ordinary, pin, a, b] = window.__m14Tabs;
      gBrowser.pinTab(pin);
      window.__m14Outer = gZenFolders.createFolder([a, b], { label: 'M14 Outer folder', renameFolder: false });
      window.__m14Inner = gZenFolders.createFolder([b], { label: 'M14 Inner folder', insertAfter: a, renameFolder: false });
      gBrowser.discardBrowser(b);
      window.__m14Inner.collapsed = true;""")
    wait_until("return window.__m14Tabs[3].hasAttribute('pending')")
    time.sleep(0.3)

    act("+" + META, "t", "-" + META)
    time.sleep(0.2)
    act(DOWN)
    check("Opening the list selects the current tab and scrolls it into view", ex("""
      const list = document.querySelector('#mantra-pal .zp-list');
      const selected = list.querySelector('.zp-row.cur');
      const bounds = list.getBoundingClientRect(), row = selected.getBoundingClientRect();
      return selected.querySelector('.zp-title').textContent === 'M14 Ordinary' &&
        list.scrollTop > 0 && row.top >= bounds.top && row.bottom <= bounds.bottom;
    """))
    tree = rows()
    check("Pinned and unpinned tabs have their own sections",
          tree.get("Pinned", {}).get("section") == "Pinned" and
          tree.get("Ordinary", {}).get("section") == "Unpinned", tree)
    check("The open folder shows its tab and its nested folder in sidebar order",
          {"Outer folder", "Inner folder", "Loaded"} <= tree.keys() and
          tree["Outer folder"]["index"] < tree["Loaded"]["index"] < tree["Inner folder"]["index"] and
          tree["Outer folder"]["indent"] < tree["Loaded"]["indent"] == tree["Inner folder"]["indent"], tree)
    check("The loaded tab has a load-state label", tree.get("Loaded", {}).get("label") == "Loaded", tree)
    check("A collapsed folder hides its tab",
          tree.get("Inner folder", {}).get("expanded") == "false" and "Unloaded" not in tree, tree)

    choose("Inner folder")
    tree = rows()
    check("Enter expands the native folder and indents its unloaded tab",
          ex("return !window.__m14Inner.collapsed") and tree.get("Inner folder", {}).get("expanded") == "true" and
          tree.get("Unloaded", {}).get("label") == "Unloaded" and
          tree["Unloaded"]["indent"] > tree["Inner folder"]["indent"], tree)
    choose("Outer folder")
    tree = rows()
    check("Closing the parent hides its tabs and nested folder",
          ex("return window.__m14Outer.collapsed") and "Inner folder" not in tree and "Loaded" not in tree and
          "Unloaded" not in tree and tree.get("Outer folder", {}).get("expanded") == "false", tree)

    act(*"m14-workspace-url")
    tree = rows()
    check("The filter matches a URL even when its title differs", list(tree) == ["Pinned"], tree)
    act("+" + META, "a", "-" + META, *"m14 unloaded")
    tree = rows()
    check("The filter finds an unloaded tab in a collapsed folder without opening the folder",
          list(tree) == ["Unloaded"] and ex("return window.__m14Outer.collapsed"), tree)
    check("Filtered tabs show their folder path", ex("""
      return document.querySelector('#mantra-pal .zp-row.cur .zp-sub')?.textContent.includes('M14 Outer folder / M14 Inner folder');
    """))
finally:
    if ex("return document.querySelector('#mantra-pal:not([hidden])') !== null"):
        act(ESC); act(ESC); act(ESC)
    ex("""for (const t of [...(window.__m14Tabs ?? []), ...(window.__m14Fill ?? [])]) {
      if (t.isConnected) gBrowser.removeTab(t, { skipSessionStore: true });
    }
    for (const folder of [window.__m14Inner, window.__m14Outer]) {
      if (folder?.isConnected) folder.delete();
    }
    if (window.__m14Start?.isConnected) gBrowser.selectedTab = window.__m14Start;
    for (const key of ['__m14Tabs', '__m14Fill', '__m14Inner', '__m14Outer', '__m14Start']) delete window[key];""")
    restore = ("await IOUtils.remove(p, {ignoreAbsent: true});" if saved is None
               else f"await IOUtils.writeUTF8(p, {json.dumps(saved)});")
    _aex(f"const p = {CONFIG}.configPath(); {restore} await {CONFIG}.loadConfig();")

sys.exit(bool(failures))
