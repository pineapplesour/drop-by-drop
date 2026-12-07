// Comparison mock: a keyboard-reachable Add button and on-page numbers, but no announcements, and the colour and curve only in the canvas.
import { pH, sampleConcentration } from "./chem.mjs";
const c = document.getElementById("c"), g = c.getContext("2d");
const acid = sampleConcentration("A1");
let v = 0, open = 0, drag = null; const pts = [[0, pH("hcl", acid, 0)]];
function colour(ph) { return ph < 8.2 ? "#eef3f8" : ph < 9 ? "#fbd3ea" : ph < 10 ? "#f47bbd" : "#b5179e"; }
function draw() {
  g.clearRect(0, 0, 720, 380); g.fillStyle = "#f2f4f6"; g.fillRect(0, 0, 720, 380);
  g.strokeStyle = "#6b7684"; g.lineWidth = 2; g.strokeRect(110, 20, 24, 200);
  g.fillStyle = "#cfe3ff"; g.fillRect(112, 22 + 196 * v / 50, 20, 196 * (1 - v / 50));
  g.fillStyle = "#6b7684"; g.fillRect(84 + open * 40, 222, 76, 10);       // tap handle: drag it right to open
  g.beginPath(); g.moveTo(102, 260); g.lineTo(60, 360); g.lineTo(184, 360); g.lineTo(142, 260); g.closePath();
  g.fillStyle = colour(pts[pts.length - 1][1]); g.fill(); g.stroke();
  g.strokeStyle = "#6b7684"; g.strokeRect(300, 30, 390, 300);
  g.strokeStyle = "#1b64da"; g.lineWidth = 3; g.beginPath();
  pts.forEach(([x, y], i) => { const px = 300 + x / 50 * 390, py = 330 - y / 14 * 300; i ? g.lineTo(px, py) : g.moveTo(px, py); }); g.stroke();
  document.getElementById("mock-v").textContent = v.toFixed(2); document.getElementById("mock-ph").textContent = pts[pts.length - 1][1].toFixed(2);
}
c.addEventListener("pointerdown", (e) => { const r = c.getBoundingClientRect(), x = (e.clientX - r.left) * 720 / r.width, y = (e.clientY - r.top) * 380 / r.height; if (y > 210 && y < 245 && x > 70 && x < 220) drag = x; });
window.addEventListener("pointermove", (e) => { if (drag === null) return; const r = c.getBoundingClientRect(); open = Math.max(0, Math.min(1, ((e.clientX - r.left) * 720 / r.width - drag) / 60)); });
window.addEventListener("pointerup", () => { drag = null; open = 0; });
function addMl(ml) { v = Math.min(50, v + ml); pts.push([v, pH("hcl", acid, v)]); draw(); }
document.getElementById("mock-add").addEventListener("click", () => addMl(0.05));
document.getElementById("mock-reset").addEventListener("click", () => { v = 0; pts.length = 1; draw(); });
// the pH is drawn as text inside the canvas only
setInterval(() => { if (open > 0 && v < 50) { v = Math.min(50, v + open * 0.12); pts.push([v, pH("hcl", acid, v)]); } draw(); }, 50);
draw();
