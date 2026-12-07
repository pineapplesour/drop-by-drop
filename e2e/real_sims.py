"""Keyboard and screen-reader audit of public online titration simulators (for the 'before' evidence).
usage: python e2e/real_sims.py OUT.json AXE_JS URL...
For each page: Tab through up to 60 stops, record the accessible name of each stop, look for a control that adds
titrant (name matches add/drop/titrant/open/tap/burette/dispense), count canvases, aria-live regions, and run axe."""
import sys, json, re, os
from playwright.sync_api import sync_playwright
OUT, AXE, URLS = sys.argv[1], sys.argv[2], sys.argv[3:]
CHROME = os.path.expanduser("~/.cache/ms-playwright/chromium-1200/chrome-linux64/chrome")
res = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=CHROME)
    for u in URLS:
        c = b.new_context(viewport={"width": 1280, "height": 900}, bypass_csp=True); pg = c.new_page(); r = {"url": u}
        try:
            pg.goto(u, timeout=45000, wait_until="load"); pg.wait_for_timeout(4000)
            stops = []
            for _ in range(60):
                pg.keyboard.press("Tab"); pg.wait_for_timeout(60)
                stops.append(pg.evaluate("""() => { const e = document.activeElement; if (!e || e === document.body) return '';
                  const l = e.labels && e.labels[0]; return (e.tagName + ': ' + (e.getAttribute('aria-label') || (l && l.innerText) || e.innerText || e.value || e.title || '')).replace(/\\s+/g, ' ').trim().slice(0, 60) }"""))
            r["tab_stops"] = list(dict.fromkeys(stops))
            r["add_control_by_keyboard"] = [s for s in r["tab_stops"] if re.search(r"add|drop|titrant|open|tap|burette|dispense|start|pour|stopcock", s, re.I)]
            r["canvases"] = pg.evaluate("document.querySelectorAll('canvas').length")
            r["live_regions"] = pg.evaluate("document.querySelectorAll('[aria-live],[role=status],[role=alert],[role=log]').length")
            pg.add_script_tag(content=open(AXE).read())
            v = pg.evaluate("async () => (await axe.run(document, {runOnly: ['wcag2a','wcag2aa']})).violations.map(v => v.id + ' x' + v.nodes.length)")
            r["axe_wcag_a_aa"] = v
        except Exception as e:
            r["error"] = str(e)[:200]
        res.append(r); c.close(); print(json.dumps(r)[:600], flush=True)
    b.close()
json.dump({"date": "2026-12-07", "results": res}, open(OUT, "w"), indent=1)
