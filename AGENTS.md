# AGENTS.md — Workspace Operations & Conventions

Read `GEMINI.md` for Connor's full learning profile and the 5 tracked mechanical traps.

## File Map
- `index.html` — Main interactive web application (Football Math Academy).
- `assets/stadium-banner.jpg` — Stadium hero illustration.
- `topics/<NN-slug>/README.md` & `drills.json` — Topic-level notes, exam trap diagnoses, and structured drill definitions.
- `exams/` — Archive of class tests and step-by-step *Berichtigung* guides.
- `season-progress/progress-tracker.json` — Persistent season mastery log.
- `.agents/rules/gymnasium-klasse5.md` — Always-on German Gymnasium math formatting rule.
- `.agents/skills/new-football-drill/SKILL.md` — Workflow for `/new-football-drill`.
- `.agents/skills/exam-berichtigung/SKILL.md` — Workflow for `/exam-berichtigung`.

## When Adding a New Topic Folder
1. Create the next numbered kebab-case directory under `topics/` (e.g. `topics/06-geometrie-flaechen/`).
2. Add `README.md` documenting Connor's specific classroom watchouts and `drills.json` with at least 4 drills including custom trap-detection feedback.
3. Sync the new drills into `INITIAL_TOPICS` in `index.html` and verify in the browser that every button, input, and score counter updates cleanly.
