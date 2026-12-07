"""End-to-end checks for Drop by Drop, run in headless Chromium with Playwright.

usage: python e2e/smoke.py BASE_URL SHOT_DIR [AXE_JS]
  1. keyboard only: a scripted "learner" who only reads the screen-reader live region completes Lab 1 and Lab 2,
     including the calculation coach. Every key press is counted; the spoken transcript is saved.
  2. the same keyboard-only attempt on before.html (the drag-and-watch mock) for comparison.
  3. axe-core automated accessibility scan (if AXE_JS is given) on both pages and several states.
  4. reflow at 320 px wide with the Largest (200%) text size; high contrast; offline reload; page weight.
Writes SHOT_DIR/results.json, SHOT_DIR/transcript-*.txt and screenshots.
"""
import sys, os, json, re, time
from playwright.sync_api import sync_playwright

BASE, OUT = sys.argv[1].rstrip("/") + "/", sys.argv[2]
AXE = sys.argv[3] if len(sys.argv) > 3 else None
os.makedirs(OUT, exist_ok=True)
CHROME = os.path.expanduser("~/.cache/ms-playwright/chromium-1200/chrome-linux64/chrome")
R = {"checks": [], "fail": 0}


def ok(name, cond, detail=""):
    R["checks"].append({"name": name, "pass": bool(cond), "detail": detail})
    if not cond: R["fail"] += 1
    print(("PASS " if cond else "FAIL ") + name + (f"  [{str(detail)[:300]}]" if detail else ""), flush=True)


class Learner:
    """Keyboard-only user. Reads only what a screen reader would say: the live region and focused control names."""
    def __init__(self, pg):
        self.pg, self.keys, self.heard = pg, 0, []

    def press(self, k, n=1):
        for _ in range(n): self.pg.keyboard.press(k); self.keys += 1
        self.pg.wait_for_timeout(60)

    def type(self, text):
        self.pg.keyboard.type(text); self.keys += len(text); self.pg.wait_for_timeout(40)

    def focused(self):
        return self.pg.evaluate("""() => { const e = document.activeElement; if (!e || !e.matches('a,button,input,select,summary,textarea')) return '';
          const l = e.labels && e.labels[0]; return (e.getAttribute('aria-label') || (l && l.textContent) || e.textContent || e.value || '').replace(/\\s+/g, ' ').trim(); }""")

    def tab_to(self, pattern, limit=80, back=False):
        for _ in range(limit):
            if re.search(pattern, self.focused(), re.I): return True
            self.press("Shift+Tab" if back else "Tab")
        return False

    def last(self):
        self.pg.wait_for_timeout(120); t = self.pg.inner_text("#live").strip()
        if t and (not self.heard or self.heard[-1] != t): self.heard.append(t)
        return t


