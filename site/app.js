import { LABS, DROP_ML, BASE_M, ACID_ML, pH, sampleConcentration, normaliseCode, equivalenceVolume, flaskColour,
  firstPinkVolume, biggestJump, parseNumber, close, fmt } from "./chem.mjs";

const $ = (s) => document.querySelector(s);
const MAX_ML = 50;
const KEY = "dropbydrop-v1";

// ---------- state ----------
let S = { lab: "hcl", code: "A1", points: [], answers: {} };
let opts = { tone: true, speak: false, contrast: false, size: "100" };

function acidM() { return sampleConcentration(S.code); }
function vNow() { return S.points.length ? S.points[S.points.length - 1].v : 0; }
function reading(v) {
  const ph = pH(S.lab, acidM(), v);
  const nearEnd = v + 0.5 >= equivalenceVolume(acidM()) - 1e-9;   // the next half mL would reach the end point
  return { v: Math.round(v * 100) / 100, ph, col: flaskColour(ph, nearEnd) };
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
  if (!S.points.length) S.points.push(reading(0));
  const v0 = vNow();
  if (v0 >= MAX_ML - 1e-9) { announce("The burette is empty at 50 mL. Choose Start again."); return; }
  const prev = S.points[S.points.length - 1];
  const p = reading(Math.min(MAX_ML, v0 + ml));
  const wasPink = prev.ph >= 8.2;
  S.points.push(p);
  let msg = lineFor(p, prev);
  if (p.col.id === "flash") msg = `${fmt(p.v)} mL. pH ${phText(p.ph)}. A pink flash faded when you swirled: you are close, add single drops.`;
  if (!wasPink && p.ph >= 8.2) msg += " The pink colour stays. This is your end point. Note this volume.";
  else if (wasPink) msg += " Past the end point.";
  announce(msg);
  tone(p.ph);
  if (!wasPink && p.ph >= 8.2) chime();
  const d = $("#drop"); d.classList.remove("fall"); void d.getBBox?.(); d.classList.add("fall");
  save(); render(true);
}

function undo() {
  if (S.points.length <= 1) { announce("Nothing to undo."); return; }
  const gone = S.points.pop();
  const now = S.points[S.points.length - 1];
  announce(`Removed the reading at ${fmt(gone.v)} mL. Now ${lineFor(now)}`);
  tone(now.ph); save(); render(true);
}

function repeat() {
  const p = S.points.length ? S.points[S.points.length - 1] : reading(0);
  announce(`${S.points.length > 1 ? "" : "No base added yet. "}${p.col.id === "flash" ? `${fmt(p.v)} mL. pH ${phText(p.ph)}. ${p.col.text}` : lineFor(p)}`);
  tone(p.ph);
}

