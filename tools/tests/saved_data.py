"""Saved tabs survive a damaged or unreadable mantra-state.json.
A: a damaged file is replaced by the backup, and a copy of it is kept.
B: with no backup, the damaged file is still kept.
C: a file that can't be read is never overwritten.
D: a change made before the file has loaded doesn't drop what is in it.
E: a write that fails is tried again.
F: changes made just before Zen quits are written.
Test profile only, in the background. Loads its own copies of store.sys.mjs,
which read the file again as a new Zen would. Puts the files back, then quits
the test Zen."""
import os, sys, glob, pathlib, subprocess
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from harness import *

results = []
def check(name, ok, detail=""):
    ok = bool(ok); results.append(ok)
    print(("PASS " if ok else "FAIL ") + name, "" if ok else detail, flush=True)
def aex(js):
    return m.cmd("WebDriver:ExecuteAsyncScript", {"script": "const done = arguments[arguments.length - 1];\n(async () => {" + js + "})().then(done, e => done('ERR ' + e));", "args": []})["value"]

MOD = "chrome://sine/content/mantra/"
chrome = pathlib.Path(ex("return PathUtils.join(PathUtils.profileDir, 'chrome')"))
state = chrome / "mantra-state.json"
def files(): return {p.name: p.read_text(errors="replace") for p in chrome.glob("mantra-state*") if p.is_file() and os.access(p, os.R_OK)}
def clear():
    for p in chrome.glob("mantra-state*"): os.chmod(p, 0o600); p.unlink()
def stash(name): return {"id": name, "name": name, "created": 1, "tabs": [{"url": "https://example.com/" + name, "title": name}]}
runs = 0
def fresh(js):
    """Runs js with S, a store that starts like a new Zen."""
    global runs; runs += 1
    return aex(f"const S = ChromeUtils.importESModule('{MOD}store.sys.mjs?run={runs}'); {js}")
READ = "return (S.get('stash') ?? []).map(s => s.name)"

aex(f"await ChromeUtils.importESModule('{MOD}store.sys.mjs').flush()")
before = files()
try:
    good = json.dumps({"stash": [stash("one"), stash("two")], "marks": {}})

    clear(); state.write_text(good)
    fresh("await S.load(); S.set('marks', { a: { url: 'https://example.com/' } }); await S.flush()")
    broken = state.read_text()[:60]; state.write_text(broken)
    got = fresh("await S.load(); " + READ)
    check("A the saved tabs come back from the backup", got == ["one", "two"], got)
    fresh("await S.load(); S.set('sessions', []); await S.flush()")
    now = json.loads(state.read_text())
    check("A they are still in the file after the next save", [s["name"] for s in now.get("stash", [])] == ["one", "two"], now)
    check("A the damaged file is kept", broken in files().values(), list(files()))

    for name, text in [("half a file", good[:70]), ("a list", "[1, 2]"), ("an empty file", "")]:
        clear(); state.write_text(text)
        got = fresh("await S.load(); S.set('marks', {}); await S.flush(); " + READ)
        check(f"B {name}: Mantra starts empty and can save", got == [] and '"marks"' in state.read_text(), [got, state.read_text()[:80]])
        if text: check(f"B {name}: it is kept", text in [t for n, t in files().items() if n != state.name], list(files()))

    clear(); state.write_text(good); os.chmod(state, 0)
    fresh("await S.load(); S.set('marks', {}); await S.flush()")
    os.chmod(state, 0o600)
    check("C an unreadable file isn't overwritten", state.read_text() == good, state.read_text()[:120])

    clear(); state.write_text(good)
    got = fresh("S.set('marks', {}); await S.flush(); await S.load(); " + READ)
    now = json.loads(state.read_text())
    check("D an early save keeps the saved tabs", got == ["one", "two"] and len(now.get("stash", [])) == 2, [got, now])

    clear(); state.write_text(good)
    os.chmod(chrome, 0o500)
    try: fresh("await S.load(); S.set('late', 1); await S.flush(); globalThis.mantraLate = 1")
    finally: os.chmod(chrome, 0o700)
    time.sleep(0.2)
    end = time.time() + 20
    while time.time() < end and '"late"' not in state.read_text(): time.sleep(0.5)
    check("E a failed write is tried again", '"late"' in state.read_text(), state.read_text()[:120])
finally:
    os.chmod(chrome, 0o700); clear()
    for name, text in before.items(): (chrome / name).write_text(text)

usage = chrome / "mantra-usage.json"
ex(f"""ChromeUtils.importESModule('{MOD}store.sys.mjs').set('quitTest', 7);
  ChromeUtils.importESModule('{MOD}palette/usage.sys.mjs').record('cmd:quit.test');""")
subprocess.run([sys.executable, os.path.join(HERE, "quit.py")], capture_output=True, timeout=60)
end = time.time() + 15
while time.time() < end and "quitTest" not in (state.read_text() if state.exists() else ""): time.sleep(0.5)
time.sleep(1)
check("F saved data is written when Zen quits", state.exists() and "quitTest" in state.read_text(), "")
check("F the palette's ranking is too", usage.exists() and "cmd:quit.test" in usage.read_text(), "")
print(f"{sum(results)}/{len(results)} passed")
