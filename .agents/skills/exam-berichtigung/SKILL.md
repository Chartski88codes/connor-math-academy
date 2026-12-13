---
name: exam-berichtigung
description: Diagnose a new math exam or quiz placed in exams/, create a step-by-step Gymnasium Berichtigung guide, and generate targeted practice folders.
---
# Exam Berichtigung Skill (`/exam-berichtigung`)

When the user drops photos, a PDF, or problem notes from a new math test into `exams/`:

1. **Decode Connor's Thought Process**:
   - Inspect every lost point and separate what Connor *already understood* from the exact *mechanical slip* (e.g. unit omission, `FS` chain, sign/borrow flip, vocabulary phrasing).
2. **Write `exams/<YYYY-MM>-exam-<NN>-berichtigung.md`**:
   - Include an encouraging summary of what he knew, followed by clean, notebook-ready step-by-step corrections obeying all Gymnasium layout rules (ruler lines, vertical *Nebenrechnungen*, zero `FS`, double-underlined results).
3. **Create or Update `topics/` Folders & `index.html`**:
   - Add a new topic folder (or new drills to an existing topic folder) targeting each mistake and update `BERICHTIGUNG_TASKS` + `INITIAL_TOPICS` in `index.html`.
