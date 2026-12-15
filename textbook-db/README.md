# Connor Klasse 5 Maths Textbook Database (`textbook-db/`)

Structured knowledge base and SQLite database extracted from all 206 pages of Connor's Grade 5 Gymnasium maths textbook (`textbook/IMG_1831.HEIC`–`IMG_2037.HEIC`).

## Files
- `index.json` — Master table of contents mapping chapters, sections, pages, source image filenames, and matching `topics/` folders.
- `chapters/*.json` — Per-chapter structured JSON containing `wissen` (rules & *Fachbegriffe*), `beispiele` (worked examples), `tasks` (numbered exercises with tiers, skill tags, diagram flags, and trap notes), `subtasks`, and `solutions` (from *Anhang / Lösungen*, pp. 200–212).
- `textbook.sqlite` — Compiled SQLite database for fast SQL querying.
- `scripts/build_db.py` — Rebuilds `textbook.sqlite` and `index.json` from `chapters/*.json`.

## Rebuilding
```bash
python3 textbook-db/scripts/build_db.py
```

## Example SQL Queries
```sql
-- Find all Basisaufgaben or Stolperstellen in Chapter 6 (Teilbarkeit)
SELECT section_id, number, tier, page, prompt
FROM tasks
WHERE chapter_number = 6
ORDER BY page, number;

-- Search tasks by skill tag or German term
SELECT t.task_id, t.page, t.prompt, s.label, s.prompt, s.answer
FROM tasks t
LEFT JOIN subtasks s ON s.task_id = t.task_id
WHERE t.skill_tags_json LIKE '%einheiten%';
```
