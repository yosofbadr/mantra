# Contributing

Bug reports and pull requests are welcome. For a new feature, open an issue first, so we can agree on it before you write it.

## Rules for the code

- **No network code.** Mantra makes no requests of its own. The browser loads the pages you ask for, and one of them, a YouTube video you want the transcript of, loads out of sight. `tools/check.sh` fails if a network API appears in `src/mantra`.
- **No dependencies and no build step.** People should be able to read exactly what runs.
- **No keys for single sites.** Page keys work the same everywhere.
- **Pages are not trusted.** Check everything that comes from a page in `MantraParent.sys.mjs`. Never put page text into the UI as HTML.
- **Every command has a description** in `descriptions.sys.mjs`.
- **Don't copy code** from other projects without a licence that allows it.

[How it works](docs/architecture.md) explains the files and what to watch for in Zen and Firefox.

## Set up

You need macOS, Zen, Python 3 and Node. Python and Node need no packages.

Install [Sine](https://github.com/CosmoCreeper/Sine) in Zen too. Zen loads no scripts by itself. Sine's installer adds a small loader, `config.js`, to the Zen app, and the test profile uses it. The test profile doesn't use the rest of Sine or touch your own profile.

Start a test Zen with the code from your clone:

```sh
tools/restart.sh           # start, or restart after a change
tools/restart.sh --fresh   # the same, with an empty profile
```

The profile is in `.test-profile` in the repo. The window opens in the background, and your own Zen can stay open.

## Tests

```sh
tools/check.sh                      # a few seconds, no browser: syntax, network code, docs
python3 tools/run_tests.py          # every test, one window
python3 tools/run_tests.py -j 3     # every test, three windows at once
python3 tools/run_tests.py palette  # tests with "palette" in the name
```

CI runs `tools/check.sh`. It has no Zen, so run the browser tests yourself before you open a pull request and say which ones you ran.

The tests press real keys in a real Zen through Marionette, Firefox's remote control. They never take focus, they block every address except your own computer, and they put your clipboard back. More windows finish sooner but load the computer. If a test fails, run it alone before you look for a bug. Tests that check copying can also fail if you copy something while they run.

[`speed.py`](tools/tests/speed.py) opens 500 tabs and fails when opening a list takes more than 200 ms or a key takes more than 50 ms.

To add a test, copy a short one such as [`palette_mouse.py`](tools/tests/palette_mouse.py). After an action, wait for its result with `wait_until` instead of a fixed pause.

If you change a key or a description, run `node tools/key_tables.mjs` to update [docs/keys.md](docs/keys.md).

## Commit messages

Use [Conventional Commits](https://www.conventionalcommits.org) for commits and pull request titles: `type(scope): summary`, such as `fix(undo): bring back every closed tab`. The scope is optional.

## Releases

Sine compares `updatedAt` in `theme.json` on `main` with the installed copy, and updates when it's later. So a push to `main` reaches nobody until that date changes, and a release is a commit that changes it.

1. Run `tools/check.sh` and every browser test.
2. Run `python3 tools/check_install.py "<a profile that has Sine>"`. It installs Mantra both ways into throwaway profiles with Sine's real code. It only reads the profile you name.
3. In `theme.json`, set `version` and `updatedAt`. Set the same version in `src/mantra/health.sys.mjs`, and the Zen version you tested with. Add the version to `CHANGELOG.md`.
4. Merge to `main`, then tag it: `git tag v0.2.0 && git push --tags`.

`updatedAt` is a date without a time, so a second release on the same day doesn't reach anyone who already has the first.