def run_lab(pg, L, lab, code):
    """Rough additions of 1 mL until the pink flash or the end point is heard, then undo and single drops."""
    L.pg.goto(BASE); L.pg.wait_for_timeout(300)
    L.pg.evaluate("localStorage.clear()"); L.pg.reload(); L.pg.wait_for_timeout(300)
    L.heard.clear()
    if lab == "vinegar":
        ok("tab reaches lab choice", L.tab_to(r"Lab 1: Unknown"), L.focused()); L.press("ArrowDown")
    ok(f"[{lab}] tab reaches sample code", L.tab_to(r"^A1$|Sample code"), L.focused())
    L.press("Control+a"); L.type(code)
    ok(f"[{lab}] tab reaches Start", L.tab_to(r"Start the lab"), L.focused()); L.press("Enter")
    start_msg = L.last(); ok(f"[{lab}] start announced", "Starting pH" in start_msg, start_msg)
    ok(f"[{lab}] Add 1 mL reachable", L.tab_to(r"Add 1 mL"), L.focused())
    readings = []
    for _ in range(60):
        L.press("Enter"); m = L.last(); readings.append(m)
        if "pink flash" in m.lower() or "your end point" in m: break
    if "your end point" in readings[-1]:   # went straight past: undo and approach by drops
        L.tab_to(r"Undo last"); L.press("Enter"); L.tab_to(r"Add 1 drop", back=True)
    else:
        L.tab_to(r"Add 1 drop", back=True)
    for _ in range(40):
        L.press("Enter"); m = L.last(); readings.append(m)
        if "your end point" in m: break
    end_msg = readings[-1]; ok(f"[{lab}] heard the end point", "your end point" in end_msg, end_msg)
    v_end = float(re.match(r"([\d.]+) mL", end_msg).group(1))
    # calculation coach, from what was heard only
    ok(f"[{lab}] reach step 1", L.tab_to(r"Step 1"), L.focused())
    L.type(f"{v_end:.2f}"); L.press("Enter"); f1 = L.pg.inner_text("#f-end")
    ok(f"[{lab}] step 1 correct", f1.startswith("Correct"), f1)
    mol = 0.1 * v_end / 1000
    L.tab_to(r"Step 2"); L.type(f"{mol:.3e}"); L.press("Enter"); f2 = L.pg.inner_text("#f-mol")
    ok(f"[{lab}] step 2 correct", f2.startswith("Correct"), f2)
    L.tab_to(r"Step 3"); L.type(f"{mol / 0.025:.4f}"); L.press("Enter"); f3 = L.pg.inner_text("#f-conc")
    ok(f"[{lab}] step 3 correct", f3.startswith("Correct"), f3)
    err = re.search(r"([\d.]+)% too|spot on", f3)
    R[f"{lab}_result"] = {"code": code, "end_ml": v_end, "feedback": f3}
    if lab == "vinegar":
        # learner explores the readings for the one nearest half the end point
        half = v_end / 2
        L.tab_to(r"Explore your readings")
        n = len(L.pg.query_selector_all("#table tbody tr")) - 1
        best, best_txt = None, ""
        L.press("Home")
        for _ in range(n + 1):
            t = L.pg.get_attribute("#explore", "aria-valuetext"); v = float(re.search(r": ([\d.]+) mL", t).group(1))
            if best is None or abs(v - half) < best: best, best_txt = abs(v - half), t
            L.press("ArrowRight")
        if best > 1.0:   # no reading near halfway: a real learner restarts and stops there; here we note it
            R["pka_note"] = f"no reading within 1 mL of {half:.2f} mL"
        ph = float(re.search(r"pH ([\d.]+)", best_txt).group(1))
        L.tab_to(r"Step 4"); L.type(f"{ph:.2f}"); L.press("Enter"); f4 = L.pg.inner_text("#f-pka")
        ok(f"[{lab}] step 4 answered from explored reading", f4.startswith("Yes") or "no reading near" in f4, f4)
    open(os.path.join(OUT, f"transcript-{lab}.txt"), "w").write("\n".join(L.heard))
    return L.keys


