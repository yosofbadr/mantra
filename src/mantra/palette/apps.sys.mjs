// Popular web apps the palette can open by name: "slack" offers Slack even
// before you have visited it in Zen.
//
// Each app lists the addresses it lives at. The first is the default. When
// local history has visits to one of them, the palette opens the one you
// visited last (Outlook can be outlook.office.com, outlook.live.com or
// outlook.cloud.microsoft) and ranks the app higher. A host that starts with
// "." means any address under it, such as your-team.slack.com. Nothing here
// goes to the network: detection reads only the local history database.

import { match } from "./fuzzy.sys.mjs";
import { logError } from "../health.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  PlacesUtils: "resource://gre/modules/PlacesUtils.sys.mjs",
});

// name, hosts, path (added to the host when opening), aliases.
export const APPS = [
  { name: "Slack", hosts: ["app.slack.com", ".slack.com"] },
  { name: "Gmail", hosts: ["mail.google.com"], path: "/mail/", aliases: ["google mail", "email"] },
  { name: "Outlook", hosts: ["outlook.office.com", "outlook.cloud.microsoft", "outlook.live.com", "outlook.office365.com"], path: "/mail/", aliases: ["hotmail", "email"] },
  { name: "Google Calendar", hosts: ["calendar.google.com"], aliases: ["gcal"] },
  { name: "Outlook Calendar", hosts: ["outlook.office.com", "outlook.cloud.microsoft", "outlook.live.com"], path: "/calendar/" },
  { name: "Google Drive", hosts: ["drive.google.com"], aliases: ["gdrive"] },
  { name: "Google Docs", hosts: ["docs.google.com"], path: "/document/", aliases: ["gdocs"] },
  { name: "Google Sheets", hosts: ["docs.google.com"], path: "/spreadsheets/" },
  { name: "Google Meet", hosts: ["meet.google.com"] },
  { name: "Google Maps", hosts: ["maps.google.com"] },
  { name: "Gemini", hosts: ["gemini.google.com"] },
  { name: "Notion", hosts: ["www.notion.so", "app.notion.com", "notion.so"] },
  { name: "Notion Calendar", hosts: ["calendar.notion.so"] },
  { name: "Notion Mail", hosts: ["mail.notion.so", "mail.notion.com"] },
  { name: "Microsoft Teams", hosts: ["teams.microsoft.com", "teams.cloud.microsoft", "teams.live.com"], aliases: ["teams"] },
  { name: "Microsoft 365", hosts: ["www.office.com", "m365.cloud.microsoft"], aliases: ["office"] },
  { name: "OneDrive", hosts: ["onedrive.live.com"] },
  { name: "Linear", hosts: ["linear.app"] },
  { name: "Jira", hosts: ["home.atlassian.com", ".atlassian.net"], aliases: ["confluence", "atlassian"] },
  { name: "GitHub", hosts: ["github.com"], aliases: ["gh"] },
  { name: "GitLab", hosts: ["gitlab.com"] },
  { name: "Figma", hosts: ["www.figma.com"], path: "/files/" },
  { name: "Trello", hosts: ["trello.com"] },
  { name: "Asana", hosts: ["app.asana.com"] },
  { name: "ClickUp", hosts: ["app.clickup.com"] },
  { name: "Airtable", hosts: ["airtable.com"] },
  { name: "Todoist", hosts: ["app.todoist.com"] },
  { name: "Miro", hosts: ["miro.com"], path: "/app/" },
  { name: "Canva", hosts: ["www.canva.com"] },
  { name: "Discord", hosts: ["discord.com"], path: "/app" },
  { name: "WhatsApp", hosts: ["web.whatsapp.com"] },
  { name: "Telegram", hosts: ["web.telegram.org"] },
  { name: "Messenger", hosts: ["www.messenger.com"] },
  { name: "Zoom", hosts: ["app.zoom.us"] },
  { name: "X", hosts: ["x.com"], aliases: ["twitter"] },
  { name: "LinkedIn", hosts: ["www.linkedin.com"] },
  { name: "Reddit", hosts: ["www.reddit.com"] },
  { name: "YouTube", hosts: ["www.youtube.com"], aliases: ["yt"] },
  { name: "Spotify", hosts: ["open.spotify.com"] },
  { name: "ChatGPT", hosts: ["chatgpt.com"], aliases: ["openai"] },
  { name: "Claude", hosts: ["claude.ai"] },
  { name: "Perplexity", hosts: ["www.perplexity.ai"] },
  { name: "Dropbox", hosts: ["www.dropbox.com"] },
  { name: "iCloud", hosts: ["www.icloud.com"] },
  { name: "Proton Mail", hosts: ["mail.proton.me"], aliases: ["protonmail"] },
  { name: "Vercel", hosts: ["vercel.com"], path: "/dashboard" },
  { name: "Cloudflare", hosts: ["dash.cloudflare.com"] },
];