function start(focusLab) {
  S.lab = document.querySelector('input[name="lab"]:checked').value;
  const c = normaliseCode($("#code").value) || "A1";
  $("#code").value = c; S.code = c; S.points = [reading(0)]; S.answers = {};
  for (const id of ["end", "mol", "conc", "pka"]) { $("#a-" + id).value = ""; setFb(id, "", ""); }
  const p = S.points[0];
  save(); render(false);
  if (focusLab) $("#lab").focus();
  announce(`${LABS[S.lab].name}, sample ${S.code}. ${LABS[S.lab].goal} Starting pH ${phText(p.ph)}. Colourless. The Add 1 drop button is next.`);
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
  $("#add-drop").disabled = $("#add-half").disabled = $("#add-one").disabled = p.v >= MAX_ML - 1e-9;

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
  const svg = $("#chart"); const W = 640, H = 320, L = 52, R = 16, T = 16, B = 44;
  const vmax = Math.max(10, Math.ceil((pts[pts.length - 1].v + 2) / 5) * 5);
  const x = (v) => L + (v / vmax) * (W - L - R), y = (ph) => T + (1 - ph / 14) * (H - T - B);
  let s = `<rect class="band" x="${L}" y="${y(10)}" width="${W - L - R}" height="${y(8.2) - y(10)}"/>`;
  for (let ph = 0; ph <= 14; ph += 2) s += `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(ph)}" y2="${y(ph)}"/><text x="${L - 10}" y="${y(ph) + 4}" text-anchor="end">${ph}</text>`;
  const step = vmax <= 20 ? 2 : 5;
  for (let v = 0; v <= vmax; v += step) s += `<text x="${x(v)}" y="${H - B + 20}" text-anchor="middle">${v}</text>`;
  s += `<line class="axis" x1="${L}" x2="${L}" y1="${T}" y2="${H - B}"/><line class="axis" x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}"/>`;
  s += `<text x="${(L + W - R) / 2}" y="${H - 6}" text-anchor="middle">Base added (mL)</text><text x="14" y="${(T + H - B) / 2}" text-anchor="middle" transform="rotate(-90 14 ${(T + H - B) / 2})">pH</text>`;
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
    [k, fmt(p.v), phText(p.ph), p.col.short].forEach((c) => { const td = document.createElement("td"); td.textContent = c; tr.appendChild(td); });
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
  const txt = `Reading ${i} of ${pts.length - 1}: ${fmt(p.v)} mL, pH ${phText(p.ph)}, ${p.col.short}`;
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
  S.answers[id] = raw; save();
  if (n === null) { setFb(id, "no", raw.trim() ? "That does not look like a number. Try for example 0.0025 or 2.5e-3." : "Type a number first."); return; }
  const pts = S.points, pink = firstPinkVolume(pts), veq = equivalenceVolume(acidM());
  const endUsed = parseNumber(S.answers.end) ?? pink;
  if (id === "end") {
    if (pink === null) { setFb(id, "no", "Your flask has not stayed pink yet. Keep adding base in step 2."); return; }
    if (Math.abs(n - pink) < 0.005) {
      const before = pts[pts.findIndex((r) => r.ph >= 8.2) - 1];
      const step = pink - before.v;
      setFb(id, "ok", step > 0.051
        ? `Correct, ${fmt(pink)} mL. Your last addition was ${fmt(step)} mL, so the true end point is somewhere in that gap. Single drops near the end give a sharper answer.`
        : `Correct, ${fmt(pink)} mL. You reached it with a single drop, so your end point is within one drop (0.05 mL).`);
    } else setFb(id, "no", `Not quite. Find the first reading where the pink colour stays (not the pink flash that fades). Your readings say ${fmt(pink)} mL.`);
    return;
  }
  if (endUsed === null) { setFb(id, "no", "Do step 1 first."); return; }
  const mol = BASE_M * endUsed / 1000;
  if (id === "mol") {
    if (close(n, mol, 0.01)) setFb(id, "ok", `Correct: 0.100 mol/L x ${fmt(endUsed / 1000, 5)} L = ${mol.toExponential(3)} mol.`);
    else if (close(n, BASE_M * endUsed, 0.01)) setFb(id, "no", "Close: you used millilitres. Divide the volume by 1000 to get litres first.");
    else setFb(id, "no", `Not quite. Multiply 0.100 mol/L by your end-point volume in litres (${fmt(endUsed)} mL / 1000).`);
    return;
  }
  if (id === "conc") {
    const c = mol / (ACID_ML / 1000), truth = acidM();
    if (close(n, c, 0.01)) {
      const err = (c - truth) / truth * 100;
      setFb(id, "ok", `Correct for your end point: ${fmt(c, 4)} mol/L. The made-up true value for sample ${S.code} was ${fmt(truth, 4)} mol/L, so your lab result is ${Math.abs(err) < 0.05 ? "spot on" : `${fmt(Math.abs(err), 1)}% ${err > 0 ? "too high" : "too low"}`}.${Math.abs(err) > 1 ? " Overshooting the end point makes the answer too high: go slower near the end." : ""}`);
      announce("Step 3 correct."); chime();
    } else if (close(n, mol, 0.01)) setFb(id, "no", "That is the number of moles. Now divide by the acid volume in litres, 0.02500 L.");
    else if (close(n, mol / ACID_ML, 0.01)) setFb(id, "no", "Close: divide by 0.02500 L, not 25.00 mL.");
    else setFb(id, "no", `Not quite. Divide your moles by 0.02500 L.`);
    return;
  }
  if (id === "pka") {
    const half = endUsed / 2;
    const near = pts.reduce((b, q) => (Math.abs(q.v - half) < Math.abs(b.v - half) ? q : b), pts[0]);
    const phHalf = pH(S.lab, acidM(), half);
    if (Math.abs(near.v - half) > 1.0) { setFb(id, "no", `You have no reading near ${fmt(half)} mL (half of ${fmt(endUsed)} mL). Start again with the same code and stop at about ${fmt(half)} mL.`); return; }
    if (Math.abs(n - near.ph) <= 0.1 || Math.abs(n - phHalf) <= 0.1) setFb(id, "ok", `Yes. Your reading at ${fmt(near.v)} mL was pH ${phText(near.ph)}. The textbook pKa of acetic acid is 4.76. Close to halfway the curve is flat: adding base barely changes the pH. That is a buffer.`);
    else setFb(id, "no", `Not quite. Your reading closest to ${fmt(half)} mL is at ${fmt(near.v)} mL. What pH does it show?`);
  }
}

