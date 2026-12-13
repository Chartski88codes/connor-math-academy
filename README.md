# Connor FC — Mathe-Akademie & Torjäger (Klasse 5 · Gymnasium)

An iPad-first, Eintracht-Frankfurt-inspired gamified German Gymnasium Grade 5 math support & football arcade web app (PWA).

## Installing on iPad (Full-Screen App)
1. Open the hosted GitHub Pages URL in **Safari** on the iPad.
2. Tap the **Share** icon (`↑`) -> **Add to Home Screen** (*Zum Home-Bildschirm*).
3. Launch **Connor FC** from the iPad Home Screen — it runs full-screen without Safari bars and caches offline via Service Worker (`sw.js`).

## Core Loop
- **🇩🇪 DE / 🇬🇧 EN Switch**: German Gymnasium terminology by default, with 1-tap toggle to English in the top bar.
- **Kariertes Schulheft + Touch Keypad**: Built-in on-screen keypad (no iOS keyboard popups), tappable *Übertrag* (`+1`) boxes, unit switcher pills, and **📏 Lineal: Doppelt unterstreichen** ruler bar.
- **Training vs. Spieltag-Prüfung (Proof of Mastery)**:
  - **Training**: Infinite procedural problem generator + Exam 1 classics + Coach hints + targeted VAR trap detection. Each clean answer earns **+1 ⚡ Spiel-Token** and **+25 🪙 Adler-Münzen**.
  - **Spieltag-Prüfung**: 5 unseen generated problems with **zero hints**. `5/5` = **+3 League Points (Win)** + **3 ⚡ Tokens**; `4/5` = **+1 League Point (Draw)** + **1 ⚡ Token**.
- **Adler-Arcade (`js/arcade-game.js`)**: 60fps 2-stage HTML5 Canvas touch game funded by earned Play Tokens:
  - *Etappe 1: Waldstadion-Sprint* — Jump & double-jump hurdles and sliding defenders on the way to the 16m penalty box.
  - *Etappe 2: Torjäger-Finale* — Swipe-curve shots past a diving goalkeeper with `×2` Top-Bins targets.
- **1-Tap Parent / Teacher Export**: Shareable progress & mastery proof report (`Heft & Export` tab) via iPadOS Share Sheet, Print/PDF, Clipboard, or JSON backup.

## Antigravity Slash Skills
- `/new-football-drill` — Adds a new numbered topic folder under `topics/` and wires drills into `INITIAL_TOPICS` in `index.html`.
- `/exam-berichtigung` — Diagnoses a new math exam placed in `exams/`, creates a step-by-step *Berichtigung* guide, and generates targeted practice drills.
