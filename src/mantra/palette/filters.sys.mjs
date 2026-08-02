// Filters in the palette query, combined with fuzzy text:
//   is:audio is:muted is:unloaded is:loaded is:dup is:pinned is:essential
//   is:split is:glance  ws:<name>  site:<host>  in:folder  in:<folder name>
//   age:>3d  age:<2h  (m, h, d, w)
// A leading "-" negates one: -site:youtube.com. Only these keys count as
// filters, so "localhost:3000" stays plain text. Pure functions: the
// palette passes in the tab facts (see tabFacts).

const MINUTE_MS = 60000;
const UNITS = { m: 1, h: 60, d: 1440, w: 10080 };

export const KEYS = ["is", "ws", "site", "in", "age"];

export const IS_VALUES = {
  audio: "playing sound",
  muted: "muted",
  unloaded: "not loaded",
  loaded: "loaded",
  dup: "has a duplicate",
  pinned: "pinned",
  essential: "in Essentials",
  split: "in split view",
  folder: "in a folder",
};

export const AGE_EXAMPLES = { ">1d": "not used for a day", ">7d": "not used for a week", "<1h": "used in the last hour" };

// Names can hold spaces but a filter token can't: "ws:deepwork" finds
// "Deep work".
const squash = text => text.toLowerCase().replace(/\s+/g, "");

const TOKEN = /^(-?)(is|ws|site|in|age):(.*)$/i;

// Splits a query into plain text and filters. The last token is "partial"
// when the query ends inside it (no trailing space), for completions.
export function parse(query) {
  const tokens = query.split(/\s+/).filter(Boolean);
  const words = [];
  const filters = [];
  const errors = [];
  let partial = null;
  tokens.forEach((token, index) => {
    const found = TOKEN.exec(token);
    if (!found) {
      words.push(token);
      return;
    }
    const [, neg, rawKey, value] = found;
    const key = rawKey.toLowerCase();
    const last = index === tokens.length - 1 && !/\s$/.test(query);
    if (last) partial = { key, value, neg: !!neg, token };
    if (!value) return;
    const filter = { key, value: value.toLowerCase(), neg: !!neg, token };
    if (key === "is" && !IS_VALUES[filter.value]) {
      if (!last) errors.push(`is:${value} is not a filter`);
      return;
    }
    if (key === "age") {
      const age = /^([<>])(\d+(?:\.\d+)?)([mhdw])$/.exec(filter.value);
      if (!age) {
        if (!last) errors.push(`age:${value} should look like age:>3d`);
        return;
      }
      filter.older = age[1] === ">";
      filter.minutes = Number(age[2]) * UNITS[age[3]];
    }
    filters.push(filter);
  });
  return { text: words.join(" "), filters, errors, partial };
}

export function hasFilters(query) {
  return query.split(/\s+/).some(token => TOKEN.test(token));
}

// facts: { url, host, playing, muted, pending, pinned, essential, split,
//          glance, folders: [names, outermost first], ws, lastAccessed, dup }
export function test(filter, facts, now = Date.now()) {
  const result = check(filter, facts, now);
  return filter.neg ? !result : result;
}

function check({ key, value, older, minutes }, facts, now) {
  switch (key) {
    case "is":
      return {
        audio: facts.playing,
        muted: facts.muted,
        unloaded: facts.pending,
        loaded: !facts.pending,
        dup: facts.dup,
        pinned: facts.pinned && !facts.essential,
        essential: facts.essential,
        split: facts.split,
        folder: facts.folders.length > 0,
      }[value] ?? false;
    case "ws":
      return !!facts.ws && squash(facts.ws).includes(value);
    case "site":
      return facts.host.includes(value) || facts.url.toLowerCase().includes(value);
    case "in":
      if (value === "folder") return facts.folders.length > 0;
      return facts.folders.some(name => squash(name).includes(value));
    case "age": {
      if (!facts.lastAccessed) return older;
      const age = (now - facts.lastAccessed) / MINUTE_MS;
      return older ? age >= minutes : age <= minutes;
    }
  }
  return false;
}

export function matchesAll(filters, facts, now = Date.now()) {
  return filters.every(filter => test(filter, facts, now));
}

// Facts for one tab. ctx.dupUrls: URLs (without #hash) that appear in two
// or more tabs. ctx.splitTabs: tabs in a split view.
export function tabFacts(tab, { url, ws, essential }, { dupUrls, splitTabs }) {
  let host = "";
  try {
    host = new URL(url).host.toLowerCase();
  } catch {}
  const folders = [];
  for (let group = tab.group; group; group = group.group) {
    if (group.isZenFolder) folders.unshift(group.label || "");
  }
  return {
    url,
    host,
    playing: tab.hasAttribute("soundplaying"),
    muted: tab.hasAttribute("muted"),
    pending: tab.hasAttribute("pending"),
    pinned: tab.pinned,
    essential,
    split: splitTabs.has(tab),
    folders,
    ws: ws?.name ?? "",
    lastAccessed: tab.lastAccessed || 0,
    dup: dupUrls.has(url.replace(/#.*$/, "")),
  };
}

export function dupUrls(urls) {
  const seen = new Map();
  for (const url of urls) {
    const key = url.replace(/#.*$/, "");
    seen.set(key, (seen.get(key) ?? 0) + 1);
  }
  return new Set([...seen].filter(([key, n]) => n > 1 && key && !key.startsWith("about:")).map(([key]) => key));
}

// Short text for the section title: "is:audio site:github.com".
export function describe(filters) {
  return filters.map(f => f.token).join(" ");
}
