#!/bin/sh
# Restart the Mantra test instance with Marionette on localhost:2828.
# Only touches the mantra-test profile. Your normal Zen keeps running.
"$(dirname "$0")/sync-test-profile.sh" || exit 1
PROFILE="$HOME/Library/Application Support/zen/Profiles/mantra-test"
LOG=/tmp/mantra-test.log
pkill -f "MacOS/zen --marionette -profile.*mantra-test"; sleep 3
rm -rf "$HOME/Library/Caches/zen/Profiles/mantra-test/startupCache"
: > "$LOG"
open -n -a /Applications/Zen.app --env MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1 --stdout "$LOG" --stderr "$LOG" \
  --args --marionette -profile "$PROFILE" -no-remote
for i in $(seq 1 30); do nc -z 127.0.0.1 2828 2>/dev/null && break; sleep 1; done
sleep 4
