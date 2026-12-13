# Connor's Football Math Academy — Antigravity Workspace Context

## Student Profile & Coaching Philosophy
- **Student**: Connor (Klasse 5, German Gymnasium)
- **Active Theme**: European Football Academy (Matchday Pitch, 5 Tactical Positions, Coach's Sideline Hints, VAR Trap Replays, Goals Scored). Note: If the parent requests a new theme mid-year (e.g. World Cup, Bundesliga club, Minecraft, Space), keep Connor's `topics/` history and `season-progress/progress-tracker.json` intact while refreshing visual styling and metaphors.
- **Key Insight**: Connor grasps underlying mathematical concepts and 5th-grade German technical terms (*Differenz, Summe, Subtrahend, Produkt, Faktor*), and loses exam points primarily to mechanical traps. Always distinguish **conceptual understanding** from **mechanical habits**, and build targeted trap-detectors into every drill.

## Baseline Exam 1 Mechanical Traps (13,5 / 32 Punkte)
1. **Unit conversions without changing the unit (`topics/01-einheiten-ohne-komma/`)**:
   - *Trap*: Applied `× 1000` accurately (`17050`, `9110`), copied the original unit (`m`, `km`, `g`) instead of switching to the smaller unit (`cm`/`mm`, `m`, `mg`), and froze on `1,5 h` (`× 60 -> 90 min`).
   - *Fix*: Dual-field verification requiring BOTH the comma-free number AND the new smaller unit.
2. **Flipping digits instead of borrowing in subtraction (`topics/02-schriftliche-subtraktion/`)**:
   - *Trap*: Flipped ones digits when top < bottom (`1 - 2 -> 1` in `451 - 172`; `2 - 4 -> 2` in `382 - 134`) and skipped the *Übertrag*.
   - *Fix*: Explicit clickable *Übertrag* row + anti-flip VAR feedback catching `281` / `252`.
3. **Answering "what is the new number" instead of "how does it change" (`topics/03-fachbegriffe-veraenderung/`)**:
   - *Trap*: Wrote a raw number instead of stating direction + magnitude (*"Die Differenz wird um 5 kleiner"*, *"Das Produkt verdoppelt sich"*).
4. **False `=` chains (`FS`) & brackets order (`topics/04-rechengesetze-klammern/`)**:
   - *Trap*: Dropped part of an expression mid-line (*Kettenrechnung* / `FS`, `-0,5` pts on 4a) and worked left-to-right inside brackets on 4b instead of *Punkt vor Strich* inside brackets.
5. **Written multiplication & division mechanics (`topics/05-schriftlich-mal-geteilt/`)**:
   - *Trap*: Multiplied straight down columns in `317 · 250 -> 650`; multiplied first chunk `12 · 3 = 36` instead of dividing `12 : 3 = 4` in `1206 : 3 -> 3602`.

## Coding & German Gymnasium Standards
- Keep `index.html` self-contained and immediately runnable by opening it locally or via Antigravity's Browser Agent (no build step required unless explicitly requested).
- Use German decimal commas (`315,28 m`), centered multiplication dots (`·`), and division colons (`:`).
- Never generate false `=` chains (`FS`). Every step after `=` must equal the complete preceding expression.
