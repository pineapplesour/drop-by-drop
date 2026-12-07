"""Record the Drop by Drop demo video by driving the real app with the keyboard.

usage: python video/record.py BASE_URL OUT_DIR
  - edge-tts narrates each scene of video/scenes.json (narrator voice)
  - what the screen reader would say (the app's live region) is voiced with a second, faster voice
  - the app's tones (pitch from pH, the end-point chime, the played curve) are re-synthesised with the same formula
  - Playwright drives the app; CDP screencast frames are kept with wall-clock timestamps
  - ffmpeg builds a 30 fps video, numpy mixes the audio -> OUT_DIR/demo.mp4 + demo.srt + transcript.txt
Captions are drawn on the page, so the video, the .srt and the transcript say the same thing.
"""
import sys, os, json, time, subprocess, re, base64, wave, hashlib
import numpy as np
from playwright.sync_api import sync_playwright

BASE, OUT = sys.argv[1].rstrip("/") + "/", os.path.abspath(sys.argv[2])
HERE = os.path.dirname(os.path.abspath(__file__))
os.makedirs(OUT, exist_ok=True)
W, H, SR = 1280, 800, 24000
EDGE = os.path.expanduser("~/miniconda3/bin/edge-tts")
NARR, READER = "en-US-AndrewNeural", "en-US-AriaNeural"
CHROME = os.path.expanduser("~/.cache/ms-playwright/chromium-1200/chrome-linux64/chrome")
scenes = json.load(open(os.path.join(HERE, "scenes.json")))


def tts(text, voice, rate, name):
    mp3 = os.path.join(OUT, name)
    if not os.path.exists(mp3):
        subprocess.run([EDGE, "--voice", voice, f"--rate={rate}", "--text", text, "--write-media", mp3], check=True, capture_output=True)
    return mp3, float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", mp3], capture_output=True, text=True).stdout.strip())


for s in scenes:
    s["mp3"], s["dur"] = tts(s["say"], NARR, "+4%", f"n_{s['id']}.mp3"); print(s["id"], round(s["dur"], 1), flush=True)

OVERLAY = """
(() => { if (document.getElementById('demo-cap')) return;
  const st = document.createElement('style');
  st.textContent = `#demo-cap{position:fixed;left:50%;bottom:22px;transform:translateX(-50%);max-width:880px;width:max-content;background:rgba(25,31,40,.9);color:#fff;font:600 18px/1.4 -apple-system,Segoe UI,sans-serif;padding:12px 22px;border-radius:14px;z-index:2147483646;text-align:center;pointer-events:none}
  #demo-cap.sr{background:#3d1a5c} #demo-cap.sr::before{content:"Screen reader: ";color:#f5b8ff}
  #demo-cap:empty{display:none} #demo-key{position:fixed;right:18px;top:70px;background:#191f28;color:#fff;font:700 18px/1 -apple-system,Segoe UI,sans-serif;padding:12px 18px;border-radius:12px;z-index:2147483647;opacity:0;transition:opacity .15s}
  #demo-key.on{opacity:.92}`;
  document.documentElement.appendChild(st);
  const c = document.createElement('div'); c.id = 'demo-cap'; document.documentElement.appendChild(c);
  const k = document.createElement('div'); k.id = 'demo-key'; document.documentElement.appendChild(k);
})()"""
events, srt, PG = [], [], [None]   # events: (t, kind, payload)
t0 = None


def now(): return time.time() - t0
def nap(sec=0.05): PG[0].wait_for_timeout(int(sec * 1000))


def cap(text, cls=""):
    pg = PG[0]; pg.evaluate(OVERLAY)
    pg.evaluate("([t, c]) => { const e = document.getElementById('demo-cap'); e.textContent = t; e.className = c; }", [text, cls])


def chunks(text):
    parts = re.split(r"(?<=[.!?:])\s+", text); out, cur = [], ""
    for p in parts:
        if len(cur) + len(p) > 105 and cur: out.append(cur); cur = p
        else: cur = (cur + " " + p).strip()
    return out + ([cur] if cur else [])


