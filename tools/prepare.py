"""Waits until the test Zen is ready, then makes what the tests expect: a
second workspace called "Test" and the site search keywords. Run by
tools/restart.sh. Safe to run again."""
import sys, time
from mn import session

READY = """return !!window.mantra && !!window.gZenWorkspaces?.getWorkspaces?.()?.length
  && document.readyState === 'complete'"""
WORKSPACES = """const done = arguments[arguments.length - 1];
(async () => {
  await gZenWorkspaces.promiseInitialized;
  if (gZenWorkspaces.getWorkspaces().some(w => w.name === 'Test')) return;
  const home = gZenWorkspaces.activeWorkspace;
  await gZenWorkspaces.createAndSaveWorkspace('Test');
  await gZenWorkspaces.changeWorkspaceWithID(home);
})().then(() => done(null), e => done(String(e)));"""

# The first page in a new Zen loads slowly. Load one now, so tests don't
# start before their own pages can load.
WARM_UP = """const done = arguments[arguments.length - 1];
(async () => {
  const tab = gBrowser.addTrustedTab('data:text/html,<title>Warm</title>', { inBackground: true });
  while (tab.label !== 'Warm') await new Promise(r => setTimeout(r, 50));
  gBrowser.removeTab(tab);
  await new Promise(r => setTimeout(r, 300));
  while (SessionStore.getClosedTabCountForWindow(window)) SessionStore.forgetClosedTab(window, 0);
})().then(() => done(null), e => done(String(e)));"""

m = None
for _ in range(60):
    try:
        m = m or session("chrome")
        if m.cmd("WebDriver:ExecuteScript", {"script": READY, "args": []})["value"]: break
    except (OSError, RuntimeError):
        pass
    time.sleep(1)
else:
    sys.exit("The test Zen didn't load Mantra within a minute. See the mantra-test log in $TMPDIR.")
time.sleep(1)
error = m.cmd("WebDriver:ExecuteAsyncScript", {"script": WORKSPACES, "args": []})["value"]
if error: sys.exit(f"Couldn't make the Test workspace: {error}")
error = m.cmd("WebDriver:ExecuteAsyncScript", {"script": WARM_UP, "args": []})["value"]
if error: sys.exit(f"Couldn't load a first page: {error}")
m.cmd("WebDriver:DeleteSession")
m.s.close()
import add_engines
add_engines.main()
print("Test Zen is ready.")
