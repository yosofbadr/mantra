# How it works

Mantra is plain JavaScript with no build step and no dependencies. Sine loads two files from `src/mantra`:

- `mantra.sys.mjs`, once per browser session. It registers the page side and reads the config.
- `mantra.uc.js`, in every browser window. It starts `window.js` and shows a notice if that fails.

`window.js` handles keys, runs chords, draws the chord menu and hosts the palette.

## Files

| File | What it does |
|---|---|
| `commands.sys.mjs` | Every command, with its default chord. The chord menu, palette, cheat sheet and config all read this list. |
| `descriptions.sys.mjs` | One line per command, for the palette preview and [keys.md](keys.md) |
| `keys.sys.mjs` | Vim layer keys, sequences and counts |
| `ops.sys.mjs` | Tab, workspace, folder and split operations |
| `undo.sys.mjs` | One undo step for each change to tabs |
| `movement.sys.mjs` | Harpoon, marks, jump list, related tabs |
| `tidy.sys.mjs` | Stash, old tabs, sessions, snapshots |
| `automation.sys.mjs` | Chains, quickmarks, URL rules |
| `browse.sys.mjs` | Lists of closed tabs, downloads, extensions and `about:` pages |
| `sidebar.sys.mjs` | Sidebar browse mode |
| `arrange.sys.mjs` | The split map |
| `tasks.sys.mjs` | Memory and CPU for each tab |
| `settings.sys.mjs`, `cheatsheet.sys.mjs` | The two cards |
| `config.sys.mjs`, `store.sys.mjs` | `mantra.json` and `mantra-state.json` |
| `files.sys.mjs` | Reads and writes those files, with backups |
| `health.sys.mjs` | Errors, problems and the text for Copy diagnostics |
| `notice.sys.mjs` | The notice at the bottom right |
| `page.sys.mjs` | Asks a page for its links, headings, text, media and transcript |
| `transcript.sys.mjs` | YouTube transcripts, from a tab or from a page loaded out of sight |
| `pagedata.sys.mjs`, `pagekeys.sys.mjs` | Answer that, and run scrolling, hints and visual mode. Both run inside the page's process. |
| `actors/` | Connects the page's process to the browser window |
| `palette/` | The palette: UI, sources, filters, query syntax, matching, ranking |

Imports are relative and other paths come from the file's own location, so `src/mantra` works from any folder.

## When something breaks

Mantra uses Zen's internals, so an update can break part of it. Each step of the start in `window.js` runs in `part(name, …)`. When one throws, the notice names it and the others still run. If the palette can't open, `⌘T` and `⌘L` open Zen's own search.

Use `logError(what, error)` from `health.sys.mjs` instead of `console.error`. The error then shows up in Copy diagnostics. `what` is a fixed text, because people paste the result in public. Pass addresses and titles as extra arguments, which go only to the console.

Load Zen's and Firefox's modules when you need them, not with an `import` at the top. A module that has moved then breaks one feature and not everything.

Call `Ops.refusePrivate(win)` before you save anything about a window's tabs, and add the command to `SAVES_TABS` in `commands.sys.mjs`.

## Pages are not trusted

Pages run in other processes. A window actor (`MantraChild`) sees each key before the page does and decides whether it belongs to Mantra. It acts only on trusted events, so a page can't fake a key press.

A page's process could still be taken over, so `MantraParent` doesn't trust what the child sends. It accepts a short list of messages, checks the type and length of each value, and only listens to the selected tab of the focused window. A page can start a chord or run a command that's bound to a key. It can't name any other command.

Text from pages is never put into the UI as HTML.

## Why there is a separate palette

Zen's address bar can take extra results from a mod, but not extra modes: the list of modes (`RESULT_SOURCE`) is frozen. It also has no preview pane and no actions panel. So the palette is its own overlay. For `⌘T` and `⌘L` it asks Zen's address bar code for results and shows them itself.

## Things to know about Zen and Firefox

These took a while to find. Zen 1.27 is based on Firefox 162.

**Keys and focus**

- To give a page the Space it missed, the child replays it with `nsITextInputProcessor` and `beginInputTransactionForTests`. That is the only kind that works in a page's process.
- When a workspace is empty, Zen selects its own hidden tab and focuses the address bar a moment later. The palette and browse mode take the focus back.
- `document.notifyUserGestureActivation()` has to run before Mantra clicks a link or plays a video for the user. Otherwise the page's process treats it as the page acting alone.
- Firefox 160 removed `windowUtils.sendMouseEvent`. Use `window.synthesizeMouseEvent` with `{ toWindow: true }`.
- The first "find again" after a new search can land on the match that's already selected.

**Tabs**

- Tabs are restored with `SessionStore.setTabState`. Moving a tab to another workspace right after that loses its state, so switch workspace first, then add the tab.
- A tab's container is fixed when the tab is made. A container rule has to open the page again.
- `gBrowser.tabs` lists only the current workspace and Essentials. `gZenWorkspaces.allStoredTabs` lists all of them.
- Tabs in one process share its memory, and there's no way to split the number between them.

**Modules**

- `setTimeout` isn't a global in a `.sys.mjs` module. Take it from a window or from `Timer.sys.mjs`.
- `ownerGlobal` is undefined in modules. Use `ownerDocument.defaultView`.
- Page processes can read files only inside the profile. A symlink to the repo leaves the page side unloaded, so copy the files.
