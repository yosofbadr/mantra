# Mantra

Keyboard control for [Zen browser](https://zen-browser.app). Mantra adds a command palette and leader chords. You don't need to know vim to use it.

- **Palette** (`⌘K`). Search tabs across workspaces, commands, apps, bookmarks, history and closed tabs. Type to search or press `↓` for recent items. Loose title matches appear below web search. The selected result stays selected while it still matches the text.
- **Address search** (`⌘T`, `⌘L`). Both open Mantra using Zen's local address-bar results. Enter on a search or address opens a new tab with `⌘T` and navigates the current tab with `⌘L`. `⌘L` selects the current address so you can type over it. The **Address shortcuts** setting restores Zen's address bar.
- **Site search** (`y cats`, `⌘. s y`). Search YouTube, GitHub, Reddit or any engine in Zen's search settings by its keyword. `⌘. s s` searches the site you're on.
- **Chords** (`⌘.`, then letters). They work from anywhere, even while you type in a page. If you pause, a menu lists the next keys.
- **Vim layer** (optional). Hold `Space` as the leader when you're not typing. A tap still reaches the page, so video play/pause keeps working. Normal-mode keys such as `H`, `L`, `x` and `m a` work outside text fields, and so do page keys: `j` `k` scrolling with counts, `f` link hints, `v` visual mode, `/` find and `]]` next page.
- **Movement.** Harpoon (4 tabs per workspace, one key each), tab marks, a jump list across workspaces, and parent, child and sibling tabs by opener.

Two themes: `clean` (default) and `terminal`. Both have the same features and keys.

## Palette

### Scopes

Start the search with a prefix to search one kind of thing:

| Prefix | Searches | Chord |
|---|---|---|
| `@` | open tabs. "List open tabs" in the palette opens this list on the current tab, grouped by workspace, with a preview on the right. | `⌘. f t` or `⌘. Space` |
| `>` | commands | `⌘. f c` or `⌘. :` |
| `#` | history | `⌘. f h` |
| `*` | bookmarks | `⌘. f b` |
| `<` | recently closed tabs and windows | `⌘. f r` |

Downloads (`⌘. f d`), extensions (`⌘. f x`) and `about:` pages (`⌘. f p`) open as their own lists. Typing `about:` in the main search lists matching pages too.

### Apps

Typing the name of a popular web app lists it first: "slack" offers Slack, "cal" Google Calendar, "gcal" the same. About 50 apps are built in, among them Gmail, Outlook, Notion, Linear, GitHub, Figma, Teams and WhatsApp. When the app is open in a tab, the row switches to that tab. Otherwise `Enter` opens the app in a new tab. If your history has visits to one of the app's addresses, Mantra opens the one you visited last, so Outlook opens outlook.live.com or outlook.office.com, whichever you use. Apps you have visited rank higher. The "Search shows" setting turns Apps off. The list is in `palette/apps.sys.mjs`.

### Query syntax

| Type | Result |
|---|---|
| `github \| youtube` | Split view with both. Up to 4 parts, a grid past 2. |
| `github - youtube` | Split view, one above the other. |
| `\| youtube` | Split view of the current tab and youtube. |
| `+wikipedia.org` | Opens the page in Glance. |
| `gh mantra` | Quicklink: a bookmark keyword (`%s`, `%S`, `{clipboard}`) or a search engine alias without the `@`. |
| `12*(3+4)` | Calculator. Enter copies the result. `⌘↵` puts it in the search. |
| `is:audio`, `ws:work`, `site:github.com`, `age:>3d`, `in:folder` | Filters. They combine with text, and `-` negates one (`-is:pinned`). |

### Site search

Mantra uses the search engines in Zen's settings (Settings > Search). Type a configured keyword, such as `y` for YouTube, then press Tab or Space to start a site search. Below the search action, Mantra lists matching pages from that site's history. Enter opens the search in a new tab from `⌘T` or `⌘K`, or uses the current tab from `⌘L`. Backspace on empty text returns to the main search.

Typing part of the name works too: `you`, then `Tab` on the "Search YouTube" row sets the chip.

From anywhere, `⌘. s` and the engine's keyword open the palette with the chip already set. If text is selected on the page, it searches that text at once. `⌘. s s` searches the current site: with the site's own engine if you have one (on youtube.com that is YouTube), else with the default engine and `site:`.

Suggestions come only from local history. Mantra never asks a search engine for suggestions. `tools/add-engines.py` adds YouTube (`y`), GitHub (`h`), X (`x`) and Reddit (`r`) and sets Google's keyword to `g`. Adding an engine sends nothing, because its icon comes from the local favicon store.

Each Quick Split part can be an open tab, a URL, a quicklink, a history page or a web search. The row shows what each part resolved to before you press Enter. Filters also accept `is:muted|unloaded|loaded|dup|pinned|essential|split|folder`.

### Keys

| Key | Action |
|---|---|
| `Enter` / `⌘↵` | Main action / second action |
| `Ctrl+Enter` | Run and keep the palette open |
| `Shift+Enter` | Search the web for the text, whatever row is picked |
| `⌘K` or `→` | Actions for the selected row |
| `↓` in the empty bar | Show current workspace tabs after `⌘T`, or recent items after `⌘K` |
| `>` after `⌘T` | Open command search in the same bar |
| `Tab`, `⇧`-click | Mark a row. With marks, Enter opens bulk actions. On a site search row, `Tab` sets the chip instead. |
| `⌘Y` | Hide or show the preview pane (shown by default) |
| `⌘A` | Select all text in the search box |
| `⌘⇧A` | Mark or clear every tab in the palette results |
| `⌘⇧C` | Copy the results (or the marked tabs) as a Markdown list |
| `⌘⇧⌫` | Delete the selected history entry |
| `⌘Z` | Undo a tab change made since the palette opened |
| `↑` `↓`, `Ctrl+N` `Ctrl+P` | Move |
| `Esc` | Back one step. Clears the text, then the chip, then the marks, then closes. |

Type `settings` in address search to find both Zen Settings and Mantra Settings. Type `mantra settings` to select Mantra Settings directly. Where Zen offers Developer Mode for the current site, type `developer mode` and press Enter to toggle its toolbar.

The workspace tab list opens on the current tab and follows the sidebar order, including Essentials, pinned and unpinned tabs, and nested folders. Each tab shows whether it's loaded. Press Enter on a folder to expand or collapse it in both places. While the list is open, type to filter tabs by title or URL, including tabs in collapsed folders. Press Esc on an empty filter to return to address search.

The actions panel also has these for any row: add to favorites, reset its ranking, and copy all results. Commands also get "Assign keys…" and "Set alias…". Favorites show first when the search is empty. An alias is a short word that puts its command first. "Reset palette ranking" clears every usage count and keeps favorites, aliases and keys.

Bulk tab changes can be undone: close, move to workspace, folder changes, pin, mute, sort and group by site. `⌘. U` undoes the last one, and puts each tab back in its workspace, folder and place.

## Chords

`⌘.` (or `Space` with the vim layer) followed by:

`⌘. ?` (or `?` with the vim layer) opens a cheat sheet with every key in effect, including keys you set in the config. Type to filter it. `Esc` or `?` closes it. `⌘. f k` is the searchable list that runs the key you pick.

| Group | Keys |
|---|---|
| `b` tabs | `d` close, `o` close others, `u` reopen, `c` duplicate, `p` pin, `m` mute, `a` media, `x` close duplicates, `s` sort, `g` group by site, `w` to workspace, `C` open in container, … |
| `f` find | `f` everything, `t` tabs, `c` commands, `h` history, `b` bookmarks, `r` closed, `d` downloads, `x` extensions, `p` about: pages, `u` URL, `l` links on the page, `o` page outline, `g` text in open tabs, `a` tab playing sound |
| `Tab` workspaces | `]` `[` next and previous, `1`–`9` by number, `n` new, `s` switch, `r` rename, `d` delete, … |
| `w` split view | `v` side by side, `s` top and bottom, `g` grid, `>` `<` wider and narrower, `+` `-` taller and shorter, `=` even sizes, `a` arrange on a grid, `r` rotate, `f` flip, `d` off, … |
| `z` folders | `n` new, `a` add, `x` take out, `r` rename, `u` unpack, `d` delete, `w` to workspace, … |
| `u` interface | `c` compact, `b` show or hide the sidebar, `s` sidebar side, `f` full screen, `,` settings, `n` tab numbers, `T` Mantra theme, `v` vim layer, `o` open config, `r` reload config, … |
| `y` copy | `y` URL, `m` Markdown link, `t` title, `h` site name, `a` a link on screen (hints) |
| `p` page | `f` click (hints), `F` new tab, `b` background tab, `i` text field, `v` visual mode, `/` find, `]` `[` next and previous page, `u` up one level, `U` site home, `r` reload, `p` pass keys to the page, `-` `=` `0` video speed |
| `g` go to | `p` parent tab, `c` child tabs, `s` sibling tabs, `d` other tabs with this page, `j` jump list, `m` marks, `M` mark this tab, `0` first tab, `$` last tab |
| `h` Harpoon | `a` add tab, `h` list, `d` remove tab, `c` clear |
| `t` tidy | `t` overview, `d` close duplicates, `o` old tabs, `u` unload old tabs, `s` tabs by site, `m` tabs by memory, `x` stash tab, `X` stash workspace, `l` stashed lists |
| `q` sessions | `s` save workspace, `l` sessions, `S` snapshots, `n` take a snapshot now |
| `c` chains and rules | `r` record a chain (again to stop and save), `c` chains, `w` rule: this site opens in a workspace, `o` rule: this site opens in a container, `u` URL rules |
| `s` site search | `s` this site, then one key per engine keyword (`y` YouTube, `h` GitHub, `g` Google, …) |
| `m` quickmarks | `m` quickmarks, `+` save this tab as a quickmark, `*` save this workspace as a project, then `m` and the quickmark's key opens it |
| single keys | `e` browse the sidebar, `Space` tabs, `:` commands, `` ` `` last tab, `.` repeat last command, `U` undo, `o` `i` back and forward in the jump list, `1`–`4` Harpoon slots |

Sort (`b s`) and group by site (`b g`) show the new order or the folders first. Enter applies the change.

Split view (`w v`, `w s`) splits the tabs you ⌘-clicked in the sidebar. With only the current tab, it asks which tab goes beside it. A grid (`w g`) needs 3 or 4 ⌘-clicked tabs. `w >` `w <` `w +` `w -` resize the current pane by 5%, like vim's `Ctrl-w`. They repeat without the leader: `⌘. w > > >` widens it three times, and a pause of 1.5 seconds ends it.

`w a` opens a small card at the bottom of the page that shows the split as a map. Arrows pick a pane, Shift+arrows swap it with its neighbour, and `1`–`9` place it on part of the screen: `1` `2` left and right half, `3` `4` top and bottom half, `5` `6` left and right two thirds, `7` `8` `9` left, middle and right third. `r` rotates, `f` flips, `=` evens the sizes. Tab shows a 6×4 grid: move with the arrows, Space starts a box, Enter puts the pane in it, and the other panes fill the rest. While you draw, the map shows where every pane will go. A box that can't work turns red, and the line under the map says why (for example, a box down the middle leaves two gaps for one pane). With the mouse, drag a pane onto another to swap them, or drag across cells. Every change shows at once. Enter closes the card on the picked pane, Esc closes it where you are, and one Undo puts back the layout from before the card opened.

`b D` closes the tab and goes to the last used tab. `b P` closes it and goes to the tab that opened it. `f k` lists every key.

## Vim layer keys

With `"vim": true`, these work when you're not typing in a field:

| Key | Action |
|---|---|
| `H` `L` | Previous and next tab |
| `x` `X` | Close tab, reopen closed tab |
| `<<` `>>` | Move tab up or down |
| `g0` `g$` | First and last tab |
| `Ctrl-o` `Ctrl-i` | Page back and forward |
| `m` + letter, `'` + letter | Mark the tab, go back to it |
| `:` | Commands |
| `.` | Repeat last command |
| `?` | Cheat sheet: every key on one card |
| `Ctrl-h` (`Ctrl-l` with the sidebar on the right) | Browse the sidebar |
| `Esc` | In a text field: leave the field. If the page uses the first `Esc` (to close its suggestions), a second `Esc` leaves |
| `j` `k` `h` `l` | Scroll down, up, left, right |
| `d` `u`, `Ctrl-d` `Ctrl-u` | Half a page down and up |
| `gg` `G` | Top and bottom of the page |
| `f` `F` `gf` | Link hints: click, open in a new tab, open in a background tab |
| `i` `gi` | Hints on text fields, the first text field |
| `yy` `yl` `yh` `ym` `ya` | Copy URL, title, site name, Markdown link, a link on screen (hints) |
| `/` `n` `N` `*` | Find, next and previous match, find the selected text |
| `v` `V` | Visual mode, visual line mode |
| `[[` `]]` | Previous and next page (`rel` links, then links named Next, Older, ›, …) |
| `gu` `gU` | Up one level in the address, the site's home page |
| `r` | Reload |
| `zi` `zo` `zr` | Zoom in, out, reset |
| `p`, `Alt-i` | Pass every key to the page until `Esc`, pass one key |
| `-` `=` `_` `+` | Video speed: slower, faster, normal, 2× |

A number before a key repeats it: `5j` scrolls five steps, `3L` moves three tabs on. Holding a scroll key keeps scrolling. If you pause after a key that starts others, such as `g`, a menu lists the next keys.

Change them with `vimKeys` in the config.

## Page keys

These need the vim layer for single keys. The same actions are under `⌘. p` and `⌘. y` without it.

- **Hints.** `f` puts a small label just above the start of every link, button and field on screen, in reading order, so the label doesn't cover the link text. Most labels are one letter. When there are more targets than letters, a group of targets shares one letter (all of `oa` `ob` `oc` show as `o`, outlined). Type `o` and each one in the group shows its own second letter. Hold `Shift` to fade the labels and read what's under them. `F` and `gf` open links in a new or background tab, `ya` copies a link, `i` labels text fields only and focuses the field at once when there is only one. `Esc` or `Backspace` takes back a letter, and `Esc` with no letters typed cancels. Labels are dark on light pages and yellow on dark pages, never overlap each other, and hide as soon as they stop matching what you typed. Labels are drawn in a layer the page's scripts can't see or change, and clicks are real mouse events, so the page's own handlers run.
- **Visual mode.** `v` selects from the selection, or from the first text on screen. Move with `h` `j` `k` `l`, `w` `b`, `0` `$`, `gg` `G`, swap ends with `o`, switch to line mode with `V`, and copy with `y`. A badge in the corner shows the mode.
- **Pass-through.** `p` hands every key to the page until `Esc`, for sites with their own shortcuts. `Alt-i` hands over one key. `⌘.` and `⌘K` still work.
- **Video speed.** `-` and `=` change the speed of the page's main video or audio in steps of 0.25 (0.25× to 4×). A toast shows the new speed.

The chord menu lists every key, and the palette shows the chord of the selected command.

## Sidebar browse mode

`⌘. e` moves the keys to the sidebar. A highlight starts on the current tab, and each row shows how far it is from the highlight, so `3j` is easy to read off. The highlighted row shows its position instead. `⌘. u n` or the `tabNumbers` setting hides the numbers. Moving the highlight doesn't switch tabs. A highlighted folder is outlined as a whole, with its tabs. A card beside the sidebar shows the highlighted tab: its icon, title and site, a picture, its workspace and when you last used it. A folder shows its tabs. The card uses the same style as the palette, and Firefox's own hover preview is hidden while you browse. `Tab` turns the card off or on, and the choice is saved as `browsePreview`. A box at the bottom shows where you are, what is selected and the main keys.

| Key | Action |
|---|---|
| `j` `k`, `↓` `↑` | Move, with a count: `5j` |
| `gg` `G`, `12G` | First row, last row, row 12 |
| `Enter`, `o` | Go to the tab and leave. On a folder: open or close it. |
| `l` `→` | Show the tab and stay. On a folder: open it, or step into it. |
| `r`, `3r` | Load the tab in the background and stay on the tab you're on. A loaded tab reloads. Works on the selected tabs, a count, or a folder's tabs. |
| `h` `←` | Close the folder, or go to the folder this tab is in |
| `H` `L` | Previous and next workspace |
| `v`, `J` `K` | Select the row, select while moving |
| `x`, `3x` | Close the selected tabs, or 3 tabs from the highlight. On a folder, a card asks: `1` deletes it and closes its tabs, `2` deletes it and keeps them. `j` `k` and `Enter` also pick, Esc cancels. `u` undoes it. |
| `y` then `p` `P` | Move tabs after or before the highlight, from any workspace. On a folder or a tab in one, they go into the folder. |
| `a` | Palette actions for the selected tabs |
| `m` + key, `'` + key | Set a mark, go to it |
| `zM` `zR`, `za` `zo` `zc` | Close or open every folder, or this one |
| `Tab` | Preview card off or on |
| `/` | Search tabs in the palette |
| `?` | Show every key in the box |
| `Esc` | Clear the selection, then leave and go back to the tab you started on |

`⌘.` leaves and starts a chord, `⌘K` opens the actions, `Ctrl-l` (`Ctrl-h` with the sidebar on the right) leaves and gives the keys to the page. A click anywhere also leaves. In compact mode the sidebar shows while you browse.

## Tidy and sessions

- **Stash** puts tabs in a named list and closes them: one tab (`t x`), the workspace's unpinned tabs (`t X`), a site from `t s`, an age from `t o`, or the tabs you marked in the palette. `t l` restores a whole list or one tab. Restored tabs stay unloaded until you select them. Undo after a stash reopens the tabs and drops the list.
- **Old tabs** (`t o`, `t u`) groups tabs by the last time you selected them: 1 hour, 1 day, 3 days, 1 week, 1 month. Pinned tabs, essentials, the current tab and tabs playing sound are never in these lists. Before closing, a list shows each tab with "used N days ago". Zen's own tab unloader handles unloading on a timer. Mantra doesn't duplicate it.
- **Tabs by memory** (`t m`) reads the local process list. Tabs that share a process share its memory, and the list says so.
- **Sessions** (`q s`) save a workspace's tabs under a name. A session with the same name is replaced. `q l` restores one as a new workspace or into the current one.
- **Snapshots** save every workspace every `snapshotMinutes`, keeping the last `snapshots`. A snapshot that matches the previous one is skipped. `q S` restores one workspace or all of them.
- **Pinned section repair.** Zen sometimes leaves a normal tab among the pinned tabs. After that, every new tab opens there too and looks pinned. When a tab opens, and once at startup, Mantra moves normal tabs out of the pinned tabs, to the top of the normal tabs, in order. Tabs in folders and Glance previews are left to Zen.
- **Duplicate notice.** When a new tab opens a page that is already open, a toast says where the other copy is, and `g d` goes there. Turn it off with `"duplicates": "off"`.

Only http, https, file, about, data, view-source and moz-extension addresses are saved. Blank pages and the new tab page are skipped.

## Page lists and media

- **Links** (`f l`) lists the links you can see on the page, the ones on screen first. Enter follows the link as a click would. `⌘↵` opens it in a background tab. The actions also open it beside this tab in a split, or copy it.
- **Outline** (`f o`) lists the page's headings, with "you are here" on the one you're reading. Enter scrolls to it. "Copy link to heading" copies the address with the heading's anchor.
- **Text in open tabs** (`f g`) searches the text of every loaded tab. Enter goes to the tab and selects the match. Unloaded tabs aren't searched, because that would load them.
- **Media** (`b a`) lists tabs with audio or video: playing now, played before, or the tab you're on. Each row shows play state, time, speed and mute. The actions play or pause, go back or forward 10 seconds, change speed, mute, go to the tab, or pause everything else, without leaving the tab you're on. "Play or pause media" and "Pause media in every tab" are in the palette too.
- **Tasks** (`⌘. u a`) lists every loaded tab with its memory and CPU, busiest first, from the same data as `about:processes`. Below the tabs are Zen itself, graphics, extensions, and frames and workers that aren't tabs. A line at the top shows the totals and how many tabs are unloaded. The list updates every 2 seconds. Type to filter, `⌘M` sorts by memory and back, `⌘U` unloads the picked tab, and `⌘K` also reloads or closes it. Tabs from the same site can share a process. Their numbers can't be split, so each of those rows shows the shared total and says so.
- **Tab memory on hover.** Hover a tab and its tooltip shows the tab's memory under the title, the same number as in Tasks. With Firefox's tab preview card on (`browser.tabs.hoverPreview.enabled`), the line is in the card instead. A tab that shares a process says how many other tabs share it, and an unloaded tab says "Unloaded". The `tabMemory` setting turns it off.

The page's own text never becomes HTML in the palette. Play and link clicks from the palette count as a click on the page, so autoplay rules allow them and Back still returns to the page.

## Automation

Chains, quickmarks and URL rules live in `mantra.json`. The palette writes them for you, and you can edit them by hand.

- **Chains** run commands one after another. Record one with `c r`: run the commands, press `c r` again and give it a name. Commands that ask a question can't be replayed, so the recording leaves them out and the toast says which. A chain is also a palette command ("Chain: name"), and `.` repeats the whole chain. By hand, a step is a command id, `{ "wait": 500 }` (milliseconds, at most 10000) or `{ "open": "https://…", "where": "tab" }` with `where` one of `tab`, `current` or `background`. A step named `chain.other` runs another chain, at most 4 deep. A chain stops at the first step it can't run and shows a toast with the step number.
- **Quickmarks** open a page or a set of pages with `m` and one key. `m +` saves this tab, `m *` saves every tab in this workspace as a project. `open` says how a set opens: `tabs`, `folder`, `split` (up to 4 pages) or `workspace`. When the page, folder or workspace is already open, the quickmark goes there instead. "Open a new copy" in `m m` opens it again. The keys `m`, `+` and `*` are taken.
- **URL rules** send a new tab to a workspace or a container when its first page matches. `c w` and `c o` make a rule for the current site. A plain site such as `github.com` covers its subdomains. A pattern with `/` or `*`, such as `github.com/mozilla/*`, matches site and path from the start. The first matching rule wins, and `c u` changes the order. A container rule opens the page again in the container, because a tab can't change container. Rules leave pinned tabs, essentials, restored tabs and tabs a chain or quickmark opened alone.

```json
{
  "chains": {
    "focus": { "label": "Focus mode", "steps": ["tab.closeOthers", "ui.compact"] }
  },
  "quickmarks": {
    "g": "https://github.com/notifications",
    "w": { "name": "Work", "urls": ["https://mail.example.com", "https://calendar.example.com"], "open": "workspace" }
  },
  "rules": [{ "match": "github.com", "workspace": "Work" }]
}
```

## Config

**Settings** (`⌘. u ,`, or "Settings" in the palette) shows the simple values below on one card. `j` `k` move, `←` `→` or `Enter` change a value, `⌫` puts back the default, and `Enter` on Leader or Palette records a new shortcut. Each change is saved to the file at once. The last row opens the file for chords, aliases, chains, quickmarks and rules. The "Search shows" switches pick what the palette lists as you type. Turn off History, for example, and only `#` finds history.

`<profile>/chrome/mantra.json`. A missing file means defaults. "Reload Mantra config" (`⌘. u r`) re-reads it. Mantra won't overwrite a file that isn't valid JSON. It shows a toast instead.

| Key | Default | Meaning |
|---|---|---|
| `theme` | `"clean"` | `"clean"` or `"terminal"` |
| `tabNumbers` | `true` | Relative numbers beside the rows in sidebar browse mode |
| `browsePreview` | `true` | Preview card for the highlighted tab in sidebar browse mode |
| `tabMemory` | `true` | The tab's memory in the tooltip when you hover a tab |
| `search` | all `true` | What the palette lists as you type: `tabs`, `commands`, `workspaces`, `bookmarks`, `history`, `closed`. A kind set to `false` is left out, and its prefix still finds it. |
| `leader` | `"Cmd+."` | Chord leader |
| `palette` | `"Cmd+K"` | Palette shortcut. `""` turns it off. |
| `menuDelay` | `400` | Milliseconds before the chord menu appears |
| `vim` | `false` | Vim layer |
| `space` | `"dual"` | `"dual"`: tap Space for the page, hold it for chords. `"leader"`: Space always starts a chord. |
| `spaceFollowMs` | `0` | How long after releasing Space a key still starts a chord |
| `keys` | `{}` | Extra or changed chords: `{ "b x": "tab.close" }`. `null` removes a default. |
| `aliases` | `{}` | Palette aliases: `{ "co": "tab.closeOthers" }` |
| `favorites` | `[]` | Palette favorites. The actions panel adds and removes them. |
| `vimKeys` | `{}` | Extra or changed vim layer keys: `{ "gn": "tab.next" }`. `null` removes a default. |
| `afterClose` | `"zen"` | Tab shown after closing one: `"zen"`, `"last"` (last used) or `"parent"` (the tab that opened it) |
| `snapshots` | `10` | How many snapshots to keep. `0` turns them off. |
| `snapshotMinutes` | `30` | Minutes between snapshots, 5 to 1440 |
| `duplicates` | `"notify"` | `"notify"` or `"off"`: the toast when a new tab's page is already open |
| `newTab` | `"mantra"` | Search UI for `⌘L` and for new tabs when Zen would show its search box |
| `chains` | `{}` | Command chains, see Automation. At most 50 steps each. |
| `quickmarks` | `{}` | Quickmarks by key: an address, or `{ name, urls, open }` with at most 20 addresses |
| `rules` | `[]` | URL rules: `{ match, workspace }` or `{ match, container }`, at most 100 |

Assign keys, set aliases and add favorites from the palette, and it writes this file for you.

## Status

Everything here is tested in a separate test profile. Mantra runs as a local Sine mod.

### Install

Your profile needs [Sine](https://github.com/CosmoCreeper/Sine), which provides the `chrome/sine-mods` folder. Quit Zen, then run:

```sh
tools/install-profile.sh "$HOME/Library/Application Support/zen/Profiles/<profile>"
```

The script copies `src/mantra` into `chrome/sine-mods/mantra` and adds a local entry to `mods.json` with updates off. The script never touches your config in `chrome/mantra.json`. To update, pull and run the script again. It refuses to run while a Zen instance other than the test profile is open.

| Contents | State |
|---|---|
| Command registry, chord menu, config, dual-role Space | done |
| Palette: tabs, commands, history, bookmarks, actions, frecency, previews | done |
| Missing commands, more scopes, marks, filters, undo, query syntax, favorites, aliases, keys from the palette | done |
| Movement: Harpoon, marks, jump list, opener relations, close and go, vim layer keys | done |
| Tidy and sessions: stash, old tabs, sites, memory, sessions, snapshots, sort preview, duplicate notice | done |
| Page lists and media: links, outline, text in open tabs, media list | done |
| Automation: chains, chain recording, quickmarks and projects, URL rules | done |
| Sidebar browse mode | done |
| Page keys: scrolling, hints, visual mode, find, next page, pass-through, video speed | done |

## No network code

Mantra makes no requests of its own: no update checks, telemetry, remote config or plugins. It reads history and bookmarks through Firefox's read-only database connection. App icons come from the local favicon store, and an app you never visited shows its first letter. A web search runs only when you pick the search row, and there are no search suggestions. The clipboard is read only when you run a quicklink that uses `{clipboard}`. Usage counts for ranking are in `<profile>/chrome/mantra-usage.json`. Harpoon slots, marks, stashed lists, sessions and snapshots are in `<profile>/chrome/mantra-state.json`. Picking a slot whose tab was closed opens that slot's saved URL. Chains and quickmarks open only the addresses you saved, and only when you run them.

## Layout

```
src/mantra/
  mantra.sys.mjs        registers the window actors (loaded once)
  mantra.uc.js          browser window: keys, chord menu, palette host
  commands.sys.mjs      command registry and default chords
  ops.sys.mjs           tab, workspace, folder and split operations
  undo.sys.mjs          one undo step per bulk tab change
  browse.sys.mjs        closed tabs, downloads, about: pages, extensions, containers
  config.sys.mjs        <profile>/chrome/mantra.json
  keys.sys.mjs          vim layer key names, sequences and the default keys
  movement.sys.mjs      Harpoon, marks, jump list, opener relations
  store.sys.mjs         <profile>/chrome/mantra-state.json
  tidy.sys.mjs          stash, cleanup lists, sessions, snapshots
  page.sys.mjs          asks pages for links, headings, text and media
  pagedata.sys.mjs      reads those inside the page (loaded by the child actor)
  pagekeys.sys.mjs      page keys inside the page: scrolling, hints, visual mode
  automation.sys.mjs    chains, chain recording, quickmarks, URL rules
  sidebar.sys.mjs       sidebar browse mode
  tasks.sys.mjs         memory and CPU per tab (Tasks)
  cheatsheet.sys.mjs    the cheat sheet card
  settings.sys.mjs      the settings card
  actors/               page-side keys and page lists (child), trust check (parent)
  palette/              palette UI, data sources, apps, filters, query syntax,
                        fuzzy match, usage counts, CSS
docs/                   design doc and the clickable palette mockup
tools/                  test-profile scripts and Marionette tests
```

## Development

Mantra loads as a Sine-style mod: `chrome://sine/content/mantra/`.

1. `tools/restart.sh` copies `src/mantra` into the test profile (`mantra-test`) and starts Zen in the background with Marionette on `localhost:2828`. Your normal Zen keeps running.
2. Tests use `tools/harness.py`, for example `python3 tools/tests/palette_extras.py`. Screenshots go to `tools/shots/`. Tests never bring the window to the front, and any test that copies puts your clipboard back afterwards.

Turn off any other keyboard extension in the test profile before you run key tests. The test profile's loader (`chrome/JS/sine.sys.mjs`, not in this repo) loads only Mantra.
