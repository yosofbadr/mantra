# Mantra

A command palette, keyboard chords and optional vim keys for the [Zen browser](https://zen-browser.app). You don't need to know vim to use it.

**0.1.0 is a beta.** One person has used it daily, on one Mac. Please [report what breaks](https://github.com/yosofbadr/mantra/issues): **Copy diagnostics** in the palette collects the details a report needs.

![The palette, open over a page, with results for tabs, commands and history](docs/images/palette.png)

- **Palette** (`⌘K`). Find tabs in every workspace, commands, web apps, bookmarks, history and closed tabs in one list. `⌘T` and `⌘L` open the same box to search or type an address.
- **Chords** (`⌘.`, then letters). `⌘. b d` closes a tab and `⌘. w v` splits the view. Pause, and a menu shows the next keys. They work while you type in a page.
- **Sidebar browse mode** (`⌘. e`). Move through tabs and folders with the keyboard, select several, then close, move or load them.
- **Tidy and sessions.** Find old, duplicate and heavy tabs. Stash a set of tabs, save a workspace as a session, and get automatic snapshots.
- **Undo.** `⌘. U` puts back the last tab change, with each tab in its workspace, folder and place.
- **Vim keys** (optional). Hold `Space` for chords, scroll with `j` `k`, click links with `f`, select text with `v`. A tap on Space still reaches the page.

| Chord menu | Sidebar browse mode |
|---|---|
| ![The chord menu, listing the keys that come next](docs/images/chords.png) | ![A highlighted tab in the sidebar with its preview card](docs/images/browse.png) |

## Requirements

- macOS. The shortcuts use `⌘`, and nobody has tested Mantra on Windows or Linux.
- Zen 1.27 or later. Mantra uses Zen's internal code, so a Zen update can break parts of it.
- [Sine](https://github.com/CosmoCreeper/Sine), the mod loader for Zen. Tested with 2.3.3.

## Install

A Sine mod with scripts runs with the same access as the browser itself. Read the code, or have someone you trust read it, before you install this or any other mod.

### With Sine

1. In Zen's settings, open **Sine Mods**, then Sine's own settings. Turn on **Enable installing JS from unofficial sources**. Sine needs this for every mod that isn't in its store.
2. In the box for adding a mod from a GitHub repo, enter `yosofbadr/mantra` and press **Install**.
3. Restart Zen.

Sine looks for a new version of Mantra when Zen starts, and installs it. To read each version first, turn off updates for Mantra in Sine's list of mods, or install from a clone.

### From a clone

This way never updates itself.

1. Turn on **Enable installing JS from unofficial sources** in Sine's settings, as above.
2. Quit Zen and run:

   ```sh
   git clone https://github.com/yosofbadr/mantra
   cd mantra
   tools/install-profile.sh
   ```

3. Start Zen. To update, quit Zen, pull and run the script again.

### Remove it

Remove Mantra in Sine's list of mods and restart Zen. Your settings and saved tabs stay in the profile's `chrome` folder, in `mantra.json`, `mantra-state.json`, `mantra-usage.json` and their backups. Delete the files that start with `mantra` to remove them too.

## First steps

1. Press `⌘K` and type part of a tab's title or a command. `Enter` runs it. `⌘K` again shows what else you can do with that row.
2. Press `⌘.` and wait. The menu lists the first keys. Press one, and it lists the next.
3. Press `⌘. ?` for every key on one card. Type to filter it.
4. Press `⌘. u ,` for settings: the shortcuts, the theme, vim keys and what the palette searches.

If you'd rather keep Zen's own address bar for `⌘T` and `⌘L`, change **Address shortcuts** in the settings.

### Other keyboard layouts

The keys in these docs are the ones on a US keyboard. On another layout, Mantra uses the character you type. If nothing is bound to it, Mantra uses the US character on the same key. So `л` works as `k` on a Russian keyboard, and `é` as `2` on a French one without `Shift`. Text you type isn't changed.

### Screen readers

The palette, its actions, settings, the chord menu, browse mode and messages have names and announcements for screen readers. The tests check what Firefox passes on to them. Nobody has used Mantra with VoiceOver day to day yet, so reports are welcome.

## If something goes wrong

A notice at the bottom right tells you when `mantra.json` has a mistake, when a saved file was damaged, or when part of Mantra didn't start, for example after a Zen update. The parts that did start keep working.

To report a problem, press `⌘K`, run **Copy diagnostics** and paste the text into a [bug report](https://github.com/yosofbadr/mantra/issues/new/choose).

## Documentation

- [Palette](docs/palette.md): prefixes, filters, split view from the search box, site search, keys
- [Keys](docs/keys.md): every chord and vim key
- [Tabs and pages](docs/tabs.md): browse mode, split view, tidy, sessions, media, tasks, link hints
- [Settings and automation](docs/config.md): the config file, chains, quickmarks, URL rules
- [How it works](docs/architecture.md): the code, and what we learned about Zen and Firefox

## Privacy

Mantra has no network code: no telemetry, no update checks, no remote config. CI fails if a network API appears in the source.

- It opens a page only when you ask: a search, an address, a quickmark, a chain or a saved tab.
- For a YouTube transcript from a link or in another language, it loads that video's page out of sight, once, when you ask. YouTube sees a normal visit. No other service is involved.
- Search suggestions come from your own history and bookmarks. What you type isn't sent anywhere until you press Enter.
- Site icons come from the browser's local store.
- It reads the clipboard only when you run a quicklink that contains `{clipboard}`.
- Everything it saves is in the files listed under [Remove it](#remove-it). Sessions, stashes and snapshots in `mantra-state.json` include the addresses and titles of your tabs.

- From a private window it saves no tabs and doesn't count what you pick. Settings you change there are saved.
- **Copy diagnostics** copies text for a bug report. It has versions, changed settings and recent errors, and leaves out addresses, tab titles and file paths. Nothing is sent.

Sine has its own update checks, which are not part of Mantra.

## Contributing

Bug reports and pull requests are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) explains how to set up a test profile and run the tests. To report a security problem, see [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
