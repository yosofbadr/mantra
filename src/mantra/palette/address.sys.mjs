// Use the same local providers and result order as Zen's address bar.
const native = {};
ChromeUtils.defineESModuleGetters(native, {
  ProvidersManager: "moz-src:///browser/components/urlbar/UrlbarProvidersManager.sys.mjs",
  UrlbarQueryContext: "chrome://browser/content/urlbar/UrlbarQueryContext.mjs",
  UrlbarShared: "chrome://browser/content/urlbar/UrlbarShared.mjs",
  UrlbarUtils: "moz-src:///browser/components/urlbar/UrlbarUtils.sys.mjs",
});

const PROVIDERS = [
  "AboutPages", "AliasEngines", "Autofill", "BookmarkKeywords",
  "HeuristicFallback", "HistoryUrlHeuristic", "InputHistory", "Places",
  "RecentSearches", "RestrictKeywords", "RestrictKeywordsAutofill",
].map(name => "UrlbarProvider" + name);

export async function search(win, text, signal) {
  const { ProvidersManager, UrlbarQueryContext } = native;
  const manager = ProvidersManager.getInstanceForSap("urlbar");
  const browser = win.gBrowser.selectedBrowser;
  const currentPage = browser.currentURI?.spec;
  const context = new UrlbarQueryContext({
    sapName: "urlbar",
    searchString: text,
    isPrivate: win.gURLBar.isPrivate,
    maxResults: Services.prefs.getIntPref("browser.urlbar.maxRichResults", 10),
    allowAutofill: true,
    userContextId: Number(browser.getAttribute("usercontextid")),
    tabGroup: win.gBrowser.selectedTab.group?.id ?? null,
    ...(currentPage ? { currentPage } : {}),
    providers: PROVIDERS,
    prohibitRemoteResults: true,
  });
  // Release the query without interrupting the shared Places connection.
  const cancel = () => {
    if (!context.canceled) return ProvidersManager.runInCriticalSection(() => manager.cancelQuery(context));
  };
  signal.addEventListener("abort", cancel, { once: true });
  try {
    await manager.startQuery(context);
    if (signal.aborted) return [];
    const { RESULT_TYPE, RESULT_SOURCE } = native.UrlbarShared;
    return context.results.flatMap(result => {
      const { type, source, payload } = result;
      if (type === RESULT_TYPE.SEARCH && payload.engine && payload.query) {
        return [{ result, kind: "web", engine: payload.engine, query: payload.suggestion || payload.query }];
      }
      const url = payload.url;
      if (!url || /^(javascript|vbscript):/i.test(url)) return [];
      const kind = type === RESULT_TYPE.TAB_SWITCH ? "tab"
        : source === RESULT_SOURCE.BOOKMARKS ? "book"
        : source === RESULT_SOURCE.HISTORY && !result.heuristic ? "hist" : "url";
      return [{ result, kind, url, title: payload.title }];
    });
  } finally {
    signal.removeEventListener("abort", cancel);
    await cancel();
  }
}

export function resolve(result) {
  return native.UrlbarUtils.getUrlFromResult(result);
}
