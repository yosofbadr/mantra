"""Runs the test suite and prints one line per test.

    python3 tools/run_tests.py           every test, in one test window
    python3 tools/run_tests.py -j 6      in 6 test windows at once
    python3 tools/run_tests.py palette   tests with "palette" in the name
    python3 tools/run_tests.py -v split  also print each check

Every test gets a clean test profile with the current src/mantra. The test
windows stay in the background and quit at the end. Tests that use the
clipboard run one after another, because every window shares it. Only one run
can be active at a time. Exits with 1 when a check fails or a test crashes."""
import argparse, fcntl, os, pathlib, re, subprocess, sys, tempfile, threading, time

TOOLS = pathlib.Path(__file__).resolve().parent
REPO = TOOLS.parent
TIMEOUT = 420

parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
parser.add_argument("words", nargs="*", help="run only tests with one of these in the name")
parser.add_argument("-j", "--jobs", type=int, default=1, help="how many test windows")
parser.add_argument("-v", "--verbose", action="store_true", help="print every check")
args = parser.parse_args()

files = [f for f in sorted((TOOLS / "tests").glob("*.py")) if not args.words or any(w in f.stem for w in args.words)]
if not files: sys.exit("No test has that in its name.")
clipboard = [f for f in files if "clipboard" in f.read_text().lower()]
others = [f for f in files if f not in clipboard]
jobs = max(1, min(args.jobs, len(files)))
# Two runs would restart each other's windows.
running = open(REPO / ".test-profile.lock", "w")
try: fcntl.flock(running, fcntl.LOCK_EX | fcntl.LOCK_NB)
except OSError: sys.exit("Another test run is active. Wait for it to finish.")

lock = threading.Lock()
passed = failed = 0
bad = []


def environment(n):
    profile = REPO / (".test-profile" if n == 0 else f".test-profile-{n + 1}")
    return {**os.environ, "MANTRA_PORT": str(2828 + n), "MANTRA_TEST_PROFILE": str(profile)}


def run(file, env):
    global passed, failed
    started = time.time()
    start = subprocess.run([str(TOOLS / "restart.sh"), "--fresh"], capture_output=True, text=True, env=env)
    if start.returncode:
        with lock:
            bad.append(file.stem)
            print(f"FAIL {file.stem:<24} the test window didn't start: {start.stderr.strip() or start.stdout.strip()}", flush=True)
        return
    try:
        # Files a test makes go in here, and are deleted with it.
        with tempfile.TemporaryDirectory(prefix="mantra-", ignore_cleanup_errors=True) as tmp:
            done = subprocess.run([sys.executable, str(file)], capture_output=True, text=True, timeout=TIMEOUT, env={**env, "TMPDIR": tmp})
        out, code = done.stdout + done.stderr, done.returncode
    except subprocess.TimeoutExpired as error:
        out, code = (error.stdout or b"").decode() + f"\nstopped after {TIMEOUT} s", 1
    ok = len(re.findall(r"^PASS ", out, re.M))
    lines = [line for line in out.splitlines() if line.startswith("FAIL ")]
    crashed = "Traceback" in out or (code and not lines) or not ok
    with lock:
        passed += ok; failed += len(lines)
        if lines or crashed: bad.append(file.stem)
        print(f"{'FAIL' if lines or crashed else 'ok  '} {file.stem:<24} {ok:>3} passed, {len(lines)} failed  {time.time() - started:4.0f} s", flush=True)
        for line in out.splitlines() if args.verbose else lines: print("     " + line[:400])
        if crashed and not args.verbose: print("     " + "\n     ".join(out.strip().splitlines()[-6:]))


def worker(n):
    env = environment(n)
    try:
        # The first window takes the clipboard tests, then helps with the rest.
        for queue in ([clipboard, others] if n == 0 else [others]):
            while True:
                with lock:
                    if not queue: break
                    file = queue.pop(0)
                run(file, env)
    finally:
        subprocess.run([sys.executable, str(TOOLS / "quit.py")], capture_output=True, env=env)


total = len(files)
threads = [threading.Thread(target=worker, args=(n,)) for n in range(jobs)]
for thread in threads: thread.start()
for thread in threads: thread.join()
print(f"\n{passed} checks passed, {failed} failed in {total} tests." + (f" Look at: {', '.join(bad)}" if bad else ""))
sys.exit(1 if bad else 0)
