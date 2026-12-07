import { LABS, DROP_ML, BASE_M, ACID_ML, pH, sampleConcentration, normaliseCode, equivalenceVolume, flaskColour,
  pinkFlash, firstPinkVolume, biggestJump, parseNumber, close, fmt } from "./chem.mjs";

const $ = (s) => document.querySelector(s);
const MAX_ML = 50;
const KEY = "dropbydrop-v1";

// ---------- state ----------
let S = { lab: "hcl", code: "A1", points: [], answers: {}, ok: {}, tries: {} };
let opts = { tone: true, speak: false, contrast: false, size: "100" };

function acidM() { return sampleConcentration(S.code); }
function vNow() { return S.points.length ? S.points[S.points.length - 1].v : 0; }
function reading(v, flash = false) {
  const ph = pH(S.lab, acidM(), v);
  return { v: Math.round(v * 100) / 100, ph, flash, col: flaskColour(ph, flash) };
}
// the lab on screen (radio + code box) differs from the one running: block additions until Start is pressed
function pending() {
  const lab = document.querySelector('input[name="lab"]:checked').value, code = normaliseCode($("#code").value);
  return lab !== S.lab || (code && code !== S.code);
}
function showPending() {
  const on = pending(); $("#pending").hidden = !on;
  return on;
}

function save() { try { localStorage.setItem(KEY, JSON.stringify({ S, opts })); } catch (e) { /* private mode: keep going without saving */ } }
function load() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) || "null");
    if (d && d.S && LABS[d.S.lab] && Array.isArray(d.S.points)) S = { ...S, ...d.S };
    if (d && d.opts) opts = { ...opts, ...d.opts };
  } catch (e) { /* ignore broken storage */ }
}

// ---------- output: live region, speech, tone ----------
const live = $("#live");
function announce(msg) {
  live.textContent = "";
  // a new text node after a tick makes screen readers read repeated identical messages too
  setTimeout(() => { live.textContent = msg; }, 30);
  if (opts.speak && "speechSynthesis" in window) {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(msg); u.lang = "en"; u.rate = 1.05; speechSynthesis.speak(u);
  }
}
let actx = null;
function audio() {
  if (!actx) { const A = window.AudioContext || window.webkitAudioContext; if (!A) return null; actx = new A(); }
  if (actx.state === "suspended") actx.resume();
  return actx;
}
// pH 0 -> 220 Hz, pH 14 -> 880 Hz (two octaves). Equal pH steps sound like equal musical steps.
function pitch(ph) { return 220 * 2 ** (Math.max(0, Math.min(14, ph)) / 7); }
function tone(ph, when = 0, dur = 0.16, vol = 0.18) {
  if (!opts.tone) return; const a = audio(); if (!a) return;
  const o = a.createOscillator(), g = a.createGain(), t = a.currentTime + when;
  o.type = "triangle"; o.frequency.value = pitch(ph);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
  o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + 0.02);
}
function chime() { if (!opts.tone) return; const a = audio(); if (!a) return; [0, 0.12].forEach((w, i) => tone(i ? 12 : 10, w + 0.18, 0.22, 0.12)); }

// ---------- lab ----------
function phText(ph) { return fmt(ph, 2); }
function lineFor(p, prev) {
  let m = `${fmt(p.v)} mL. pH ${phText(p.ph)}. ${p.col.short[0].toUpperCase() + p.col.short.slice(1)}.`;
  if (prev && p.ph - prev.ph >= 1.5) m += ` Big jump: pH rose ${fmt(p.ph - prev.ph, 1)} in ${fmt(p.v - prev.v)} mL.`;
  return m;
}

