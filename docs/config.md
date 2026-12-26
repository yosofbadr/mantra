# Settings and automation

`⌘. u ,` opens the settings card for the simple values. `j` `k` move, `←` `→` change a value and `⌫` restores the default. Changes are saved at once.

Everything is in one file, `<profile>/chrome/mantra.json`. `⌘. u o` opens it and `⌘. u r` reads it again after you edit it. A missing file means defaults.

If you make a mistake in the file, a notice says what it is:

- **The file isn't valid JSON**, such as after a missing comma. The notice gives the line. Your last working settings stay on, also after a restart, and Mantra doesn't write to the file until you fix it.
- **One value is wrong**, such as a misspelled setting or a command that doesn't exist. The notice names it. That value is ignored and the rest works.

Names that start with `_` or `$` are ignored, so you can use them for notes.

To find the profile folder, open `about:profiles` in Zen.

## Values

| Key | Default | Meaning |
|---|---|---|
| `leader` | `"Cmd+."` | Starts a chord |
| `palette` | `"Cmd+K"` | Opens the palette. `""` turns it off. |
| `newTab` | `"mantra"` | `⌘T` and `⌘L` open Mantra's box. `"zen"` keeps Zen's. |
| `theme` | `"clean"` | `"clean"` or `"terminal"` |
| `menuDelay` | `400` | Milliseconds before the chord menu appears |
| `search` | all `true` | What the palette lists as you type: `tabs`, `commands`, `workspaces`, `apps`, `bookmarks`, `history`, `closed` |
| `vim` | `false` | Vim layer |
| `space` | `"dual"` | With the vim layer. `"dual"`: tap Space for the page, hold it for chords. `"leader"`: Space always starts a chord. |
| `spaceFollowMs` | `0` | How long after you let go of Space a key still starts a chord. Every tap on Space waits this long too. |
| `tabNumbers` | `true` | Numbers beside the rows in browse mode |
| `browsePreview` | `true` | Preview card in browse mode |
| `tabMemory` | `true` | Memory in a tab's tooltip |
| `transcriptTimes` | `false` | Times in a YouTube transcript, on screen and when you copy it |
| `afterClose` | `"zen"` | Which tab shows after you close one: `"zen"` decides, `"last"` used, or `"parent"`, the tab that opened it |
| `duplicates` | `"notify"` | When a new tab opens a page already open in the same container: `"notify"` shows a toast, `"reuse"` closes the new tab and switches to the open tab, `"off"` does nothing. `⌘. u d` toggles `"reuse"`. |
| `snapshots` | `10` | How many snapshots to keep. `0` turns them off. |
| `snapshotMinutes` | `30` | Minutes between snapshots, 5 to 1440 |
| `keys` | `{}` | Chords to add or change. `null` removes one. |
| `vimKeys` | `{}` | The same for vim layer keys |
| `aliases` | `{}` | Short words for commands in the palette |
| `favorites` | `[]` | Written by the palette's actions panel |
| `chains`, `quickmarks`, `rules` | empty | See below |

The palette can write chords, aliases, favorites, chains, quickmarks and rules for you. By hand they look like this, with the command ids from [Keys](keys.md):

```json
{
  "keys": { "b q": "tab.close", "b g": null },
  "vimKeys": { "J": "tab.next" },
  "aliases": { "co": "tab.closeOthers" }
}
```

## Chains

A chain runs commands one after another. To record one, press `⌘. c r`, run the commands, press `⌘. c r` again and give it a name. Commands that ask a question can't be replayed. The recording leaves them out and says so. A chain shows in the palette as "Chain: name".

```json
{
  "chains": {
    "focus": {
      "label": "Focus mode",
      "steps": ["tab.closeOthers", { "wait": 500 }, "ui.compact"]
    }
  }
}
```

A step is one of:

- a command id
- `{ "wait": 500 }`, in milliseconds, at most 10000
- `{ "open": "https://example.com", "where": "tab" }`, where `where` is `tab`, `current` or `background`
- `chain.other`, to run another chain, at most 4 deep

A chain has at most 50 steps and stops at the first one it can't run.

## Quickmarks

`⌘. m` and one key opens a page or a set of pages. `⌘. m +` saves this tab. `⌘. m *` saves every tab in this workspace.

```json
{
  "quickmarks": {
    "g": "https://github.com/notifications",
    "w": {
      "name": "Work",
      "urls": ["https://mail.example.com", "https://calendar.example.com"],
      "open": "workspace"
    }
  }
}
```

`open` is `tabs`, `folder`, `split` (up to 4 pages) or `workspace`. A set has at most 20 pages. If it's already open, the quickmark goes there instead. `⌘. m m` lists your quickmarks and can open a second copy. The keys `m`, `+` and `*` are taken.

## URL rules

A rule sends a new tab to a workspace or a container when its first page matches. `⌘. c w` and `⌘. c o` make one for the site you're on. `⌘. c u` lists them and changes their order.

```json
{
  "rules": [
    { "match": "github.com/mozilla/*", "workspace": "Firefox" },
    { "match": "github.com", "workspace": "Work" },
    { "match": "youtube.com", "container": "Personal" }
  ]
}
```

- `github.com` also matches its subdomains. A pattern with `/` or `*` matches the site and path from the start.
- The first matching rule wins. There can be 100.
- A container rule opens the page again in the container, because a tab can't change container.
- Rules skip pinned tabs, Essentials, restored tabs, and tabs that a chain or quickmark opened.