// ---------- record ----------
function download() {
  const pts = S.points; const L = LABS[S.lab];
  const lines = [`Drop by Drop lab record`, `${L.name}. Sample ${S.code}.`, `Flask: 25.00 mL of ${L.acid} with phenolphthalein. Burette: sodium hydroxide 0.100 mol/L.`, ``,
    `Readings (base added in mL, pH, flask):`];
  pts.forEach((p, k) => lines.push(`${k}. ${fmt(p.v)} mL, pH ${phText(p.ph)}, ${p.col.short}`));
  const pink = firstPinkVolume(pts);
  lines.push(``, `First pink that stays: ${pink === null ? "not reached" : fmt(pink) + " mL"}`, ``, `My answers:`);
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
if (!S.points.length) S.points = [reading(0)]; else S.points = S.points.map((p) => reading(p.v));
for (const [k, v] of Object.entries(S.answers || {})) { const el = $("#a-" + k); if (el) el.value = v; }
render(false);

$("#start").addEventListener("click", () => start(true));
$("#again").addEventListener("click", () => { document.querySelector(`input[name="lab"][value="${S.lab}"]`).checked = true; $("#code").value = S.code; start(true); });
$("#new-code").addEventListener("click", () => {
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ"; const c = abc[Math.floor(Math.random() * abc.length)] + (1 + Math.floor(Math.random() * 99));
  $("#code").value = c; announce(`New sample code ${c.split("").join(" ")}. Choose Start the lab.`);
});
document.querySelectorAll('input[name="lab"]').forEach((r) => r.addEventListener("change", () => {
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
$("#opt-size").addEventListener("change", (e) => { opts.size = e.target.value; applyOpts(); save(); });
$("#clear-data").addEventListener("click", () => {
  try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
  opts = { tone: true, speak: false, contrast: false, size: "100" }; S = { lab: "hcl", code: "A1", points: [reading(0)], answers: {} };
  applyOpts(); $("#code").value = "A1"; document.querySelector('input[name="lab"][value="hcl"]').checked = true;
  for (const id of ["end", "mol", "conc", "pka"]) { $("#a-" + id).value = ""; setFb(id, "", ""); }
  render(false); announce("Your lab and settings were removed from this device.");
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && $("#settings").open) { $("#settings").open = false; $("#settings summary").focus(); } });
if ("serviceWorker" in navigator && location.protocol !== "file:") navigator.serviceWorker.register("sw.js").catch(() => {});
