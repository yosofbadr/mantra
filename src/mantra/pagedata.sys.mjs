// Mantra page data, read inside a page by the child actor: links, headings,
// text matches, media elements and YouTube's transcript. The browser window
// asks for these (page.sys.mjs) to fill palette lists, then asks the page to
// act on one row (click a link, scroll to a heading, pause a video). Nothing
// here runs unless the browser window asks. No network code.

const MAX_LINKS = 1000;
const MAX_HEADINGS = 300;
const MAX_MATCHES = 30;
const TEXT_MAX = 160;
const SKIP_TEXT_PARENTS = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "TEXTAREA"]);

function clean(text, max = TEXT_MAX) {
  const flat = (text ?? "").replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

function rendered(el) {
  try {
    return el.checkVisibility ? el.checkVisibility({ visibilityProperty: true }) : el.getClientRects().length > 0;
  } catch {
    return false;
  }
}

function onScreen(el) {
  const rect = el.getBoundingClientRect();
  // ownerGlobal is undefined in a module; go through the document.
  const win = el.ownerDocument.defaultView;
  return rect.bottom > 0 && rect.right > 0 && rect.top < win.innerHeight && rect.left < win.innerWidth;
}

// Elements from the last list, so a later request can name one by number.
// One table per page and kind; a new list replaces the old one.
export class ElementTable {
  #refs = new Map();

  set(kind, elements) {
    this.#refs.set(kind, elements.map(el => new WeakRef(el)));
  }

  get(kind, id) {
    const el = this.#refs.get(kind)?.[id]?.deref();
    return el?.isConnected ? el : null;
  }
}

// Section: links

function linkText(a) {
  const text = clean(a.innerText || a.textContent);
  if (text) return text;
  const label = a.getAttribute("aria-label") || a.title || a.querySelector("img[alt]")?.alt || "";
  return clean(label);
}

// Rendered links with an http(s) address: on-screen links first, then the
// rest in page order. [{ id, text, url, onScreen, newTab }]
export function links(doc, table) {
  const seen = new Set();
  const found = [];
  for (const a of doc.querySelectorAll("a[href], area[href]")) {
    if (found.length >= MAX_LINKS) break;
    const url = a.href;
    if (!/^https?:/i.test(url) || !rendered(a)) continue;
    const text = linkText(a);
    const key = `${url}\n${text}`;
    if (seen.has(key)) continue;
    seen.add(key);
    found.push({ el: a, text, url, onScreen: onScreen(a), newTab: !!a.target && !/^_(self|top|parent)$/i.test(a.target) });
  }
  found.sort((x, y) => Number(y.onScreen) - Number(x.onScreen));
  table.set("link", found.map(f => f.el));
  return found.map(({ el, ...rest }, id) => ({ id, ...rest }));
}

// Follows a link the way a click does, so the page's own handlers run.
// Links that open a new window are left to the browser (returns the URL).
export function clickLink(table, id) {
  const a = table.get("link", id);
  if (!a) return { gone: true };
  if (a.target && !/^_(self|top|parent)$/i.test(a.target)) return { newTab: a.href };
  // The user picked this link in the palette. Mark the page as activated,
  // as a real click would; otherwise Back skips this page afterwards.
  try {
    a.ownerDocument.notifyUserGestureActivation();
  } catch {}
  a.focus({ preventScroll: true });
  a.click();
  return { ok: true };
}

// Section: headings

// [{ id, level, text, anchor, here }]. here: the heading you are reading
// (the last one above the top of the window).
export function headings(doc, table) {
  const found = [];
  for (const el of doc.querySelectorAll("h1, h2, h3, h4, h5, h6, [role=heading]")) {
    if (found.length >= MAX_HEADINGS) break;
    if (!rendered(el)) continue;
    const text = clean(el.innerText || el.textContent);
    if (!text) continue;
    const level = /^H[1-6]$/.test(el.tagName) ? Number(el.tagName[1]) : Number(el.getAttribute("aria-level")) || 2;
    const anchor = el.id || el.querySelector("[id]")?.id || el.closest("[id]")?.id || "";
    found.push({ el, level, text, anchor, top: el.getBoundingClientRect().top });
  }
  let here = -1;
  found.forEach((h, i) => {
    if (h.top <= 10) here = i;
  });
  table.set("heading", found.map(f => f.el));
  return found.map(({ el, top, ...rest }, id) => ({ id, ...rest, here: id === here }));
}

export function scrollToHeading(table, id) {
  const el = table.get("heading", id);
  if (!el) return { gone: true };
  el.scrollIntoView({ block: "start" });
  return { ok: true };
}

// Section: text search

function* textNodes(doc) {
  if (!doc.body) return;
  const walker = doc.createTreeWalker(doc.body, 4 /* NodeFilter.SHOW_TEXT */);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!SKIP_TEXT_PARENTS.has(node.parentElement?.tagName)) yield node;
  }
}

