# Public online titration simulators: keyboard and screen-reader check (2026-12-07)

Found with a web search for "free online virtual titration lab simulation". Checked with headless Chromium (Playwright), scripts `e2e/real_sims.py` and `e2e/real_sims_probe.py`; raw output `real-sims.json`, `real-sims-probe.json`.
**Automated DOM checks only.** No real screen reader was run, and the pages may change.

Method: Tab to the control that adds titrant, press Enter 40 times, then record (a) any text that appeared in an aria-live / status / alert region (what a screen reader announces by itself), (b) which lines of page text changed (what a screen-reader user could find by leaving the button and reading the page), (c) whether the flask and curve have a text alternative.

| Simulator | Add control by Tab | (a) Announced automatically | (b) Page text that changed | (c) Flask and curve |
|---|---|---|---|---|
| scifunlab.com titration-lab | yes, "ADD DROP" (26th tab stop) | nothing | a list of volume and pH numbers | 2 canvases, no text alternative |
| toolwaves.com virtual-titration-simulator | yes, "Add 0.5 mL" (51st) | nothing | the pH and volume numbers | 2 canvases, fixed labels only ("Titration curve") |
| mechsimulator.com titration | yes, "Drop" (31st) | only an unrelated line ("Acid-base chemistry course") | volume, pH and worked calculation | 1 canvas, fixed label |
| sreeharis.in titration | "Start Titration" (automatic dripping) | nothing | pH and volume numbers | 2 canvases, no text alternative |
| openlabs.org.in titration | links out to a separate lab app | not tested | - | - |

What this shows: the controls are often keyboard-reachable and the numbers are usually on the page as text. But nothing is announced when you add base, so a blind learner must leave the button and search the page after every addition to learn the result; and in none of the four did the indicator colour change appear as text, so the end point itself (the pink) is only visible. The curve is a picture in all four.
