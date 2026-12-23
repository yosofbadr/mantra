"""Checks both ways to install Mantra against the real Sine, offline.

    python3 tools/check_install.py "<a profile that has Sine>"

Copies only Sine's own code (chrome/JS and chrome/utils) from that profile
into two throwaway profiles, and doesn't change it. In one, this repo is laid
out as Sine does after "Install from GitHub". In the other, Mantra comes from
tools/install-profile.sh. Then it starts Zen on each in the background and
checks that Mantra loads. All network access goes to a closed port."""
import json, os, pathlib, shutil, subprocess, sys, tempfile, time

TOOLS = pathlib.Path(__file__).resolve().parent
REPO = TOOLS.parent
ZEN = os.environ.get("ZEN_APP", "/Applications/Zen.app")
PORT = 2890
OFFLINE = """
user_pref("network.proxy.type", 1);
user_pref("network.proxy.http", "127.0.0.1"); user_pref("network.proxy.http_port", 9);
user_pref("network.proxy.ssl", "127.0.0.1"); user_pref("network.proxy.ssl_port", 9);
user_pref("sine.auto-updates", false);
user_pref("sine.engine.auto-update", false);
user_pref("sine.allow-unsafe-js", true);
"""
if len(sys.argv) != 2: sys.exit(__doc__)
source = pathlib.Path(sys.argv[1]) / "chrome"
if not (source / "JS/sine.sys.mjs").exists(): sys.exit("That profile has no Sine.")

failed = 0
def check(name, ok, detail=""):
    global failed
    failed += not ok
    print(("PASS " if ok else "FAIL ") + name, "" if ok else detail, flush=True)


def github(profile):
    """What Sine leaves behind after an install from GitHub."""
    mods = profile / "chrome/sine-mods"
    files = subprocess.run(["git", "ls-files", "-co", "--exclude-standard"], cwd=REPO, capture_output=True, text=True, check=True).stdout.splitlines()
    for name in files:
        if not (REPO / name).exists(): continue
        (mods / "mantra" / name).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(REPO / name, mods / "mantra" / name)
    theme = json.loads((REPO / "theme.json").read_text())
    theme |= {"style": {"chrome": "", "content": ""}, "preferences": "", "no-updates": False, "enabled": True}
    (mods / "mods.json").write_text(json.dumps({"mantra": theme}))
    return "chrome://sine/content/mantra/src/mantra/"


def script(profile):
    """tools/install-profile.sh, in a profile where Sine has no mods yet."""
    done = subprocess.run([str(TOOLS / "install-profile.sh"), str(profile)], capture_output=True, text=True)
    check("  the installer finishes", done.returncode == 0, done.stderr)
    return "chrome://sine/content/mantra/"


def run(name, install):
    print(name)
    profile = pathlib.Path(tempfile.mkdtemp(prefix="mantra-install-"))
    for part in ("JS", "utils"): shutil.copytree(source / part, profile / "chrome" / part)
    (profile / "chrome/sine-mods").mkdir()
    (profile / "user.js").write_text((TOOLS / "test-profile/user.js").read_text() + OFFLINE + f'user_pref("marionette.port", {PORT});\n')
    base = install(profile)
    log = profile / "zen.log"; log.touch()
    subprocess.run(["open", "-g", "-n", "-a", ZEN, "--env", "MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1", "--stdout", str(log), "--stderr", str(log),
                    "--args", "--marionette", "-profile", str(profile), "-no-remote"], check=True)
    os.environ["MANTRA_PORT"] = str(PORT)
    sys.path.insert(0, str(TOOLS))
    from mn import session
    m = None
    def ex(js): return m.cmd("WebDriver:ExecuteScript", {"script": js, "args": []})["value"]
    def aex(js): return m.cmd("WebDriver:ExecuteAsyncScript", {"script": "const done = arguments[arguments.length - 1]; (async () => {" + js + "})().then(done, e => done('ERR ' + e));", "args": []})["value"]
    try:
        ready = False
        for _ in range(40):
            try:
                m = m or session("chrome")
                if ready := ex("return !!window.mantra && document.readyState === 'complete'"): break
            except (OSError, RuntimeError): pass
            time.sleep(1)
        check("  Mantra loads in the browser window", ready, f"see {log}")
        if not ready: return
        title = aex("""const tab = gBrowser.addTrustedTab('data:text/html,<title>Install</title><h1>Heading</h1>', { inBackground: false });
          for (let i = 0; i < 100 && tab.label !== 'Install'; i++) await new Promise(r => setTimeout(r, 100));
          return tab.label;""")
        check("  a page opens", title == "Install", title)
        found = aex(f"const page = ChromeUtils.importESModule('{base}page.sys.mjs'); return JSON.stringify(await page.headings(gBrowser.selectedTab));")
        check("  the page side answers", "Heading" in str(found), found)
        ex("mantra.run('find.all')"); time.sleep(0.6)
        look = ex("""const p = document.getElementById('mantra-pal'); if (!p || p.hidden) return null;
          return getComputedStyle(p).position;""")
        check("  the palette opens with its styles", look == "fixed", look)
    finally:
        try: (m or session("chrome")).cmd("Marionette:Quit", {"flags": ["eAttemptQuit"]})
        except Exception: pass
        time.sleep(3)
        subprocess.run(["pkill", "-f", f"MacOS/zen --marionette -profile {profile}"])
        if not failed: shutil.rmtree(profile, ignore_errors=True)


run("Installed from GitHub through Sine", github)
run("Installed with tools/install-profile.sh", script)
print("Both installs work." if not failed else f"{failed} checks failed.")
sys.exit(bool(failed))
