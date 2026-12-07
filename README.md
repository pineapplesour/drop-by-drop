# Drop by Drop

**A titration lab you can do by keyboard, by ear or by sight.**
Live: https://drop-by-drop-lab.pages.dev

> A learner wants to **do the titration lab and find the concentration of an unknown acid**, but **a virtual lab that needs a mouse drag and a colour change** gets in the way.

Titration is a core lab in high-school and first-year chemistry. Many virtual titration labs work by dragging a tap with a mouse, watching the flask turn pink and reading a steep curve. A blind student, a student who cannot use a mouse, or a colour-blind student usually ends up watching a lab partner do it.

Drop by Drop is the same lab as buttons, words, tones and a table:

- **Buttons, not drags.** Add 1 drop (0.05 mL), 0.5 mL or 1 mL. Keep the focus on "Add 1 drop" and press Enter for each drop. Undo and Repeat reading are there too.
- **Every reading is spoken by your screen reader** (an `aria-live` region): "24.95 mL. pH 4.30. Colourless." Without a screen reader, turn on "Read results aloud".
- **The colour is described in words**, including the cue real students use to slow down: "A pink flash appeared where the drop landed, then faded when you swirled. You are close."
- **A tone plays with every reading**: pH 0 is 220 Hz, pH 14 is 880 Hz, so the jump at the end point is a jump in pitch.
- **The curve is also a slider, a sound and a table.** Arrow through your readings one by one, play the whole curve as a rising tone, jump to the steepest part, or open the table.
- **A calculation coach** checks the end point, the moles and the concentration step by step, recognises common slips (millilitres instead of litres, moles instead of concentration) and finally compares the answer with the made-up true value.
- **Lab 2 (vinegar, a weak acid)** adds a pKa step: the pH at half the end-point volume.
- **A plain text lab record** to download, for a braille display or to hand in.
- **Low bandwidth, shared devices:** about 46 KB in total, no external requests, works offline after the first visit, nothing leaves the device, one button forgets the lab and settings.
- Text size up to 200%, high-contrast mode, visible focus, reduced motion respected.

## Before and after

| | Before: drag-and-watch lab ([before.html](site/before.html), our own mock of a common design) | After: Drop by Drop |
|---|---|---|
| Keyboard-only | No control reachable: the tap is a drawing in a canvas. Tab stops: one "back" link. | Whole lab plus calculation done with the keyboard: 89 key presses for Lab 1 (scripted keyboard-only run) |
| Screen reader | The canvas has no name and no text: nothing to read | Each reading announced; the end point is announced in words |
| Colour | Only cue for the end point is pink | Colour in words + a chime + the pH number |
| The curve | A picture | Text summary, slider, sound, table |

The "before" page is a mock we built for the comparison, not a real product.

## Testing (and its limits)

Run `python3 e2e/smoke.py http://127.0.0.1:8080/ shots/ axe.min.js` with the site served by `python3 tools/serve.py 8080`. It checks:

- **Keyboard-only learner:** a script that only uses Tab, Enter, arrows and typing, and only "hears" the screen-reader live region, completes Lab 1 (end point 31.30 mL, answer 0.1252 mol/L vs. true 0.1250) and Lab 2 (0.0978 vs. 0.0977 mol/L, pKa read as 4.74). Transcripts of what it heard are saved.
- **axe-core 4.14** (WCAG 2.2 A/AA rules + best practice): 0 violations on the fresh page, after a lab with the settings and table open, and in high contrast.
- **Reflow:** no sideways scrolling at 320 px wide with 200% text, or at 390 px.
- **Offline:** reload with the network off still runs the lab. First visit downloads about 46 KB.
- `npm test`: the pH model against textbook values (0.100 M HCl: pH 1.00 at start, 7.00 at equivalence, 4.0 one drop before and 10.0 one drop after; 0.100 M acetic acid: 2.88 at start, 4.76 at half-equivalence, 8.73 at equivalence) and that the indicator first stays pink within one drop of equivalence for both labs.

**Not yet done:** testing with blind or low-vision students, or with NVDA, JAWS, VoiceOver and TalkBack on real devices. The automated checks above cannot tell whether the lab is pleasant to use with a real screen reader. That is the next step.

## The chemistry

25.00 mL of acid (made-up unknown, 0.0700 to 0.1300 mol/L chosen by the sample code) is titrated with 0.100 mol/L sodium hydroxide, with phenolphthalein. pH is solved from the charge balance `[H+] + [Na+] = [OH-] + [A-]` at 25 C (Kw = 1.0e-14; acetic acid Ka = 1.75e-5, pKa 4.76). Phenolphthalein is described as colourless below pH 8.2, faint pink to 9.0, pink to 10.5 and deep pink-purple above. Activity effects, temperature, carbon dioxide and real drop-size variation are ignored. See [site/chem.mjs](site/chem.mjs).

## Run it

Open https://drop-by-drop-lab.pages.dev, or locally: `python3 tools/serve.py 8080` and open http://127.0.0.1:8080/. No build step and no dependencies. Tests: `npm test` (Node 18+).

## Credits

Built by Hyeongbin Park (Yonsei University, biomedical engineering) during AccessED Hacks. All code, text and tests are new for this event; no pre-existing project was used. No libraries in the app. Testing uses Playwright and axe-core (MPL-2.0, not shipped). AI assistance: Claude (Anthropic) helped write code and text; the demo video narration is synthetic (Microsoft Edge text-to-speech). No real student data: all samples are made up.

MIT licence.
