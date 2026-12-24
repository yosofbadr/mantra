# Install Mantra

## What you need

- macOS. The shortcuts use `⌘`, and nobody has tested Mantra on Windows or Linux.
- Zen 1.27 or later. Mantra uses Zen's internal code, so a Zen update can break parts of it.
- [Sine](https://github.com/CosmoCreeper/Sine), the mod loader for Zen. Tested with 2.3.3.

A Sine mod with scripts runs with the same access as the browser itself. Read the code, or have someone you trust read it, before you install this or any other mod.

## With Sine

1. In Zen's settings, open **Sine Mods**, then Sine's own settings. Turn on **Enable installing JS from unofficial sources**. Sine needs this for every mod that isn't in its store.
2. In the box for adding a mod from a GitHub repo, enter `yosofbadr/mantra` and press **Install**.
3. Restart Zen.

Sine looks for a new version of Mantra when Zen starts, and installs it. To read each version first, turn off updates for Mantra in Sine's list of mods, or install from a clone.

## From a clone

This way never updates itself.

1. Turn on **Enable installing JS from unofficial sources** in Sine's settings, as above.
2. Quit Zen and run:

   ```sh
   git clone https://github.com/yosofbadr/mantra
   cd mantra
   tools/install-profile.sh
   ```

3. Start Zen. To update, quit Zen, pull and run the script again.

## Remove it

Remove Mantra in Sine's list of mods and restart Zen. Your settings and saved tabs stay in the profile's `chrome` folder, in `mantra.json`, `mantra-state.json`, `mantra-usage.json` and their backups. Delete the files that start with `mantra` to remove them too.

## First steps

1. Press `⌘K` and type part of a tab's title or a command. `Enter` runs it. `⌘K` again shows what else you can do with that row.
2. Press `⌘.` and wait. The menu lists the first keys. Press one, and it lists the next.

   ![The chord menu, listing the keys that come next](images/chords.png)

3. Press `⌘. ?` for every key on one card. Type to filter it.
4. Press `⌘. u ,` for settings: the shortcuts, the theme, vim keys and what the palette searches.

If you'd rather keep Zen's own address bar for `⌘T` and `⌘L`, change **Address shortcuts** in the settings.

## Other keyboard layouts

The keys in these docs are the ones on a US keyboard. On another layout, Mantra uses the character you type. If nothing is bound to it, Mantra uses the US character on the same key. So `л` works as `k` on a Russian keyboard, and `é` as `2` on a French one without `Shift`. Text you type isn't changed.

## Screen readers

The palette, its actions, settings, the chord menu, browse mode and messages have names and announcements for screen readers. The tests check what Firefox passes on to them. Nobody has used Mantra with VoiceOver day to day yet, so reports are welcome.

## If something goes wrong

A notice at the bottom right tells you when `mantra.json` has a mistake, when a saved file was damaged, or when part of Mantra didn't start, for example after a Zen update. The parts that did start keep working.

To report a problem, press `⌘K`, run **Copy diagnostics** and paste the text into a [bug report](https://github.com/yosofbadr/mantra/issues/new/choose).
