import { test } from "node:test";
import assert from "node:assert/strict";
import { pH, equivalenceVolume, sampleConcentration, normaliseCode, flaskColour, firstPinkVolume, biggestJump, parseNumber, close } from "../site/chem.mjs";

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: got ${a}, expected ${b} +/- ${tol}`);

test("strong acid: textbook values for 25.00 mL of 0.100 M HCl with 0.100 M NaOH", () => {
  near(pH("hcl", 0.1, 0), 1.0, 0.001, "start");
  near(pH("hcl", 0.1, 12.5), -Math.log10(0.1 * 12.5 / 37.5), 0.001, "halfway");   // 1.48
  near(pH("hcl", 0.1, 25), 7.0, 0.001, "equivalence");
  near(pH("hcl", 0.1, 26), 14 + Math.log10(0.1 * 1 / 51), 0.001, "1 mL excess");  // 11.29
  near(pH("hcl", 0.1, 24.95), 4.0, 0.01, "one drop before");
  near(pH("hcl", 0.1, 25.05), 10.0, 0.01, "one drop after");
});

test("weak acid: acetic acid 0.100 M, Ka 1.75e-5", () => {
  const ka = 1.75e-5, c = 0.1;
  const h0 = (-ka + Math.sqrt(ka * ka + 4 * ka * c)) / 2;                 // exact quadratic, water ignored
  near(pH("vinegar", c, 0), -Math.log10(h0), 0.001, "start");            // 2.88
  near(pH("vinegar", c, 12.5), 4.757, 0.005, "half equivalence = pKa");
  const cb = 0.1 * 25 / 50, kb = 1e-14 / ka;                              // acetate at equivalence
  near(pH("vinegar", c, 25), 14 + Math.log10(Math.sqrt(kb * cb)), 0.005, "equivalence"); // 8.73
});

test("pH always rises as base is added, and stays in 0-14", () => {
  for (const lab of ["hcl", "vinegar"]) for (const c of [0.07, 0.1, 0.13]) {
    let last = -1;
    for (let v = 0; v <= 50; v += 0.05) { const p = pH(lab, c, v); assert.ok(p > last && p > 0 && p < 14, `${lab} ${c} ${v}`); last = p; }
  }
});

test("phenolphthalein first stays pink within one drop of equivalence", () => {
  for (const lab of ["hcl", "vinegar"]) for (const c of [0.0731, 0.1, 0.1288]) {
    const veq = equivalenceVolume(c); let v = 0; const pts = [];
    while (v < 50) { pts.push({ v, ph: pH(lab, c, v) }); v = Math.round((v + 0.05) * 100) / 100; }
    const pink = firstPinkVolume(pts);
    assert.ok(pink >= veq - 0.05 - 1e-9 && pink <= veq + 0.05 + 1e-9, `${lab} ${c}: ${pink} vs ${veq}`);
  }
});

test("sample codes are repeatable and in range", () => {
  assert.equal(sampleConcentration("a1"), sampleConcentration(" A1 "));
  const seen = new Set();
  for (let i = 0; i < 500; i++) {
    const c = sampleConcentration("S" + i); seen.add(c);
    assert.ok(c >= 0.07 && c <= 0.13, String(c));
    assert.ok(equivalenceVolume(c) >= 17.5 - 1e-9 && equivalenceVolume(c) <= 32.5 + 1e-9);
  }
  assert.ok(seen.size > 200, "codes give many different unknowns");
  assert.equal(normaliseCode(" b-12 x "), "B12X");
});

test("colour words", () => {
  assert.equal(flaskColour(5, false).id, "clear");
  assert.equal(flaskColour(5, true).id, "flash");
  assert.equal(flaskColour(8.5).id, "faint");
  assert.equal(flaskColour(10).id, "pink");
  assert.equal(flaskColour(11.3).id, "deep");
});

test("biggest jump finds the steep part", () => {
  const pts = [0, 10, 20, 24.9, 25.1, 30].map((v) => ({ v, ph: pH("hcl", 0.1, v) }));
  const j = biggestJump(pts);
  assert.equal(j.from.v, 24.9); assert.equal(j.to.v, 25.1);
});

test("number parsing accepts what learners type", () => {
  assert.equal(parseNumber("0.0025"), 0.0025);
  assert.equal(parseNumber("2.5e-3"), 0.0025);
  assert.equal(parseNumber("2.5 x 10^-3"), 0.0025);
  assert.equal(parseNumber("2.5×10-3"), 0.0025);
  assert.equal(parseNumber("2,5"), 2.5);
  assert.equal(parseNumber("25.00 mL"), 25);
  assert.equal(parseNumber("0.1 mol/L"), 0.1);
  assert.equal(parseNumber(".5"), 0.5);
  assert.equal(parseNumber(""), null);
  assert.equal(parseNumber("abc"), null);
  assert.equal(parseNumber("1,000"), 1.0);   // read as a decimal comma; the coach then says it is off
  assert.ok(close(0.1012, 0.1, 0.02)); assert.ok(!close(0.11, 0.1, 0.02)); assert.ok(!close(null, 0.1));
});
