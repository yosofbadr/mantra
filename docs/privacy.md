# Privacy

Mantra has no network code: no telemetry, no update checks, no remote config. CI fails if a network API appears in the source.

- It opens a page only when you ask: a search, an address, a quickmark, a chain or a saved tab.
- For a YouTube transcript from a link or in another language, it loads that video's page out of sight, once, when you ask. YouTube sees a normal visit. No other service is involved.
- Search suggestions come from your own history and bookmarks. What you type isn't sent anywhere until you press Enter.
- Site icons come from the browser's local store.
- It reads the clipboard only when you run a quicklink that contains `{clipboard}`.
- Everything it saves is in the files listed under [Remove it](install.md#remove-it). Sessions, stashes and snapshots in `mantra-state.json` include the addresses and titles of your tabs.
- From a private window it saves no tabs and doesn't count what you pick. Settings you change there are saved.
- **Copy diagnostics** copies text for a bug report. It has versions, changed settings and recent errors, and leaves out addresses, tab titles and file paths. Nothing is sent.

Sine has its own update checks, which are not part of Mantra.