function add(ml) {
  if (showPending()) { announce("You changed the lab or the sample code. Press Start the lab to begin it."); return; }
  if (!S.points.length) S.points.push(reading(0));
  const v0 = vNow();
  if (v0 >= MAX_ML - 1e-9) { announce("The burette is empty at 50 mL. Use Start again with the same code, or Undo last."); return; }
  const prev = S.points[S.points.length - 1];
  const step = Math.min(MAX_ML, v0 + ml) - v0;
  const firstFlash = !S.points.some((q) => q.flash);
  const p = reading(v0 + step, pinkFlash(acidM(), v0, step));
  const wasPink = prev.ph >= 8.2;
  S.points.push(p);
  let msg = lineFor(p, prev);
  if (p.col.id === "flash") msg = firstFlash
    ? `${fmt(p.v)} mL. pH ${phText(p.ph)}. A pink flash appeared where the base landed, then faded when you swirled. That means the end point is near.`
    : `${fmt(p.v)} mL. pH ${phText(p.ph)}. Pink flash, fades.`;
  if (p.col.id === "flash" && p.ph - prev.ph >= 1.5) msg += ` Big jump: pH rose ${fmt(p.ph - prev.ph, 1)} in ${fmt(p.v - prev.v)} mL.`;
  if (!wasPink && p.ph >= 8.2) msg = msg.replace(/ (Faint pink|Pink|Deep pink-purple)[^.]*\./, "") + " The pink colour stays. This is your end point. Note this volume.";
  else if (wasPink) msg += " Past the end point.";
  announce(msg);
  tone(p.ph);
  if (!wasPink && p.ph >= 8.2) {
    chime();
    // one finished run per Start: undoing and re-adding the same drop is not a second titration
    if (!S.runRecorded) {
      const k = S.lab + ":" + S.code; S.runs = S.runs || {}; (S.runs[k] = S.runs[k] || []).push({ end: p.v, step: Math.round(step * 100) / 100 });
      S.runRecorded = true;
    }
  }
  const d = $("#drop"); d.classList.remove("fall"); void d.getBBox?.(); d.classList.add("fall");
  readingsChanged(); save(); render(true);
}

// answers checked against old readings are no longer valid
function readingsChanged() {
  if (!S.ok || !Object.values(S.ok).some(Boolean)) return;
  if (firstPinkVolume(S.points) === S.endOk) return;   // still the same end point (e.g. readings added for step 4)
  if (S.keptRun && firstPinkVolume(S.points) === null) return;   // a second run (end point kept) that stops before the end point
  S.ok = {}; S.endOk = null;
  for (const id of ["end", "mol", "conc", "pka"]) if ($("#f-" + id).textContent) setFb(id, "", "Your readings changed. Press Check again.");
}

function undo() {
  if (showPending()) { announce("You changed the lab or the sample code. Press Start the lab to begin it."); return; }
  if (S.points.length <= 1) { announce("Nothing to undo."); return; }
  const gone = S.points.pop();
  const now = S.points[S.points.length - 1];
  if (S.runRecorded && gone.ph >= 8.2 && now.ph < 8.2) {   // undone back before the end point: this run is not finished any more
    const k = S.lab + ":" + S.code; if (S.runs && S.runs[k]) S.runs[k].pop(); S.runRecorded = false;
  }
  announce(`Removed the reading at ${fmt(gone.v)} mL. Now ${lineFor(now)}`);
  tone(now.ph); readingsChanged(); save(); render(true);
}

function repeat() {
  const p = S.points.length ? S.points[S.points.length - 1] : reading(0);
  announce(`${S.points.length > 1 ? "" : "No base added yet. "}${p.col.id === "flash" ? `${fmt(p.v)} mL. pH ${phText(p.ph)}. ${p.col.text}` : lineFor(p)}`);
  tone(p.ph);
}

