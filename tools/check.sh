#!/bin/sh
# Quick checks that don't need Zen: syntax, no network code, theme.json and
# the key tables. CI runs this on every push. Needs Node and Python 3.
cd "$(dirname "$0")/.." || exit 1
FAILED=0
fail() { echo "FAIL $1" >&2; FAILED=1; }

for FILE in $(git ls-files -co --exclude-standard '*.mjs'); do
  [ -f "$FILE" ] && { node --check "$FILE" || fail "syntax: $FILE"; }
done
# .js files that Zen runs as plain scripts.
for FILE in src/mantra/mantra.uc.js src/mantra/window.js; do node --check "$FILE" || fail "syntax: $FILE"; done
python3 - <<'PY' || fail "syntax: a Python file in tools"
import ast, pathlib, sys
bad = 0
for path in sorted(pathlib.Path("tools").rglob("*.py")):
    try: ast.parse(path.read_text(), str(path))
    except SyntaxError as error: bad = 1; print(f"{path}:{error.lineno}: {error.msg}", file=sys.stderr)
sys.exit(bad)
PY
for FILE in tools/*.sh; do sh -n "$FILE" || fail "syntax: $FILE"; done

# Mantra promises to make no requests of its own. This catches the ways a
# mod could make one. Opening a tab is not on the list.
NETWORK='\b(fetch|XMLHttpRequest|WebSocket|WebTransport|EventSource|sendBeacon|RTCPeerConnection|ServiceRequest|NetUtil|HttpServer|newChannel\w*|asyncOpen|createDownload|nsIHttpChannel|nsISocketTransport\w*|SearchSuggestionController|importScripts)\b *(\(|\.|;|,|\})|@import|url\( *["'"'"']?(https?:)?//'
if grep -rnE "$NETWORK" src/mantra; then fail "network code in src/mantra (lines above)"; fi

python3 - <<'PY' || fail "theme.json"
import datetime, json, pathlib, sys
theme = json.loads(pathlib.Path("theme.json").read_text())
problems = [f"no {key}" for key in ("id", "name", "description", "author", "homepage", "version", "updatedAt", "scripts") if not theme.get(key)]
problems += [f"{path} doesn't exist" for path in theme.get("scripts", {}) if not pathlib.Path(path).is_file()]
try: datetime.date.fromisoformat(theme.get("updatedAt", ""))
except ValueError: problems.append("updatedAt isn't a date like 2026-12-31")
if f'VERSION = "{theme.get("version")}"' not in pathlib.Path("src/mantra/health.sys.mjs").read_text(): problems.append("VERSION in src/mantra/health.sys.mjs is different")
if f"## {theme.get('version')} " not in pathlib.Path("CHANGELOG.md").read_text(): problems.append("CHANGELOG.md has no section for this version")
print("\n".join(problems), file=sys.stderr, end="\n" if problems else "")
sys.exit(bool(problems))
PY

node tools/key_tables.mjs --check || fail "key tables"

[ "$FAILED" -eq 0 ] && echo "All checks passed."
exit "$FAILED"
