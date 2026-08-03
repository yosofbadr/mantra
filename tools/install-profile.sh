#!/bin/sh
# Install or update Mantra in a Zen profile that already runs Sine.
#   tools/install-profile.sh "<profile folder>"
# Copies src/mantra into <profile>/chrome/sine-mods/mantra and registers it
# in sine-mods/mods.json as a local mod with updates off. Your other mods
# stay as they are. Your config, chrome/mantra.json, is never touched.
# Zen must be closed: Sine rewrites mods.json while it runs.
# No network code. Run it again after you pull to update.
set -e
REPO="$(cd "$(dirname "$0")/.." && pwd)"
PROFILE="$1"
[ -n "$PROFILE" ] && [ -d "$PROFILE/chrome/sine-mods" ] || {
  echo "usage: $0 <profile folder with chrome/sine-mods>" >&2
  exit 1
}
if pgrep -fl "MacOS/zen" | grep -v "mantra-test" >/dev/null; then
  echo "Quit Zen first (Cmd+Q). Only the test profile may stay open." >&2
  exit 1
fi
MODS="$PROFILE/chrome/sine-mods"
rsync -a --delete --exclude .DS_Store "$REPO/src/mantra/" "$MODS/mantra/"
python3 - "$MODS/mods.json" <<'EOF'
import json, sys
path = sys.argv[1]
mods = json.load(open(path))
mods["mantra"] = {
    "id": "mantra",
    "name": "Mantra",
    "description": "Keyboard chords, vim keys and a command palette. Local, no network code.",
    "version": "0.1.0",
    "scripts": {
        "mantra.sys.mjs": {},
        "mantra.uc.js": {"include": ["chrome://browser/content/browser.xhtml"]},
    },
    "enabled": True,
    "no-updates": True,
    "origin": "local",
}
json.dump(mods, open(path, "w"), indent=2)
print("registered mantra in", path)
EOF
# Old module code can stay cached across restarts.
NAME="$(basename "$PROFILE")"
rm -rf "$HOME/Library/Caches/zen/Profiles/$NAME/startupCache"
echo "Done. Start Zen."