// Matches inside one text node, case-insensitive, on rendered text only.
function* matches(doc, text) {
  const needle = text.toLowerCase();
  for (const node of textNodes(doc)) {
    const hay = node.data.toLowerCase();
    let at = hay.indexOf(needle);
    if (at < 0 || !rendered(node.parentElement)) continue;
    while (at >= 0) {
      yield { node, at };
      at = hay.indexOf(needle, at + needle.length);
    }
  }
}

// { count, items: [{ index, before, match, after }] }. count stops at 999.
export function findText(doc, text) {
  if (typeof text !== "string" || !text.trim()) return { count: 0, items: [] };
  const items = [];
  let count = 0;
  for (const { node, at } of matches(doc, text)) {
    if (items.length < MAX_MATCHES) {
      items.push({
        index: count,
        before: clean(node.data.slice(Math.max(0, at - 50), at), 50),
        match: node.data.slice(at, at + text.length),
        after: clean(node.data.slice(at + text.length, at + text.length + 70), 70),
      });
    }
    if (++count >= 999) break;
  }
  return { count, items };
}

// Selects match number `index` and scrolls it to the middle of the window.
export function revealText(doc, text, index) {
  let n = 0;
  for (const { node, at } of matches(doc, text)) {
    if (n++ !== index) continue;
    const range = doc.createRange();
    range.setStart(node, at);
    range.setEnd(node, at + text.length);
    const selection = doc.defaultView.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    node.parentElement.scrollIntoView({ block: "center" });
    return { ok: true };
  }
  return { gone: true };
}

// Section: media

function mediaElements(doc) {
  return [...doc.querySelectorAll("video, audio")].filter(m => m.isConnected && (m.currentSrc || m.src || m.srcObject));
}

// The element a play or pause acts on: one that is playing, else the
// largest video on screen, else the first.
export function mainMedia(doc) {
  const list = mediaElements(doc);
  const playing = list.find(m => !m.paused && !m.ended);
  if (playing) return playing;
  const area = m => {
    const r = m.getBoundingClientRect();
    return r.width * r.height;
  };
  return [...list].sort((a, b) => area(b) - area(a))[0] ?? null;
}

function mediaState(m) {
  return {
    kind: m.localName,
    paused: m.paused || m.ended,
    muted: m.muted,
    time: Number.isFinite(m.currentTime) ? m.currentTime : 0,
    duration: Number.isFinite(m.duration) ? m.duration : 0,
    rate: m.playbackRate,
  };
}

// { count, main } where main is the state of the element play and pause act on.
export function media(doc) {
  const main = mainMedia(doc);
  return { count: mediaElements(doc).length, main: main ? mediaState(main) : null };
}

const RATES = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4];

// op: "toggle", "pause", "play", "seek" (value: seconds, + or -),
// "rate" (value: +1 faster, -1 slower, 0 normal), "restart",
// "goto" (value: seconds from the start) moves there and plays.
export async function mediaDo(doc, op, value) {
  const m = mainMedia(doc);
  if (!m) return { gone: true };
  if (op === "goto") {
    // YouTube plays ads in the same element as the video.
    if (doc.querySelector(".html5-video-player.ad-showing")) return { ad: true };
    if (!Number.isFinite(value)) return { ok: false };
    m.currentTime = Math.max(0, value);
    op = "play";
  }
  if (op === "pause" || (op === "toggle" && !m.paused && !m.ended)) {
    m.pause();
  } else if (op === "play" || op === "toggle") {
    // The user asked for play with a key in the browser window, which the
    // page never sees. Mark the page as activated, as a click on it would,
    // so the browser's autoplay rules allow it.
    try {
      doc.notifyUserGestureActivation();
    } catch {}
    try {
      await m.play();
    } catch {
      return { blocked: true, state: mediaState(m) };
    }
  } else if (op === "seek" && Number.isFinite(value)) {
    const end = Number.isFinite(m.duration) ? m.duration : Infinity;
    m.currentTime = Math.min(Math.max(0, m.currentTime + value), end);
  } else if (op === "rate" && [1, -1, 0].includes(value)) {
    if (value === 0) {
      m.playbackRate = 1;
    } else {
      const i = RATES.findIndex(r => r >= m.playbackRate - 0.001);
      const at = i < 0 ? RATES.length - 1 : i;
      const next = value > 0 ? RATES[Math.min(RATES.length - 1, RATES[at] > m.playbackRate + 0.001 ? at : at + 1)]
        : RATES[Math.max(0, at - 1)];
      m.playbackRate = next;
    }
  } else if (op === "restart") {
    m.currentTime = 0;
  }
  return { ok: true, state: mediaState(m) };
}

