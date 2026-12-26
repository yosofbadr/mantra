# Keys

Every default key. The tables are made from the source by `node tools/key_tables.mjs`, so don't edit them by hand. In the browser, `⌘. ?` shows the keys in effect, including your own.

To change a key, use the command id with `keys` or `vimKeys` in [`mantra.json`](config.md), or choose **Assign keys…** in the palette.

## Always on

| Key | Action |
|---|---|
| `⌘.` | Starts a chord |
| `⌘K` | Opens the palette |
| `⌘T` `⌘L` | Search or type an address, in a new tab or this one |

`⌘.` and `⌘K` can be changed in the settings.

## Chords

Press `⌘.`, let go, then press these keys. With the vim layer on, `Space` works in place of `⌘.` when you're not typing. Hold it and press several chords in a row, or hold it alone to see the menu.

`⌘. s` and `⌘. m` have more keys than listed here: one for each search engine keyword, and one for each [quickmark](config.md#quickmarks).

<!-- chords:start, made by tools/key_tables.mjs -->

### Single keys

| Keys | What it does | Command id |
|---|---|---|
| `Space` | Lists every open tab by workspace, with a preview on the right. Type to search them. | `find.tabs` |
| `` ` `` | Switches to the tab you used most recently before this one, in this workspace. | `tab.last` |
| `:` | Opens the palette searching only commands. | `find.commands` |
| `.` | Runs the last command again, with the same choice it used before. | `repeat` |
| `?` | Shows every key on one card. Type to filter, Esc or ? closes it. | `mantra.cheatsheet` |
| `e` | Moves focus to the sidebar so you can move through tabs and folders with keys. | `sidebar.browse` |
| `U` | Reverses the latest tab change Mantra made, such as closing, moving, sorting or making folders. | `mantra.undo` |
| `o` | Steps back through the tabs you visited, in any workspace, in the order you visited them. | `jump.back` |
| `i` | Steps forward again through the tabs you visited, after you have gone back. | `jump.forward` |
| `1` | Switches to this workspace's first Harpoon tab, reopening its page if the tab was closed. | `harpoon.1` |
| `2` | Switches to this workspace's second Harpoon tab, reopening its page if the tab was closed. | `harpoon.2` |
| `3` | Switches to this workspace's third Harpoon tab, reopening its page if the tab was closed. | `harpoon.3` |
| `4` | Switches to this workspace's fourth Harpoon tab, reopening its page if the tab was closed. | `harpoon.4` |

### `b` Tabs

| Keys | What it does | Command id |
|---|---|---|
| `b d` | Closes this tab, and the afterClose setting decides which tab shows next. | `tab.close` |
| `b D` | Closes this tab and goes back to the tab you used before it. | `tab.closeToLast` |
| `b P` | Closes this tab and shows the tab that opened it, else the last used tab. | `tab.closeToParent` |
| `b o` | Closes unpinned tabs in this workspace except this one and its split, asking first. | `tab.closeOthers` |
| `b l` | Closes the unpinned tabs above this one in this workspace, asking first when several. | `tab.closeLeft` |
| `b r` | Closes the unpinned tabs below this one in this workspace, asking first when several. | `tab.closeRight` |
| `b u` | Reopens the tab you closed most recently in this window. | `tab.reopen` |
| `b n` | Opens a new tab in the current workspace. | `tab.new` |
| `b c` | Opens a copy of this tab right below it and switches to the copy. | `tab.duplicate` |
| `b p` | Pins this tab in the current workspace, or unpins it when it is already pinned. | `tab.pin` |
| `b m` | Mutes sound from this tab, or unmutes it when it is already muted. | `tab.mute` |
| `b M` | Mutes every other tab playing sound in all workspaces, leaving this tab as it is. | `tab.muteOthers` |
| `b a` | Lists tabs with audio or video, with play, seek, speed and mute controls for each. | `media.hub` |
| `b e` | Adds this tab to Essentials, shown in every workspace, or takes it out again. | `tab.essential` |
| `b R` | Opens Zen's title editor so you can give this tab its own name. | `tab.rename` |
| `b i` | Opens Zen's icon picker to set a custom icon for this tab. | `tab.icon` |
| `b z` | Unloads this tab to free memory, keeping it in the list to load again later. | `tab.unload` |
| `b Z` | Unloads every tab in this workspace except this one and Essentials, keeping them listed. | `tab.unloadOthers` |
| `b x` | Closes unpinned copies of pages open twice in any workspace, keeping the current or pinned copy. | `tab.dedup` |
| `b s` | Sorts this workspace's unpinned tabs by site, title or last use, and undo restores the order. | `tab.sort` |
| `b g` | Makes a folder per site with two or more unpinned tabs here, and undo removes them. | `tab.groupBySite` |
| `b w` | Moves this tab to another workspace you pick, and undo moves it back. | `tab.toWorkspace` |
| `b W` | Takes this tab out of this window into a new window of its own. | `tab.toWindow` |
| `b k` | Swaps this tab with the one above it in the sidebar list. | `tab.moveUp` |
| `b j` | Swaps this tab with the one below it in the sidebar list. | `tab.moveDown` |
| `b K` | Moves this tab to the top of its section: pinned tabs, unpinned tabs or its folder. | `tab.moveTop` |
| `b J` | Moves this tab to the bottom of its section: pinned tabs, unpinned tabs or its folder. | `tab.moveBottom` |
| `b b` | Bookmarks this tab's page, or opens its bookmark for editing when already saved. | `tab.bookmark` |
| `b C` | Opens a new tab in a container you pick, or reopens this tab in it. | `tab.container` |

### `c` Chains and rules

| Keys | What it does | Command id |
|---|---|---|
| `c r` | Starts recording the commands you run, and the next run saves them as a named chain. | `chain.record` |
| `c c` | Lists your saved chains with their steps, to run or delete them. | `chain.list` |
| `c w` | Saves a rule so new tabs for this site open in a workspace you pick. | `rule.workspace` |
| `c o` | Saves a rule so new tabs for this site open in a container you pick. | `rule.container` |
| `c u` | Lists your URL rules to delete them or choose which one is checked first. | `rule.list` |

### `f` Find

| Keys | What it does | Command id |
|---|---|---|
| `f f` | Opens the palette to search tabs, commands, bookmarks and history together. | `find.all` |
| `f u` | Focuses the address bar so you can type an address or a search. | `find.url` |
| `f c` | Opens the palette searching only commands. | `find.commands` |
| `f t` | Lists every open tab by workspace, with a preview on the right. Type to search them. | `find.tabs` |
| `f b` | Opens the palette searching only your bookmarks. | `find.bookmarks` |
| `f h` | Opens the palette searching only pages from your browsing history. | `find.history` |
| `f a` | Switches to the tab playing sound in any workspace, or lists them when several. | `tab.playing` |
| `f l` | Lists every link on this page to open, open in a split, or copy. | `find.links` |
| `f o` | Lists this page's headings as an outline and scrolls to the one you pick. | `find.outline` |
| `f g` | Searches the text of every loaded tab and lists each match with its tab. | `find.inTabs` |
| `f r` | Opens the palette with recently closed tabs and windows to reopen or forget. | `find.closed` |
| `f d` | Lists your downloads to open, show in Finder, cancel, copy or remove. | `find.downloads` |
| `f x` | Lists the extensions you installed to open their settings, manage or remove them. | `find.extensions` |
| `f p` | Lists Firefox's about: pages with short notes, to open in a tab. | `find.about` |
| `f k` | Lists every chord and vim key with its command, and runs the one you pick. | `mantra.keymaps` |

### `g` Go to

| Keys | What it does | Command id |
|---|---|---|
| `g p` | Switches to the tab this one was opened from, even after a restart. | `tab.parent` |
| `g c` | Lists the open tabs this tab opened, or switches straight there when there is one. | `tab.children` |
| `g s` | Lists other tabs opened from this tab's opener, or switches when there is one. | `tab.siblings` |
| `g j` | Lists the tabs you visited this session, newest first, and goes to the one you pick. | `jump.list` |
| `g m` | Lists your marked tabs to go to, reopening the page when a marked tab was closed. | `mark.jump` |
| `g M` | Saves this tab under a letter or digit to jump back to from any workspace. | `mark.set` |
| `g 0` | Switches to the first unpinned tab in this workspace, or the first tab if none. | `tab.first` |
| `g $` | Switches to the tab at the bottom of this workspace's list. | `tab.lastInList` |
| `g d` | Lists other tabs showing this same page in any workspace, or switches when there is one. | `tab.otherCopies` |

### `h` Harpoon

| Keys | What it does | Command id |
|---|---|---|
| `h a` | Puts this tab in the next free Harpoon slot of this workspace, up to four. | `harpoon.add` |
| `h h` | Lists this workspace's Harpoon tabs to open, reorder, replace or remove. | `harpoon.menu` |
| `h d` | Takes this tab out of this workspace's Harpoon list and leaves the tab open. | `harpoon.remove` |
| `h c` | Empties this workspace's Harpoon list after asking, leaving all the tabs open. | `harpoon.clear` |

### `m` Quickmarks

| Keys | What it does | Command id |
|---|---|---|
| `m m` | Lists your quickmarks to open, open as a new copy, copy their addresses or delete. | `quickmark.list` |
| `m +` | Saves this page under one key, which later opens it or goes to its open tab. | `quickmark.add` |
| `m *` | Saves this workspace's pages under one key, to reopen as tabs, folder, split or workspace. | `quickmark.addProject` |

### `p` Page

| Keys | What it does | Command id |
|---|---|---|
| `p f` | Labels links and buttons on screen, then clicks the one whose letters you type. | `hint.open` |
| `p F` | Labels links on screen, then opens the one you pick in a new tab and switches. | `hint.openTab` |
| `p b` | Labels links on screen, then opens the one you pick in a tab behind this one. | `hint.openBackground` |
| `p i` | Labels text fields on screen and focuses the one you pick, or the only one. | `hint.input` |
| `p v` | Starts a text selection at the cursor or the first text on screen, moved with keys. | `visual.start` |
| `p /` | Opens Firefox's find bar to search for text on this page. | `page.find` |
| `p ]` | Follows this page's next link, found by its rel tag or text like Next. | `page.next` |
| `p [` | Follows this page's previous link, found by its rel tag or text like Previous. | `page.prev` |
| `p u` | Drops the last part of the address: the anchor, then the query, then one folder. | `page.up` |
| `p U` | Opens the site's top page by removing the path, query and anchor from the address. | `page.root` |
| `p r` | Loads this page again, reusing cached files that are still valid. | `page.reload` |
| `p p` | Stops Mantra from reading keys so the page gets every key, until you press Escape. | `page.passThrough` |
| `p -` | Lowers the speed of the page's main video by 0.25, down to a quarter speed. | `media.slower` |
| `p =` | Raises the speed of the page's main video by 0.25, up to four times normal. | `media.faster` |
| `p 0` | Sets the page's main video back to its normal playing speed. | `media.normalSpeed` |

### `q` Sessions

| Keys | What it does | Command id |
|---|---|---|
| `q s` | Saves this workspace's tabs under a name, replacing any session with the same name. | `session.save` |
| `q l` | Lists saved sessions to restore as a new workspace or into this one. | `session.list` |
| `q S` | Lists the timed snapshots of every workspace, newest first, to restore from. | `session.snapshots` |
| `q n` | Saves all workspaces as a snapshot now, unless nothing changed since the last one. | `session.snapshotNow` |

### `t` Tidy

| Keys | What it does | Command id |
|---|---|---|
| `t t` | Shows the cleanup lists with counts: duplicates, old tabs, sites, memory, stashes and sessions. | `tidy.menu` |
| `t d` | Closes unpinned copies of pages open twice in any workspace, keeping the current or pinned copy. | `tab.dedup` |
| `t o` | Lists unpinned tabs in every workspace by time since last use, to close, unload or stash. | `tidy.old` |
| `t u` | Unloads unpinned tabs in every workspace unused for an hour to a month, as you pick. | `tidy.unload` |
| `t s` | Groups unpinned tabs by site, so you can close, stash or folder one site's tabs. | `tidy.sites` |
| `t m` | Lists loaded tabs by memory use, largest first, to unload or close them. | `tidy.memory` |
| `t x` | Saves this tab to a stashed list and closes it, and undo reopens it. | `tidy.stashTab` |
| `t X` | Saves this workspace's unpinned tabs to one stashed list and closes them, after asking. | `tidy.stashAll` |
| `t l` | Lists your stashed tab lists to restore all or one tab, rename or delete. | `tidy.stashes` |

### `u` View and settings

| Keys | What it does | Command id |
|---|---|---|
| `u b` | Shows or hides the sidebar in compact mode, the same as Zen's own toggle. | `ui.sidebar` |
| `u s` | Moves the sidebar between the left and right edges of the window. | `ui.sidebarSide` |
| `u c` | Turns compact mode on or off, which hides the sidebar and toolbar until you hover. | `ui.compact` |
| `u e` | Switches the sidebar between full width with titles and a narrow strip of icons. | `ui.sidebarExpand` |
| `u f` | Fills the whole screen with this window, or returns it to its normal size. | `ui.fullscreen` |
| `u m` | Shows this page in Firefox's Reader View, or switches back to the normal page. | `page.reader` |
| `u p` | Pops this page's video out into a small floating window that stays on top. | `page.pip` |
| `u =` | Enlarges this page one step, and Firefox remembers the zoom for this site. | `page.zoomIn` |
| `u -` | Shrinks this page one step, and Firefox remembers the zoom for this site. | `page.zoomOut` |
| `u 0` | Sets this page back to the default zoom level for this site. | `page.zoomReset` |
| `u t` | Opens Zen's theme picker to change the window's colors and gradient. | `ui.themePicker` |
| `u v` | Turns Mantra's vim keys on or off and saves the choice in the config file. | `mantra.vim` |
| `u a` | Lists every loaded tab with its memory and CPU, busiest first, then Zen itself, graphics and extensions. Updates every 2 seconds. ⌘M sorts by memory, ⌘U unloads the picked tab. | `window.tasks` |
| `u ,` | Opens Mantra's settings. Arrow keys change a value, ⌫ puts back the default. | `mantra.settings` |
| `u n` | Shows or hides the relative numbers beside tabs in sidebar browse mode. | `mantra.tabNumbers` |
| `u d` | Turns automatic reuse of open tabs on or off and saves the choice in the config file. | `mantra.reuseTabs` |
| `u T` | Switches Mantra's menus between the clean and terminal looks and saves the choice. | `mantra.theme` |
| `u o` | Opens mantra.json in your default editor, creating it with the defaults if missing. | `mantra.openConfig` |
| `u r` | Reads mantra.json again so changed keys and settings apply without a restart. | `mantra.reloadConfig` |

### `w` Split view

| Keys | What it does | Command id |
|---|---|---|
| `w v` | Splits the tabs you selected side by side, or asks which tab goes beside this one. | `split.vertical` |
| `w s` | Splits the tabs you selected top and bottom, or asks which tab goes below this one. | `split.horizontal` |
| `w g` | Shows the three or four tabs you selected in the sidebar together in a grid. | `split.grid` |
| `w n` | Adds an empty pane beside this tab where you can open another page. | `split.empty` |
| `w d` | Ends the split view and turns its panes back into separate tabs. | `split.off` |
| `w r` | Moves each tab in the split one pane on, and the last one to the first. | `split.rotate` |
| `w f` | Turns the split's rows into columns and its columns into rows. | `split.flip` |
| `w =` | Gives every pane in the split an equal share of the space. | `split.even` |
| `w a` | Opens a grid card to move, swap and size split panes, and undo restores the layout. | `split.arrange` |
| `w >` | Widens this tab's pane by 5 percent, taking the space from the pane beside it. | `split.wider` |
| `w <` | Narrows this tab's pane by 5 percent, giving the space to the pane beside it. | `split.narrower` |
| `w +` | Makes this tab's pane 5 percent taller, taking the space from the pane above or below. | `split.taller` |
| `w -` | Makes this tab's pane 5 percent shorter, giving the space to the pane above or below. | `split.shorter` |
| `w x` | Takes this tab out of its split view and keeps it selected on its own. | `split.leave` |

### `y` Copy

| Keys | What it does | Command id |
|---|---|---|
| `y y` | Copies the address of this page to the clipboard. | `copy.url` |
| `y m` | Copies this page as a Markdown link, with its title as the link text. | `copy.markdown` |
| `y t` | Copies the title of this page to the clipboard. | `copy.title` |
| `y h` | Copies the host name from this page's address, like www.example.com, to the clipboard. | `copy.host` |
| `y a` | Labels links on screen, then copies the address of the one you pick. | `hint.copyLink` |

### `z` Folders

| Keys | What it does | Command id |
|---|---|---|
| `z n` | Puts this tab in a new folder and lets you name it, and undo removes it. | `folder.new` |
| `z a` | Moves this tab into a folder you pick, pinning it, and undo moves it back. | `folder.add` |
| `z x` | Lifts this tab out of its folder, keeping it open, and undo puts it back. | `folder.remove` |
| `z r` | Renames a folder in this workspace that you pick from a list. | `folder.rename` |
| `z i` | Opens Zen's icon picker for a folder you pick from this workspace. | `folder.icon` |
| `z s` | Creates a new subfolder inside a folder you pick from this workspace. | `folder.subfolder` |
| `z z` | Unloads all the tabs in a folder you pick, keeping the folder and its tabs. | `folder.unload` |
| `z u` | Removes a folder you pick and leaves its tabs in the list. | `folder.unpack` |
| `z d` | Deletes a folder you pick, then asks whether to keep or close its tabs. | `folder.delete` |
| `z w` | Moves a folder you pick, with all its tabs, to another workspace. | `folder.toWorkspace` |
| `z W` | Makes a new workspace named after a folder you pick, moves its tabs there and switches. | `folder.convert` |
| `z M` | Collapses every folder in this workspace so only folder names show. | `folder.collapseAll` |
| `z R` | Expands every folder in this workspace so all their tabs show. | `folder.expandAll` |

### `Tab` Workspaces

| Keys | What it does | Command id |
|---|---|---|
| `Tab ]` | Switches to the workspace after this one in Zen's workspace order. | `ws.next` |
| `Tab [` | Switches to the workspace before this one in Zen's workspace order. | `ws.previous` |
| `Tab n` | Opens Zen's form for making a new workspace with a name and icon. | `ws.new` |
| `Tab N` | Asks for a name, then creates a workspace with that name and switches to it. | `ws.newNamed` |
| `Tab s` | Lists all workspaces with their tab counts and switches to the one you pick. | `ws.switch` |
| `Tab r` | Renames the current workspace, starting from the name it has now. | `ws.rename` |
| `Tab i` | Opens Zen's icon picker to change the current workspace's icon. | `ws.icon` |
| `Tab d` | Deletes a workspace you pick and closes its tabs, after asking you to confirm. | `ws.delete` |
| `Tab h` | Moves the current workspace one place earlier in Zen's workspace order. | `ws.moveEarlier` |
| `Tab l` | Moves the current workspace one place later in Zen's workspace order. | `ws.moveLater` |
| `Tab z` | Unloads every tab in the current workspace to free memory, keeping them listed. | `ws.unload` |
| `Tab Z` | Unloads the tabs of every workspace except the current one to free memory. | `ws.unloadOthers` |
| `Tab 1` | Switches to the first workspace in Zen's workspace order. | `ws.1` |
| `Tab 2` | Switches to the second workspace in Zen's workspace order. | `ws.2` |
| `Tab 3` | Switches to the third workspace in Zen's workspace order. | `ws.3` |
| `Tab 4` | Switches to the fourth workspace in Zen's workspace order. | `ws.4` |
| `Tab 5` | Switches to the fifth workspace in Zen's workspace order. | `ws.5` |
| `Tab 6` | Switches to the sixth workspace in Zen's workspace order. | `ws.6` |
| `Tab 7` | Switches to the seventh workspace in Zen's workspace order. | `ws.7` |
| `Tab 8` | Switches to the eighth workspace in Zen's workspace order. | `ws.8` |
| `Tab 9` | Switches to the ninth workspace in Zen's workspace order. | `ws.9` |

<!-- chords:end -->

## Vim layer

Turn it on with **Vim layer** in the settings or `⌘. u v`. These keys work when you're not typing in a field. A key is written `<C-o>` for Ctrl+O and `<A-i>` for Option+I.

- A number first repeats a key: `5j` scrolls five steps and `3L` goes three tabs on.
- `m` and `'` wait for one more key, the mark's name.
- `Ctrl-h` starts sidebar browse mode, or `Ctrl-l` if the sidebar is on the right.
- `Esc` in a text field leaves the field. If the page uses the first `Esc` itself, press it again.
- If you pause after a key such as `g`, a menu lists what can follow.

<!-- vim:start, made by tools/key_tables.mjs -->

| Keys | What it does | Command id |
|---|---|---|
| `H` | Switches to the tab above this one, wrapping around to the bottom at the start. | `tab.previous` |
| `L` | Switches to the tab below this one, wrapping around to the top at the end. | `tab.next` |
| `x` | Closes this tab, and the afterClose setting decides which tab shows next. | `tab.close` |
| `X` | Reopens the tab you closed most recently in this window. | `tab.reopen` |
| `<<` | Swaps this tab with the one above it in the sidebar list. | `tab.moveUp` |
| `>>` | Swaps this tab with the one below it in the sidebar list. | `tab.moveDown` |
| `g0` | Switches to the first unpinned tab in this workspace, or the first tab if none. | `tab.first` |
| `g$` | Switches to the tab at the bottom of this workspace's list. | `tab.lastInList` |
| `<C-o>` | Goes to the previous page in this tab's history. | `page.back` |
| `<C-i>` | Goes to the next page in this tab's history, after you have gone back. | `page.forward` |
| `m` | Saves this tab under a letter or digit to jump back to from any workspace. | `mark.set` |
| `'` | Lists your marked tabs to go to, reopening the page when a marked tab was closed. | `mark.jump` |
| `:` | Opens the palette searching only commands. | `find.commands` |
| `.` | Runs the last command again, with the same choice it used before. | `repeat` |
| `?` | Shows every key on one card. Type to filter, Esc or ? closes it. | `mantra.cheatsheet` |
| `j` | Scrolls the page down a short step, and keeps going while the key is held. | `scroll.down` |
| `k` | Scrolls the page up a short step, and keeps going while the key is held. | `scroll.up` |
| `h` | Scrolls the page left a short step, and keeps going while the key is held. | `scroll.left` |
| `l` | Scrolls the page right a short step, and keeps going while the key is held. | `scroll.right` |
| `gg` | Scrolls straight to the very top of the page. | `scroll.top` |
| `G` | Scrolls straight to the very bottom of the page. | `scroll.bottom` |
| `d` | Scrolls the page down by half the height of the window. | `scroll.halfDown` |
| `u` | Scrolls the page up by half the height of the window. | `scroll.halfUp` |
| `<C-d>` | Scrolls the page down by half the height of the window. | `scroll.halfDown` |
| `<C-u>` | Scrolls the page up by half the height of the window. | `scroll.halfUp` |
| `f` | Labels links and buttons on screen, then clicks the one whose letters you type. | `hint.open` |
| `F` | Labels links on screen, then opens the one you pick in a new tab and switches. | `hint.openTab` |
| `gf` | Labels links on screen, then opens the one you pick in a tab behind this one. | `hint.openBackground` |
| `i` | Labels text fields on screen and focuses the one you pick, or the only one. | `hint.input` |
| `gi` | Focuses the first text field on screen, or else the first on the page. | `page.focusInput` |
| `yy` | Copies the address of this page to the clipboard. | `copy.url` |
| `yl` | Copies the title of this page to the clipboard. | `copy.title` |
| `yh` | Copies the host name from this page's address, like www.example.com, to the clipboard. | `copy.host` |
| `ym` | Copies this page as a Markdown link, with its title as the link text. | `copy.markdown` |
| `ya` | Labels links on screen, then copies the address of the one you pick. | `hint.copyLink` |
| `/` | Opens Firefox's find bar to search for text on this page. | `page.find` |
| `n` | Goes to the next match of the find bar's text, skipping the one already selected. | `page.findNext` |
| `N` | Goes to the previous match of the find bar's text, skipping the one already selected. | `page.findPrevious` |
| `*` | Searches this page for the text you selected and jumps to its next match. | `page.findSelection` |
| `v` | Starts a text selection at the cursor or the first text on screen, moved with keys. | `visual.start` |
| `V` | Starts selecting whole lines of text, extended one line at a time with keys. | `visual.line` |
| `r` | Loads this page again, reusing cached files that are still valid. | `page.reload` |
| `[[` | Follows this page's previous link, found by its rel tag or text like Previous. | `page.prev` |
| `]]` | Follows this page's next link, found by its rel tag or text like Next. | `page.next` |
| `gu` | Drops the last part of the address: the anchor, then the query, then one folder. | `page.up` |
| `gU` | Opens the site's top page by removing the path, query and anchor from the address. | `page.root` |
| `zi` | Enlarges this page one step, and Firefox remembers the zoom for this site. | `page.zoomIn` |
| `zo` | Shrinks this page one step, and Firefox remembers the zoom for this site. | `page.zoomOut` |
| `zr` | Sets this page back to the default zoom level for this site. | `page.zoomReset` |
| `p` | Stops Mantra from reading keys so the page gets every key, until you press Escape. | `page.passThrough` |
| `<A-i>` | Sends only the next key you press to the page, then Mantra keys work again. | `page.passOne` |
| `-` | Lowers the speed of the page's main video by 0.25, down to a quarter speed. | `media.slower` |
| `=` | Raises the speed of the page's main video by 0.25, up to four times normal. | `media.faster` |
| `_` | Sets the page's main video back to its normal playing speed. | `media.normalSpeed` |
| `+` | Sets the page's main video to play at twice its normal speed. | `media.preferredSpeed` |

<!-- vim:end -->
