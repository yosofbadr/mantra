// Mantra video transcripts: reads the transcript YouTube shows under
// "Show transcript". For a video you have open it asks that page. For a link
// it loads the video's page out of sight, reads the transcript and drops the
// page again: no tab, and no entry in your history. It never plays there.
// Transcripts read lately stay in memory until Zen quits, except in private
// windows. No network code: YouTube's page gets the transcript, Mantra reads it.

import * as Page from "./page.sys.mjs";
import { setTimeout } from "resource://gre/modules/Timer.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  HiddenBrowserManager: "resource://gre/modules/HiddenFrame.sys.mjs",
  PrivateBrowsingUtils: "resource://gre/modules/PrivateBrowsingUtils.sys.mjs",
});

const POLL_MS = 150;
// A page that is loaded has its "Show transcript" button within moments.
const NO_BUTTON_MS = 4000;
const TAB_TIMEOUT_MS = 20000;
const LINK_TIMEOUT_MS = 60000;
const VIDEO_ID = /^[\w-]{11}$/;
const KEPT = 20;

// The one place that knows YouTube's addresses. Tests point it at a local page.
export const site = {
  // The video in an address or a link someone typed, or null.
  id(text) {
    const typed = String(text ?? "").trim();
    if (!typed || /\s/.test(typed)) return null;
    const url = URL.parse(/^https?:\/\//i.test(typed) ? typed : `https://${typed}`);
    if (!url) return null;
    const host = url.hostname.replace(/^(www|m|music)\./, "");
    const path = url.pathname.split("/").filter(Boolean);
    let id = null;
    if (host === "youtu.be") id = path[0];
    else if (host === "youtube.com" || host === "youtube-nocookie.com") {
      id = ["shorts", "embed", "live", "v"].includes(path[0]) ? path[1] : url.searchParams.get("v");
    }
    return id && VIDEO_ID.test(id) ? id : null;
  },
  // The transcript comes in the page's language. persist_hl=0 asks for that
  // on this one page, so YouTube itself stays in your language.
  urlIn: (id, language) => `${site.url(id)}&hl=${language}&persist_hl=0`,
  url: (id, seconds = 0) => `https://www.youtube.com/watch?v=${id}${seconds ? `&t=${Math.floor(seconds)}s` : ""}`,
  // Only the normal video page has a transcript to show. Shorts don't.
  readable: address => /^https:\/\/www\.youtube\.com\/watch\?/.test(address),
};

// An error whose message is shown to the user as it is.
function problem(message) {
  return Object.assign(new Error(message), { toast: true });
}

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

// "pt-BR" and "pt" are one language here, because YouTube gives both the same
// transcript. Old codes become today's: "iw" is "he". "" when it isn't one.
export function language(code) {
  try {
    return new Intl.Locale(code).language;
  } catch {
    return "";
  }
}

// The language's name, in the language Zen is in.
export function languageName(code) {
  return new Services.intl.DisplayNames(undefined, { type: "language" }).of(code);
}

// Asks the page in `browser` until it has the whole transcript.
async function readFrom(browser, id, timeout) {
  const ask = data => Page.requestFrame(browser.browsingContext, data);
  const end = Date.now() + timeout;
  let opened = false;
  let readyAt = 0;
  let before = 0;
  let seen = false;
  while (Date.now() < end) {
    if (/^about:(net|cert)error/.test(browser.browsingContext?.currentWindowGlobal?.documentURI?.spec)) {
      throw problem("Zen couldn't load the video's page. Check your connection.");
    }
    const page = await ask({ op: "transcript", text: id, open: !opened });
    if (page?.opened) opened = true;
    if (page) seen = true;
    if (page?.lines.length) {
      // Done when the list has stopped growing.
      if (page.lines.length === before) {
        if (opened) await ask({ op: "transcriptClose" });
        const languages = [...new Set(page.languages.map(language))].filter(Boolean);
        const asked = language(page.language);
        return { id, title: page.title, lines: page.lines, languages, language: languages.includes(asked) ? asked : languages[0] ?? "" };
      }
      before = page.lines.length;
    } else if (page?.refused) {
      throw problem(`YouTube says: ${page.refused}`);
    } else if (page?.ready && !opened) {
      readyAt ||= Date.now();
      if (Date.now() - readyAt > NO_BUTTON_MS) throw problem("This video has no transcript");
    }
    await wait(POLL_MS);
  }
  throw problem(seen ? "YouTube took too long. Try again." : "Mantra can't read this page. Reload it and try again.");
}

const kept = new Map();

// The transcript of a video: { id, title, lines: [{ time, text }], language,
// languages }. languages: what the video has captions in, the video's own
// first. language: the one these lines are in, "" when the page doesn't say.
// Reads the tab when it shows that video, else loads the video out of sight,
// as it does when you ask for a language (`wanted`). `usual` is then the
// transcript you get without asking: YouTube repeats it when it lacks the
// language. Throws an error to show the user when there is no transcript.
export async function read(win, id, tab = null, wanted = "", usual = null) {
  if (lazy.PrivateBrowsingUtils.isWindowPrivate(win)) return load(win, id, tab, wanted);
  const key = `${id} ${wanted}`;
  const found = kept.get(key) ?? (await load(win, id, tab, wanted));
  if (wanted && (found.language !== wanted || (usual && plainText(found) === plainText(usual)))) {
    throw problem(`YouTube didn't give this in ${languageName(wanted)}`);
  }
  kept.delete(key);
  kept.set(key, found);
  if (kept.size > KEPT) kept.delete(kept.keys().next().value);
  return found;
}

// The languages you can change this transcript to. None in a private window,
// because that takes a page out of sight.
export function otherLanguages(win, found) {
  if (lazy.PrivateBrowsingUtils.isWindowPrivate(win)) return [];
  return found.languages.filter(code => code !== found.language);
}

async function load(win, id, tab, wanted) {
  if (!wanted && tab && site.readable(tab.linkedBrowser.currentURI.spec) && site.id(tab.linkedBrowser.currentURI.spec) === id) {
    return readFrom(tab.linkedBrowser, id, TAB_TIMEOUT_MS);
  }
  // The hidden page isn't private, so YouTube would see your normal cookies.
  if (lazy.PrivateBrowsingUtils.isWindowPrivate(win)) throw problem("In a private window, this works only on an open video page");
  return lazy.HiddenBrowserManager.withHiddenBrowser(browser => {
    // No history entry, and nothing plays, even when you allow autoplay. The page
    // is active because Firefox slows the others down until YouTube takes a
    // minute. It moves to a new process as it loads, so set all this again then.
    browser.setAttribute("disableglobalhistory", "true");
    const prepare = () => {
      browser.browsingContext.useGlobalHistory = false;
      browser.browsingContext.isActive = true;
      browser.messageManager.loadFrameScript("data:,docShell.allowMedia=false", false);
    };
    prepare();
    browser.addEventListener("XULFrameLoaderCreated", prepare);
    browser.loadURI(Services.io.newURI(wanted ? site.urlIn(id, wanted) : site.url(id)), { triggeringPrincipal: Services.scriptSecurityManager.createNullPrincipal({}) });
    return readFrom(browser, id, LINK_TIMEOUT_MS);
  }, { messageManagerGroup: "browsers" });
}

// Section: text to copy

// Captions break in the middle of sentences, so join them. A new paragraph
// starts after a pause, and at the first sentence that ends after this many
// letters.
const PARAGRAPH = 400;
const PAUSE = 2;

// YouTube says when a line starts, not when it ends. This is when someone has
// said it, at the latest.
const saidBy = line => line.time + Math.max(2, line.text.length / 10);

export function plainText({ lines }) {
  const paragraphs = [];
  let current = "";
  for (const [i, { time, text }] of lines.entries()) {
    if (current && time - saidBy(lines[i - 1]) > PAUSE) {
      paragraphs.push(current);
      current = "";
    }
    current += (current ? " " : "") + text;
    if (current.length >= PARAGRAPH && (/[.!?…。！？]["'”’)\]]*$/.test(text) || current.length >= PARAGRAPH * 3)) {
      paragraphs.push(current);
      current = "";
    }
  }
  if (current) paragraphs.push(current);
  return paragraphs.join("\n\n");
}

export function timedText({ lines }) {
  return lines.map(line => `[${Page.timeText(line.time)}] ${line.text}`).join("\n");
}

// Subtitles, as an .srt file has them.
export function srtText({ lines }) {
  const stamp = seconds => `${new Date(seconds * 1000).toISOString().slice(11, 19)},000`;
  return lines.map((line, i) => {
    const next = lines[i + 1]?.time ?? Infinity;
    const end = Math.max(line.time + 1, Math.min(next, Math.ceil(saidBy(line))));
    return `${i + 1}\n${stamp(line.time)} --> ${stamp(end)}\n${line.text}\n`;
  }).join("\n");
}
