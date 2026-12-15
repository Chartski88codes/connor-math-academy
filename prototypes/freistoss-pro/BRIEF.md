# Adler-Freistoß Pro — Prototype Brief (`prototype-fast`)

```text
QUESTION:   Does FC-style finger swipe-to-curve + optional Timed Finishing + Skill Games drills
            feel intuitive, responsive, and immediately fun on iPad touch within 30 seconds?
CORE VERB:  Drag/flick a curved trajectory across the pitch (aim = swipe endpoint, spin = C/J bow,
            power/loft = swipe speed) + optional second tap during Timed Finishing window.
THROWAWAY:  no, architecture splits pure ballistics (`js/freistoss-rules.js`) from Phaser 4.3
            renderer (`js/freistoss-phaser.js`) so mechanics & Skill Games can scale cleanly.
TIMEBOX:    Playable v1 loop (Free-Kick Boss Gauntlet + 4 FC-style Skill Training drills).
KEEP IF:
  - A fresh player swipes on purpose from shot 1 without needing a tutorial, and bends a shot
    around the wall inside 3 tries.
  - Skills Training drills (Top-Bins Targets, Swerve Slalom, Chip-Over-Wall, Free Practice) trigger
    instant "one more go" retries and Bronze/Silver/Gold/Adler medal chases.
KILL IF:
  - Swipe direction/endpoint feels disconnected from where the ball arrives in goal, OR
  - Curve feels either too stiff to clear the wall or too chaotic to aim.
RESULT:     2026-12-15 pending iPad playtest (pure physics & 120 Hz fixed-step tests verified).
```

## Exposed Tuning Knobs (`TUNING` in `js/freistoss-rules.js`)
- `GOAL_WIDTH = 7.32` / `GOAL_HEIGHT = 2.44` (regulation 11-a-side meters)
- `BASE_KICK_DIST_Z = 20.5` (distance from ball spot to goal line)
- `MIN_SHOT_SPEED = 17.5` / `MAX_SHOT_SPEED = 33.5` (m/s)
- `SWIPE_CURVE_GAIN = 26.0` (lateral Magnus acceleration scale from C/J bow)
- `LOFT_GRAVITY_Y = 12.2` / `TOPSPIN_DIP_GAIN = 4.2` (dipping top-bins arc)
- `TIMED_RING_DURATION = 0.44` / `GREEN_WINDOW = [0.29, 0.41]` (FC-style optional 2nd tap)
- `GK_REACTION_BASE = 0.24` (seconds before keeper commits, scales down across 5 mountain summits)