function start(focusLab, keepEnd = false) {
  const lab = document.querySelector('input[name="lab"]:checked').value;
  const typed = $("#code").value.trim(), c = normaliseCode(typed) || "A1";
  $("#code-help").textContent = typed.toUpperCase() === c ? "Letters and numbers only." : typed ? `Letters and numbers only, up to 8. We used ${c}.` : "No code typed, so we used A1.";
  const keep = keepEnd && lab === S.lab && c === S.code && S.ok && S.ok.end;
  S.lab = lab; $("#code").value = c; S.code = c; S.points = [reading(0)]; S.keptRun = !!keep; S.runRecorded = false;
  if (keep) { S.ok = { end: true }; for (const id of ["mol", "conc", "pka"]) setFb(id, "", ""); setFb("end", "ok", `Kept your end point from the last run: ${fmt(S.endOk)} mL.`); }
  else { S.answers = {}; S.ok = {}; S.tries = {}; S.endOk = null; for (const id of ["end", "mol", "conc", "pka"]) { $("#a-" + id).value = ""; setFb(id, "", ""); } }
  showPending();
  const p = S.points[0];
  save(); render(false);
  if (focusLab) $("#lab").focus();
  announce(`${typed.toUpperCase() === c ? "" : typed ? `The code had characters we cannot use, so we used ${c.split("").join(" ")}. ` : "No code typed, so we used A 1. "}${LABS[S.lab].name}, sample ${S.code.split("").join(" ")}. ${LABS[S.lab].goal} Starting pH ${phText(p.ph)}. Colourless. The Add 1 drop button is next.`);
  tone(p.ph);
}

// ---------- rendering ----------
function render(fromLab) {
  const pts = S.points.length ? S.points : [reading(0)];
  const p = pts[pts.length - 1];
  $("#r-vol").textContent = fmt(p.v);
  $("#r-ph").textContent = phText(p.ph);
  $("#r-col").textContent = p.col.text;
  $("#goal").textContent = `${LABS[S.lab].goal} Sample ${S.code}.`;
  const liq = $("#flask-liquid"); liq.setAttribute("class", "liquid " + p.col.id);
  // liquid rises a little as base goes in
  const top = 200 - Math.min(20, p.v * 0.4);
  liq.setAttribute("d", `M${26 - (200 - top) * 0.6} ${top} L${94 + (200 - top) * 0.6} ${top} L101 211 Q102 214 98 214 L22 214 Q18 214 19 211 Z`);
  const bf = $("#burette-fill"), used = Math.min(1, p.v / MAX_ML) * 114;
  bf.setAttribute("y", 6 + used); bf.setAttribute("height", 114 - used);
  $("#q-pka").hidden = S.lab !== "vinegar";
  renderRuns();

  // log (newest first, last 40)
  const log = $("#log"); log.textContent = "";
  const items = [];
  for (let i = 1; i < pts.length; i++) {
    const q = pts[i], prev = pts[i - 1];
    const li = document.createElement("li");
    li.textContent = q.col.id === "flash" ? `${fmt(q.v)} mL, pH ${phText(q.ph)}: pink flash, faded` : lineFor(q, prev).replace(/\.$/, "");
    if (prev.ph < 8.2 && q.ph >= 8.2) { li.className = "key"; li.textContent += " - first pink that stays (end point)"; }
    items.push(li);
  }
  if (!items.length) { const li = document.createElement("li"); li.textContent = "No base added yet."; items.push(li); }
  items.slice(-40).reverse().forEach((li) => log.appendChild(li));
  if (pts.length > 1) { log.setAttribute("reversed", ""); log.start = pts.length - 1; } else log.removeAttribute("reversed");

  renderCurve(pts);
  $("#lab-help").hidden = false;
}

