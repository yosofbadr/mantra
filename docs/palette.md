# Palette

`⌘K` opens the palette. `⌘T` and `⌘L` open the same box for addresses and searches. This page covers what you can type and which keys work.

In these docs, `⌘. f t` means: press `⌘.`, let go, then press `f` and `t`.

## What it searches

Type to search tabs in every workspace, commands, workspaces, web apps, bookmarks, history and closed tabs together. Press `↓` in the empty box for recent items. Results that only loosely match appear below the web search row.

Start with a prefix to search one kind of thing:

| Prefix | Searches | Chord |
|---|---|---|
| `@` | open tabs, grouped by workspace, with a preview | `⌘. f t` or `⌘. Space` |
| `>` | commands | `⌘. f c` or `⌘. :` |
| `#` | history | `⌘. f h` |
| `*` | bookmarks | `⌘. f b` |
| `<` | recently closed tabs and windows | `⌘. f r` |

Downloads (`⌘. f d`), extensions (`⌘. f x`) and `about:` pages (`⌘. f p`) have their own lists.

The **Search shows** settings pick what the main search lists. A kind you turn off is still there behind its prefix.

## Addresses: ⌘T and ⌘L

Both use Zen's own address bar results from your history, bookmarks and open tabs. `Enter` opens a new tab after `⌘T` and changes the current tab after `⌘L`. `⌘L` selects the current address, so you can type over it.

After `⌘T`, type `>` to search commands, or press `↓` in the empty box for the tabs in this workspace. That list follows the sidebar: Essentials, pinned and normal tabs, and nested folders. It opens on the current tab and shows which tabs are loaded. `Enter` on a folder opens or closes it. Type to filter, including tabs in closed folders.

To keep Zen's address bar instead, change **Address shortcuts** in the settings.

## Web apps

Type an app's name to get it first: "slack" offers Slack, "gcal" Google Calendar. If the app is open in a tab, `Enter` goes to that tab. Otherwise it opens the address you visited last. About 50 apps are built in, listed in [`apps.sys.mjs`](../src/mantra/palette/apps.sys.mjs).

## Things you can type

| Type | Result |
|---|---|
| `github \| youtube` | Split view with both, up to 4 parts |
| `github - youtube` | Split view, one above the other |
| `\| youtube` | Split view of this tab and YouTube |
| `+wikipedia.org` | Opens the page in Glance |
| `gh mantra` | A quicklink: a bookmark keyword (with `%s`, `%S` or `{clipboard}` in its address) or a search engine keyword |
| `12*(3+4)` | Calculator. `Enter` copies the result, `⌘↵` puts it in the box. |
| `is:audio ws:work` | Filters, see below |

Each part of a split can be an open tab, an address, a quicklink, a page from history or a web search. The row shows what each part means before you press `Enter`.

### Filters

Filters combine with text and with each other. A `-` in front reverses one: `-is:pinned`.

| Filter | Finds tabs |
|---|---|
| `is:` | `audio`, `muted`, `loaded`, `unloaded`, `pinned`, `essential`, `dup`, `split` or `folder` |
| `ws:work` | in that workspace |
| `site:github.com` | on that site |
| `in:reading` | in that folder |
| `age:>3d` | you haven't used for 3 days |

## Site search

Mantra uses the search engines and keywords from Zen's settings, under Search. Type a keyword such as `y`, then `Tab` or `Space`, then your search. Pages from that site in your history appear below the search row. `Backspace` in the empty box leaves site search.

`⌘. s` and an engine's keyword starts a site search from anywhere, and searches the selected text at once if there is any. `⌘. s s` searches the site you're on.

Mantra never asks a search engine for suggestions.

## Keys

| Key | Action |
|---|---|
| `Enter` / `⌘↵` | Main action / second action |
| `Ctrl+Enter` | Run it and keep the palette open |
| `Shift+Enter` | Search the web for the text, whichever row is selected |
| `⌘K` or `→` | Actions for the selected row |
| `↑` `↓`, `Ctrl+P` `Ctrl+N` | Move |
| `Tab` or `⇧`-click | Mark a row. With rows marked, `Enter` lists actions for all of them. |
| `⌘⇧A` | Mark every tab in the results, or clear the marks |
| `⌘Y` | Hide or show the preview |
| `⌘Z` | Undo a tab change made since the palette opened |
| `⌘⇧C` | Copy the results, or the marked tabs, as a Markdown list |
| `⌘⇧⌫` | Delete the selected history entry |
| `Esc` | Back one step: clears the text, then the site or scope, then the marks, then closes |

## Actions, favorites and aliases

`⌘K` on a row lists what you can do with it. For any row you can add it to favorites, which show first in the empty palette, or reset its ranking. For a command you can also:

- **Assign keys…** gives it a chord.
- **Set alias…** gives it a short word that puts it first.

Mantra writes these to [`mantra.json`](config.md). The palette ranks things you pick often higher. "Reset palette ranking" clears those counts and keeps your favorites, aliases and keys.
