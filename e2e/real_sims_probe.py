"""Second pass on public titration simulators: press the keyboard-reachable add/start control and record what a
screen reader would be told (text of aria-live / status regions) and whether the canvas has any text alternative.
usage: python e2e/real_sims_probe.py OUT.json URL|BUTTON_REGEX ..."""
import sys, json, re, os
from playwright.sync_api import sync_playwright
OUT, PAIRS = sys.argv[1], [a.split("|", 1) for a in sys.argv[2:]]
CHROME = os.path.expanduser("~/.cache/ms-playwright/chromium-1200/chrome-linux64/chrome")
LIVE = "() => [...document.querySelectorAll('[aria-live],[role=status],[role=alert],[role=log]')].map(e => (e.getAttribute('aria-live')||e.getAttribute('role')) + ': ' + e.innerText.replace(/\\s+/g,' ').trim().slice(0,160))"
res = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=CHROME)
    for u, rx in PAIRS:
        c = b.new_context(viewport={"width": 1280, "height": 900}); pg = c.new_page(); r = {"url": u}
        try:
            pg.goto(u, timeout=45000, wait_until="load"); pg.wait_for_timeout(4000)
            found = None
            for i in range(90):
                pg.keyboard.press("Tab"); pg.wait_for_timeout(40)
                name = pg.evaluate("() => { const e = document.activeElement; return e ? (e.getAttribute('aria-label') || e.innerText || '').replace(/\\s+/g,' ').trim() : '' }")
                if re.search(rx, name, re.I): found = (i + 1, name); break
            r["control"] = found
            r["live_before"] = pg.evaluate(LIVE)
            TXT = "() => document.body.innerText.split('\\n').map(x => x.trim()).filter(Boolean)"
            t0 = pg.evaluate(TXT)
            heard = []
            if found:
                for k in range(40):
                    pg.keyboard.press("Enter"); pg.wait_for_timeout(250)
                    t = pg.evaluate(LIVE)
                    if t != (heard[-1] if heard else r["live_before"]): heard.append(t)
            r["live_changes_after_40_presses"] = heard[:12]
            t1 = pg.evaluate(TXT); s0 = set(t0)
            r["page_text_lines_changed"] = [x[:60] for x in t1 if x not in s0][:15]
            r["canvas_alt"] = pg.evaluate("() => [...document.querySelectorAll('canvas')].map(c => [c.width, c.height, c.getAttribute('aria-label') || c.getAttribute('role') || '', (c.innerText||'').slice(0,80)])")
        except Exception as e:
            r["error"] = str(e)[:200]
        res.append(r); c.close(); print(json.dumps(r, ensure_ascii=False)[:900], flush=True)
    b.close()
json.dump({"date": "2026-12-07", "results": res}, open(OUT, "w"), indent=1, ensure_ascii=False)