with sync_playwright() as p:
    b = p.chromium.launch(executable_path=CHROME, args=["--autoplay-policy=no-user-gesture-required"])
    # ---------- 1. keyboard-only lab runs ----------
    ctx = b.new_context(viewport={"width": 1280, "height": 900}, service_workers="block")
    pg = ctx.new_page(); errors = []
    pg.on("pageerror", lambda e: errors.append(str(e))); pg.on("console", lambda m: m.type == "error" and errors.append(m.text))
    L = Learner(pg)
    k1 = run_lab(pg, L, "hcl", "A1"); R["keys_lab1"] = k1
    L.keys = 0; k2 = run_lab(pg, L, "vinegar", "K7"); R["keys_lab2"] = k2
    ok("no console or page errors", not errors, "; ".join(errors[:3]))
    pg.screenshot(path=os.path.join(OUT, "desktop-after-lab.png"), full_page=True)
    # mouse never used: check focus was always visible on a control during the run is hard to automate; we check outline style
    outline = pg.evaluate("() => { document.querySelector('#add-drop').focus(); return getComputedStyle(document.querySelector('#add-drop')).outlineStyle }")
    ok("visible focus ring on buttons", outline == "solid", outline)

    # ---------- 1b. coach and state rules ----------
    pg.goto(BASE); pg.evaluate("localStorage.clear()"); pg.reload(); pg.wait_for_timeout(300)
    pg.click("#start"); [pg.click("#add-one") for _ in range(32)]
    pg.fill("#a-end", "30"); pg.click('[data-check="end"]'); f = pg.inner_text("#f-end")
    ok("coach: wrong end point does not reveal the answer", "31.30" not in f and f.startswith("Not quite"), f)
    pg.fill("#a-mol", "0.003"); pg.click('[data-check="mol"]'); f = pg.inner_text("#f-mol")
    ok("coach: later steps blocked until step 1 is right", f.startswith("Get step 1 right"), f)
    pink = pg.evaluate("() => [...document.querySelectorAll('#table tbody tr')].map(r => r.cells).find(c => parseFloat(c[2].textContent) >= 8.2)[1].textContent")
    pg.fill("#a-end", pink); pg.click('[data-check="end"]'); pg.fill("#a-mol", f"{0.1 * float(pink) / 1000:.4e}"); pg.click('[data-check="mol"]')
    ok("coach: step 2 accepted after step 1", pg.inner_text("#f-mol").startswith("Correct"), pg.inner_text("#f-mol"))
    for _ in range(3): pg.click("#undo")
    ok("coach: undo past the end point clears old 'Correct'", "Correct" not in pg.inner_text("#f-mol") + pg.inner_text("#f-end"), pg.inner_text("#f-mol"))
    pg.check('input[name="lab"][value="vinegar"]'); pg.click("#add-one"); pg.wait_for_timeout(120); m = pg.inner_text("#live")
    ok("changing the lab without Start is announced and blocks additions", "Press Start the lab" in m and pg.is_visible("#pending"), m)
    pg.click("#start"); ok("pending notice cleared by Start", not pg.is_visible("#pending"))
    flashes = []
    for _ in range(40):
        pg.click("#add-drop" if flashes else "#add-one"); pg.wait_for_timeout(100); t = pg.inner_text("#live")
        if "flash" in t.lower(): flashes.append(t)
        if "your end point" in t: break
    ok("repeat runs are recorded", "run 1" in pg.inner_text("#runs"), pg.inner_text("#runs")[:120])
    pg.click("#undo"); pg.click("#undo"); pg.click("#add-drop"); pg.click("#add-drop"); pg.wait_for_timeout(100)
    ok("undo and redo of the same end point is not a second run", "run 2" not in pg.inner_text("#runs") and "concordant" not in pg.inner_text("#runs"), pg.inner_text("#runs")[:160])
    pg.click("#start"); pg.focus("#add-one")
    for _ in range(52): pg.keyboard.press("Enter")
    pg.wait_for_timeout(150)
    ok("at 50 mL the focus stays on the button and the empty burette is announced",
       pg.evaluate("document.activeElement.id") == "add-one" and "empty" in pg.inner_text("#live"), pg.inner_text("#live"))
    ok("first flash is explained, later flashes are short", len(flashes) >= 2 and len(flashes[1]) < 45 and "appeared" in flashes[0], " / ".join(flashes[:3]))

    # ---------- 2. before page (mock of the measured pattern) ----------
    pg.goto(BASE + "before.html"); pg.wait_for_timeout(300)
    reached = False
    for _ in range(10):
        pg.keyboard.press("Tab")
        if pg.evaluate("document.activeElement.id") == "mock-add": reached = True; break
    for _ in range(10): pg.keyboard.press("Enter"); pg.wait_for_timeout(60)
    said = pg.evaluate("() => [...document.querySelectorAll('[aria-live],[role=status],[role=alert],[role=log]')].map(e => e.textContent).join('')")
    canvas_name = pg.evaluate("() => { const c = document.querySelector('canvas'); return c.getAttribute('aria-label') || c.textContent || '' }")
    R["before"] = {"add_button_reached": reached, "announced": said, "canvas_accessible_name": canvas_name}
    ok("before mock: add button works by keyboard but nothing is announced", reached and not said and not canvas_name, json.dumps(R["before"]))

    # ---------- 3. axe ----------
    if AXE:
        axe_src = open(AXE).read()
        def scan(label, url=None, prep=None):
            if url: pg.goto(url); pg.wait_for_timeout(300)
            if prep: prep(); pg.wait_for_timeout(200)
            pg.add_script_tag(content=axe_src)
            res = pg.evaluate("async () => { const r = await axe.run(document, {runOnly: ['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa','best-practice']}); return r.violations.map(v => ({id: v.id, impact: v.impact, n: v.nodes.length, help: v.help})) }")
            R.setdefault("axe", {})[label] = res
            return res
        # CSP blocks injected inline scripts on the real headers, so axe runs against a context with CSP bypassed
        ctx2 = b.new_context(viewport={"width": 1280, "height": 900}, bypass_csp=True, service_workers="block"); pg = ctx2.new_page()
        v = scan("index fresh", BASE); ok("axe: index, fresh", not v, json.dumps(v))
        def lab_state():
            pg.click("#start"); [pg.click("#add-one") for _ in range(30)]; pg.click("#settings summary"); pg.click("details.table-wrap summary")
        v = scan("index after 30 mL, settings and table open", None, lab_state); ok("axe: index after lab, settings and table open", not v, json.dumps(v))
        v = scan("index high contrast", None, lambda: pg.check("#opt-contrast")); ok("axe: high contrast", not v, json.dumps(v))
        pg.uncheck("#opt-contrast")
        v = scan("teacher page", BASE + "teacher.html"); ok("axe: teacher answer key", not v, json.dumps(v))
        ok("teacher key lists the codes", pg.evaluate("document.querySelectorAll('#key tbody tr').length") == 4)
        v = scan("before mock", BASE + "before.html"); R["axe_before"] = v
        ok("axe: before mock scanned", True, f"{len(v)} rule(s) flagged: " + ", ".join(x['id'] for x in v))
        ctx2.close(); pg = ctx.new_page()

    # ---------- 4. reflow, contrast, phone, offline, weight ----------
    for w, size, name in [(390, "100", "phone-390"), (320, "200", "phone-320-text200")]:
        c = b.new_context(viewport={"width": w, "height": 780}, device_scale_factor=2, service_workers="block"); q = c.new_page()
        q.goto(BASE); q.evaluate(f"localStorage.setItem('dropbydrop-v1', JSON.stringify({{S:{{lab:'hcl',code:'A1',points:[],answers:{{}}}},opts:{{tone:true,speak:false,contrast:false,size:'{size}'}}}}))"); q.reload(); q.wait_for_timeout(300)
        q.click("#start"); [q.click("#add-one") for _ in range(26)]
        sw = q.evaluate("document.documentElement.scrollWidth")
        ok(f"no sideways scrolling at {w} px, text {size}%", sw <= w, f"scrollWidth {sw}")
        q.screenshot(path=os.path.join(OUT, f"{name}.png"), full_page=True)
        q.locator("#lab").screenshot(path=os.path.join(OUT, f"{name}-lab.png")); c.close()
    c = b.new_context(viewport={"width": 1440, "height": 1000}, service_workers="block"); q = c.new_page(); q.goto(BASE); q.wait_for_timeout(200)
    q.screenshot(path=os.path.join(OUT, "desktop-top.png"))
    q.click("#start"); [q.click("#add-one") for _ in range(20)]; [q.click("#add-half") for _ in range(9)]; [q.click("#add-drop") for _ in range(8)]
    q.locator("#lab").screenshot(path=os.path.join(OUT, "desktop-lab.png")); q.locator("#curve").screenshot(path=os.path.join(OUT, "desktop-curve.png"))
    q.check("#opt-contrast") if q.is_visible("#opt-contrast") else (q.click("#settings summary"), q.check("#opt-contrast"))
    q.locator("#lab").screenshot(path=os.path.join(OUT, "desktop-lab-contrast.png")); c.close()
    # offline: first visit with the service worker, then reload with no network
    c = b.new_context(viewport={"width": 1280, "height": 900}); q = c.new_page(); sizes = {}
    q.on("response", lambda r: sizes.__setitem__(r.url, len(r.body() or b"")) if r.ok else None)
    q.goto(BASE); q.wait_for_timeout(1500); total = [sum(sizes.values())]; R["first_visit_bytes"] = total[0]; R["first_visit_files"] = sizes
    q.reload(); q.wait_for_timeout(800); c.set_offline(True); q.reload(); q.wait_for_timeout(800)
    q.click("#start"); q.click("#add-one"); ok("works offline after first visit", q.inner_text("#r-vol") == "1.00", q.inner_text("#r-vol"))
    import gzip, glob
    site = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "site")
    files = [f for f in glob.glob(site + "/*") if not f.endswith("_headers")]
    raw = sum(os.path.getsize(f) for f in files); gz = sum(len(gzip.compress(open(f, "rb").read(), 9)) for f in files)
    R["site_bytes"] = {"all_files_uncompressed": raw, "all_files_gzip": gz, "main_page_first_visit": total[0]}
    ok("whole app (all pages, offline cache) under 70 KB, under 25 KB compressed", raw < 70000 and gz < 25000, f"{raw} bytes raw, {gz} gzip; main page first visit {total[0]}"); c.close()
    b.close()

json.dump(R, open(os.path.join(OUT, "results.json"), "w"), indent=1)
print(f"\n{len(R['checks']) - R['fail']}/{len(R['checks'])} passed. keys lab1={R.get('keys_lab1')} lab2={R.get('keys_lab2')}")
sys.exit(1 if R["fail"] else 0)
