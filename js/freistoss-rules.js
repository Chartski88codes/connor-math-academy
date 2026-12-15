/* ==========================================================================
   ADLER-FREISTOSS PRO — Pure Ballistics, Swipe Curve Solver & Skill Games
   Engine-agnostic & Phaser-free so fixed-timestep physics & rules run
   identically in Node unit tests and Phaser 4.3 on iPad Safari.
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.FreistossRules = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* ==================== EXPOSED PROTOTYPE TUNING CONSTANTS ==================== */
  const TUNING = {
    GOAL_WIDTH: 7.32,
    GOAL_HEIGHT: 2.44,
    GOAL_HALF_W: 3.66,
    GOAL_DEPTH: 2.2,
    BALL_RADIUS: 0.145, // Slightly generous visual/hit ball radius for crisp 2.5D readability
    POST_RADIUS: 0.085,

    FIXED_DT: 1 / 120,
    MAX_FLIGHT_SEC: 2.6,

    MIN_SHOT_SPEED: 18.0,
    MAX_SHOT_SPEED: 34.0,
    MAX_CURVE_METERS: 3.45,     // Mid-flight lateral banana bend (m) at full C-curve swipe
    MAX_LOFT_LIFT_METERS: 2.35, // Mid-flight vertical parabola lift (m) on smooth lofted chip
    MIN_LOFT_LIFT_METERS: 0.42, // Driven rocket arc height (m)
    AIR_DRAG_PER_SEC: 0.08,

    WALL_MAN_HEIGHT: 1.92,
    WALL_MAN_WIDTH: 0.56,

    TIMED_RING_DURATION: 0.50,
    GREEN_WINDOW_MIN: 0.23,
    GREEN_WINDOW_MAX: 0.45,
    GREEN_POWER_MULT: 1.16,
    GREEN_CURVE_MULT: 1.18,

    WIND_ACCEL_GAIN: 1.0,
    GK_BASE_REACH_W: 0.92,
    GK_BASE_REACH_H: 1.18
  };

  /* ==================== SUMMIT BOSSES & SKILL DRILLS ==================== */
  const BOSS_LEVELS = [
    {
      id: 'boss-1',
      altitude: '780 m',
      nameDe: 'Talstation · Sepp Talwart',
      nameEn: 'Valley Base · Sepp Valley',
      descDe: '2er-Mauer, kein Wind — perfektes Einspielen für Traumtore.',
      descEn: '2-dummy wall, zero wind — dial in your curve.',
      kicks: 5,
      goalsNeeded: 3,
      goalDist: 19.5,
      spotXRange: 2.8,
      wallCount: 2,
      wallDist: 9.15,
      wind: 0,
      gkReaction: 0.29,
      gkDiveSpeed: 5.4,
      iceShields: 0,
      lowBlockers: false,
      keeperKit: '#15803d',
      rewardCoins: 15
    },
    {
      id: 'boss-2',
      altitude: '1.340 m',
      nameDe: 'Waldgrenze · Toni Tannwall',
      nameEn: 'Timberline · Toni Pinewall',
      descDe: '3er-Wand — ziehe einen Bogen rechts oder links vorbei!',
      descEn: '3-dummy wall — bend a clean curve around the edge!',
      kicks: 5,
      goalsNeeded: 3,
      goalDist: 21.0,
      spotXRange: 4.2,
      wallCount: 3,
      wallDist: 9.15,
      wind: 0,
      gkReaction: 0.23,
      gkDiveSpeed: 6.2,
      iceShields: 0,
      lowBlockers: false,
      keeperKit: '#0369a1',
      rewardCoins: 22
    },
    {
      id: 'boss-3',
      altitude: '1.890 m',
      nameDe: 'Steilgrat · Sturm-Seppl',
      nameEn: 'Steep Ridge · Gale Seppl',
      descDe: 'Bergwind weht quer! Halte gegen den Wind oder nutze die Böe.',
      descEn: 'Alpine crosswind pushes shots mid-flight — curve with or into it!',
      kicks: 5,
      goalsNeeded: 3,
      goalDist: 22.5,
      spotXRange: 4.5,
      wallCount: 3,
      wallDist: 9.15,
      wind: 2.3,
      gkReaction: 0.21,
      gkDiveSpeed: 6.6,
      iceShields: 0,
      lowBlockers: false,
      keeperKit: '#7c2d12',
      rewardCoins: 30
    },
    {
      id: 'boss-4',
      altitude: '2.410 m',
      nameDe: 'Felswand · Klippen-Kai',
      nameEn: 'Cliff Edge · Crag Kai',
      descDe: '4er-Mauer plus Holzblöcke unten — nur Oben-ins-Eck zählt!',
      descEn: '4-dummy wall + lower timber guards — aim for Top-Bins!',
      kicks: 5,
      goalsNeeded: 3,
      goalDist: 23.5,
      spotXRange: 4.8,
      wallCount: 4,
      wallDist: 9.15,
      wind: -1.6,
      gkReaction: 0.19,
      gkDiveSpeed: 7.0,
      iceShields: 0,
      lowBlockers: true,
      keeperKit: '#4338ca',
      rewardCoins: 40
    },
    {
      id: 'boss-5',
      altitude: '2.962 m',
      nameDe: 'Adler-Gipfel · Eis-Titan',
      nameEn: 'Eagle Summit · Ice Titan',
      descDe: 'Eisschilde im Tor & Sturmwind! Zertrümmere Schilde oder zirkle vorbei.',
      descEn: 'Ice shields guard the net! Shatter them with power or bend cleanly around!',
      kicks: 6,
      goalsNeeded: 4,
      goalDist: 24.5,
      spotXRange: 5.2,
      wallCount: 4,
      wallDist: 9.15,
      wind: 2.8,
      gkReaction: 0.16,
      gkDiveSpeed: 7.5,
      iceShields: 2,
      lowBlockers: false,
      keeperKit: '#b91c1c',
      rewardCoins: 65
    }
  ];

  const SKILL_DRILLS = [
    {
      id: 'drill_targets',
      nameDe: 'Eck-Scharfschütze',
      nameEn: 'Top-Bins Targets',
      tagDe: 'SKILLS · ZIELE',
      tagEn: 'SKILLS · TARGETS',
      descDe: 'Knalle Holz-Zielscheiben in den Torecken ab. Treffer-Serie steigert den Multiplikator bis ×4!',
      descEn: 'Smash wooden corner bullseyes! Streaks boost multiplier up to ×4.',
      shots: 6,
      goalDist: 19.5,
      wallCount: 2,
      wallDist: 9.15,
      keeperActive: false,
      medals: { bronze: 450, silver: 950, gold: 1550, adler: 2200 }
    },
    {
      id: 'drill_slalom',
      nameDe: 'Bananen-Slalom',
      nameEn: 'Banana Swerve Rings',
      tagDe: 'SKILLS · EFFET',
      tagEn: 'SKILLS · SWERVE',
      descDe: 'Zeichne einen Bogen durch die goldene Ring-Pforte seitlich der Mauer und zirkle ins Tor!',
      descEn: 'Bend a C-curve through the floating Golden Ring outside the wall and back into goal!',
      shots: 5,
      goalDist: 21.5,
      wallCount: 4,
      wallDist: 9.5,
      keeperActive: true,
      gkReaction: 0.30,
      gkDiveSpeed: 5.0,
      medals: { bronze: 400, silver: 900, gold: 1500, adler: 2000 }
    },
    {
      id: 'drill_chip',
      nameDe: 'Lupfer-Meister',
      nameEn: 'Chip & Dip Barrier',
      tagDe: 'SKILLS · LUPFER',
      tagEn: 'SKILLS · LOFT',
      descDe: 'Hohe Holzwand direkt vor dir! Zieh langsam für einen Lupfer darüber statt hart durch die Wand.',
      descEn: 'Tall timber wall right ahead! Draw a smoother arc to dip the ball over into glowing zones.',
      shots: 5,
      goalDist: 18.0,
      wallCount: 5,
      wallDist: 7.6,
      wallHeightOverride: 2.28,
      keeperActive: false,
      medals: { bronze: 350, silver: 800, gold: 1300, adler: 1800 }
    },
    {
      id: 'drill_practice',
      nameDe: 'Freies Training',
      nameEn: 'Practice Arena',
      tagDe: 'SANDBOX · ENDLOS',
      tagEn: 'SANDBOX · FREE',
      descDe: 'Endlos Freistöße üben — stelle Mauer, Torwart, Wind & Distanz frei ein.',
      descEn: 'Unlimited kicks — customize wall dummies, goalkeeper, wind & distance.',
      shots: 9999,
      goalDist: 20.5,
      wallCount: 3,
      wallDist: 9.15,
      keeperActive: true,
      gkReaction: 0.24,
      gkDiveSpeed: 5.8,
      medals: null
    }
  ];

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  /* ==================== 2.5D BROADCAST PROJECTION ==================== */
  /**
   * Computes camera configuration scaled cleanly to any viewport aspect (iPad portrait, 4:3, 16:9).
   */
  function createViewportCamera(width, height, spotX, goalDist) {
    const w = Math.max(280, width || 800);
    const h = Math.max(240, height || 600);
    const aspect = w / h;

    // On narrow portrait screens, broaden focal scaling slightly so full goal + swerve lanes remain inside viewport
    const fovFactor = aspect < 1.0 ? 0.72 : (aspect < 1.45 ? 0.85 : 0.94);
    const focalPx = Math.min(w * 0.96, h * 1.18) * fovFactor;

    const camX = (spotX || 0) * 0.68;
    const camY = 1.95;
    const camZ = -5.6;

    // Place pitch horizon nicely in upper ~36% so generous swipe canvas exists above & below ball spot
    const horizonY = h * 0.37;
    const centerX = w * 0.5;
    const lookPitchTilt = -0.055; // Slight downward tilt toward goal ground

    return {
      width: w,
      height: h,
      aspect,
      focalPx,
      camX,
      camY,
      camZ,
      horizonY,
      centerX,
      lookPitchTilt,
      goalDist: goalDist || 20.5
    };
  }

  function projectWorld(wx, wy, wz, vp) {
    const dz = wz - vp.camZ;
    if (dz <= 0.35) return null;
    const dx = wx - vp.camX;
    // Slight look tilt around horizon
    const dy = (wy - vp.camY) - dz * vp.lookPitchTilt;
    const scale = vp.focalPx / dz;
    return {
      x: vp.centerX + dx * scale,
      y: vp.horizonY - dy * scale,
      scale
    };
  }

  /**
   * Maps a screen coordinate (sx, sy) to an approximate aiming coordinate on the goal plane wz = goalDist.
   */
  function screenToGoalPlane(sx, sy, vp, goalDist) {
    const dz = (goalDist || vp.goalDist) - vp.camZ;
    const scale = vp.focalPx / dz;
    const wx = vp.camX + (sx - vp.centerX) / scale;
    const dy = (vp.horizonY - sy) / scale;
    const wy = dy + dz * vp.lookPitchTilt + vp.camY;
    return { x: wx, y: wy };
  }

  /* ==================== FC-STYLE TOUCH SWIPE DECODER ==================== */
  /**
   * Converts raw finger/mouse path points [{x, y, t}, ...] into playable ballistics:
   * - targetX / targetY on the goal plane (matching intuitive endpoint aim)
   * - power & speed (from swipe velocity; slow clean arc = dipping loft, fast = driven rocket)
   * - curveAccel (from signed perpendicular C/J bow around the start->end chord)
   * - curveDeg / kmh readouts for Telemetry & Skill Feedback
   */
  function decodeSwipePath(points, spotX, goalDist, vp) {
    if (!points || points.length < 2) {
      return { valid: false, reason: 'short' };
    }

    const p0 = points[0];
    const pLast = points[points.length - 1];
    const chordDx = pLast.x - p0.x;
    const chordDy = pLast.y - p0.y; // upward swipe gives negative dy
    const chordLen = Math.hypot(chordDx, chordDy);

    // Must swipe generally upward toward goal at least a minimum pixel distance
    if (chordLen < 38 || chordDy > -18) {
      return { valid: false, reason: 'direction' };
    }

    // Total path length & swipe duration -> swipe speed in px/sec
    let pathLen = 0;
    for (let i = 1; i < points.length; i++) {
      pathLen += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    }
    const dtMs = Math.max(45, pLast.t - p0.t);
    const swipeSpeedPx = (pathLen / dtMs) * 1000;

    // Normalize swipe velocity into shot power 0..1 (slower controlled draw = dipping lob; fast flick = laser rocket)
    const rawPower = clamp((swipeSpeedPx - 320) / 1400, 0.05, 1.0);
    const powerNorm = clamp(rawPower, 0.06, 1.0);

    // Map swipe endpoint onto goal plane so lifting finger inside a corner targets that corner!
    const groundGoalProj = projectWorld(0, 0, goalDist, vp);
    const barGoalProj = projectWorld(0, TUNING.GOAL_HEIGHT, goalDist, vp);
    const goalPixelHeight = Math.max(55, groundGoalProj.y - barGoalProj.y);

    let aimX;
    let aimY;
    if (pLast.y <= groundGoalProj.y + goalPixelHeight * 0.75) {
      // Finger actually reached near/inside the visual goal frame -> map directly!
      const mapped = screenToGoalPlane(pLast.x, pLast.y, vp, goalDist);
      aimX = clamp(mapped.x, -TUNING.GOAL_HALF_W - 2.2, TUNING.GOAL_HALF_W + 2.2);
      aimY = clamp(mapped.y, 0.26, TUNING.GOAL_HEIGHT + 1.35);
    } else {
      // Compact thumb flick lower on screen -> project directional vector cleanly onto goal
      const upProgress = clamp((-chordDy) / (vp.height * 0.42), 0.12, 1.05);
      const horizFactor = clamp(chordDx / (vp.width * 0.34), -1.45, 1.45);
      aimX = clamp((spotX || 0) * 0.25 + horizFactor * (TUNING.GOAL_HALF_W + 0.9), -TUNING.GOAL_HALF_W - 2.2, TUNING.GOAL_HALF_W + 2.2);
      aimY = clamp(0.45 + upProgress * (TUNING.GOAL_HEIGHT * 0.92), 0.30, TUNING.GOAL_HEIGHT + 1.25);
    }

    // Measure signed C/J bow perpendicular to chord P0 -> PLast
    // 2D cross product: (dx_i * chordDy - dy_i * chordDx) / chordLen
    // Note screen Y increases downward: for upward swipe (chordDy < 0), bowing RIGHT (+dx) gives negative cross!
    // We flip sign so rightBow > 0 means finger bowed RIGHT of chord -> ball curves LEFT back to endpoint.
    let maxRightBow = 0;
    for (let i = 1; i < points.length - 1; i++) {
      const vx = points[i].x - p0.x;
      const vy = points[i].y - p0.y;
      const signedPerp = -(vx * chordDy - vy * chordDx) / chordLen;
      if (Math.abs(signedPerp) > Math.abs(maxRightBow)) {
        maxRightBow = signedPerp;
      }
    }

    // Deadzone tiny accidental hand wobble (< 7px) so straight shots stay straight
    const cleanBowPx = Math.abs(maxRightBow) < 7 ? 0 : (maxRightBow - Math.sign(maxRightBow) * 7);
    const bowRatio = clamp(cleanBowPx / clamp(chordLen * 0.42, 48, 160), -1.0, 1.0);

    // Slower intentional swipes add extra topspin dip to clear tall walls smoothly
    const loftFactor = clamp(1.0 - rawPower * 0.85, 0.12, 1.0);

    return {
      valid: true,
      targetX: aimX,
      targetY: aimY,
      powerNorm,
      bowRatio, // +1 = bowed right (ball bends right-then-left), -1 = bowed left (bends left-then-right)
      loftFactor,
      swipeSpeedPx,
      kmh: Math.round(72 + powerNorm * 48),
      curveIntensity: Math.round(Math.abs(bowRatio) * 100)
    };
  }

  /* ==================== BOUNDARY-VALUE TRAJECTORY SOLVER ==================== */
  /**
   * Computes exact initial 3D launch velocity (vx, vy, vz) and curve acceleration
   * from decoded swipe parameters, optional Timed Finishing boost, and stage config.
   */
  function buildLaunchPhysics(shotParams, spotX, goalDist, timedResult) {
    const startX = spotX || 0;
    const startY = TUNING.BALL_RADIUS;
    const startZ = 0;

    let speedMult = 1.0;
    let curveMult = 1.0;
    let aimJitterX = 0;
    let aimJitterY = 0;

    if (timedResult === 'green') {
      speedMult = TUNING.GREEN_POWER_MULT;
      curveMult = TUNING.GREEN_CURVE_MULT;
    } else if (timedResult === 'early' || timedResult === 'late') {
      // Mistimed 2nd tap adds slight wildness without totally ruining shot
      aimJitterX = (timedResult === 'early' ? -0.45 : 0.45);
      aimJitterY = 0.28;
      speedMult = 0.95;
    }

    const vz = clamp(
      (TUNING.MIN_SHOT_SPEED + shotParams.powerNorm * (TUNING.MAX_SHOT_SPEED - TUNING.MIN_SHOT_SPEED)) * speedMult,
      15.5,
      40.0
    );

    // Approximate flight duration accounting slightly for horizontal air drag
    const approxDragRatio = 1 - TUNING.AIR_DRAG_PER_SEC * (goalDist / vz) * 0.45;
    const flightT = goalDist / Math.max(12, vz * approxDragRatio);

    // Mid-flight lateral banana bend (m) decoupled from T^2 so fast & curved shots both swing cleanly around walls!
    const midLateralBend = shotParams.bowRatio * TUNING.MAX_CURVE_METERS * curveMult;
    // Note: positive bow (bent right) -> ball launches wide RIGHT and curves LEFT back to endpoint => a_x < 0 => bend = -a_x*T^2/8 => a_x = -8*bend/T^2
    const curveAccelX = -(8.0 * midLateralBend) / (flightT * flightT);

    // Direct mid-flight parabola lift (m) so slow/smooth swipes loop over tall walls while fast rockets stay flat
    const midVertLift = clamp(
      TUNING.MIN_LOFT_LIFT_METERS + shotParams.loftFactor * (TUNING.MAX_LOFT_LIFT_METERS - TUNING.MIN_LOFT_LIFT_METERS) + (timedResult === 'green' ? 0.18 : 0),
      TUNING.MIN_LOFT_LIFT_METERS,
      2.65
    );
    const effectiveGravityY = Math.max(8.5, (8.0 * midVertLift) / (flightT * flightT));

    const targetX = shotParams.targetX + aimJitterX;
    const targetY = shotParams.targetY + aimJitterY;

    // Solve x(T) = targetX with light drag compensation
    const vx0 = ((targetX - startX) / flightT) * 1.03 - 0.5 * curveAccelX * flightT;
    const vy0 = ((targetY - startY) / flightT) * 1.02 + 0.5 * effectiveGravityY * flightT;

    return {
      x: startX,
      y: startY,
      z: startZ,
      vx: vx0,
      vy: vy0,
      vz,
      curveAccelX,
      effectiveGravityY,
      flightT,
      targetX,
      targetY,
      isHyper: timedResult === 'green',
      timedResult: timedResult || 'normal'
    };
  }

  function getKeeperStartX(spotX, wallCount) {
    if (!wallCount || wallCount <= 0) return 0;
    if (spotX > 0.8) return -1.35;
    if (spotX < -0.8) return 1.35;
    return -1.2;
  }

  /* ==================== STAGE OBSTACLE LAYOUT ==================== */
  function buildWallFormation(wallCount, wallDist, spotX, goalDist, heightOverride) {
    if (!wallCount || wallCount <= 0) return [];
    // Position center of wall directly along sightline from ball spot to goal center!
    const t = wallDist / goalDist;
    const lineCenterX = (spotX || 0) * (1 - t);
    const spacing = TUNING.WALL_MAN_WIDTH + 0.08;
    const startOffset = -((wallCount - 1) * spacing) / 2;
    const h = heightOverride || TUNING.WALL_MAN_HEIGHT;

    const dummies = [];
    for (let i = 0; i < wallCount; i++) {
      dummies.push({
        x: lineCenterX + startOffset + i * spacing,
        y: 0,
        z: wallDist,
        halfW: TUNING.WALL_MAN_WIDTH * 0.48,
        height: h
      });
    }
    return dummies;
  }

  function buildSkillTargetsForDrill(drillId, roundIdx, goalDist) {
    if (drillId === 'drill_targets') {
      const wave = roundIdx % 4;
      const targets = [
        { id: 'tl', x: -2.85, y: 1.92, z: goalDist - 0.15, r: 0.54, pts: 300, label: '90°', hit: false, vyOsc: 0 },
        { id: 'tr', x: 2.85, y: 1.92, z: goalDist - 0.15, r: 0.54, pts: 300, label: '90°', hit: false, vyOsc: 0 },
        { id: 'bl', x: -2.65, y: 0.62, z: goalDist - 0.15, r: 0.56, pts: 180, label: 'ECK', hit: false, vyOsc: 0 },
        { id: 'br', x: 2.65, y: 0.62, z: goalDist - 0.15, r: 0.56, pts: 180, label: 'ECK', hit: false, vyOsc: 0 }
      ];
      if (wave >= 1) {
        targets.push({ id: 'top_mid', x: 0, y: 2.02, z: goalDist - 0.15, r: 0.48, pts: 400, label: 'LATTE', hit: false, vxOsc: wave >= 2 ? 1.6 : 0 });
      }
      return { targets, rings: [], iceShields: [], lowBlockers: [] };
    }

    if (drillId === 'drill_slalom') {
      const side = roundIdx % 2 === 0 ? 1 : -1;
      const rings = [
        {
          id: 'ring_1',
          x: side * 2.55,
          y: 1.48,
          z: 10.6,
          r: 0.92,
          pts: 350,
          passed: false
        }
      ];
      return { targets: [], rings, iceShields: [], lowBlockers: [] };
    }

    if (drillId === 'drill_chip') {
      // Glowing targets tucked high in goal or drop zone behind wall
      const targets = [
        { id: 'chip_c', x: 0, y: 1.85, z: goalDist - 0.2, r: 0.72, pts: 300, label: 'TOP', hit: false },
        { id: 'chip_l', x: -2.4, y: 1.55, z: goalDist - 0.2, r: 0.65, pts: 260, label: 'L', hit: false },
        { id: 'chip_r', x: 2.4, y: 1.55, z: goalDist - 0.2, r: 0.65, pts: 260, label: 'R', hit: false }
      ];
      return { targets, rings: [], iceShields: [], lowBlockers: [] };
    }

    return { targets: [], rings: [], iceShields: [], lowBlockers: [] };
  }

  function buildBossObstacles(bossCfg) {
    const iceShields = [];
    if (bossCfg.iceShields >= 1) {
      iceShields.push({ id: 'ice_l', x: -2.5, y: 1.35, z: bossCfg.goalDist - 0.35, halfW: 0.78, halfH: 0.95, intact: true });
    }
    if (bossCfg.iceShields >= 2) {
      iceShields.push({ id: 'ice_r', x: 2.5, y: 1.35, z: bossCfg.goalDist - 0.35, halfW: 0.78, halfH: 0.95, intact: true });
    }
    const lowBlockers = [];
    if (bossCfg.lowBlockers) {
      lowBlockers.push({ x: -2.6, y: 0.55, z: bossCfg.goalDist - 0.4, halfW: 0.85, height: 1.05 });
      lowBlockers.push({ x: 2.6, y: 0.55, z: bossCfg.goalDist - 0.4, halfW: 0.85, height: 1.05 });
    }
    return { targets: [], rings: [], iceShields, lowBlockers };
  }

  /* ==================== FIXED-STEP 120 HZ BALL FLIGHT SIMULATION ==================== */
  /**
   * Simulates one complete free-kick step or full trajectory (pure deterministic physics).
   * Used BOTH for live 120Hz stepping in Phaser AND for ghost aim preview + headless Node verification.
   */
  function createSimulationState(launch, stage) {
    return {
      x: launch.x,
      y: launch.y,
      z: launch.z,
      vx: launch.vx,
      vy: launch.vy,
      vz: launch.vz,
      curveAccelX: launch.curveAccelX,
      effectiveGravityY: launch.effectiveGravityY,
      isHyper: !!launch.isHyper,
      timedResult: launch.timedResult || 'normal',

      elapsed: 0,
      done: false,
      outcome: null, // 'goal' | 'top_bins' | 'saved' | 'wall' | 'post' | 'miss'
      hitWall: false,
      hitPost: false,
      shatteredIce: false,
      passedRings: 0,
      targetsHit: [],
      scoreDelta: 0,

      // Keeper state (offset naturally opposite defensive wall for clean visual read)
      gkX: typeof stage.gkStartX === 'number' ? stage.gkStartX : getKeeperStartX(stage.spotX || 0, (stage.wall || []).length),
      gkY: 0.95,
      gkZ: stage.goalDist - 0.38,
      gkDiveTargetX: 0,
      gkDiveTargetY: 1.0,
      gkDiving: false,

      trail: [{ x: launch.x, y: launch.y, z: launch.z }]
    };
  }

  function stepSimulation(sim, dt, stage, obstacles) {
    if (sim.done) return [];
    const events = [];
    const wind = Number(stage.wind) || 0;

    // 1. Apply drag + gravity + Magnus curve + alpine crosswind
    const dragFactor = Math.max(0, 1 - TUNING.AIR_DRAG_PER_SEC * dt);
    sim.vx *= dragFactor;
    sim.vz *= dragFactor;
    sim.vx += (sim.curveAccelX + wind * TUNING.WIND_ACCEL_GAIN) * dt;
    sim.vy -= sim.effectiveGravityY * dt;

    const prevX = sim.x;
    const prevY = sim.y;
    const prevZ = sim.z;

    sim.x += sim.vx * dt;
    sim.y += sim.vy * dt;
    sim.z += sim.vz * dt;
    sim.elapsed += dt;

    // Bounce off grass if very low
    if (sim.y < TUNING.BALL_RADIUS) {
      sim.y = TUNING.BALL_RADIUS;
      if (sim.vy < -1.2) {
        sim.vy = -sim.vy * 0.56;
        events.push({ type: 'bounce', x: sim.x, y: sim.y, z: sim.z });
      } else {
        sim.vy = 0;
      }
    }

    // 2. Keeper AI reaction & dive along goal line
    if (stage.keeperActive) {
      const reactSec = stage.gkReaction || 0.24;
      if (!sim.gkDiving && sim.elapsed >= reactSec) {
        sim.gkDiving = true;
        // Predict arrival at goal line from current velocity (can be fooled by heavy late curve!)
        const remT = Math.max(0.05, (stage.goalDist - sim.z) / Math.max(6, sim.vz));
        const predX = sim.x + sim.vx * remT;
        const predY = clamp(sim.y + sim.vy * remT - 0.5 * sim.effectiveGravityY * remT * remT * 0.25, 0.55, 2.05);
        sim.gkDiveTargetX = clamp(predX, -TUNING.GOAL_HALF_W + 0.55, TUNING.GOAL_HALF_W - 0.55);
        sim.gkDiveTargetY = predY;
      }
      if (sim.gkDiving) {
        const diveSpd = stage.gkDiveSpeed || 6.0;
        const dx = sim.gkDiveTargetX - sim.gkX;
        const dy = sim.gkDiveTargetY - sim.gkY;
        const dist = Math.hypot(dx, dy);
        if (dist > 0.04) {
          const step = Math.min(dist, diveSpd * dt);
          sim.gkX += (dx / dist) * step;
          sim.gkY += (dy / dist) * step;
        }
      }
    }

    // 3. Check Swerve Rings (around z ≈ 10.6)
    if (obstacles && Array.isArray(obstacles.rings)) {
      for (const ring of obstacles.rings) {
        if (!ring.passed && prevZ <= ring.z && sim.z >= ring.z) {
          const d = Math.hypot(sim.x - ring.x, sim.y - ring.y);
          if (d <= ring.r + TUNING.BALL_RADIUS) {
            ring.passed = true;
            sim.passedRings += 1;
            sim.scoreDelta += ring.pts;
            events.push({ type: 'ring', ring, x: ring.x, y: ring.y, z: ring.z });
          }
        }
      }
    }

    // 4. Check Alpine Dummy Wall (continuous Z-plane sweep prevents tunnelling!)
    if (!sim.hitWall && stage.wall && stage.wall.length > 0) {
      const wz = stage.wall[0].z;
      if (prevZ <= wz && sim.z >= wz) {
        const frac = (wz - prevZ) / Math.max(0.0001, sim.z - prevZ);
        const ix = prevX + (sim.x - prevX) * frac;
        const iy = prevY + (sim.y - prevY) * frac;
        for (const man of stage.wall) {
          if (Math.abs(ix - man.x) <= man.halfW + TUNING.BALL_RADIUS && iy <= man.height + TUNING.BALL_RADIUS) {
            sim.hitWall = true;
            sim.x = ix;
            sim.y = iy;
            sim.z = wz - 0.1;
            sim.vx = -sim.vx * 0.25 + (Math.random() - 0.5) * 3.0;
            sim.vy = Math.max(1.8, sim.vy * 0.4);
            sim.vz = -Math.abs(sim.vz) * 0.35;
            sim.outcome = 'wall';
            sim.done = true;
            events.push({ type: 'wall_hit', x: ix, y: iy, z: wz });
            return events;
          }
        }
      }
    }

    // 5. Check Low Timber Blockers & Ice Shields just in front of goal line
    if (obstacles && Array.isArray(obstacles.lowBlockers)) {
      for (const blk of obstacles.lowBlockers) {
        if (prevZ <= blk.z && sim.z >= blk.z) {
          if (Math.abs(sim.x - blk.x) <= blk.halfW + TUNING.BALL_RADIUS && sim.y <= blk.height + TUNING.BALL_RADIUS) {
            sim.vz = -Math.abs(sim.vz) * 0.42;
            sim.vy = 2.6;
            sim.outcome = 'wall';
            sim.done = true;
            events.push({ type: 'wood_hit', x: sim.x, y: sim.y, z: blk.z });
            return events;
          }
        }
      }
    }

    if (obstacles && Array.isArray(obstacles.iceShields)) {
      for (const sh of obstacles.iceShields) {
        if (sh.intact && prevZ <= sh.z && sim.z >= sh.z) {
          if (Math.abs(sim.x - sh.x) <= sh.halfW + TUNING.BALL_RADIUS && Math.abs(sim.y - sh.y) <= sh.halfH + TUNING.BALL_RADIUS) {
            sh.intact = false;
            sim.shatteredIce = true;
            events.push({ type: 'ice_shatter', shield: sh, x: sh.x, y: sh.y, z: sh.z });
            // Normal shot deflects off first impact; Hyper/Green shot punches clean through!
            if (!sim.isHyper) {
              sim.vz = -Math.abs(sim.vz) * 0.48;
              sim.outcome = 'wall';
              sim.done = true;
              return events;
            }
          }
        }
      }
    }

    // 6. Check Goalposts, Crossbar, Keeper, Skill Targets & Goal Line Crossing
    const gz = stage.goalDist;
    if (prevZ < gz && sim.z >= gz) {
      const frac = (gz - prevZ) / Math.max(0.0001, sim.z - prevZ);
      const gx = prevX + (sim.x - prevX) * frac;
      const gy = prevY + (sim.y - prevY) * frac;

      // Check Skill Targets inside goal mouth first!
      if (obstacles && Array.isArray(obstacles.targets)) {
        for (const tgt of obstacles.targets) {
          if (!tgt.hit && Math.hypot(gx - tgt.x, gy - tgt.y) <= tgt.r + TUNING.BALL_RADIUS) {
            tgt.hit = true;
            sim.targetsHit.push(tgt.id);
            sim.scoreDelta += tgt.pts;
            events.push({ type: 'target_hit', target: tgt, x: gx, y: gy, z: gz });
          }
        }
      }

      // Check Goalposts & Crossbar woodwork collision
      const nearLeftPost = Math.abs(gx - (-TUNING.GOAL_HALF_W)) <= (TUNING.POST_RADIUS + TUNING.BALL_RADIUS) && gy <= TUNING.GOAL_HEIGHT + 0.12;
      const nearRightPost = Math.abs(gx - TUNING.GOAL_HALF_W) <= (TUNING.POST_RADIUS + TUNING.BALL_RADIUS) && gy <= TUNING.GOAL_HEIGHT + 0.12;
      const nearBar = Math.abs(gx) <= TUNING.GOAL_HALF_W + 0.12 && Math.abs(gy - TUNING.GOAL_HEIGHT) <= (TUNING.POST_RADIUS + TUNING.BALL_RADIUS);

      if (nearLeftPost || nearRightPost || nearBar) {
        sim.hitPost = true;
        // Post-and-in forgiveness if slightly inside the frame!
        const insideFrame = Math.abs(gx) < TUNING.GOAL_HALF_W - 0.04 && gy < TUNING.GOAL_HEIGHT - 0.04;
        if (!insideFrame) {
          sim.vz = -Math.abs(sim.vz) * 0.55;
          sim.vx += (gx > 0 ? 3.5 : -3.5);
          sim.vy += 2.2;
          sim.outcome = 'post';
          sim.done = true;
          events.push({ type: 'post_hit', x: gx, y: gy, z: gz });
          return events;
        }
      }

      // Check Keeper Save
      if (stage.keeperActive) {
        const reachW = TUNING.GK_BASE_REACH_W;
        const reachH = TUNING.GK_BASE_REACH_H;
        const saved = Math.abs(gx - sim.gkX) <= reachW && Math.abs(gy - sim.gkY) <= reachH;
        if (saved && !(sim.isHyper && Math.hypot(gx - sim.gkX, gy - sim.gkY) > reachW * 0.58)) {
          sim.vz = -Math.abs(sim.vz) * 0.35;
          sim.vx = (gx - sim.gkX) * 6;
          sim.vy = 4.0;
          sim.outcome = 'saved';
          sim.done = true;
          events.push({ type: 'gk_save', x: gx, y: gy, z: gz });
          return events;
        }
      }

      // Check Valid Goal!
      if (Math.abs(gx) < TUNING.GOAL_HALF_W && gy > 0 && gy < TUNING.GOAL_HEIGHT) {
        const isTopBins = (Math.abs(gx) >= 2.25 && gy >= 1.48);
        sim.x = gx;
        sim.y = gy;
        sim.z = gz + 0.55;
        sim.outcome = isTopBins ? 'top_bins' : 'goal';
        sim.done = true;
        events.push({ type: 'goal', isTopBins, x: gx, y: gy, z: gz });
        return events;
      }

      // Wide or over crossbar
      sim.outcome = 'miss';
      sim.done = true;
      events.push({ type: 'miss', x: gx, y: gy, z: gz });
      return events;
    }

    if (sim.elapsed >= TUNING.MAX_FLIGHT_SEC || sim.z > gz + 3) {
      sim.outcome = 'miss';
      sim.done = true;
      events.push({ type: 'miss', x: sim.x, y: sim.y, z: sim.z });
    }

    if (sim.trail.length === 0 || Math.abs(sim.z - sim.trail[sim.trail.length - 1].z) > 0.7) {
      sim.trail.push({ x: sim.x, y: sim.y, z: sim.z });
    }

    return events;
  }

  /**
   * Generates lightweight preview dots for real-time finger-draw feedback.
   * Zero-wind pure curve arc up to `fraction` of distance (0.98 in training, 0.65 in hard bosses).
   */
  function sampleAimPreview(shotParams, spotX, goalDist, fraction) {
    const launch = buildLaunchPhysics(shotParams, spotX, goalDist, 'normal');
    const sim = createSimulationState(launch, { goalDist, wind: 0, wall: [], keeperActive: false });
    const dots = [];
    const maxZ = goalDist * clamp(fraction || 0.96, 0.35, 1.0);
    const stepDt = 1 / 60;
    for (let i = 0; i < 80; i++) {
      stepSimulation(sim, stepDt, { goalDist, wind: 0, wall: [], keeperActive: false }, null);
      if (i % 2 === 0) dots.push({ x: sim.x, y: sim.y, z: sim.z });
      if (sim.z >= maxZ || sim.done) break;
    }
    return dots;
  }

  function evaluateSkillMedal(drill, score) {
    if (!drill || !drill.medals) return null;
    if (score >= drill.medals.adler) return 'ADLER';
    if (score >= drill.medals.gold) return 'GOLD';
    if (score >= drill.medals.silver) return 'SILBER';
    if (score >= drill.medals.bronze) return 'BRONZE';
    return 'KEINE';
  }

  return {
    TUNING,
    BOSS_LEVELS,
    SKILL_DRILLS,
    clamp,
    getKeeperStartX,
    createViewportCamera,
    projectWorld,
    screenToGoalPlane,
    decodeSwipePath,
    buildLaunchPhysics,
    buildWallFormation,
    buildSkillTargetsForDrill,
    buildBossObstacles,
    createSimulationState,
    stepSimulation,
    sampleAimPreview,
    evaluateSkillMedal
  };
}));
