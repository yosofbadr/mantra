#!/bin/sh
# Install or update Mantra in a Zen profile that has Sine.
#
#   tools/install-profile.sh                    finds the profile if only one has Sine
#   tools/install-profile.sh "<profile folder>"
#
# Copies src/mantra to <profile>/chrome/sine-mods/mantra and adds it to
# Sine's list (sine-mods/mods.json) with updates off. Your other mods and
# your settings in chrome/mantra.json stay as they are. No network code.
# To update, pull and run it again.
#
# macOS only. The profile must not be open in Zen, because Sine rewrites
# mods.json while it runs.
set -e
REPO="$(cd "$(dirname "$0")/.." && pwd)"
PROFILES="${ZEN_PROFILES:-$HOME/Library/Application Support/zen/Profiles}"
PROFILE="${1%/}"

if [ -z "$PROFILE" ]; then
  FOUND=""; COUNT=0
  for DIR in "$PROFILES"/*/; do
    [ -f "$DIR/chrome/JS/sine.sys.mjs" ] || continue
    COUNT=$((COUNT + 1)); PROFILE="${DIR%/}"
    FOUND="$FOUND  $0 \"$PROFILE\"
"
  done
  if [ "$COUNT" -eq 0 ]; then
    echo "No Zen profile with Sine in $PROFILES." >&2
    echo "Install Sine first: https://github.com/CosmoCreeper/Sine" >&2
    exit 1
  fi
  if [ "$COUNT" -gt 1 ]; then
    printf 'More than one profile has Sine. Run one of these:\n%s' "$FOUND" >&2
    exit 1
  fi
fi
[ -d "$PROFILE" ] || { echo "There is no folder at $PROFILE." >&2; exit 1; }
[ -f "$PROFILE/chrome/JS/sine.sys.mjs" ] || {
  echo "This profile has no Sine. Install it first: https://github.com/CosmoCreeper/Sine" >&2
  exit 1
}
# Zen keeps this file open while it uses the profile.
if [ -e "$PROFILE/.parentlock" ] && lsof -t "$PROFILE/.parentlock" >/dev/null 2>&1; then
  echo "Quit Zen first (Cmd+Q), then run this again." >&2
  exit 1
fi

MODS="$PROFILE/chrome/sine-mods"
mkdir -p "$MODS/mantra"
python3 - "$REPO/theme.json" "$MODS/mods.json" <<'PY'
import json, os, sys
theme, path = json.load(open(sys.argv[1])), sys.argv[2]
mods = {}
if os.path.exists(path):
    try:
        mods = json.load(open(path))
    except ValueError:
        sys.exit(f"{path} isn't valid JSON, so nothing was changed.")
# Only src/mantra is copied, so the script paths lose that part.
theme["scripts"] = {name.removeprefix("src/mantra/"): options for name, options in theme["scripts"].items()}
theme |= {"enabled": True, "no-updates": True, "origin": "local"}
mods["mantra"] = theme
with open(path + ".new", "w") as file:
    json.dump(mods, file, indent=2)
os.replace(path + ".new", path)
PY
rsync -a --delete --exclude .DS_Store "$REPO/src/mantra/" "$MODS/mantra/"
# Zen can keep old module code in its startup cache.
rm -rf "$HOME/Library/Caches/zen/Profiles/$(basename "$PROFILE")/startupCache"

VERSION="$(python3 -c 'import json, sys; print(json.load(open(sys.argv[1]))["version"])' "$REPO/theme.json")"
echo "Installed Mantra $VERSION in $PROFILE."
if ! grep -qs 'user_pref("sine.allow-unsafe-js", true)' "$PROFILE/prefs.js" "$PROFILE/user.js"; then
  echo
  echo "One more step: Sine only runs scripts from outside its store when you allow it."
  echo "Start Zen, open Settings > Sine Mods, click the gear and turn on"
  echo "\"Enable installing JS from unofficial sources\". Then restart Zen."
else
  echo "Start Zen and press Cmd+K."
fi
