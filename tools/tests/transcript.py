"""YouTube transcripts: reads the panel of a page you have open, reads a link
out of sight, and copies the text. The page is a local copy of the parts of
YouTube that Mantra reads, on 127.0.0.1, so nothing leaves the machine.
Keeps the clipboard as it was and closes only the tabs it opened."""
import http.server, os, sys, threading
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from harness import *

def aex(js):
    return m.cmd("WebDriver:ExecuteAsyncScript", {"script": "const done = arguments[arguments.length - 1];\n(async () => {" + js + "})().then(done, e => done('ERR ' + e.message));", "args": []})["value"]
results = []
def check(name, ok, detail=""):
    ok = bool(ok); results.append(ok)
    print(("PASS " if ok else "FAIL ") + name, "" if ok else detail)
def typ(text):
    act(*text)
def close_palette():
    for _ in range(4): act(ESC)
    wait_until("return document.getElementById('mantra-pal')?.hidden !== false")
def rows(): return ex(state)["rows"]
def wait_rows(text): return wait_until(f"return [...document.querySelectorAll('#mantra-pal .zp-row')].some(r => r.textContent.includes({json.dumps(text)}))")
def wait_toast(text): return wait_until(f"const t = document.getElementById('mantra-toast'); return t && !t.hidden && t.textContent.includes({json.dumps(text)})")
def wait_for_play():
    for _ in range(100):
        if "/played" in seen: return
        time.sleep(0.1)
def run(cid): ex(f"mantra.run('{cid}')")
def picks(name):
    cmdk(); wait_until("return !document.querySelector('#mantra-pal .zp-acts').hidden"); typ(name)
    wait_until(f"return document.querySelector('#mantra-pal .zp-act')?.textContent.startsWith({json.dumps(name)})"); act(ENTER)

T = "ChromeUtils.importESModule('chrome://sine/content/mantra/transcript.sys.mjs')"
CLIP = "ChromeUtils.importESModule('chrome://sine/content/mantra/palette/query.sys.mjs').readClipboard()"
COPY = "ChromeUtils.importESModule('chrome://sine/content/mantra/palette/sources.sys.mjs').copy"
VIDEO, SECOND, SILENT, OLD, GONE, LOUD = "testvideo_1", "testvideo_2", "testvideo_3", "testvideo_4", "testvideo_5", "testvideo_6"