function renderCurve(pts) {
  // draw in real pixels so the axis text keeps its readable size on phones and at large text sizes
  const svg = $("#chart"), px = Math.round(svg.getBoundingClientRect().width) || 640;
  const fs = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  const W = Math.max(280, Math.min(900, px)), H = Math.round(Math.max(W < 480 ? 260 : 220, Math.min(360, W * 0.5)) + fs), L = Math.round(fs * 2.6), R = 16, T = 16, B = Math.round(fs * 2.8);
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  const vmax = Math.max(10, Math.ceil((pts[pts.length - 1].v + 2) / 5) * 5);
  const x = (v) => L + (v / vmax) * (W - L - R), y = (ph) => T + (1 - ph / 14) * (H - T - B);
  let s = `<rect class="band" x="${L}" y="${y(10)}" width="${W - L - R}" height="${y(8.2) - y(10)}"/>`;
  for (let ph = 0; ph <= 14; ph += (H - T - B) / fs < 14 ? 7 : 2) s += `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(ph)}" y2="${y(ph)}"/><text x="${L - 10}" y="${y(ph) + 4}" text-anchor="end">${ph}</text>`;
  const step = (W - L - R) / fs < 22 ? 10 : vmax <= 20 ? 2 : 5;
  for (let v = 0; v <= vmax; v += step) s += `<text x="${x(v)}" y="${H - B + fs * 1.2}" text-anchor="middle">${v}</text>`;
  s += `<line class="axis" x1="${L}" x2="${L}" y1="${T}" y2="${H - B}"/><line class="axis" x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}"/>`;
  s += `<text x="${(L + W - R) / 2}" y="${H - 6}" text-anchor="middle">Base added (mL)</text><text x="${fs * 0.9}" y="${(T + H - B) / 2}" text-anchor="middle" transform="rotate(-90 ${fs * 0.9} ${(T + H - B) / 2})">pH</text>`;
  s += `<text x="${W - R - 4}" y="${y(10) - 4}" text-anchor="end">pink range</text>`;
  if (pts.length > 1) s += `<polyline class="line" points="${pts.map((p) => `${x(p.v).toFixed(1)},${y(p.ph).toFixed(1)}`).join(" ")}"/>`;
  pts.forEach((p) => { s += `<circle class="pt${p.ph >= 8.2 ? " pinkpt" : ""}" cx="${x(p.v).toFixed(1)}" cy="${y(p.ph).toFixed(1)}" r="${pts.length > 60 ? 2.5 : 4}"/>`; });
  const ex = $("#explore"), i = Math.min(+ex.value, pts.length - 1);
  if (pts.length > 1) s += `<line class="cursor" x1="${x(pts[i].v)}" x2="${x(pts[i].v)}" y1="${T}" y2="${H - B}"/>`;
  svg.innerHTML = s;

  // text summary = the alt text of the chart
  const sum = $("#curve-summary");
  if (pts.length < 2) sum.textContent = "No readings yet. Add some base first.";
  else {
    const j = biggestJump(pts), first = pts[0], last = pts[pts.length - 1], pink = firstPinkVolume(pts);
    let t = `${pts.length} readings from 0 to ${fmt(last.v)} mL. pH went from ${phText(first.ph)} to ${phText(last.ph)}.`;
    if (j && j.d >= 1) t += ` The biggest jump was ${fmt(j.d, 1)} pH units, between ${fmt(j.from.v)} and ${fmt(j.to.v)} mL.`;
    t += pink === null ? " The flask has not turned pink yet." : ` The flask first stayed pink at ${fmt(pink)} mL.`;
    sum.textContent = t;
  }
  // table
  const tb = $("#table tbody"); tb.textContent = "";
  pts.forEach((p, k) => {
    const tr = document.createElement("tr");
    [k + 1, fmt(p.v), phText(p.ph), p.col.short].forEach((c) => { const td = document.createElement("td"); td.textContent = c; tr.appendChild(td); });
    tb.appendChild(tr);
  });
  // explorer slider
  ex.max = String(pts.length - 1); ex.disabled = pts.length < 2;
  if (+ex.value > pts.length - 1) ex.value = String(pts.length - 1);
  setExplore(false);
}

function setExplore(sound) {
  const pts = S.points.length ? S.points : [reading(0)];
  const ex = $("#explore"), i = Math.min(+ex.value, pts.length - 1), p = pts[i];
  const txt = `Reading ${i + 1} of ${pts.length}: ${fmt(p.v)} mL, pH ${phText(p.ph)}, ${p.col.short}`;
  ex.setAttribute("aria-valuetext", txt);
  $("#explore-out").textContent = txt;
  if (sound) tone(p.ph, 0, 0.12, 0.14);
}

