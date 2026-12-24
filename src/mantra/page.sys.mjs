// Mantra page requests from the browser window: asks a tab's page for its
// links, headings, text matches, media or transcript (pagedata.sys.mjs runs
// inside the page), and remembers which tabs played sound for the media list.
// No network code.

import * as Ops from "./ops.sys.mjs";
import { setTimeout, clearTimeout } from "resource://gre/modules/Timer.sys.mjs";

const TIMEOUT_MS = 2000;

function actorOf(context) {
  try {
    return context?.currentWindowGlobal?.getActor("Mantra") ?? null;
  } catch {
    return null;
  }
}

// One request to one frame. Resolves to null when the frame can't answer
// in time (closed, busy or a page Mantra doesn't run in).
async function ask(context, data) {
  const actor = actorOf(context);
  if (!actor) return null;
  let timer = null;
  const late = new Promise(resolve => (timer = setTimeout(() => resolve(null), TIMEOUT_MS)));
  try {
    return await Promise.race([actor.sendQuery("Mantra:Page", data), late]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function loaded(tab) {
  return !!tab?.linkedBrowser?.browsingContext && !tab.hasAttribute("pending") && tab.isConnected && !tab.closing;
}

// Asks the top frame of a tab.
export function request(tab, data) {
  if (!loaded(tab)) return Promise.resolve(null);
  return ask(tab.linkedBrowser.browsingContext, data);
}

// Asks the top frame of a browser that isn't a tab (transcript.sys.mjs).
export function requestFrame(context, data) {
  return ask(context, data);
}

// Section: links and headings (the page on screen)

export function links(tab) {
  return request(tab, { op: "links" });
}

export function headings(tab) {
  return request(tab, { op: "headings" });
}

// Opens a link from the list in a new tab next to `tab`, as the page would:
// with the page as the opener and its permissions, not the browser's.
export function openLink(win, tab, url, { select = false } = {}) {
  if (!/^https?:/i.test(url)) return null;
  const browser = tab.linkedBrowser;
  const added = win.gBrowser.addTab(url, {
    triggeringPrincipal: browser.contentPrincipal,
    openerBrowser: browser,
    relatedToCurrent: true,
  });
  if (select) win.gBrowser.selectedTab = added;
  return added;
}

// Section: text search across tabs

// Loaded tabs in every workspace, the current one first.
function searchableTabs(win) {
  const current = Ops.currentTab(win);
  const tabs = Ops.allTabs(win).filter(loaded);
  return [current, ...tabs.filter(t => t !== current)].filter(t => t && loaded(t));
}

// [{ tab, count, items }] for tabs with at least one match, most matches
// first after the current tab.
export async function findInTabs(win, text) {
  const tabs = searchableTabs(win);
  const answers = await Promise.all(tabs.map(tab => request(tab, { op: "findText", text })));
  const current = tabs[0];
  return tabs.map((tab, i) => ({ tab, ...(answers[i] ?? { count: 0, items: [] }) }))
    .filter(r => r.count > 0)
    .sort((a, b) => (b.tab === current) - (a.tab === current) || b.count - a.count);
}

// Section: media

// Tabs that played sound or media in this session. The media list keeps
// them after they pause, while they are open.
const seenTabs = new Set();

export function noteSound(tab) {
  if (tab.hasAttribute("soundplaying")) seenTabs.add(tab);
}

function mediaFrames(tab) {
  try {
    return tab.linkedBrowser.browsingContext.getAllBrowsingContextsInSubtree();
  } catch {
    return [];
  }
}

// The media of every frame in the tab: { frame, state } for the frame
// whose main element play and pause act on, or null when there is none.
export async function tabMedia(tab) {
  if (!loaded(tab)) return null;
  const frames = mediaFrames(tab);
  const answers = await Promise.all(frames.map(frame => ask(frame, { op: "media" })));
  const found = frames.map((frame, i) => ({ frame, answer: answers[i] })).filter(f => f.answer?.main);
  if (!found.length) return null;
  const pick = found.find(f => !f.answer.main.paused) ?? found[0];
  return { frame: pick.frame, state: pick.answer.main, count: found.reduce((n, f) => n + f.answer.count, 0) };
}

// Tabs worth listing: media playing now (muted or silent too), media that
// played before, sound playing, or the current tab's media. Asks every
// loaded tab in the window. [{ tab, media }] where media is tabMedia's
// answer (null for sound from something that isn't a media element).
export async function mediaTabs(win) {
  for (const tab of seenTabs) if (!tab.isConnected || tab.closing) seenTabs.delete(tab);
  const current = Ops.currentTab(win);
  const tabs = Ops.allTabs(win).filter(t => loaded(t) && t.ownerDocument?.defaultView === win);
  const list = await Promise.all(tabs.map(async tab => ({ tab, media: await tabMedia(tab) })));
  for (const { tab, media } of list) if (media && !media.state.paused) seenTabs.add(tab);
  const sound = t => t.hasAttribute("soundplaying");
  return list.filter(r => sound(r.tab) || (r.media && (seenTabs.has(r.tab) || r.tab === current)))
    .sort((a, b) => Number(sound(b.tab)) - Number(sound(a.tab)) || Number(b.media?.state.paused === false) - Number(a.media?.state.paused === false));
}

// action: "toggle", "play", "pause", "seek" (value: seconds), "rate"
// (value: 1, -1 or 0), "restart", "goto" (value: seconds). Returns the page's
// answer or null.
export async function mediaDo(tab, action, value = 0) {
  const media = await tabMedia(tab);
  if (!media) return null;
  seenTabs.add(tab);
  return ask(media.frame, { op: "mediaDo", action, value });
}

// Pauses media in every tab but `except`. Returns how many it paused.
export async function pauseAll(win, except = null) {
  const list = await mediaTabs(win);
  let n = 0;
  for (const { tab, media } of list) {
    if (tab === except || !media || media.state.paused) continue;
    const answer = await ask(media.frame, { op: "mediaDo", action: "pause" });
    if (answer?.ok) n++;
  }
  return n;
}

export function timeText(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const pad = n => String(n).padStart(2, "0");
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
}
