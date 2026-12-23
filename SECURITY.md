# Security

Mantra runs with the same access as the browser, so a security bug in it matters.

Please report one in private: open the repo's **Security** tab and choose **Report a vulnerability**. Don't open a public issue. Say which version of Mantra and Zen you use and how to reproduce it.

Only the latest version gets fixes.

What counts:

- A web page that runs a Mantra command you didn't ask for, or gets around the checks in `MantraParent.sys.mjs`
- A web page that puts HTML or script into Mantra's UI
- Mantra sending anything over the network by itself
- Mantra writing outside its three files in the profile's `chrome` folder

Problems in Zen or Sine belong to those projects.