function playCurve() {
  const pts = S.points;
  if (pts.length < 2) { announce("No readings to play yet."); return; }
  if (!opts.tone) { announce("Tones are turned off in Sound and display."); return; }
  const dur = Math.min(4, Math.max(1.5, pts.length * 0.08)), gap = dur / pts.length;
  announce(`Playing ${pts.length} readings in ${fmt(dur, 1)} seconds, low pitch is acid, high pitch is base.`);
  pts.forEach((p, k) => tone(p.ph, 0.6 + k * gap, Math.max(0.06, gap * 0.9), 0.13));
}

function gotoJump() {
  const pts = S.points; const j = biggestJump(pts || []);
  if (!j || pts.length < 2) { announce("No readings yet."); return; }
  const ex = $("#explore"); ex.value = String(pts.indexOf(j.to)); renderCurve(pts); ex.focus();
  announce(`Biggest jump: from pH ${phText(j.from.ph)} at ${fmt(j.from.v)} mL to pH ${phText(j.to.ph)} at ${fmt(j.to.v)} mL.`);
}

// ---------- calculation coach ----------
function setFb(id, cls, msg) { const f = $("#f-" + id); f.className = "fb " + cls; f.textContent = msg; }
function check(id) {
  const raw = $("#a-" + id).value, n = parseNumber(raw);
  S.answers[id] = raw; S.ok = S.ok || {}; S.tries = S.tries || {}; save();
  if (n === null) { setFb(id, "no", raw.trim() ? "That does not look like a number. Use a point for decimals, for example 0.0025 or 2.5e-3." : "Type a number first."); return; }
  const pts = S.points, pink = firstPinkVolume(pts);
  if (id === "end") {
    if (pink === null) { setFb(id, "no", "Your flask has not stayed pink yet. Keep adding base in step 2."); return; }
    const i = pts.findIndex((r) => r.ph >= 8.2), before = pts[i - 1];
    if (Math.abs(n - pink) < 0.005) {
      S.ok.end = true; S.endOk = pink; S.tries.end = 0;
      const step = pink - before.v;
      setFb(id, "ok", step > 0.051
        ? `Correct, ${fmt(pink)} mL. Your last addition was ${fmt(step)} mL, so the true end point is somewhere between ${fmt(before.v)} and ${fmt(pink)} mL. Single drops near the end give a sharper answer.`
        : `Correct, ${fmt(pink)} mL. You reached it with a single drop, so your end point is within one drop (0.05 mL).`);
    } else {
      S.ok.end = false; const t = (S.tries.end = (S.tries.end || 0) + 1);
      setFb(id, "no", t === 1
        ? "Not quite. Look for the first reading where the pink colour stays after swirling, not a pink flash that fades. Use What happened, the table or the slider."
        : t === 2
          ? `Not quite. Hint: it is the reading just after ${fmt(before.v)} mL. In What happened it is marked "first pink that stays".`
          : `Last hint: it is either ${fmt(before.v)} mL or ${fmt(pink)} mL. At which of the two did the pink colour stay after swirling?`);
    }
    save(); return;
  }
  if (!S.ok.end || S.endOk == null) { setFb(id, "no", "Get step 1 right first: every later step uses your end-point volume."); return; }
  const endUsed = S.endOk, mol = BASE_M * endUsed / 1000;
  if (id === "mol") {
    if (close(n, mol, 0.003)) { S.ok.mol = true; setFb(id, "ok", `Correct: 0.100 mol/L x ${fmt(endUsed / 1000, 5)} L = ${mol.toExponential(3)} mol.`); }
    else if (close(n, mol, 0.02)) setFb(id, "no", "Very close: check your rounding. Keep at least 3 significant figures, for example 3.13e-3.");
    else if (close(n, BASE_M * endUsed, 0.01)) setFb(id, "no", "Close: you used millilitres. Divide the volume by 1000 to get litres first.");
    else setFb(id, "no", `Not quite. Multiply 0.100 mol/L by your end-point volume in litres (${fmt(endUsed)} mL / 1000).`);
    save(); return;
  }
  if (id === "conc") {
    const c = mol / (ACID_ML / 1000), truth = acidM();
    if (close(n, c, 0.003)) {
      S.ok.conc = true;
      const err = (c - truth) / truth * 100;
      const ip = pts.findIndex((r) => r.ph >= 8.2), last = ip > 0 ? pts[ip].v - pts[ip - 1].v : 0.05;
      const why = err > 0.05 && last > 0.051 ? ` Most of that error is the size of your last addition (${fmt(last)} mL): you could have passed the end point by up to that much. Use single drops near the end.`
        : err > 1 ? " Most of that error is the size of your last addition: you passed the end point by up to that much. Go slower near the end."
        : err < -1 ? " An answer that is too low means the end point you used came before the real one."
        : err > 0.05 ? " That small error comes from drop size: the pink can only appear on the first drop past the equivalence point, so you can overshoot by up to one drop (0.05 mL). Phenolphthalein's own colour-change error is much smaller than one drop here." : "";
      setFb(id, "ok", `Correct for your end point: ${fmt(c, 4)} mol/L. The made-up true value for sample ${S.code} was ${fmt(truth, 4)} mol/L, so your lab result is ${Math.abs(err) < 0.05 ? "spot on" : `${fmt(Math.abs(err), 1)}% ${err > 0 ? "too high" : "too low"}`}.${why}`);
      chime();
    } else if (close(n, c, 0.02)) setFb(id, "no", "Very close: check your rounding. Keep at least 3 significant figures.");
    else if (close(n, mol, 0.01)) setFb(id, "no", "That is the number of moles. Now divide by the acid volume in litres, 0.02500 L.");
    else if (close(n, mol / ACID_ML, 0.01)) setFb(id, "no", "Close: divide by 0.02500 L, not 25.00 mL.");
    else setFb(id, "no", `Not quite. Divide your moles of sodium hydroxide by 0.02500 L.`);
    save(); return;
  }
  if (id === "pka") {
    const half = endUsed / 2;
    const near = pts.reduce((b, q) => (Math.abs(q.v - half) < Math.abs(b.v - half) ? q : b), pts[0]);
    if (Math.abs(near.v - half) > 1.0) { setFb(id, "no", `You have no reading near ${fmt(half)} mL (half of ${fmt(endUsed)} mL). Choose "Start again with the same code" below, add base to about ${fmt(half)} mL, then check again. Your end point is kept.`); return; }
    if (Math.abs(n - near.ph) > 0.05 && Math.abs(n - 4.76) < 0.006) { setFb(id, "no", `4.76 is the textbook value. What does your own reading at ${fmt(near.v)} mL show? Use the slider or the table.`); save(); return; }
    const loose = Math.abs(n - near.ph) > 0.015 ? ` (To two decimal places your reading is ${phText(near.ph)}.)` : "";
    if (Math.abs(n - near.ph) <= 0.05) {
      S.ok.pka = true;
      const lastStep = (() => { const i = pts.findIndex((r) => r.ph >= 8.2); return i > 0 ? pts[i].v - pts[i - 1].v : 0; })();
      setFb(id, "ok", `Yes: your reading at ${fmt(near.v)} mL was pH ${phText(near.ph)}, so your pKa is about ${fmt(near.ph, 1)}.${loose} The textbook value is 4.76${Math.abs(near.v - half) > 0.05 ? `; your reading is ${fmt(Math.abs(near.v - half))} mL from exactly halfway, which explains a small difference` : ""}. Near halfway the curve is flat: adding base barely changes the pH. That is a buffer.${lastStep > 0.051 ? ` Your end point came from a ${fmt(lastStep)} mL addition, so halfway could be off by up to ${fmt(lastStep / 2)} mL; a run with single drops near the end gives a better pKa.` : ""}`);
    } else setFb(id, "no", `Not quite. Your reading closest to ${fmt(half)} mL is at ${fmt(near.v)} mL. What pH does it show? Use the slider or the table.`);
    save();
  }
}

