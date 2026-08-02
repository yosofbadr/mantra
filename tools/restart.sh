#!/bin/sh
# Restart the Mantra test instance with Marionette on localhost:2828.
# Starts in the background (open -g) so it never takes focus.
# Only touches the mantra-test profile. Your normal Zen keeps running.
"$(dirname "$0")/sync-test-profile.sh" || exit 1
PROFILE="$HOME/Library/Application Support/zen/Profiles/mantra-test"
LOG=/tmp/mantra-test.log
# Quit normally so the session is saved; kill only if that fails.
PATTERN="MacOS/zen --marionette -profile.*mantra-test"
if pgrep -f "$PATTERN" >/dev/null; then
  python3 "$(dirname "$0")/quit.py" 2>/dev/null
  for i in $(seq 1 15); do pgrep -f "$PATTERN" >/dev/null || break; sleep 1; done
  pkill -f "$PATTERN" && sleep 3
fi
rm -rf "$HOME/Library/Caches/zen/Profiles/mantra-test/startupCache"
: > "$LOG"
open -g -n -a /Applications/Zen.app --env MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1 --stdout "$LOG" --stderr "$LOG" \
  --args --marionette -profile "$PROFILE" -no-remote
for i in $(seq 1 30); do nc -z 127.0.0.1 2828 2>/dev/null && break; sleep 1; done
sleep 4
