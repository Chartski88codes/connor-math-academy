#!/usr/bin/env python3
"""Build textbook-db/textbook.sqlite and textbook-db/index.json from chapter JSON files."""

import json
import sqlite3
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CHAPTERS_DIR = ROOT / "chapters"
DB_PATH = ROOT / "textbook.sqlite"
INDEX_PATH = ROOT / "index.json"


def init_schema(conn: sqlite3.Connection) -> None:
    conn.executescript(
        """
        PRAGMA foreign_keys = ON;

        DROP TABLE IF EXISTS subtasks;
        DROP TABLE IF EXISTS tasks;
        DROP TABLE IF EXISTS beispiele;
        DROP TABLE IF EXISTS wissen;
        DROP TABLE IF EXISTS solutions;
        DROP TABLE IF EXISTS sections;
        DROP TABLE IF EXISTS chapters;

        CREATE TABLE chapters (
            chapter_number INTEGER PRIMARY KEY,
            slug TEXT NOT NULL UNIQUE,
            title TEXT NOT NULL,
            pages TEXT,
            images_json TEXT NOT NULL,
            app_topics_json TEXT NOT NULL
        );

        CREATE TABLE sections (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            chapter_number INTEGER NOT NULL REFERENCES chapters(chapter_number),
            section_id TEXT NOT NULL,
            title TEXT NOT NULL,
            pages TEXT,
            images_json TEXT NOT NULL,
            UNIQUE(chapter_number, section_id)
        );

        CREATE TABLE wissen (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            chapter_number INTEGER NOT NULL,
            section_id TEXT NOT NULL,
            title TEXT NOT NULL,
            summary TEXT NOT NULL,
            terms_json TEXT NOT NULL
        );

        CREATE TABLE beispiele (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            chapter_number INTEGER NOT NULL,
            section_id TEXT NOT NULL,
            title TEXT NOT NULL,
            prompt TEXT NOT NULL,
            solution TEXT NOT NULL
        );

        CREATE TABLE tasks (
            task_id TEXT PRIMARY KEY,
            chapter_number INTEGER NOT NULL,
            section_id TEXT NOT NULL,
            number TEXT NOT NULL,
            tier TEXT NOT NULL,
            page INTEGER,
            image TEXT,
            prompt TEXT NOT NULL,
            has_diagram INTEGER NOT NULL DEFAULT 0,
            skill_tags_json TEXT NOT NULL,
            trap_note TEXT DEFAULT ''
        );

        CREATE TABLE subtasks (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            task_id TEXT NOT NULL REFERENCES tasks(task_id),
            label TEXT NOT NULL,
            prompt TEXT NOT NULL,
            expression TEXT DEFAULT '',
            answer TEXT DEFAULT ''
        );

        CREATE TABLE solutions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            chapter_ref TEXT,
            section_ref TEXT,
            target_page INTEGER,
            task_number TEXT,
            source_page INTEGER,
            image TEXT,
            solution_text TEXT NOT NULL
        );

        CREATE INDEX idx_tasks_chapter ON tasks(chapter_number);
        CREATE INDEX idx_tasks_section ON tasks(section_id);
        CREATE INDEX idx_tasks_tier ON tasks(tier);
        CREATE INDEX idx_tasks_page ON tasks(page);
        CREATE INDEX idx_subtasks_task ON subtasks(task_id);
        CREATE INDEX idx_solutions_page ON solutions(target_page);
        """
    )