// ---------- repeat runs: real labs repeat until two end points agree within 0.10 mL ----------
function runsFor() { return ((S.runs || {})[S.lab + ":" + S.code] || []); }
function concordant(runs) {
  for (let i = 0; i < runs.length; i++) for (let j = i + 1; j < runs.length; j++)
    if (Math.abs(runs[i].end - runs[j].end) <= 0.10 + 1e-9) return [runs[i], runs[j]];
  return null;
}
function renderRuns() {
  const runs = runsFor(), el = $("#runs");
  if (!runs.length) { el.textContent = "No finished runs yet for this sample. A run is finished when the pink colour stays."; return; }
  const c = concordant(runs);
  el.textContent = `Your runs for sample ${S.code}: ` + runs.map((r, i) => `run ${i + 1}, ${fmt(r.end)} mL (last addition ${fmt(r.step)} mL)`).join("; ") + ". " +
    (c ? `Runs at ${fmt(c[0].end)} and ${fmt(c[1].end)} mL agree within 0.10 mL: these are concordant, as a real lab asks. Their average is ${fmt((c[0].end + c[1].end) / 2)} mL.`
       : runs.length === 1 ? "Real labs repeat the titration until two end points agree within 0.10 mL. Try a second run: go fast to about 1 mL before this end point, then single drops. (In this simulator the same additions always give the same end point; in a real lab drop size and reading vary, which is why repeats matter.)"
       : "No two runs agree within 0.10 mL yet. Try another run with single drops near the end.");
}

