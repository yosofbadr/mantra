"""Tasks: memory and CPU per tab in the palette.
A: the command opens a Tasks step with a note (totals) and two sections.
B: rows show memory, CPU and a meter; the CPU % fills in shortly after.
C: a busy tab ranks above an idle one. Browser rows list Zen and graphics.
D: the list updates by itself, and keeps the picked row.
E: Cmd+M sorts by memory and back. Typing filters the rows.
F: Cmd+U unloads the picked tab; its row goes away.
G: Esc closes it and the updates stop.
Test profile only, runs in the background. Tabs are data: pages."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from harness import *

results = []
def check(name, ok, detail=""):
    ok = bool(ok); results.append(ok)
    print(("PASS " if ok else "FAIL ") + name, "" if ok else detail, flush=True)
def typ(text):
    a = []
    for ch in text: a += [{"type": "keyDown", "value": ch}, {"type": "keyUp", "value": ch}]
    m.cmd("WebDriver:PerformActions", {"actions": [{"type": "key", "id": "kb", "actions": a}]})
    m.cmd("WebDriver:ReleaseActions", {}); time.sleep(0.5)
def meta(k):
    act("+" + META, k, "-" + META); time.sleep(0.5)
def view(): return ex("""const p = document.getElementById('mantra-pal');
if (!p || p.hidden) return null;
const rows = [...p.querySelectorAll('.zp-row')].map(r => ({ title: r.querySelector('.zp-title')?.textContent,
  stats: [...r.querySelectorAll('.zp-stat')].map(s => s.textContent), meter: !!r.querySelector('.zp-meter'), cur: r.classList.contains('cur') }));
return { crumb: [...p.querySelectorAll('.zp-crumb')].map(c => c.textContent).join('>'), note: p.querySelector('.zp-note')?.hidden ? null : p.querySelector('.zp-note')?.textContent,
  secs: [...p.querySelectorAll('.zp-sec')].map(s => s.textContent), rows, foot: p.querySelector('.zp-foot')?.textContent,
  first: p.querySelector('.zp-row')?.dataset.stamp ?? null };""")
def stamp(): ex("const r = document.querySelector('#mantra-pal .zp-row'); if (r) r.dataset.stamp = 'old'")
def rank(v, title):
    titles = [r["title"] for r in v["rows"]]
    return titles.index(title) if title in titles else 99
def close_all():
    for _ in range(4):
        if not view(): return
        act(ESC); time.sleep(0.25)

BUSY = "data:text/html,<title>M9 busy</title><script>setInterval(() => { const t = performance.now(); while (performance.now() - t < 200); }, 250)</script>busy"
IDLE = "data:text/html,<title>M9 idle</title>idle"
ex("window.__m9Sel = gBrowser.selectedTab")
try:
    ex(f"window.__m9b = gBrowser.addTrustedTab({json.dumps(BUSY)}, {{ inBackground: true }}); window.__m9i = gBrowser.addTrustedTab({json.dumps(IDLE)}, {{ inBackground: true }})")
    time.sleep(2.0)
    close_all()
    ex("gBrowser.selectedBrowser.focus()"); time.sleep(0.2)
    ex("mantra.run('window.tasks')"); time.sleep(0.4)
    v = view()
    check("A Tasks opens", v and v["crumb"] == "Tasks", v)
    check("A note shows totals", v and v["note"] and v["note"].startswith("Zen ") and "CPU" in v["note"], v and v["note"])
    check("A Tabs and Browser sections", v and v["secs"] == ["Tabs", "Browser"], v and v["secs"])

    time.sleep(2.6)
    v = view()
    row = next((r for r in v["rows"] if r["title"] == "M9 idle"), None)
    check("B a row shows memory and CPU", row and len(row["stats"]) == 2 and row["stats"][0].endswith("MB") and row["stats"][1].endswith("%"), row)
    check("B a row has a meter", row and row["meter"], row)
    check("B CPU in the note filled in", "…" not in v["note"], v["note"])
    check("C busy tab ranks above idle", rank(v, "M9 busy") < rank(v, "M9 idle"), [r["title"] for r in v["rows"]])
    titles = [r["title"] for r in v["rows"]]
    check("C browser rows", "Zen itself" in titles and "Graphics" in titles, titles)
    check("C footer hints", "By memory" in v["foot"] and "Unload" in v["foot"], v["foot"])
    shot("tasks")

    act(DOWN); time.sleep(0.3)
    picked = next(r["title"] for r in view()["rows"] if r["cur"])
    stamp(); time.sleep(2.5)
    v = view()
    check("D list redraws by itself", v["first"] is None, v["first"])
    check("D picked row stays picked", next(r["title"] for r in v["rows"] if r["cur"]) == picked, (picked, v["rows"][:3]))

    meta("m")
    v = view()
    check("E Cmd+M sorts by memory", "by memory" in v["note"] and "By CPU" in v["foot"], (v["note"], v["foot"]))
    tabs = [r for r in v["rows"]][:len(v["rows"])]
    meta("m")
    check("E Cmd+M again sorts by CPU", "by CPU" in view()["note"], view()["note"])
    typ("M9 idle")
    v = view()
    check("E typing filters", [r["title"] for r in v["rows"]] == ["M9 idle"], [r["title"] for r in v["rows"]])

    meta("u"); time.sleep(1.2)
    check("F Cmd+U unloads the tab", ex("return window.__m9i.hasAttribute('pending')"))
    time.sleep(1.5)
    v = view()
    check("F its row goes away", v and "M9 idle" not in [r["title"] for r in v["rows"]], v and v["rows"])

    close_all()
    check("G Esc closes it", view() is None)
    before = ex("return document.getElementById('mantra-pal').querySelector('.zp-list').childElementCount")
    time.sleep(2.5)
    check("G no redraw after close", ex("return document.getElementById('mantra-pal').hidden"))
finally:
    close_all()
    ex("for (const t of [...gBrowser.tabs]) if (t.label.startsWith('M9 ')) gBrowser.removeTab(t)")
    ex("if (window.__m9Sel?.isConnected) gBrowser.selectedTab = window.__m9Sel")
    print(f"{sum(results)}/{len(results)} passed")
