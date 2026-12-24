// Mantra video transcripts: reads the transcript YouTube shows under
// "Show transcript". For a video you have open it asks that page. For a link
// it loads the video's page out of sight, reads the transcript and drops the
// page again: no tab, and no entry in your history. It never plays there.
// No network code: YouTube's page gets the transcript, Mantra reads it.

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
  url: (id, seconds = 0) => `https://www.youtube.com/watch?v=${id}${seconds ? `&t=${Math.floor(seconds)}s` : ""}`,
  // Only the normal video page has a transcript to show. Shorts don't.
  readable: address => /^https:\/\/www\.youtube\.com\/watch\?/.test(address),
};

// An error whose message is shown to the user as it is.
function problem(message) {
  return Object.assign(new Error(message), { toast: true });
}

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

// `target` is a tab, or a hidden browser as { linkedBrowser }.
async function readFrom(ask, id, timeout) {
  const end = Date.now() + timeout;
  let opened = false;
  let readyAt = 0;
  let before = 0;
  let seen = false;
  while (Date.now() < end) {
    const page = await ask({ op: "transcript", text: id, open: !opened });
    if (page?.opened) opened = true;
    if (page) seen = true;
    if (page?.lines.length) {
      // Done when the list has stopped growing.
      if (page.lines.length === before) {
        if (opened) await ask({ op: "transcriptClose" });
        return { id, title: page.title, lines: page.lines };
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

// The transcript of a video: { id, title, lines: [{ time, text }] }. Reads the
// tab when it shows that video, else loads the video out of sight. Throws an
// error to show the user when there is none.
export async function read(win, id, tab = null) {
  if (tab && site.readable(tab.linkedBrowser.currentURI.spec) && site.id(tab.linkedBrowser.currentURI.spec) === id) {
    return readFrom(data => Page.request(tab, data), id, TAB_TIMEOUT_MS);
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
    browser.loadURI(Services.io.newURI(site.url(id)), { triggeringPrincipal: Services.scriptSecurityManager.createNullPrincipal({}) });
    return readFrom(data => Page.requestFrame(browser.browsingContext, data), id, LINK_TIMEOUT_MS);
  }, { messageManagerGroup: "browsers" });
}

// Section: text to copy

// Captions break in the middle of sentences, so join them, and start a new
// paragraph at the first sentence that ends after this many letters.
const PARAGRAPH = 400;

export function plainText({ lines }) {
  const paragraphs = [];
  let current = "";
  for (const { text } of lines) {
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
