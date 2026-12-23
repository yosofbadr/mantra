"""Adds the site search engines to the test profile's own engine list (Zen
Settings > Search shows them). Mantra reads keywords from that list, so
"y cats" in the palette searches YouTube. Safe to run again: an engine that
exists keeps its settings and only gets the keyword if it has none.
Adding an engine sends nothing: its icon comes from the local favicon store.
Test profile only (Marionette)."""
import json
from mn import session

ENGINES = [
    # name, keyword, URL ({searchTerms} is replaced), or None to use an engine Zen ships
    ("Google", "g", None),
    ("YouTube", "y", "https://www.youtube.com/results?search_query={searchTerms}"),
    ("GitHub", "h", "https://github.com/search?q={searchTerms}"),
    ("X", "x", "https://x.com/search?q={searchTerms}"),
    ("Reddit", "r", "https://www.reddit.com/search?sort=relevance&t=all&q={searchTerms}"),
]

JS = """const done = arguments[arguments.length - 1];
(async () => {
  let S; try { S = ChromeUtils.importESModule("moz-src:///toolkit/components/search/SearchService.sys.mjs").SearchService; } catch { S = Services.search; }
  await S.init?.();
  const out = [];
  for (const [name, keyword, url] of %s) {
    let engine = S.getEngineByName(name);
    if (!engine && url) { engine = await S.addUserEngine({ name, url, alias: keyword }); out.push(`added ${name} (${keyword})`); continue; }
    if (!engine) { out.push(`missing ${name}`); continue; }
    if (!engine.alias) { engine.alias = keyword; out.push(`keyword ${keyword} for ${name}`); }
    else out.push(`kept ${name} (${engine.alias})`);
  }
  return out;
})().then(done, e => done("ERR " + e));"""

def main():
    m = session("chrome")
    for line in m.cmd("WebDriver:ExecuteAsyncScript", {"script": JS % json.dumps(ENGINES), "args": []})["value"]:
        print(line)
    m.cmd("WebDriver:DeleteSession")
    m.s.close()


if __name__ == "__main__": main()
