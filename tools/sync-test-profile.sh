#!/bin/sh
# Copy src/mantra into the test profile's mod folder. A symlink doesn't work:
# the content-process sandbox can only read files inside the profile, so the
# page-side actor fails to load from the repo. Never point this at your main
# profile.
set -e
REPO="$(cd "$(dirname "$0")/.." && pwd)"
MODS="$HOME/Library/Application Support/zen/Profiles/mantra-test/chrome/mods"
[ -L "$MODS/mantra" ] && rm "$MODS/mantra"
rsync -a --delete --exclude .DS_Store "$REPO/src/mantra/" "$MODS/mantra/"
