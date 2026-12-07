# Public online titration simulators: keyboard and screen-reader check (2026-12-07)

Found with a web search for "free online virtual titration lab simulation". Checked with headless Chromium (Playwright), scripts `e2e/real_sims.py` and `e2e/real_sims_probe.py`; raw output `real-sims.json`, `real-sims-probe.json`. Automated checks only: no screen reader was run, and pages may change.

| Simulator | Add control reachable by Tab? | Announced to a screen reader after 40 key presses of it | Flask / curve |
|---|---|---|---|
| scifunlab.com titration-lab | yes ("ADD DROP", tab stop 26) | nothing (live region stayed empty) | 2 canvases, no text alternative |
| toolwaves.com virtual-titration-simulator | yes ("Add 0.5 mL", tab stop 51) | nothing | 2 canvases with a fixed label only ("Titration curve") |
| mechsimulator.com titration | yes ("Drop", tab stop 30) | only "Acid-base titration kits" (unrelated) | 1 canvas with a fixed label |
| sreeharis.in titration | "Start Titration" (automatic dripping) | nothing (no live region) | 2 canvases, no text alternative |
| openlabs.org.in titration | the page links out to a separate lab app | not tested | - |

Reading: several simulators can be operated with a keyboard, but in none of the four that we could drive did a pH value or a colour change reach a screen reader. A blind learner can press "add" but has to leave the button and search the page after every drop, and the colour change and the curve exist only as pictures. This is the barrier Drop by Drop targets.