def narrate(sid, during=None):
    """play the narration of a scene; `during` runs silent visual actions meanwhile"""
    s = next(x for x in scenes if x["id"] == sid); start = now()
    events.append((start, "audio", s["mp3"]))
    parts = chunks(s["say"]); total = sum(len(p) for p in parts); marks, acc = [], 0
    for p in parts: marks.append((start + s["dur"] * acc / total, p)); acc += len(p)
    st = {"i": 0}
    def tick():
        while st["i"] < len(marks) and now() >= marks[st["i"]][0]:
            cap(marks[st["i"]][1]); st["i"] += 1
    tick()
    if during: during(tick)
    while now() < start + s["dur"] + 0.35: tick(); nap()
    for k, (t, p) in enumerate(marks):
        srt.append((t, marks[k + 1][0] if k + 1 < len(marks) else start + s["dur"] + 0.2, p))
    cap("")


def wait(sec, tick=None):
    t = time.time()
    while time.time() - t < sec: (tick() if tick else None); nap(0.05)


def key(k, label=None, tick=None):
    pg = PG[0]; pg.evaluate(OVERLAY)
    pg.evaluate("t => { const e = document.getElementById('demo-key'); e.textContent = t; e.classList.add('on'); clearTimeout(window.__kt); window.__kt = setTimeout(() => e.classList.remove('on'), 650); }", label or k)
    pg.keyboard.press(k); wait(0.12, tick)


def tone_events():
    """collect tones the app just played (the app is patched to log them)"""
    for f, w, d in PG[0].evaluate("() => { const t = window.__tones || []; window.__tones = []; return t }"):
        events.append((now() + w, "tone", (f, d)))


def reader(max_wait=0.4, text=None):
    """voice the current live-region text with the screen-reader voice and wait for it to finish"""
    pg = PG[0]; wait(0.12)
    t = text or pg.inner_text("#live").strip()
    tone_events()
    if not t: return
    mp3, dur = tts(t, READER, "+22%", "r_" + hashlib.md5(t.encode()).hexdigest()[:10] + ".mp3")
    st = now(); events.append((st + 0.15, "audio", mp3)); cap(t, "sr")
    srt.append((st + 0.15, st + 0.15 + dur, "Screen reader: " + t))
    wait(dur + 0.35); cap("")


# the app plays tones with Web Audio; in headless Chrome we log them instead and re-synthesise them in the mix
PATCH = """(() => { window.__tones = [];
  const O = window.AudioContext; if (!O) return;
  window.AudioContext = function () { const a = new O(); const co = a.createOscillator.bind(a);
    a.createOscillator = function () { const o = co(); const st = o.start.bind(o); const sp = o.stop.bind(o); let t0 = 0;
      o.start = (t) => { t0 = t; st(t); }; o.stop = (t) => { window.__tones.push([o.frequency.value, t0 - a.currentTime, t - t0]); sp(t); }; return o; };
    return a; }; })()"""

CARD = """<html><body style="margin:0;height:133.3vh;zoom:.75;display:flex;align-items:center;justify-content:center;background:#fff;font-family:-apple-system,Segoe UI,sans-serif;color:#191f28">
<div style="max-width:1080px;padding:40px">%s</div></body></html>"""
TITLE = CARD % """<div style="font-size:26px;font-weight:700;color:#e0218a;margin-bottom:24px">Drop by Drop</div>
<div style="font-size:58px;font-weight:800;line-height:1.15;letter-spacing:-.03em">A titration lab you can do<br><span style="color:#1b64da">by keyboard, by ear or by sight.</span></div>
<div style="font-size:24px;color:#4e5968;margin-top:28px">Learner: Mina (made up), 17, blind, uses a screen reader on a shared school laptop.<br>Task: find the concentration of an unknown acid. Barrier: a drag-and-watch virtual lab.</div>"""
TESTED = CARD % """<div style="font-size:40px;font-weight:800;letter-spacing:-.02em;margin-bottom:24px">How it was tested</div>
<div style="font-size:25px;line-height:1.6">Keyboard-only script finishes Lab 1 and Lab 2 using only screen-reader announcements (90 keys for Lab 1)<br>
axe-core 4.14, WCAG 2.2 A/AA: 0 violations (fresh, after a lab, high contrast)<br>No sideways scrolling at 320 px with 200% text &middot; works offline &middot; 64 KB, 24 KB compressed</div>
<div style="font-size:25px;line-height:1.6;margin-top:22px;color:#d22030;font-weight:700">Not yet tested with blind students or real screen readers on real devices.</div>"""
CLOSE = CARD % """<div style="font-size:26px;font-weight:700;color:#e0218a;margin-bottom:24px">Drop by Drop</div>
<div style="font-size:52px;font-weight:800;line-height:1.2;letter-spacing:-.03em">One lab,<br>one more door into chemistry.</div>
<div style="font-size:22px;color:#4e5968;margin-top:26px;line-height:1.6">drop-by-drop-lab.pages.dev &middot; github.com/pineapplesour/drop-by-drop<br>
Built solo during AccessED Hacks by Hyeongbin Park, Yonsei University.<br>Claude (Anthropic) helped write code and text. Narration and the screen-reader voice are synthetic.</div>"""


