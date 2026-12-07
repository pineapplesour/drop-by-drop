import { sampleConcentration, normaliseCode, equivalenceVolume, pH } from "./chem.mjs";
const $ = (s) => document.querySelector(s);
function make() {
  const codes = [...new Set($("#codes").value.split(/[\s,;]+/).map(normaliseCode).filter(Boolean))].slice(0, 200);
  const tb = $("#key tbody"); tb.textContent = "";
  for (const c of codes) {
    const m = sampleConcentration(c), veq = equivalenceVolume(m);
    const tr = document.createElement("tr");
    [c, m.toFixed(4), veq.toFixed(2), pH("vinegar", m, veq / 2).toFixed(2)].forEach((t) => { const td = document.createElement("td"); td.textContent = t; tr.appendChild(td); });
    tb.appendChild(tr);
  }
}
$("#make").addEventListener("click", make);
$("#random").addEventListener("click", () => {
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ", out = new Set();
  while (out.size < 30) out.add(abc[Math.floor(Math.random() * abc.length)] + (1 + Math.floor(Math.random() * 99)));
  $("#codes").value = [...out].join(" "); make();
});
$("#print").addEventListener("click", () => window.print());
make();
