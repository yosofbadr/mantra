// Prefs for the Mantra test profile. tools/restart.sh copies this file into
// the profile on every start. Never use it in a profile you browse with.

// No telemetry, reports, add-on updates or recommendations.
user_pref("datareporting.policy.dataSubmissionEnabled", false);
user_pref("datareporting.healthreport.uploadEnabled", false);
user_pref("toolkit.telemetry.enabled", false);
user_pref("toolkit.telemetry.unified", false);
user_pref("browser.crashReports.unsubmittedCheck.autoSubmit2", false);
user_pref("extensions.update.enabled", false);
user_pref("extensions.update.autoUpdateDefault", false);
user_pref("extensions.getAddons.cache.enabled", false);
user_pref("extensions.htmlaboutaddons.recommendations.enabled", false);
user_pref("app.update.auto", false);

// Skip first-run screens.
user_pref("zen.welcome-screen.seen", true);
user_pref("browser.shell.checkDefaultBrowser", false);
user_pref("browser.startup.homepage_override.mstone", "ignore");
user_pref("browser.aboutConfig.showWarning", false);

// Keep the tabs between restarts.
user_pref("browser.startup.page", 3);

// Print errors from chrome code to the log.
user_pref("browser.dom.window.dump.enabled", true);
user_pref("devtools.console.stdout.chrome", true);
user_pref("devtools.chrome.enabled", true);

// Tests run while another app is in front. This makes the window act as
// focused, so key presses reach it.
user_pref("focusmanager.testmode", true);
user_pref("remote.prefs.recommended", false);