def main():
    global t0
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=CHROME)
        ctx = b.new_context(viewport={"width": 960, "height": 600}, device_scale_factor=W / 960, service_workers="block", bypass_csp=True)
        ctx.add_init_script(PATCH)
        pg = ctx.new_page(); PG[0] = pg
        cdp = ctx.new_cdp_session(pg); frames = []
        def on_frame(e):
            frames.append((time.time(), e["data"])); cdp.send("Page.screencastFrameAck", {"sessionId": e["sessionId"]})
        cdp.on("Page.screencastFrame", on_frame)
        pg.set_content(TITLE); pg.wait_for_timeout(300)
        cdp.send("Page.startScreencast", {"format": "jpeg", "quality": 88, "maxWidth": W, "maxHeight": H, "everyNthFrame": 1})
        t0 = time.time()
        # 1 title
        narrate("title")
        # 2 before
        pg.goto(BASE + "before.html"); pg.wait_for_timeout(400)
        def before(tick):
            wait(7.5, tick)
            for _ in range(2): key("Tab", tick=tick); wait(0.5, tick)
            for _ in range(4): key("Enter", tick=tick); wait(0.5, tick)
            srt.append((now(), now() + 2.0, "Screen reader: (says nothing)"))
            st = now()
            while now() < st + 2.0: cap("(says nothing)", "sr"); tick(); nap()
        narrate("before", before)
        # 3 start
        pg.goto(BASE); pg.evaluate("localStorage.clear()"); pg.reload(); pg.wait_for_timeout(400)
        pg.evaluate("window.scrollTo(0, 380)")
        def start(tick):
            pg.focus("#code"); pg.keyboard.press("Control+a"); pg.keyboard.type("A1"); wait(0.8, tick)
            key("Tab", tick=tick); wait(0.5, tick); key("Tab", tick=tick); wait(0.5, tick)
        narrate("start", start)
        key("Enter"); pg.evaluate("window.scrollTo({top: document.querySelector('#lab').offsetTop - 70})"); reader()
        # 4 rough: 1 mL additions, spoken for the first two, then tones only to 30 mL
        pg.focus("#add-one")
        narrate("rough", lambda tick: [ (key("Enter", "Enter", tick), wait(0.25, tick), tone_events()) for _ in range(3)])
        reader()
        key("Enter", "Enter x 27")
        for i in range(26):
            pg.keyboard.press("Enter"); tone_events(); nap(0.13)
        reader()
        # 5 flash
        narrate("flash")
        key("Enter"); reader()
        # 6 end point by drops
        key("Shift+Tab", "Shift+Tab"); key("Shift+Tab", "Shift+Tab"); wait(0.3)
        narrate("end")
        for _ in range(10):
            key("Enter", "Enter"); wait(0.1)
            if "your end point" in pg.inner_text("#live"): break
            tone_events(); wait(0.2)
        wait(0.1); reader()
        # 7 curve
        pg.evaluate("window.scrollTo({top: document.querySelector('#curve').offsetTop - 70, behavior: 'smooth'})")
        def curve(tick):
            wait(1.2, tick); pg.focus("#explore"); pg.keyboard.press("End"); tone_events()
            for _ in range(6): key("ArrowLeft", "Left arrow", tick); tone_events(); wait(0.45, tick)
        narrate("curve", curve)
        pg.focus("#play"); key("Enter"); reader(); wait(2.4)
        # 8 coach
        pg.evaluate("window.scrollTo({top: document.querySelector('#calc').offsetTop - 70, behavior: 'smooth'})")
        def coach(tick):
            wait(0.8, tick); pg.focus("#a-end"); pg.keyboard.type("31.30", delay=90); key("Enter", tick=tick); wait(0.8, tick)
            pg.focus("#a-mol"); pg.keyboard.type("3.13", delay=110); key("Enter", tick=tick); wait(1.0, tick)
        narrate("coach", coach)
        reader(text=pg.inner_text("#f-mol"))
        pg.fill("#a-mol", ""); pg.focus("#a-mol"); pg.keyboard.type("3.13e-3", delay=90); key("Enter"); wait(0.6)
        pg.focus("#a-conc"); pg.keyboard.type("0.1252", delay=90); key("Enter"); wait(0.3)
        narrate("result")
        # 9 display
        pg.evaluate("window.scrollTo(0, 0)")
        def display(tick):
            wait(0.6, tick); pg.click("#settings summary"); wait(0.8, tick); pg.select_option("#opt-size", "150"); wait(1.6, tick)
            pg.check("#opt-contrast"); wait(1.6, tick); pg.click("#settings summary")
            pg.evaluate("window.scrollTo({top: document.querySelector('#lab').offsetTop - 70, behavior: 'smooth'})"); wait(2.5, tick)
        narrate("display", display)
        pg.evaluate("localStorage.clear()")
        # 10 tested, 11 close
        pg.set_content(TESTED); narrate("tested")
        pg.set_content(CLOSE); narrate("close"); wait(1.0)
        end = now()
        cdp.send("Page.stopScreencast"); b.close()

    # ---------- video ----------
    fdir = os.path.join(OUT, "frames"); os.makedirs(fdir, exist_ok=True)
    for f in os.listdir(fdir): os.remove(os.path.join(fdir, f))
    n = int(end * 30); fi = 0; last = None
    for i in range(n):
        t = t0 + i / 30
        while fi < len(frames) and frames[fi][0] <= t: last = frames[fi][1]; fi += 1
        if last is None: last = frames[0][1]
        open(os.path.join(fdir, f"{i:06d}.jpg"), "wb").write(base64.b64decode(last))
    # ---------- audio ----------
    mix = np.zeros(int((end + 2) * SR), dtype=np.float32)
    for t, kind, payload in events:
        if kind == "audio":
            raw = subprocess.run(["ffmpeg", "-v", "error", "-i", payload, "-f", "f32le", "-ac", "1", "-ar", str(SR), "-"], capture_output=True).stdout
            a = np.frombuffer(raw, dtype=np.float32); s0 = int(t * SR); mix[s0:s0 + len(a)] += a[: max(0, len(mix) - s0)]
        else:
            f, d = payload; d = max(0.05, d); k = np.arange(int(d * SR)) / SR
            ph = 2 * np.pi * f * k; tri = 2 / np.pi * np.arcsin(np.sin(ph))
            env = np.minimum(1, k / 0.015) * np.exp(-k * 6.9 / d) * 0.3
            s0 = int(max(0, t) * SR); seg = (tri * env).astype(np.float32); mix[s0:s0 + len(seg)] += seg[: max(0, len(mix) - s0)]
    mix = np.clip(mix / max(1.0, np.abs(mix).max() / 0.95), -1, 1)
    wav = os.path.join(OUT, "mix.wav")
    with wave.open(wav, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((mix * 32767).astype("<i2").tobytes())
    mp4 = os.path.join(OUT, "demo.mp4")
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-framerate", "30", "-i", os.path.join(fdir, "%06d.jpg"), "-i", wav,
                    "-c:v", "libx264", "-preset", "medium", "-crf", "22", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k", "-shortest", mp4], check=True)
    def ts(x): h, r = divmod(x, 3600); m, s = divmod(r, 60); return f"{int(h):02d}:{int(m):02d}:{s:06.3f}".replace(".", ",")
    srt.sort()
    open(os.path.join(OUT, "demo.srt"), "w").write("".join(f"{i + 1}\n{ts(a)} --> {ts(b)}\n{t}\n\n" for i, (a, b, t) in enumerate(srt)))
    open(os.path.join(OUT, "transcript.txt"), "w").write("\n".join(t for _, _, t in srt) + "\n")
    for f in os.listdir(fdir): os.remove(os.path.join(fdir, f))
    os.rmdir(fdir)
    print("done", round(end, 1), "s ->", mp4)


main()