// Section: YouTube transcript

const TRANSCRIPT_LINE = "transcript-segment-view-model, ytd-transcript-segment-renderer";
const TRANSCRIPT_BUTTON = "ytd-video-description-transcript-section-renderer button";
const MAX_TRANSCRIPT_LINES = 20000;

// The panel beside the video, when it's open and has lines. A closed panel
// can still hold the lines of the video before this one.
function transcriptPanel(doc) {
  return [...doc.querySelectorAll('ytd-engagement-panel-section-list-renderer[visibility="ENGAGEMENT_PANEL_VISIBILITY_EXPANDED"]')]
    .find(panel => panel.querySelector(TRANSCRIPT_LINE)) ?? null;
}

// "1:02:03" in seconds, or null.
function clockSeconds(text) {
  if (!/^\d+(:\d\d){1,2}$/.test(text)) return null;
  return text.split(":").reduce((total, part) => total * 60 + Number(part), 0);
}

function transcriptLine(row) {
  const stamp = [...row.querySelectorAll("div")].map(el => clockSeconds(el.textContent.trim())).find(time => time !== null);
  const text = clean(row.querySelector("span[role=text], .segment-text, yt-formatted-string")?.textContent, 5000);
  return stamp === undefined || !text ? null : { time: stamp, text };
}

// The languages the video has captions in, from the page's own player. The
// first is the one YouTube shows when it has none in the page's language: the
// captions of the default sound track, which dubbed videos have many of.
function captionLanguages(doc, video) {
  try {
    const answer = doc.getElementById("movie_player").wrappedJSObject.getPlayerResponse();
    if (answer.videoDetails.videoId !== video) return [];
    const { captionTracks, audioTracks, defaultAudioTrackIndex } = answer.captions.playerCaptionsTracklistRenderer;
    const sound = audioTracks?.[defaultAudioTrackIndex ?? 0];
    const own = captionTracks[sound?.defaultCaptionTrackIndex ?? sound?.captionTrackIndices?.[0] ?? 0];
    return Array.from([...(own ? [own] : []), ...captionTracks], track => String(track.languageCode).slice(0, 20)).slice(0, 300);
  } catch {
    return [];
  }
}

// What the page has so far for `video`: { ready, title, lines, opened,
// refused, language, languages }. ready: the page shows this video. open:
// click "Show transcript" when the panel isn't open yet; opened says that it
// did. language: what the page is in.
export function transcript(doc, video, open) {
  const answer = { ready: false, title: "", lines: [], opened: false, refused: "", language: "", languages: [] };
  const player = doc.querySelector("ytd-watch-flexy");
  if (player?.hasAttribute("player-unavailable")) {
    answer.refused = clean(doc.querySelector("yt-player-interstitial-renderer .interstitialViewModelTextTitle, yt-player-error-message-renderer #reason")?.textContent, 200);
    return answer;
  }
  // After you go to another video, the address changes before the page does.
  if (!player || player.getAttribute("video-id") !== video) return answer;
  const title = clean(doc.querySelector("ytd-watch-metadata h1")?.textContent, 300);
  answer.ready = !!title;
  answer.title = title;
  const panel = transcriptPanel(doc);
  if (panel) {
    answer.lines = [...panel.querySelectorAll(TRANSCRIPT_LINE)].slice(0, MAX_TRANSCRIPT_LINES).map(transcriptLine).filter(Boolean);
    answer.language = doc.documentElement.lang.slice(0, 20);
    answer.languages = captionLanguages(doc, video);
  } else {
    const button = doc.querySelector(TRANSCRIPT_BUTTON);
    if (button && open) {
      button.click();
      answer.opened = true;
    }
  }
  return answer;
}

export function closeTranscript(doc) {
  transcriptPanel(doc)?.querySelector("#visibility-button button")?.click();
  return { ok: true };
}
