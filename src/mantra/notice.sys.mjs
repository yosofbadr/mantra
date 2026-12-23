// The notice: a small card at the bottom right for something you should know,
// such as a typo in mantra.json. It stays until the problem is gone or you
// dismiss it, and never takes focus. The problems come from health.sys.mjs.
// It works without the rest of Mantra, so it can say that Mantra didn't
// start. No network code.

import * as Health from "./health.sys.mjs";

const CSS_URL = new URL("notice.css", import.meta.url).href;
const HTML = "http://www.w3.org/1999/xhtml";

export function showNotices(win) {
  const doc = win.document;
  win.windowUtils.loadSheetUsingURIString(CSS_URL, win.windowUtils.AUTHOR_SHEET);

  const el = (tag, className, text) => {
    const node = doc.createElementNS(HTML, tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  };
  // Buttons that leave focus where it is.
  const button = (label, run) => {
    const node = el("button", "", label);
    node.type = "button";
    node.addEventListener("mousedown", event => event.preventDefault());
    node.addEventListener("click", run);
    return node;
  };

  // In the page from the start, so screen readers announce what changes in it.
  const card = el("div");
  card.id = "mantra-notice";
  card.setAttribute("role", "alert");
  card.hidden = true;
  doc.documentElement.append(card);

  const update = () => {
    const problem = Health.current();
    card.hidden = !problem;
    card.replaceChildren();
    if (!problem) return;
    const buttons = el("div", "mantra-notice-buttons");
    const { id, label } = problem.action ?? Health.COPY;
    const action = button(label, async () => {
      if (id !== Health.COPY.id) {
        win.mantra?.run(id);
        return;
      }
      try {
        await Health.copyReport(win);
        action.textContent = "Copied";
      } catch (error) {
        Health.logError("can't copy diagnostics", error);
        action.textContent = "Couldn't copy";
      }
    });
    buttons.append(action, button("Dismiss", () => Health.dismiss(problem.id)));
    card.append(el("div", "mantra-notice-text", problem.text), buttons);
  };

  Services.obs.addObserver(update, Health.PROBLEM_TOPIC);
  win.addEventListener("unload", () => Services.obs.removeObserver(update, Health.PROBLEM_TOPIC), { once: true });
  update();
}
