"""Colors stay readable whatever the workspace color is.
A: the browse mode outline, on a dark and a light sidebar, with a very dark
   and a very pale workspace color.
B: the same for the outline the palette draws on a sidebar tab.
C: the same for a switch that is on in the settings card.
D: Firefox's default site icon takes the text color in the palette. It used
   to be black on the dark panel.
Test profile only, in the background. Changes no settings: the colors are
set on the elements themselves. Closes the tab it opened."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from harness import *

results = []
def check(name, ok, detail=""):
    ok = bool(ok); results.append(ok)
    print(("PASS " if ok else "FAIL ") + name, "" if ok else detail, flush=True)

# The contrast of an element's color against the background, per WCAG.
CONTRAST = """
  const ctx = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
  const lum = c => { ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1);
    const [r, g, b] = [...ctx.getImageData(0, 0, 1, 1).data].map(v => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
"""
CASES = [("dark color, dark sidebar", "#371c38", "dark", "#1c1c1f"), ("pale color, dark sidebar", "#cfe0ff", "dark", "#1c1c1f"),
         ("dark color, light sidebar", "#371c38", "light", "#f2f2f5"), ("pale color, light sidebar", "#a9c4f5", "light", "#f2f2f5")]
def contrasts(owner, target, prop):
    """owner gets the workspace color; prop is read from target inside it."""
    return ex(CONTRAST + f"""const o = {owner}; if (!o) return null; const t = {target}; const out = [];
      for (const [name, color, scheme, bg] of {json.dumps(CASES)}) {{
        o.style.setProperty('--zen-primary-color', color); o.style.setProperty('color-scheme', scheme); t.style.transition = 'none';
        out.push([name, +contrast(getComputedStyle(t).{prop}, bg).toFixed(2)]); }}
      for (const p of ['--zen-primary-color', 'color-scheme']) o.style.removeProperty(p); t.style.transition = '';
      return out;""")
def readable(label, got, least=2.0):
    for name, value in got or [("found", 0)]:
        check(f"{label}: {name}", value >= least, f"contrast {value}, wanted {least}")

try:
    ex("window.__accOriginal = gBrowser.selectedTab; window.__accTab = gBrowser.selectedTab = gBrowser.addTrustedTab('data:text/html,<title>Accent</title>Accent')")
    ex("gBrowser.selectedBrowser.focus()"); time.sleep(0.2)
    ex("mantra.run('sidebar.browse')"); wait_until("return !!document.querySelector('tab[mantra-hl]')", 3)
    TAB = "document.querySelector('tab[mantra-hl]')"
    readable("A browse outline", contrasts(TAB, "o.querySelector('.tab-background')", "outlineColor"))
    act(ESC); time.sleep(0.3)

    ex("gBrowser.selectedTab.setAttribute('mantra-palette-target', '')")
    readable("B palette outline", contrasts("gBrowser.selectedTab", "o.querySelector('.tab-background')", "outlineColor"))
    ex("gBrowser.selectedTab.removeAttribute('mantra-palette-target')")

    ex("mantra.run('mantra.settings')"); wait_until("return !!document.querySelector('#mantra-settings .zs-switch.on')", 3)
    readable("C settings switch", contrasts("document.getElementById('mantra-settings')", "o.querySelector('.zs-switch.on')", "backgroundColor"))
    act(ESC); time.sleep(0.3)

    ex("mantra.run('find.all')"); wait_until("return !!document.querySelector('#mantra-pal .zp-row .zp-icon')", 3)
    got = ex("""const p = document.querySelector('#mantra-pal .zp-row .zp-icon:not([toned])') ?? document.querySelector('#mantra-pal .zp-row').appendChild(Object.assign(document.createElement('span'), { className: 'zp-icon' }));
      const img = p.appendChild(document.createElement('img')); const c = getComputedStyle(img);
      const out = [c.fill, c.color]; img.remove(); return out""")
    check("D the default site icon takes the text color", got[0] == got[1], got)
finally:
    for _ in range(4): act(ESC)
    ex("""gBrowser.removeTab(__accTab, {skipSessionStore: true});
      if (__accOriginal.isConnected) gBrowser.selectedTab = __accOriginal;
      delete window.__accTab; delete window.__accOriginal;""")
print("RESULT", "PASS" if all(results) else "FAIL")
sys.exit(0 if all(results) else 1)
