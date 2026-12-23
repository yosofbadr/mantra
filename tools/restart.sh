#!/bin/sh
# Start (or restart) Zen with the Mantra test profile and the current
# src/mantra. The profile is made on first use, in .test-profile in this
# repo. Your own Zen keeps running, and the test window stays in the
# background. Marionette listens on localhost only.
#
# Needs macOS and a Zen that has Sine's bootloader installed (see
# CONTRIBUTING.md).
#
#   ZEN_APP                path to Zen (default /Applications/Zen.app)
#   MANTRA_TEST_PROFILE    another folder for the test profile
#   MANTRA_PORT            another Marionette port (default 2828)
#   tools/restart.sh --fresh    delete the test profile and start clean
set -e
TOOLS="$(cd "$(dirname "$0")" && pwd)"
REPO="$(dirname "$TOOLS")"
ZEN_APP="${ZEN_APP:-/Applications/Zen.app}"
PROFILE="${MANTRA_TEST_PROFILE:-$REPO/.test-profile}"
export MANTRA_PORT="${MANTRA_PORT:-2828}"
LOG="${TMPDIR:-/tmp}/mantra-test-$MANTRA_PORT.log"

[ -d "$ZEN_APP" ] || { echo "Zen isn't at $ZEN_APP. Set ZEN_APP to its path." >&2; exit 1; }
grep -qs "userscripts/content/sine.sys.mjs" "$ZEN_APP/Contents/Resources/config.js" || {
  echo "This Zen has no Sine bootloader, so nothing would load Mantra. See CONTRIBUTING.md." >&2
  exit 1
}

# Quit normally so the session is saved. Kill only if that fails.
running() { pgrep -f "MacOS/zen --marionette -profile $PROFILE -no-remote" >/dev/null; }
if running; then
  python3 "$TOOLS/quit.py" 2>/dev/null || true
  for _ in $(seq 1 15); do running || break; sleep 1; done
  if running; then pkill -f "MacOS/zen --marionette -profile $PROFILE -no-remote"; sleep 3; fi
fi
if nc -z 127.0.0.1 "$MANTRA_PORT" 2>/dev/null; then
  echo "Port $MANTRA_PORT is in use by something else. Close it first." >&2
  exit 1
fi

if [ "$1" = "--fresh" ] && [ -f "$PROFILE/.mantra-test-profile" ]; then rm -rf "$PROFILE"; fi
if [ -d "$PROFILE" ] && [ ! -f "$PROFILE/.mantra-test-profile" ]; then
  echo "$PROFILE exists but isn't a Mantra test profile. Nothing was changed." >&2
  exit 1
fi
mkdir -p "$PROFILE/chrome/JS" "$PROFILE/chrome/utils" "$PROFILE/chrome/mods"
touch "$PROFILE/.mantra-test-profile"
cp "$TOOLS/test-profile/user.js" "$PROFILE/user.js"
echo "user_pref(\"marionette.port\", $MANTRA_PORT);" >> "$PROFILE/user.js"
cp "$TOOLS/test-profile/sine.sys.mjs" "$PROFILE/chrome/JS/sine.sys.mjs"
cp "$TOOLS/test-profile/chrome.manifest" "$PROFILE/chrome/utils/chrome.manifest"
# A copy, not a symlink: page processes can only read files inside the
# profile, so a link to the repo would leave the page side unloaded.
rsync -a --delete --exclude .DS_Store "$REPO/src/mantra/" "$PROFILE/chrome/mods/mantra/"
rm -rf "$PROFILE/startupCache"

: > "$LOG"
open -g -n -a "$ZEN_APP" --env MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1 --stdout "$LOG" --stderr "$LOG" \
  --args --marionette -profile "$PROFILE" -no-remote
python3 "$TOOLS/prepare.py"
