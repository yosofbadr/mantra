# Tabs and pages

Chords are written `⌘. t o`: press `⌘.`, let go, then `t` and `o`. [Keys](keys.md) lists them all.

## Sidebar browse mode

`⌘. e` moves the keys to the sidebar. A highlight starts on the current tab. Moving it doesn't switch tabs. The number on each row is its distance from the highlight, so you can read off `3j`. A card beside the sidebar previews the highlighted tab or folder.

![A highlighted tab in the sidebar with its preview card](images/browse.png)

| Key | Action |
|---|---|
| `j` `k` or `↓` `↑` | Move, with a count: `5j` |
| `gg` `G`, `12G` | First row, last row, row 12 |
| `Enter` or `o` | Go to the tab and leave. On a folder: open or close it. |
| `l` or `→` | Show the tab and stay. On a folder: open it, or step into it. |
| `h` or `←` | Close the folder, or go to the folder this tab is in |
| `H` `L` | Previous and next workspace |
| `v`, `J` `K` | Select the row, or select while moving |
| `x`, `3x` | Close the selected tabs, or 3 tabs from the highlight. On a folder, a card asks what to do with its tabs. |
| `u` | Undo |
| `r`, `3r` | Load the tab in the background, or reload it if it's loaded |
| `y`, then `p` or `P` | Move tabs after or before the highlight, also into a folder or another workspace |
| `a` | Actions for the selected tabs |
| `m` + key, `'` + key | Mark a tab, go to a marked tab |
| `za` `zo` `zc`, `zM` `zR` | Toggle, open or close this folder; close or open all of them |
| `Tab` | Show or hide the preview card |
| `/` | Search tabs in the palette |
| `?` | Show every key |
| `Esc` | Clear the selection, then leave and return to the tab you started on |

A click anywhere also leaves. In compact mode, the sidebar stays visible while you browse.

## Getting around

- **Harpoon** keeps up to four tabs per workspace, one key each. `⌘. h a` adds this tab and `⌘. 1` to `⌘. 4` go to them.
- **Marks** put a tab under a letter. `⌘. g M` and a letter marks it, `⌘. g m` lists them.
- **Jump list.** `⌘. o` and `⌘. i` go back and forward through the tabs you visited, across workspaces.
- **Related tabs.** `⌘. g p` goes to the tab this one was opened from, `⌘. g c` to the tabs it opened, `⌘. g s` to others from the same tab.

If a Harpoon or marked tab was closed, its key opens the saved address again.

## Split view

`⌘. w v` and `⌘. w s` split the tabs you `⌘`-clicked in the sidebar. With only the current tab, they ask which tab goes beside it. `⌘. w >` and `⌘. w <` change the width by 5% and repeat without the leader: `⌘. w > > >`.

`⌘. w a` opens a card with a map of the split:

| Key | Action |
|---|---|
| Arrows, `Shift`+arrows | Pick a pane, swap it with its neighbour |
| `1` `2`, `3` `4` | Left and right half, top and bottom half |
| `5` `6`, `7` `8` `9` | Left and right two thirds; left, middle and right third |
| `r` `f` `=` | Rotate, flip, even sizes |
| `Tab` | Draw on a 6×4 grid: arrows move, `Space` starts a box, `Enter` puts the pane in it |
| `Enter`, `Esc` | Close on the picked pane, or on the pane you started from |

You can also drag panes and cells with the mouse. One undo restores the layout from before the card opened.

## Tidy

`⌘. t t` shows what there is to clean up. Pinned tabs, Essentials, the current tab and tabs playing sound are never in the lists of old tabs.

- **Stash** saves tabs to a named list and closes them: one tab (`⌘. t x`), the workspace's unpinned tabs (`⌘. t X`), or tabs you marked in the palette. `⌘. t l` brings back a list or one tab.
- **Old tabs** (`⌘. t o`) groups tabs by when you last used them, to close, unload or stash.
- **By site** (`⌘. t s`) and **by memory** (`⌘. t m`).
- **Duplicates.** `⌘. t d` closes extra copies. When you open a page that's already open in the same container, a toast says where the other copy is, and `⌘. g d` goes there. Set **Duplicate tabs** to **Reuse open tab** (or press `⌘. u d`) to close the new tab and switch to the open copy automatically; use **Duplicate tab** (`⌘. b c`), **Open a new copy** (`⌘↵` in the palette), or `⌘. u d` when you want a second copy.