// Under a "." host, these are the company's own pages, not your workspace.
const NOT_WORKSPACE = new Set(["www", "status", "api", "app", "help", "docs", "support", "auth", "login", "accounts", "slack-edge"]);

const STALE_MS = 2 * 60 * 1000;
let visits = new Map(); // host -> { last (ms), count, url }
let checkedAt = 0;
let running = null;

// Reads which app addresses you have visited. Cheap, and at most every two
// minutes. Resolves to true when the result changed.
export function detect() {
  if (running) return running;
  if (Date.now() - checkedAt < STALE_MS) return Promise.resolve(false);
  running = query()
    .then(found => {
      const changed = JSON.stringify([...found]) !== JSON.stringify([...visits]);
      visits = found;
      checkedAt = Date.now();
      return changed;
    })
    .catch(error => {
      logError("app detection failed", error);
      return false;
    })
    .finally(() => (running = null));
  return running;
}

export function forget() {
  checkedAt = 0;
}

// moz_places keeps the host reversed, with a dot at the end.
const rev = host => [...host].reverse().join("") + ".";
const unrev = text => [...text.replace(/\.$/, "")].reverse().join("");

async function query() {
  const exact = new Set();
  const under = new Set();
  for (const app of APPS) for (const host of app.hosts) (host.startsWith(".") ? under : exact).add(host);
  const params = {};
  const where = [];
  [...exact].forEach((host, i) => (params[`e${i}`] = rev(host)));
  if (exact.size) where.push(`rev_host IN (${[...exact].map((_, i) => `:e${i}`).join(", ")})`);
  [...under].forEach((host, i) => {
    params[`u${i}`] = rev(host).slice(0, -1) + ".%";
    where.push(`rev_host LIKE :u${i}`);
  });
  // With one MAX(), SQLite takes url from the row that has it: the page
  // visited last on that host.
  const sql = `
    SELECT rev_host, url, MAX(last_visit_date) AS last, SUM(visit_count) AS count
    FROM moz_places
    WHERE visit_count > 0 AND hidden = 0 AND (${where.join(" OR ")})
    GROUP BY rev_host`;
  const db = await lazy.PlacesUtils.promiseDBConnection();
  const rows = await db.executeCached(sql, params);
  const found = new Map();
  for (const row of rows) {
    found.set(unrev(row.getResultByName("rev_host")), {
      last: Math.floor((row.getResultByName("last") || 0) / 1000),
      count: row.getResultByName("count") || 0,
      url: row.getResultByName("url"),
    });
  }
  return found;
}

// The address of `app` you visited last, or null.
function visited(app) {
  let best = null;
  for (const [host, seen] of visits) {
    if (owns(app, host) && (!best || seen.last > best.last)) best = { host, ...seen };
  }
  return best;
}

// Whether one of the app's addresses is `host` (for an open tab).
export function owns(app, host) {
  return app.hosts.some(h => (h.startsWith(".") ? host.endsWith(h) && !NOT_WORKSPACE.has(host.slice(0, -h.length)) : host === h));
}

// Apps whose name or an alias starts with the query, or has a word that
// does: "cal" finds Google Calendar. Two letters at least. Returns
// [{ app, url, host, used, positions, score }] where used is the last visit
// in ms (0 if never) and positions are in the name.
export function find(text) {
  const q = text.trim().toLowerCase().replace(/\s+/g, " ");
  if (q.length < 2) return [];
  const out = [];
  for (const app of APPS) {
    const names = [app.name, ...(app.aliases ?? [])].map(n => n.toLowerCase());
    const whole = names.find(n => n.startsWith(q));
    const word = whole ?? names.find(n => n.split(" ").some(w => w.startsWith(q)));
    if (!word) continue;
    const seen = visited(app);
    const host = seen?.host ?? app.hosts.find(h => !h.startsWith("."));
    const found = match(q, app.name);
    // A name that starts with the query beats one with a later word that
    // does. An exact name beats both.
    let score = 30 + (whole ? 4 : 0) + (names[0] === q ? 6 : 0);
    if (seen) {
      const days = (Date.now() - seen.last) / 86400000;
      score += 4 + (days < 7 ? 3 : days < 60 ? 1 : 0);
    }
    out.push({ app, host, url: `https://${host}${app.path ?? "/"}`, iconUrl: seen?.url ?? null, used: seen?.last ?? 0, positions: found?.positions ?? [], score });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, 4);
}