// ---------- record ----------
function download() {
  const pts = S.points; const L = LABS[S.lab];
  const lines = [`Drop by Drop lab record`, `${L.name}. Sample ${S.code}.`, `Flask: 25.00 mL of ${L.acid} with phenolphthalein. Burette: sodium hydroxide 0.100 mol/L.`, ``,
    `Readings (base added in mL, pH, flask):`];
  pts.forEach((p, k) => lines.push(`${k}. ${fmt(p.v)} mL, pH ${phText(p.ph)}, ${p.col.short}`));
  const pink = firstPinkVolume(pts);
  lines.push(``, `First pink that stays: ${pink === null ? "not reached" : fmt(pink) + " mL"}`, $("#runs").textContent, ``, `My answers:`);
  [["end", "End point (mL)"], ["mol", "Moles of NaOH (mol)"], ["conc", "Acid concentration (mol/L)"], ["pka", "pKa"]].forEach(([k, t]) => {
    if (k === "pka" && S.lab !== "vinegar") return;
    lines.push(`${t}: ${S.answers[k] || "-"}${$("#f-" + k).textContent ? "  (" + $("#f-" + k).textContent + ")" : ""}`);
  });
  lines.push(``, `Made-up unknowns, calculated pH (charge balance at 25 C). https://drop-by-drop-lab.pages.dev`);
  const blob = new Blob([lines.join("\r\n")], { type: "text/plain;charset=utf-8" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `titration-${S.lab}-${S.code}.txt`;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  announce("Lab record downloaded.");
}

// ---------- options ----------
function applyOpts() {
  document.documentElement.dataset.contrast = opts.contrast ? "high" : "";
  document.documentElement.style.fontSize = opts.size + "%";
  $("#opt-tone").checked = opts.tone; $("#opt-speak").checked = opts.speak; $("#opt-contrast").checked = opts.contrast; $("#opt-size").value = opts.size;
  document.querySelector('meta[name="theme-color"]').content = opts.contrast ? "#000000" : "#ffffff";
}

// ---------- wiring ----------
load(); applyOpts();
document.querySelector(`input[name="lab"][value="${S.lab}"]`).checked = true;
$("#code").value = S.code;
if (!S.points.length) S.points = [reading(0)]; else S.points = S.points.map((p) => reading(p.v, !!p.flash));
for (const [k, v] of Object.entries(S.answers || {})) { const el = $("#a-" + k); if (el) el.value = v; }
render(false);

$("#start").addEventListener("click", () => start(true));
$("#again").addEventListener("click", () => { document.querySelector(`input[name="lab"][value="${S.lab}"]`).checked = true; $("#code").value = S.code; start(true, true); });
$("#new-code").addEventListener("click", () => {
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ"; const c = abc[Math.floor(Math.random() * abc.length)] + (1 + Math.floor(Math.random() * 99));
  $("#code").value = c; announce(`New sample code ${c.split("").join(" ")}. Choose Start the lab.`);
});
$("#code").addEventListener("input", showPending);
document.querySelectorAll('input[name="lab"]').forEach((r) => r.addEventListener("change", () => {
  showPending();
  $("#setup-text").querySelector("p").innerHTML = `<b>In the flask:</b> 25.00 mL of ${r.value === "vinegar" ? "diluted vinegar (acetic acid)" : "hydrochloric acid"} of unknown concentration, with 2 drops of phenolphthalein indicator. Phenolphthalein is colourless in acid and turns pink once all the acid has been used up.`;
}));
$("#add-drop").addEventListener("click", () => add(DROP_ML));
$("#add-half").addEventListener("click", () => add(0.5));
$("#add-one").addEventListener("click", () => add(1.0));
$("#undo").addEventListener("click", undo);
$("#repeat").addEventListener("click", repeat);
$("#lab").addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.target.matches("input, select, textarea")) return;
  const k = e.key.toLowerCase(), f = { d: () => add(DROP_ML), h: () => add(0.5), m: () => add(1.0), u: undo, r: repeat }[k];
  if (f) { e.preventDefault(); f(); }
});
$("#explore").addEventListener("input", () => { renderCurve(S.points); setExplore(true); });
$("#play").addEventListener("click", playCurve);
$("#jump-btn").addEventListener("click", gotoJump);
document.querySelectorAll("[data-check]").forEach((b) => b.addEventListener("click", () => check(b.dataset.check)));
["end", "mol", "conc", "pka"].forEach((id) => $("#a-" + id).addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); check(id); } }));
$("#coach").addEventListener("submit", (e) => e.preventDefault());
$("#download").addEventListener("click", download);
$("#opt-tone").addEventListener("change", (e) => { opts.tone = e.target.checked; save(); if (opts.tone) tone(7); });
$("#opt-speak").addEventListener("change", (e) => { opts.speak = e.target.checked; save(); if (!opts.speak && "speechSynthesis" in window) speechSynthesis.cancel(); });
$("#opt-contrast").addEventListener("change", (e) => { opts.contrast = e.target.checked; applyOpts(); save(); });
$("#opt-size").addEventListener("change", (e) => { opts.size = e.target.value; applyOpts(); save(); renderCurve(S.points.length ? S.points : [reading(0)]); });
$("#clear-data").addEventListener("click", () => {
  try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
  opts = { tone: true, speak: false, contrast: false, size: "100" }; S = { lab: "hcl", code: "A1", points: [], answers: {}, ok: {}, tries: {}, runs: {} }; S.points = [reading(0)];
  applyOpts(); $("#code").value = "A1"; document.querySelector('input[name="lab"][value="hcl"]').checked = true;
  for (const id of ["end", "mol", "conc", "pka"]) { $("#a-" + id).value = ""; setFb(id, "", ""); }
  render(false); announce("Your lab and settings were removed from this device.");
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && $("#settings").open) { $("#settings").open = false; $("#settings summary").focus(); } });
if ("serviceWorker" in navigator && location.protocol !== "file:") navigator.serviceWorker.register("sw.js").catch(() => {});
let rz = 0; window.addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(() => renderCurve(S.points.length ? S.points : [reading(0)]), 150); });
