# Mantra

Keyboard control for [Zen browser](https://zen-browser.app). Mantra adds a command palette and leader chords, and works without vim.

- **Palette** (`⌘K`). One search over open tabs in every workspace, commands, Zen's own actions, workspaces, bookmarks and history. If nothing matches, Enter opens the text as an address or a web search. `⌘K` on a result opens its actions.
- **Chords** (`⌘.`, then letters). They work from anywhere, even while typing in a page. Pause and a menu lists the next keys.
- **Vim layer** (optional). Hold `Space` as the leader when you're not typing. A tap still reaches the page, so video play/pause keeps working.

Two themes: `clean` (default) and `terminal`.

## Status

Built and tested in a separate test profile only. Nothing is installed in a daily profile yet.

| Contents | State |
|---|---|
| Command registry, chord menu, config, dual-role Space | done |
| Palette: tabs, commands, history, bookmarks, actions, frecency, previews | done |
| Missing commands, more scopes, multi-select, filters, undo, Quick Split, quicklinks | in progress |
| Movement, tidy and sessions, page pickers, automation, sidebar browse mode, page features | planned |

## No network code

Mantra makes no requests of its own: no update checks, telemetry, remote config or plugins. History and bookmarks are read through Firefox's read-only database connection. A web search runs only when you pick the search row, and there are no search suggestions. Usage counts for ranking are stored in `<profile>/chrome/mantra-usage.json`.

## Layout

```
src/mantra/
  mantra.sys.mjs        registers the window actors (loaded once)
  mantra.uc.js          browser window: keys, chord menu, palette host
  commands.sys.mjs      command registry and default chords
  config.sys.mjs        <profile>/chrome/mantra.json
  actors/               page-side key handling (child) and its trust check (parent)
  palette/              palette UI, data sources, fuzzy match, usage counts, CSS
docs/                   design doc and the clickable palette mockup
tools/                  test-profile scripts and Marionette tests
```

## Development

Mantra loads as a Sine-style mod: `chrome://sine/content/mantra/`.

1. `tools/restart.sh` copies `src/mantra` into the test profile (`mantra-test`) and starts Zen with Marionette on `localhost:2828`. Your normal Zen keeps running.
2. Tests use `tools/harness.py`: `python3 tools/tests/palette_workspace_moves.py`. Screenshots go to `tools/shots/`.

Turn off other keyboard extensions in the test profile before running key tests.
