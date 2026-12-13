---
name: new-football-drill
description: Add a new Klasse 5 math topic folder under topics/ and wire 4 football-themed interactive drills with VAR trap detectors into index.html.
---
# New Football Drill Skill (`/new-football-drill`)

Follow these steps whenever asked to add a new math unit, worksheet topic, or custom practice drill for Connor:

1. **Determine Next Folder Number**: Inspect `topics/` to pick the next sequential `NN-kebab-case-name` directory (e.g., `topics/06-umfang-und-flaeche/`).
2. **Author Topic Notes & JSON**:
   - Write `topics/<NN-slug>/README.md` summarizing the core Klasse 5 concept, German *Fachbegriffe*, and the top 1-2 mechanical traps to watch for.
   - Write `topics/<NN-slug>/drills.json` with 4 progressive problems (`unit`, `subtraction`, `choice`, `order`, or `multdiv` drill schema).
3. **Wire into `index.html`**:
   - Append the new topic object to `INITIAL_TOPICS` in `index.html` with an appropriate football position badge, `coachHint`, and targeted wrong-answer VAR trap feedback.
4. **Browser Verification**:
   - Launch `index.html` in Antigravity's Browser Agent, click through the new folder card, test both a trap answer and a correct answer, and confirm the Goals counter increments.