def main() -> None:
    chapter_files = sorted(CHAPTERS_DIR.glob("*.json"))
    if not chapter_files:
        raise SystemExit(f"No chapter JSON files found in {CHAPTERS_DIR}")

    if DB_PATH.exists():
        DB_PATH.unlink()

    conn = sqlite3.connect(DB_PATH)
    init_schema(conn)

    index_chapters = []
    totals = {"chapters": 0, "sections": 0, "wissen": 0, "beispiele": 0, "tasks": 0, "subtasks": 0, "solutions": 0}

    for path in chapter_files:
        data = json.loads(path.read_text(encoding="utf-8"))
        ch_num = int(data["chapter_number"])
        slug = data["slug"]
        title = data["title"]
        pages = data.get("pages", "")
        images = data.get("images", [])
        app_topics = data.get("app_topics", [])

        conn.execute(
            "INSERT INTO chapters (chapter_number, slug, title, pages, images_json, app_topics_json) VALUES (?, ?, ?, ?, ?, ?)",
            (ch_num, slug, title, pages, json.dumps(images, ensure_ascii=False), json.dumps(app_topics, ensure_ascii=False)),
        )
        totals["chapters"] += 1

        sec_summaries = []
        for sec in data.get("sections", []):
            sec_id = str(sec["section_id"])
            sec_title = sec["title"]
            sec_pages = sec.get("pages", "")
            sec_images = sec.get("images", [])

            conn.execute(
                "INSERT INTO sections (chapter_number, section_id, title, pages, images_json) VALUES (?, ?, ?, ?, ?)",
                (ch_num, sec_id, sec_title, sec_pages, json.dumps(sec_images, ensure_ascii=False)),
            )
            totals["sections"] += 1

            for w in sec.get("wissen", []):
                conn.execute(
                    "INSERT INTO wissen (chapter_number, section_id, title, summary, terms_json) VALUES (?, ?, ?, ?, ?)",
                    (ch_num, sec_id, w.get("title", ""), w.get("summary", ""), json.dumps(w.get("terms", []), ensure_ascii=False)),
                )
                totals["wissen"] += 1

            for b in sec.get("beispiele", []):
                conn.execute(
                    "INSERT INTO beispiele (chapter_number, section_id, title, prompt, solution) VALUES (?, ?, ?, ?, ?)",
                    (ch_num, sec_id, b.get("title", ""), b.get("prompt", ""), b.get("solution", "")),
                )
                totals["beispiele"] += 1

            sec_tasks = sec.get("tasks", [])
            for t in sec_tasks:
                tid = t["task_id"]
                conn.execute(
                    """
                    INSERT INTO tasks (task_id, chapter_number, section_id, number, tier, page, image, prompt, has_diagram, skill_tags_json, trap_note)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        tid,
                        ch_num,
                        sec_id,
                        str(t.get("number", "")),
                        t.get("tier", "basis"),
                        t.get("page"),
                        t.get("image", ""),
                        t.get("prompt", ""),
                        1 if t.get("has_diagram") else 0,
                        json.dumps(t.get("skill_tags", []), ensure_ascii=False),
                        t.get("trap_note", ""),
                    ),
                )
                totals["tasks"] += 1

                for st in t.get("subtasks", []):
                    conn.execute(
                        "INSERT INTO subtasks (task_id, label, prompt, expression, answer) VALUES (?, ?, ?, ?, ?)",
                        (tid, str(st.get("label", "")), st.get("prompt", ""), st.get("expression", ""), st.get("answer", "")),
                    )
                    totals["subtasks"] += 1

            sec_summaries.append({
                "section_id": sec_id,
                "title": sec_title,
                "pages": sec_pages,
                "images": sec_images,
                "task_count": len(sec_tasks),
            })

        for sol in data.get("solutions", []):
            conn.execute(
                """
                INSERT INTO solutions (chapter_ref, section_ref, target_page, task_number, source_page, image, solution_text)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    sol.get("chapter_ref", ""),
                    sol.get("section_ref", ""),
                    sol.get("target_page"),
                    str(sol.get("task_number", "")),
                    sol.get("source_page"),
                    sol.get("image", ""),
                    sol.get("solution_text", ""),
                ),
            )
            totals["solutions"] += 1

        index_chapters.append({
            "chapter_number": ch_num,
            "slug": slug,
            "title": title,
            "pages": pages,
            "file": f"chapters/{path.name}",
            "image_count": len(images),
            "app_topics": app_topics,
            "sections": sec_summaries,
        })

    conn.commit()
    conn.close()

    index_payload = {
        "textbook": "Mathematik Klasse 5 Gymnasium (Cornelsen Fundamente der Mathematik)",
        "totals": totals,
        "chapters": index_chapters,
    }
    INDEX_PATH.write_text(json.dumps(index_payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print("Built SQLite & index.json:", json.dumps(totals))


if __name__ == "__main__":
    main()