# The page answers like YouTube: lines arrive a moment after the click, a
# closed panel keeps its lines, and the address changes before the page does.
PAGE = """<!doctype html><meta charset=utf-8><title>T1</title>
<ytd-watch-flexy></ytd-watch-flexy><ytd-watch-metadata><h1></h1></ytd-watch-metadata>
<ytd-video-description-transcript-section-renderer><button>Show transcript</button></ytd-video-description-transcript-section-renderer>
<ytd-engagement-panel-section-list-renderer visibility="ENGAGEMENT_PANEL_VISIBILITY_HIDDEN">
<div id=visibility-button><button>Close</button></div><div id=lines></div></ytd-engagement-panel-section-list-renderer>
<yt-player-error-message-renderer><div id=reason></div></yt-player-error-message-renderer>
<audio src=/silence.wav></audio>
<script>
const $ = s => document.querySelector(s), OPEN = 'ENGAGEMENT_PANEL_VISIBILITY_EXPANDED', SHUT = 'ENGAGEMENT_PANEL_VISIBILITY_HIDDEN';
const panel = $('ytd-engagement-panel-section-list-renderer'), audio = $('audio');
const WORDS = { testvideo_1: ['Plant the garlic in autumn.', 'Water it <b>once</b> a week', 'and wait until June.'], testvideo_2: ['A second video.'], testvideo_4: ['The older page.'], testvideo_6: ['Loud.'] };
let id, clicks = 0;
const title = () => document.title = `T1 ${id} ${panel.getAttribute('visibility') === OPEN ? 'open' : 'shut'} clicks ${clicks}${audio.paused ? '' : ' playing'} at ${Math.round(audio.currentTime)}`;
function show(next) {
  id = next; $('ytd-watch-flexy').setAttribute('video-id', id); panel.setAttribute('visibility', SHUT);
  if (id === 'testvideo_5') { $('ytd-watch-flexy').removeAttribute('video-id'); $('ytd-watch-flexy').setAttribute('player-unavailable', ''); $('#reason').textContent = 'Video unavailable'; $('h1').textContent = ''; $('ytd-video-description-transcript-section-renderer').remove(); }
  else $('h1').textContent = 'Growing garlic ' + id;
  if (id === 'testvideo_3') $('ytd-video-description-transcript-section-renderer').remove();
  title();
}
$('ytd-video-description-transcript-section-renderer button').onclick = () => {
  clicks++; panel.setAttribute('visibility', OPEN); $('#lines').textContent = ''; title();
  setTimeout(() => WORDS[id].forEach((words, i) => {
    const time = ['0:04', '1:05', '1:01:05'][i], row = document.createElement(id === 'testvideo_4' ? 'ytd-transcript-segment-renderer' : 'transcript-segment-view-model');
    row.innerHTML = id === 'testvideo_4' ? `<div class=segment><div class=segment-timestamp> ${time} </div><yt-formatted-string class=segment-text></yt-formatted-string></div>`
      : `<div aria-hidden=true>${time}</div><div>some seconds</div><span role=text></span>`;
    row.querySelector('span, yt-formatted-string').textContent = words; $('#lines').append(row);
  }), 300);
};
$('#visibility-button button').onclick = () => { panel.setAttribute('visibility', SHUT); title(); };
audio.onseeked = audio.onplaying = title;
// Plays by itself, soon after loading, as YouTube does when autoplay is allowed.
if (location.search.includes('testvideo_6')) {
  setInterval(() => audio.play().catch(() => 0), 500);
  audio.ontimeupdate = () => audio.currentTime > 0 && fetch('/played');
  setTimeout(() => show('testvideo_6'), 3000);
}
window.next = to => { history.pushState(0, '', '/watch?v=' + to); setTimeout(() => show(to), 700); };
addEventListener('next', event => next(event.detail));
show(location.search.includes('testvideo_6') ? 'loading' : new URLSearchParams(location.search).get('v'));
</script>"""
SOUND = b"RIFF" + (36 + 8000 * 200).to_bytes(4, "little") + b"WAVEfmt " + bytes([16,0,0,0,1,0,1,0]) + (8000).to_bytes(4, "little") * 2 + bytes([1,0,8,0]) + b"data" + (8000 * 200).to_bytes(4, "little") + b"\x80" * 8000 * 200
seen = []
class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        sound = self.path.startswith("/silence"); body = SOUND if sound else PAGE.encode(); start = 0
        if self.path.startswith(("/watch", "/played")): seen.append(self.path)
        if self.path.startswith("/favicon"): return self.send_error(404)
        ranged = self.headers.get("Range") if sound else None
        if ranged: start = int(ranged.split("=")[1].split("-")[0] or 0)
        self.send_response(206 if ranged else 200)
        # YouTube sends this too. It makes the page move to a process of its own.
        self.send_header("Cross-Origin-Opener-Policy", "same-origin")
        self.send_header("Content-Type", "audio/wav" if sound else "text/html"); self.send_header("Accept-Ranges", "bytes")
        if ranged: self.send_header("Content-Range", f"bytes {start}-{len(body) - 1}/{len(body)}")
        self.send_header("Content-Length", str(len(body) - start)); self.end_headers()
        try: self.wfile.write(body[start:])
        except OSError: pass
    def log_message(self, *args): pass
server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
threading.Thread(target=server.serve_forever, daemon=True).start()
BASE = f"http://127.0.0.1:{server.server_port}"

