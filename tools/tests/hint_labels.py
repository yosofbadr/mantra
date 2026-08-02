"""Hint labels and Esc in text fields.
A: on a page whose search box uses every Esc (like Wikipedia's), one Esc
stays in the field and a second Esc leaves it. A plain field still leaves
on the first Esc.
B: hints on a dense light page and a dense dark page, saved as screenshots
(tools/shots/hints-light.png, hints-dark.png, hints-typed.png) to check by eye.
Test profile only, runs in the background. Pages come from a local server on
127.0.0.1. Turns other key extensions off while it runs and closes only its tabs."""
import os, sys, tempfile, subprocess, socket
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from harness import *

results = []
def check(name, ok, detail=""):
    ok = bool(ok); results.append(ok)
    print(("PASS " if ok else "FAIL ") + name, "" if ok else detail, flush=True)
def sel(): return ex("return gBrowser.selectedTab.label")
def keys(*k, wait=0.5):
    act(*k); time.sleep(wait)
def wait_for(fn, timeout=4.0):
    end = time.time() + timeout
    while time.time() < end:
        v = fn()
        if v: return v
        time.sleep(0.15)
    return fn()
def focus():
    label = sel()
    if label == "J1": return ""
    return label[len("J1 "):] if label.startswith("J1 ") else None

REPORT = "<script>setInterval(() => document.title = 'J1 ' + (document.activeElement?.id || ''), 100)</script>"
ESC_PAGE = ("<!doctype html><meta charset=utf-8><title>J1</title>"
            "<p><input id=eager placeholder='uses every Esc'></p><p><input id=plain></p>"
            "<script>eager.addEventListener('keydown', e => { if (e.key === 'Escape') e.preventDefault() })</script>" + REPORT)
WORDS = "条目 历史 讨论 编辑 首页 分类 索引 特色 内容 新闻 动态 随机 帮助 社区 联系 捐款 下载 工具 链接 页面 上传 特殊 引用 打印".split()
def dense(dark):
    links = " ".join(f"<a href='/x{i}.html'>{WORDS[i % len(WORDS)]}</a>" + ("，" if i % 3 else "、") for i in range(160))
    style = ("body{background:#16161b;color:#ddd} a{color:#8ab4f8}" if dark else "body{background:#fff;color:#202122} a{color:#36c}")
    return (f"<!doctype html><meta charset=utf-8><title>J1 {'dark' if dark else 'light'}</title>"
            f"<style>body{{margin:24px;font:15px/1.7 sans-serif}} {style}</style>"
            f"<h2>新闻动态</h2><p>{links}</p><p><button>搜索</button> <input placeholder=搜索></p>")
PAGES = {"esc.html": ESC_PAGE, "light.html": dense(False), "dark.html": dense(True)}

root = tempfile.mkdtemp(prefix="mantra-j1-")
for name, html in PAGES.items():
    open(os.path.join(root, name), "w", encoding="utf-8").write(html)
sock = socket.socket(); sock.bind(("127.0.0.1", 0)); PORT = sock.getsockname()[1]; sock.close()
server = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT), "--bind", "127.0.0.1", "--directory", root],
                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
BASE = f"http://127.0.0.1:{PORT}"
time.sleep(0.8)
def open_page(name, title):
    ex(f"gBrowser.selectedTab = gBrowser.addTrustedTab({json.dumps(f'{BASE}/{name}')})")
    wait_for(lambda: sel().startswith(title)); time.sleep(0.5)
    ex("gBrowser.selectedBrowser.focus()"); time.sleep(0.3)
def focus_field(id):
    ex("gBrowser.selectedBrowser.focus()")
    # Hints pick the field: eager is the first hint (a), plain the second (s).
    keys("f", "a" if id == "eager" else "s")

ex("window.__j1Sel = gBrowser.selectedTab")
key_extension(False)
try:
    open_page("esc.html", "J1")
    focus_field("eager")
    check("A hints focus the field that uses Esc", wait_for(lambda: focus() == "eager"), focus())
    keys(ESC, wait=0.4)
    check("A one Esc: the page used it, still in the field", focus() == "eager", focus())
    keys(ESC, wait=0.4)
    check("A a second Esc leaves the field", wait_for(lambda: focus() == ""), focus())
    keys("f", "a"); wait_for(lambda: focus() == "eager")
    keys(ESC, wait=2.0); keys(ESC, wait=0.4)
    check("A two Escs far apart: each one is the page's", focus() == "eager", focus())
    keys(ESC, wait=0.4)
    focus_field("plain")
    check("A hints focus the plain field", wait_for(lambda: focus() == "plain"), focus())
    keys(ESC, wait=0.4)
    check("A one Esc leaves a plain field", wait_for(lambda: focus() == ""), focus())

    for tone in ("light", "dark"):
        open_page(f"{tone}.html", f"J1 {tone}")
        keys("f", wait=0.8); shot(f"hints-{tone}")
        if tone == "light":
            # 162 targets: a s d f j k click at once, l to o start groups.
            keys("l", wait=0.5); shot("hints-typed")
        keys(ESC, wait=0.3)
        check(f"B hints on the {tone} page come and go", sel().startswith(f"J1 {tone}"), sel())
finally:
    keys(ESC, wait=0.2)
    ex(f"for (const t of [...gBrowser.tabs]) if (t.label.startsWith('J1') || t.linkedBrowser.currentURI.spec.startsWith({json.dumps(BASE)})) gBrowser.removeTab(t)")
    ex("if (window.__j1Sel?.isConnected) gBrowser.selectedTab = window.__j1Sel")
    key_extension(True)
    server.terminate()
    print(f"{sum(results)}/{len(results)} passed")
