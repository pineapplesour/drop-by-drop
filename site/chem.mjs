// Titration chemistry for Drop by Drop. Pure functions, no DOM, so they can be unit-tested.
// pH comes from the full charge balance (not a lookup table):
//   [H+] + [Na+] = [OH-] + [A-],  [OH-] = Kw/[H+],  [A-] = C_HA * Ka / (Ka + [H+])
// solved by bisection on log10[H+]. A strong acid is the limit Ka -> infinity ([A-] = C_HA).

export const KW = 1.0e-14;            // water at 25 degrees C
export const DROP_ML = 0.05;          // one burette drop, the usual textbook value (about 20 drops per mL)
export const BASE_M = 0.100;          // sodium hydroxide in the burette, mol/L
export const ACID_ML = 25.0;          // acid sample pipetted into the flask, mL

export const LABS = {
  hcl: {
    id: "hcl", name: "Lab 1: Unknown hydrochloric acid", short: "hydrochloric acid",
    acid: "hydrochloric acid (HCl)", strong: true, ka: Infinity,
    goal: "Find the concentration of the hydrochloric acid in the flask.",
  },
  vinegar: {
    id: "vinegar", name: "Lab 2: Diluted vinegar (acetic acid)", short: "acetic acid",
    acid: "acetic acid (CH3COOH)", strong: false, ka: 1.75e-5,   // pKa 4.76 at 25 C
    goal: "Find the concentration of the acetic acid, then read its pKa from your curve.",
  },
};

// Sample codes give each learner a different (made-up) unknown. Same code -> same answer, so a teacher can check.
// Concentrations are 0.0700 to 0.1300 mol/L in 0.0001 steps: end points land between 17.50 and 32.50 mL.
export function sampleConcentration(code) {
  const s = String(code || "").trim().toUpperCase();
  let h = 2166136261;
  for (const ch of s) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619) >>> 0; }
  return Math.round((0.07 + (h % 601) * 0.0001) * 10000) / 10000;
}

export function normaliseCode(code) {
  return String(code || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
}

// pH of the flask after vb mL of base has been added.
export function pH(lab, acidM, vb) {
  const va = ACID_ML, vt = (va + vb) / 1000;
  const ca = (acidM * va / 1000) / vt;           // total acid (HA + A-), mol/L
  const na = (BASE_M * vb / 1000) / vt;          // sodium, mol/L
  const ka = LABS[lab].ka;
  const f = (h) => h + na - KW / h - (isFinite(ka) ? ca * ka / (ka + h) : ca);
  let lo = -15, hi = 1;                          // f increases with h
  for (let i = 0; i < 100; i++) {
    const mid = (lo + hi) / 2;
    if (f(10 ** mid) > 0) hi = mid; else lo = mid;
  }
  return -(lo + hi) / 2;
}

export function equivalenceVolume(acidM) { return acidM * ACID_ML / BASE_M; }

// Phenolphthalein: colourless below about pH 8.2, faint pink to pH 9, pink, then deep pink-purple in strong base.
// `flash`: the addition briefly turned the liquid pink where it landed, but swirling mixed it away (bulk still acidic).
export function flaskColour(ph, flash) {
  if (ph < 8.2) return flash
    ? { id: "flash", text: "Colourless. A pink flash appeared where the base landed, then faded when you swirled. The end point is near.", short: "colourless, pink flash faded" }
    : { id: "clear", text: "Colourless.", short: "colourless" };
  if (ph < 9.0) return { id: "faint", text: "Faint pink that stays after swirling.", short: "faint pink, stays" };
  if (ph < 10.5) return { id: "pink", text: "Pink that stays after swirling.", short: "pink, stays" };
  return { id: "deep", text: "Deep pink-purple.", short: "deep pink-purple" };
}

// Local-mixing model of the pink flash. Before you swirl, the added base mixes with only part of the liquid
// (LOCAL_ML = 25 mL, about half the liquid; a modelling choice, not a measured value). If the added
// hydroxide is more than the acid left in that part, that part turns basic and pink for a moment.
// So a big addition flashes early (1 mL: about 2 mL before the end point) and a single drop flashes only in the
// last ~0.1 mL, as in a real flask. Volumes in mL, amounts in mmol.
export const LOCAL_ML = 25;
export function pinkFlash(acidM, vBefore, addMl) {
  const acidLeft = acidM * ACID_ML - BASE_M * vBefore;
  if (acidLeft <= 0) return false;
  return BASE_M * addMl > acidLeft * LOCAL_ML / (ACID_ML + vBefore);
}

// The first reading where the indicator stays pink is the student's end point.
export function firstPinkVolume(points) {
  const p = points.find((q) => q.ph >= 8.2);
  return p ? p.v : null;
}

// Largest pH jump between neighbouring readings: what a sighted student sees as the steep part of the curve.
export function biggestJump(points) {
  let best = null;
  for (let i = 1; i < points.length; i++) {
    const d = points[i].ph - points[i - 1].ph;
    if (!best || d > best.d) best = { d, from: points[i - 1], to: points[i] };
  }
  return best;
}

// Number parsing that accepts what learners type: "0.0025", "2.5e-3", "2.5 x 10^-3", "2,5" (decimal comma).
export function parseNumber(text) {
  let s = String(text ?? "").trim().toLowerCase().replace(/\s+/g, "")
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺]/g, (ch) => "0123456789-+"["⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺".indexOf(ch)]).replace(/−/g, "-");
  if (!s) return null;
  let scale = 1;
  const mm = s.match(/mmol(\/l|\/dm3)?$/);
  if (mm) { scale = 1e-3; s = s.slice(0, -mm[0].length); }
  s = s.replace(/(mol\/l|mol\/dm3|mol|ml|l|m)$/, "");
  s = s.replace(/[×x*]10\^?\(?([+\-−]?\d+)\)?$/, (m, e) => "e" + e.replace("−", "-"));
  if (/^[+-]?0,\d+$/.test(s)) s = s.replace(",", ".");   // "0,125": a leading zero means a decimal comma
  if (/^\d{1,3},\d{3}$/.test(s)) return null;   // "1,000": thousands or decimal? Ask again rather than guess.
  if (/^\d+,\d+(e[+-]?\d+)?$/.test(s)) s = s.replace(",", ".");
  if (!/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n * scale : null;
}

// Relative closeness check used by the calculation coach.
export function close(a, b, rel = 0.02) { return a !== null && Math.abs(a - b) <= Math.abs(b) * rel; }

export function fmt(n, d = 2) { return Number(n).toFixed(d); }