Mantra also repairs the pinned section. Zen sometimes leaves a normal tab among the pinned tabs, and every new tab then opens there. When that happens, Mantra moves the normal tabs back below.

## Sessions and snapshots

- **Sessions.** `⌘. q s` saves a workspace's tabs under a name. `⌘. q l` restores one as a new workspace or into this one.
- **Snapshots** save every workspace every 30 minutes, and keep the last 10. `⌘. q S` restores one workspace or all of them.

These are kept in `mantra-state.json`, with a copy in `mantra-state.backup.json`. If the first file gets damaged, Mantra puts your tabs back from the copy, keeps the damaged file and tells you.

In a private window you can't stash tabs, save sessions, or add marks, Harpoon tabs and quickmarks, because that would write private tabs to a file. Snapshots skip private windows.

Restored tabs stay unloaded until you select them. Only web, file, `about:`, data, view-source and extension addresses are saved.

## Page lists

- **Links** (`⌘. f l`) and **outline** (`⌘. f o`) list the links and headings on the page.
- **Text in open tabs** (`⌘. f g`) searches the text of every loaded tab. `Enter` goes to the tab and selects the match. It skips unloaded tabs, because searching them would load them.
- **Media** (`⌘. b a`) lists tabs with audio or video. Play, pause, seek, mute or change the speed without leaving your tab.
- **Tasks** (`⌘. u a`) lists loaded tabs by memory and CPU, from the same data as `about:processes`. `⌘M` changes the sort and `⌘U` unloads a tab. Tabs from the same site can share a process. Their numbers can't be split, so each row shows the total and says it's shared.

### YouTube transcripts

Open the palette and type `transcript`:

- **YouTube transcript…** lists what is said in the video on screen. Type to search for words. `Enter` plays from that line, and `⌘Enter` copies the whole transcript. When the tab isn't on a video, it asks for a link.
- **YouTube transcript from a link…** does the same for a link you paste. No tab opens.
- **Copy YouTube transcript** copies the text in one step.

In the list, `⌘K` has more:

- **Show times** puts the time beside each line, and in the text you copy. Mantra remembers it. It is also **Transcript times** in the settings.
- **Change language…** lists the other languages the video has captions in.
- **Copy as subtitles (SRT)** makes text you can save as a subtitle file. YouTube only says when a line starts, so Mantra works out when it ends.
- **Copy this line**, or a link to that moment.

These commands have no keys until you [add some](config.md). Mantra reads the transcript YouTube shows under "Show transcript", in the language YouTube picks. A video without captions has none. The last 20 transcripts stay in memory until you quit Zen, so opening one again is instant.

For a link, a Short or another language, Mantra loads the video's page out of sight, reads it and drops it. YouTube sees a visit with your usual cookies, but nothing plays and it isn't added to your browser history. In a private window it doesn't do this, so only an open video page works there.

### Memory in the tooltip

A tab's tooltip also shows its memory. **Tab memory** in the settings turns that off.

## Page keys

With the vim layer on, these are single keys. Without it, the same actions are under `⌘. p` and `⌘. y`.

- **Link hints.** `f` labels every link, button and field on screen. Type the label to click it. When there are more targets than letters, a group shares its first letter, and typing it shows the second. Hold `Shift` to see through the labels. `F` opens a link in a new tab, `gf` in a background tab, `ya` copies it.
- **Visual mode.** `v` selects text. Move with `h` `j` `k` `l`, `w` `b`, `0` `$`, `gg` `G`. `o` swaps ends, `V` selects lines and `y` copies.
- **Pass-through.** `p` gives every key to the page until `Esc`, for sites with their own shortcuts. `⌥I` passes one key.
- **Video speed.** `-` and `=` change it in steps of 0.25.

Labels are drawn where the page's scripts can't see or change them.
