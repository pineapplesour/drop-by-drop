# Drop by Drop

**A titration lab you can do by keyboard, by ear or by sight.**
Live: https://drop-by-drop-lab.pages.dev

> A learner wants to **do the titration lab and find the concentration of an unknown acid**, but **a virtual lab whose results (pH, colour change, curve) only exist as pictures** gets in the way.

Titration is a core lab in high-school and first-year chemistry. We checked four free online titration simulators ([research/REAL_SIMS.md](research/REAL_SIMS.md), automated DOM check, no real screen reader): three have an "add" button you can reach by keyboard and the pH numbers are on the page, but none announced anything when base was added, and in none did the colour change appear as text; the flask and the curve are canvases. A blind student has to leave the button and search the page after every drop, and cannot perceive the end point itself, so usually ends up watching a lab partner. In physical labs, blind students use sound for exactly this: a light sensor that turns the indicator colour into pitch, and talking pH loggers (Supalo et al., ERIC EJ902512, EJ1169435).

Drop by Drop is the same lab as buttons, words, tones and a table:

- **Buttons, not drags.** Add 1 drop (0.05 mL), 0.5 mL or 1 mL. Keep the focus on "Add 1 drop" and press Enter for each drop. Undo and Repeat reading are there too.
- **Every reading is spoken by your screen reader** (an `aria-live` region): "24.95 mL. pH 4.30. Colourless." Without a screen reader, turn on "Read results aloud".
- **The colour is described in words**, including the cue real students use to slow down: "A pink flash appeared where the base landed, then faded when you swirled. That means the end point is near." (later just "Pink flash, fades."). The flash comes from a small mixing model: it appears when the base just added is more than the acid left in the part of the flask it lands in (a fixed 25 mL of the liquid, a modelling choice), so big additions flash earlier, as in a real flask.
- **A tone plays with every reading**: pH 0 is 220 Hz, pH 14 is 880 Hz, so the jump at the end point is a jump in pitch.
- **The curve is also a slider, a sound and a table.** Arrow through your readings one by one, play the whole curve as a rising tone, jump to the steepest part, or open the table.
- **A calculation coach** checks the end point, the moles and the concentration step by step without giving answers away (a wrong end point blocks later steps), recognises common slips (millilitres instead of litres, moles instead of concentration) and finally compares the answer with the made-up true value.
- **Lab 2 (vinegar, a weak acid)** adds a pKa step: the pH at half the end-point volume.
- **Repeat runs:** finished runs for a sample are kept and the app says when two end points agree within 0.10 mL (concordant).
- **A plain text lab record** to download, for a braille display or to hand in.
- **Teacher answer key** ([site/teacher.html](site/teacher.html), not linked from the lab): true values for any list of sample codes. It is public, so use codes for practice, not graded tests.
- **Low bandwidth, shared devices:** about 64 KB for all pages (24 KB compressed), no external requests, works offline after the first visit, nothing leaves the device, one button forgets the lab and settings.
- Text size up to 200%, high-contrast mode, visible focus, reduced motion respected.

## Before and after

| | Before: typical free online simulator (4 checked, see research/) | After: Drop by Drop |
|---|---|---|
| Keyboard | Add button reachable in 3 of 4 | Whole lab plus calculation by keyboard: 90 key presses for Lab 1 (scripted keyboard-only run) |
| Screen reader | Nothing announced in any of the 4; pH findable as page text after leaving the button | Each reading announced; the flash and the end point in words |
| Colour | Only a picture of a pink flask (no text in any of the 4) | Words + a chime + the pH number |
| The curve | A canvas picture | Text summary, slider, sound, table |

[before.html](site/before.html) is a small mock of the same pattern, built for a side-by-side demo; it is our own page, not a copy of any product.

## Testing (and its limits)

Run `python3 e2e/smoke.py http://127.0.0.1:8080/ shots/ axe.min.js` with the site served by `python3 tools/serve.py 8080`. It checks:

- **Keyboard-only learner:** a script that only uses Tab, Enter, arrows and typing, and only "hears" the screen-reader live region, completes Lab 1 (end point 31.30 mL, answer 0.1252 mol/L vs. true 0.1250) and Lab 2 (0.0978 vs. 0.0977 mol/L, pKa read as 4.74). Transcripts of what it heard are saved.
- **axe-core 4.14** (WCAG 2.2 A/AA rules + best practice): 0 violations on the fresh page, after a lab with the settings and table open, and in high contrast.
- **Reflow:** no sideways scrolling at 320 px wide with 200% text, or at 390 px.
- **Offline:** reload with the network off still runs the lab. All files together: 64 KB, 24 KB compressed (measured by `e2e/smoke.py`).
- **Coach and state rules:** wrong end point does not reveal the answer and blocks later steps; undo clears stale marks; changing the lab without Start is announced.
- `npm test`: the pH model against textbook values (0.100 M HCl: pH 1.00 at start, 7.00 at equivalence, 4.0 one drop before and 10.0 one drop after; 0.100 M acetic acid: 2.88 at start, 4.76 at half-equivalence, 8.73 at equivalence) that the indicator first stays pink within one drop of equivalence for both labs, and that the pink flash comes earlier for bigger additions.

**Not yet done:** testing with blind or low-vision students, or with NVDA, JAWS, VoiceOver and TalkBack on real devices. The automated checks above cannot tell whether the lab is pleasant to use with a real screen reader. That is the next step.

## The chemistry

25.00 mL of acid (made-up unknown, 0.0700 to 0.1300 mol/L chosen by the sample code) is titrated with 0.100 mol/L sodium hydroxide, with phenolphthalein. pH is solved from the charge balance `[H+] + [Na+] = [OH-] + [A-]` at 25 C (Kw = 1.0e-14; acetic acid Ka = 1.75e-5, pKa 4.76). Phenolphthalein is described as colourless below pH 8.2, faint pink to 9.0, pink to 10.5 and deep pink-purple above. Activity effects, temperature, carbon dioxide and real drop-size variation are ignored. See [site/chem.mjs](site/chem.mjs).

## Run it

Open https://drop-by-drop-lab.pages.dev, or locally: `python3 tools/serve.py 8080` and open http://127.0.0.1:8080/. No build step and no dependencies. Tests: `npm test` (Node 18+).

## Credits

Built by Hyeongbin Park (Yonsei University, biomedical engineering) during AccessED Hacks. All code, text and tests are new for this event; no pre-existing project was used. No libraries in the app. Testing uses Playwright and axe-core (MPL-2.0, not shipped). AI assistance: Claude (Anthropic) helped write code and text; the demo video narration is synthetic (Microsoft Edge text-to-speech). No real student data: all samples are made up.

MIT licence.