ex(f"window.__clip = {CLIP}; window.__sel = gBrowser.selectedTab; window.__site = {{...{T}.site}}")
try:
    # A. Links. Checked before the test points Mantra at the local page.
    links = {"https://www.youtube.com/watch?v=aircAruvnKk&t=5s": 1, "youtu.be/aircAruvnKk?si=x": 1, "https://m.youtube.com/watch?app=x&v=aircAruvnKk": 1,
             "https://www.youtube.com/shorts/aircAruvnKk": 1, "https://youtube.com/live/aircAruvnKk": 1, "https://www.youtube-nocookie.com/embed/aircAruvnKk": 1,
             "": 0, "garlic": 0, "https://www.youtube.com/": 0, "https://www.youtube.com/@someone": 0, "https://youtube.com.example.com/watch?v=aircAruvnKk": 0,
             "https://example.com/watch?v=aircAruvnKk": 0, "https://www.youtube.com/watch?v=short": 0, "two https://youtu.be/aircAruvnKk": 0, "javascript:alert(1)": 0}
    found = ex(f"return {json.dumps(list(links))}.map(l => {T}.site.id(l))")
    check("A finds the video in a link", found == ["aircAruvnKk" if ok else None for ok in links.values()], list(zip(links, found)))
    address = ex(f"return [{T}.site.url('aircAruvnKk'), {T}.site.url('aircAruvnKk', 65.4)]")
    check("A makes a link to a moment", address == ["https://www.youtube.com/watch?v=aircAruvnKk", "https://www.youtube.com/watch?v=aircAruvnKk&t=65s"], address)
    ex(f"""const site = {T}.site, real = window.__site;
      site.id = text => String(text).startsWith({json.dumps(BASE)}) ? URL.parse(text).searchParams.get('v') : real.id(text);
      site.url = (id, at = 0) => {json.dumps(BASE)} + '/watch?v=' + id + (at ? '&t=' + at + 's' : ''); site.readable = () => true""")

    # B. The video on screen.
    ex(f"window.__t = gBrowser.addTrustedTab('{BASE}/watch?v={VIDEO}'); gBrowser.selectedTab = __t")
    label = lambda: ex("return __t.label")
    wait_until("return __t.label.startsWith('T1 ')")
    run("find.transcript")
    check("B lists what is said", wait_rows("Plant the garlic"), rows())
    r = rows()
    check("B lines are in order with their times", [x.split(" | ")[1:] for x in r] == [["Plant the garlic in autumn.", "0:04"], ["Water it <b>once</b> a week", "1:05"], ["and wait until June.", "1:01:05"]], r)
    check("B closes the panel it opened", wait_until(f"return __t.label.startsWith('T1 {VIDEO} shut clicks 1')"), label())
    note = ex("return document.querySelector('#mantra-pal .zp-note').textContent")
    check("B says which video it is", note == f"Growing garlic {VIDEO} · 3 lines", note)
    typ("water"); wait_until("return document.querySelectorAll('#mantra-pal .zp-row').length === 1")
    check("B search narrows the lines", len(rows()) == 1 and "Water it" in rows()[0], rows())
    act(ENTER)
    check("B Enter jumps to that moment", wait_until("return __t.label.endsWith(' at 65')"), label())
    check("B and plays from there", wait_until("return __t.label.includes(' playing')"), label())
    run("find.transcript"); wait_rows("Plant the garlic")
    check("B the preview has the whole line", ex("return document.querySelector('#mantra-pal .zp-pv-title')?.textContent") == "Plant the garlic in autumn.")
    typ("wtr"); time.sleep(0.3)
    check("B search needs the words themselves", ex("return ![...document.querySelectorAll('#mantra-pal .zp-row')].some(r => r.textContent.includes('Water'))"), rows())
    act("+"+META, "a", "-"+META); typ("a week once"); wait_rows("Water")
    check("B words can be in any order", len(rows()) == 1, rows())
    ex(f"{COPY}('')"); act("+"+META, ENTER, "-"+META)
    check("B ⌘Enter copies the transcript", wait_until(f"return {CLIP}.startsWith('Plant the garlic in autumn. Water')"), ex(f"return {CLIP}"))
    close_palette(); run("find.transcript"); wait_rows("Plant the garlic"); picks("Copy transcript with times")
    check("B copies with times", wait_until(f"return {CLIP} === '[0:04] Plant the garlic in autumn.\\n[1:05] Water it <b>once</b> a week\\n[1:01:05] and wait until June.'"), ex(f"return {CLIP}"))
    close_palette()
    run("copy.transcript")
    check("B copies in one step", wait_until(f"return {CLIP} === 'Plant the garlic in autumn. Water it <b>once</b> a week and wait until June.'") and wait_toast("Copied transcript"), ex(f"return {CLIP}"))

    # C. Going to another video keeps the old lines in the closed panel.
    ex(f"__t.linkedBrowser.messageManager.loadFrameScript(`data:,content.dispatchEvent(new content.CustomEvent('next', {{ detail: '{SECOND}' }}))`, false)")
    wait_until(f"return __t.linkedBrowser.currentURI.spec.endsWith('{SECOND}')")
    text = aex(f"return {T}.plainText(await {T}.read(window, '{SECOND}', __t))")
    check("C waits for the new video's lines", text == "A second video.", text)

    # D. A link, out of sight.
    tabs = ex("return gZenWorkspaces.allStoredTabs.length"); seen.clear()
    run("find.transcriptLink"); wait_rows("Paste a YouTube link")
    typ("garlic"); check("D says when it isn't a video link", wait_rows("That isn't a link"), rows())
    act("+"+META, "a", "-"+META); typ(f"{BASE}/watch?v={VIDEO}"); wait_rows("Get the transcript"); act(ENTER)
    check("D says it is working", wait_rows("Getting the transcript") or wait_rows("Plant the garlic"), rows())
    typ("garlic")
    check("D typing early doesn't say nothing matches", wait_until("return [...document.querySelectorAll('#mantra-pal .zp-row')].some(r => /Getting the transcript|Plant the garlic/.test(r.textContent))", 2), rows())
    check("D lists what is said", wait_rows("Plant the garlic"), rows())
    check("D opens no tab", ex("return gZenWorkspaces.allStoredTabs.length") == tabs and seen == [f"/watch?v={VIDEO}"], seen)
    act("+"+META, "a", "-"+META); typ("once"); wait_until("return document.querySelector('#mantra-pal .zp-row').textContent.includes('Water')"); act(ENTER)
    check("D Enter opens the video at that moment", wait_until(f"return gBrowser.selectedTab.linkedBrowser.currentURI.spec === '{BASE}/watch?v={VIDEO}&t=65s'"), ex("return gBrowser.selectedTab.linkedBrowser.currentURI.spec"))
    old = aex(f"return {T}.timedText(await {T}.read(window, '{OLD}'))")
    check("D reads YouTube's older panel", old == "[0:04] The older page.", old)
    visits = aex(f"return await ChromeUtils.importESModule('resource://gre/modules/PlacesUtils.sys.mjs').PlacesUtils.history.hasVisits('{BASE}/watch?v={OLD}')")
    check("D adds nothing to the history", visits is False, visits)
    ex("Services.prefs.setIntPref('media.autoplay.default', 0)"); seen.clear()
    loud = aex(f"return {T}.plainText(await {T}.read(window, '{LOUD}'))")
    check("D plays nothing out of sight, with autoplay allowed", loud == "Loud." and "/played" not in seen, [loud, seen])
    ex(f"window.__loud = gBrowser.addTrustedTab('{BASE}/watch?v={LOUD}'); gBrowser.selectedTab = __loud"); wait_for_play()
    check("D the same page does play in a tab", "/played" in seen, seen)

    # E. When there is nothing to read.
    run("find.transcriptLink"); wait_rows("Paste a YouTube link"); typ(f"{BASE}/watch?v={SILENT}"); wait_rows("Get the transcript"); act(ENTER)
    check("E says when a video has no transcript", wait_rows("This video has no transcript"), rows())
    close_palette()
    gone = aex(f"return await {T}.read(window, '{GONE}')")
    check("E passes on YouTube's reason", gone == "ERR YouTube says: Video unavailable", gone)
    private = aex(f"const w = OpenBrowserWindow({{private: true}}); await new Promise(r => w.addEventListener('load', r, {{once: true}})); try {{ await {T}.read(w, '{VIDEO}') }} catch (e) {{ return e.message }} finally {{ w.close() }}")
    check("E loads nothing out of sight from a private window", private == "In a private window, this works only on an open video page", private)

    # F. Long text is split into paragraphs at the end of a sentence.
    text = ex(f"return {T}.plainText({{ lines: Array.from({{ length: 30 }}, (_, i) => ({{ time: i, text: 'word '.repeat(8).trim() + (i % 3 ? '' : '.') }})) }})")
    parts = text.split("\n\n")
    check("F makes paragraphs", len(parts) == 3 and all(p.endswith(".") for p in parts[:-1]), [len(p) for p in parts])
finally:
    close_palette()
    ex("Services.prefs.clearUserPref('media.autoplay.default')")
    ex(f"Object.assign({T}.site, window.__site); gBrowser.removeTabs(gZenWorkspaces.allStoredTabs.filter(t => t.linkedBrowser?.currentURI?.spec.startsWith('{BASE}'))); {COPY}(window.__clip ?? ''); if (window.__sel?.isConnected) gBrowser.selectedTab = window.__sel")
    server.shutdown()
    print(f"{sum(results)}/{len(results)} passed")
