/* ==========================================================================
   CONNOR FC — ADLER-HÖHENLAGER ARCADE ENGINE (60fps HTML5 Canvas 2D)
   Theme: Alpine Dusk Mountain Pitch (2.962m Floodlit High-Altitude Camp)
   Stage 1: Gipfel-Sprint (Alpine ridge hurdle & slide-tackle runner)
   Stage 2: Torjäger-Finale (3D-perspective swipe-curve mountain pass shootout)
   ========================================================================== */
(function () {
  'use strict';

  const KIT_PALETTES = {
    'sge-home': { primary: '#121518', stripe: '#e1000f', shorts: '#0c0e10', socks: '#e1000f', num: '#ffffff' },
    'sge-away': { primary: '#f5f5f0', stripe: '#e1000f', shorts: '#f5f5f0', socks: '#121518', num: '#121518' },
    'sge-euro': { primary: '#101316', stripe: '#f59e0b', shorts: '#101316', socks: '#f59e0b', num: '#f59e0b' },
    'sge-keeper': { primary: '#146c43', stripe: '#22c55e', shorts: '#0d3b26', socks: '#22c55e', num: '#ffffff' },
    'sge-retro': { primary: '#e1000f', stripe: '#121518', shorts: '#f5f5f0', socks: '#121518', num: '#ffffff' }
  };

  const BALL_PALETTES = {
    'classic': { base: '#faf7f0', patch: '#13181b', glow: 'rgba(250,247,240,0.25)' },
    'crimson': { base: '#fff1f2', patch: '#e1000f', glow: 'rgba(225,0,15,0.45)' },
    'gold': { base: '#fef3c7', patch: '#d97706', glow: 'rgba(245,158,11,0.55)' }
  };

  class AdlerArcadeGame {
    constructor(canvas, callbacks) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.cb = callbacks || {};
      this.width = 860;
      this.height = 480;
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.scale = 1;

      this.lang = 'de';
      this.kitId = 'sge-home';
      this.ballId = 'classic';
      this.difficulty = 1;

      this.phase = 'idle';
      this.rafId = null;
      this.lastTs = 0;

      this.runCoins = 0;
      this.runGoals = 0;
      this.runScore = 0;
      this.shotsRemaining = 3;
      this.shotsTotal = 3;
      this.hearts = 3;

      this.runnerDist = 0;
      this.runnerTarget = 1000;
      this.runnerSpeed = 355;
      this.groundY = 394;
      this.player = { x: 148, y: 394, vy: 0, jumps: 0, invuln: 0, anim: 0 };
      this.obstacles = [];
      this.pickups = [];
      this.particles = [];
      this.nextObstacleAt = 420;
      this.nextPickupAt = 280;
      this.bannerText = '';
      this.bannerTimer = 0;

      this.goalRect = { x: 200, y: 110, w: 460, h: 194 };
      this.keeper = {
        x: 430, y: 230, targetX: 430, targetY: 230,
        diving: false, diveDir: 0, swayPhase: 0
      };
      this.targetRing = { x: 258, y: 154, r: 34, side: 1 };
      this.shotBall = this.makeFreshShotBall();
      this.swipe = { active: false, sx: 0, sy: 0, cx: 0, cy: 0, t0: 0, midX: 0 };
      this.netRipple = 0;
      this.transitionTimer = 0;

      this.bindEvents();
      this.resize();
      this.drawFrame(0);
    }

    makeFreshShotBall() {
      return {
        x: 430, y: 422, z: 0,
        vx: 0, vy: 0, vz: 0, curveX: 0,
        moving: false, resolved: false, outcome: '', spin: 0, resolveTimer: 0
      };
    }

    setConfig(opts) {
      if (opts.lang) this.lang = opts.lang;
      if (opts.kitId && KIT_PALETTES[opts.kitId]) this.kitId = opts.kitId;
      if (opts.ballId && BALL_PALETTES[opts.ballId]) this.ballId = opts.ballId;
      if (typeof opts.difficulty === 'number') this.difficulty = opts.difficulty;
      if (this.phase === 'idle' || this.phase === 'summary') {
        this.drawFrame(0);
      }
    }

    t(de, en) {
      return this.lang === 'en' ? en : de;
    }

    resize() {
      const rect = this.canvas.getBoundingClientRect();
      const w = Math.max(320, Math.round(rect.width || 860));
      const h = Math.round(w * (480 / 860));
      this.canvas.width = Math.round(w * this.dpr);
      this.canvas.height = Math.round(h * this.dpr);
      this.scale = w / 860;
      if (this.phase === 'idle' || this.phase === 'summary') {
        this.drawFrame(0);
      }
    }

    toLogicalCoords(clientX, clientY) {
      const rect = this.canvas.getBoundingClientRect();
      const scaleX = 860 / (rect.width || 860);
      const scaleY = 480 / (rect.height || 480);
      return {
        x: (clientX - rect.left) * scaleX,
        y: (clientY - rect.top) * scaleY
      };
    }

    bindEvents() {
      window.addEventListener('resize', () => this.resize());

      const onDown = (clientX, clientY, ev) => {
        const pt = this.toLogicalCoords(clientX, clientY);
        if (this.phase === 'runner') {
          if (ev) ev.preventDefault();
          this.triggerJump();
        } else if (this.phase === 'shootout') {
          if (ev) ev.preventDefault();
          if (!this.shotBall.moving && !this.shotBall.resolved) {
            this.swipe.active = true;
            this.swipe.sx = pt.x;
            this.swipe.sy = pt.y;
            this.swipe.cx = pt.x;
            this.swipe.cy = pt.y;
            this.swipe.midX = pt.x;
            this.swipe.t0 = performance.now();
          }
        } else if (this.phase === 'idle' || this.phase === 'summary') {
          if (pt.x >= 250 && pt.x <= 610 && pt.y >= 274 && pt.y <= 360) {
            if (ev) ev.preventDefault();
            if (this.cb.onRequestStart) this.cb.onRequestStart();
          }
        }
      };

      const onMove = (clientX, clientY, ev) => {
        if (!this.swipe.active) return;
        if (ev) ev.preventDefault();
        const pt = this.toLogicalCoords(clientX, clientY);
        this.swipe.midX = this.swipe.midX * 0.75 + pt.x * 0.25;
        this.swipe.cx = pt.x;
        this.swipe.cy = pt.y;
      };

      const onUp = (ev) => {
        if (!this.swipe.active) return;
        if (ev) ev.preventDefault();
        this.swipe.active = false;
        this.launchSwipeShot();
      };

      this.canvas.addEventListener('pointerdown', (e) => {
        if (this.canvas.setPointerCapture) this.canvas.setPointerCapture(e.pointerId);
        onDown(e.clientX, e.clientY, e);
      }, { passive: false });

      this.canvas.addEventListener('pointermove', (e) => onMove(e.clientX, e.clientY, e), { passive: false });
      this.canvas.addEventListener('pointerup', (e) => onUp(e), { passive: false });
      this.canvas.addEventListener('pointercancel', (e) => onUp(e), { passive: false });

      window.addEventListener('keydown', (e) => {
        if (this.phase === 'runner' && (e.code === 'Space' || e.code === 'ArrowUp')) {
          e.preventDefault();
          this.triggerJump();
        }
      });
    }

    startNewRun() {
      this.runCoins = 0;
      this.runGoals = 0;
      this.runScore = 0;
      this.shotsTotal = 3;
      this.shotsRemaining = 3;
      this.hearts = 3;

      this.runnerDist = 0;
      this.runnerSpeed = 355;
      this.player = { x: 148, y: this.groundY, vy: 0, jumps: 0, invuln: 0, anim: 0 };
      this.obstacles = [];
      this.pickups = [];
      this.particles = [];
      this.nextObstacleAt = 430;
      this.nextPickupAt = 270;

      this.phase = 'runner';
      this.showBanner(this.t('Etappe 1 · Gipfel-Sprint zum Strafraum', 'Stage 1 · Alpine Sprint to the Box'), 1.7);
      this.emitHud();

      if (!this.rafId) {
        this.lastTs = performance.now();
        const loop = (ts) => {
          const dt = Math.min(0.05, Math.max(0.001, (ts - this.lastTs) / 1000));
          this.lastTs = ts;
          this.update(dt);
          this.drawFrame(dt);
          if (this.phase !== 'idle' && this.phase !== 'summary') {
            this.rafId = requestAnimationFrame(loop);
          } else {
            this.rafId = null;
          }
        };
        this.rafId = requestAnimationFrame(loop);
      }
    }

    showBanner(txt, sec) {
      this.bannerText = txt;
      this.bannerTimer = sec || 1.4;
    }

    triggerJump() {
      if (this.player.jumps < 2) {
        this.player.vy = this.player.jumps === 0 ? -620 : -540;
        this.player.jumps += 1;
        this.spawnSparks(this.player.x, this.player.y, this.player.jumps === 2 ? '#f59e0b' : '#faf7f0', 9);
        if (this.cb.onSfx) this.cb.onSfx('jump');
      }
    }

    launchSwipeShot() {
      const dx = this.swipe.cx - this.swipe.sx;
      const dy = this.swipe.cy - this.swipe.sy;
      const dist = Math.hypot(dx, dy);
      if (dist < 28 || dy > -18) {
        this.showBanner(this.t('Vom Ball nach oben Richtung Tor wischen', 'Swipe upward from the ball toward the goal'), 1.1);
        return;
      }

      const elapsed = Math.max(60, Math.min(450, performance.now() - this.swipe.t0));
      const speedFactor = Math.min(1.35, Math.max(0.8, (dist / elapsed) * 0.9));

      let rawAimX, rawAimY;
      if (this.swipe.cy <= this.goalRect.y + this.goalRect.h + 10) {
        rawAimX = this.swipe.cx;
        rawAimY = this.swipe.cy;
      } else {
        const proj = Math.min(2.35, 225 / Math.max(55, -dy));
        rawAimX = 430 + dx * proj * 0.85;
        rawAimY = 422 + dy * proj;
      }
      const aimX = Math.max(135, Math.min(725, rawAimX));
      const aimY = Math.max(82, Math.min(302, rawAimY));

      const curveDelta = (this.swipe.cx - this.swipe.midX) * 1.35;
      const flightDuration = 0.64 / speedFactor;
      this.shotBall.moving = true;
      this.shotBall.vz = 1 / flightDuration;
      this.shotBall.targetX = aimX;
      this.shotBall.targetY = aimY;
      this.shotBall.curveX = Math.max(-110, Math.min(110, curveDelta));
      this.shotBall.spin = this.shotBall.curveX * 0.12;

      const guessWrongWay = Math.random() < 0.35;
      const keeperSpread = 190 - this.difficulty * 14;
      const baseGuessX = guessWrongWay ? (860 - aimX) : (aimX + (Math.random() - 0.5) * keeperSpread - this.shotBall.curveX * 0.55);
      this.keeper.diving = true;
      this.keeper.targetX = Math.max(this.goalRect.x + 58, Math.min(this.goalRect.x + this.goalRect.w - 58, baseGuessX));
      this.keeper.targetY = Math.max(this.goalRect.y + 62, Math.min(this.goalRect.y + this.goalRect.h - 30, aimY + 22 + (Math.random() - 0.4) * 65));
      this.keeper.diveDir = this.keeper.targetX < this.keeper.x ? -1 : 1;

      if (this.cb.onSfx) this.cb.onSfx('kick');
    }

    spawnSparks(x, y, color, count) {
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 60 + Math.random() * 190;
        this.particles.push({
          x, y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 60,
          life: 0.45 + Math.random() * 0.35,
          maxLife: 0.8,
          color,
          size: 3 + Math.random() * 3.5
        });
      }
    }

    update(dt) {
      if (this.bannerTimer > 0) this.bannerTimer = Math.max(0, this.bannerTimer - dt);

      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 380 * dt;
        p.life -= dt;
        if (p.life <= 0) this.particles.splice(i, 1);
      }

      if (this.phase === 'runner') {
        this.updateRunner(dt);
      } else if (this.phase === 'transition') {
        this.transitionTimer -= dt;
        if (this.transitionTimer <= 0) this.enterShootout();
      } else if (this.phase === 'shootout') {
        this.updateShootout(dt);
      }
    }

    updateRunner(dt) {
      const spd = this.runnerSpeed;
      this.runnerDist += spd * dt * 0.115;
      this.runnerSpeed = Math.min(460, this.runnerSpeed + dt * 4.5);
      this.player.anim += dt * 11;
      if (this.player.invuln > 0) this.player.invuln = Math.max(0, this.player.invuln - dt);

      this.player.vy += 1550 * dt;
      this.player.y += this.player.vy * dt;
      if (this.player.y >= this.groundY) {
        this.player.y = this.groundY;
        this.player.vy = 0;
        this.player.jumps = 0;
      }

      this.nextObstacleAt -= spd * dt;
      if (this.nextObstacleAt <= 0 && this.runnerDist < this.runnerTarget - 90) {
        const roll = Math.random();
        const kind = roll < 0.45 ? 'tackle' : (roll < 0.78 ? 'hurdle' : 'highcone');
        this.obstacles.push({
          x: 910,
          y: this.groundY,
          w: kind === 'tackle' ? 54 : 34,
          h: kind === 'highcone' ? 76 : (kind === 'hurdle' ? 54 : 36),
          kind,
          passed: false
        });
        this.nextObstacleAt = 250 + Math.random() * 185;
      }

      this.nextPickupAt -= spd * dt;
      if (this.nextPickupAt <= 0 && this.runnerDist < this.runnerTarget - 60) {
        const isBonusShot = Math.random() < 0.24 && this.shotsTotal < 6;
        this.pickups.push({
          x: 920,
          y: this.groundY - (65 + Math.random() * 95),
          r: 17,
          kind: isBonusShot ? 'shot' : 'coin',
          bob: Math.random() * 6.28
        });
        this.nextPickupAt = 175 + Math.random() * 140;
      }

      for (let i = this.obstacles.length - 1; i >= 0; i--) {
        const ob = this.obstacles[i];
        ob.x -= spd * dt;

        if (!ob.passed && ob.x + ob.w < this.player.x - 18) {
          ob.passed = true;
          this.runScore += 25;
        }

        const px1 = this.player.x - 16, px2 = this.player.x + 16;
        const py1 = this.player.y - 54, py2 = this.player.y - 4;
        const ox1 = ob.x - ob.w * 0.45, ox2 = ob.x + ob.w * 0.45;
        const oy1 = ob.y - ob.h, oy2 = ob.y;

        if (this.player.invuln <= 0 && px2 > ox1 && px1 < ox2 && py2 > oy1 && py1 < oy2) {
          this.player.invuln = 1.15;
          this.hearts = Math.max(0, this.hearts - 1);
          this.runnerSpeed = Math.max(300, this.runnerSpeed - 45);
          this.spawnSparks(this.player.x, this.player.y - 25, '#e1000f', 16);
          this.showBanner(this.t('Grätsche — weiter auf Kurs!', 'Slide tackle — keep climbing!'), 0.9);
          if (this.cb.onSfx) this.cb.onSfx('whistle');
          this.emitHud();
        }

        if (ob.x < -80) this.obstacles.splice(i, 1);
      }

      for (let i = this.pickups.length - 1; i >= 0; i--) {
        const pk = this.pickups[i];
        pk.x -= spd * dt;
        pk.bob += dt * 5;
        const py = pk.y + Math.sin(pk.bob) * 6;
        const dist = Math.hypot(pk.x - this.player.x, py - (this.player.y - 34));
        if (dist < 38) {
          if (pk.kind === 'shot') {
            this.shotsTotal = Math.min(6, this.shotsTotal + 1);
            this.shotsRemaining = this.shotsTotal;
            this.runScore += 100;
            this.spawnSparks(pk.x, py, '#38bdf8', 16);
            this.showBanner(this.t('+1 Bonus-Schuss gesichert', '+1 Bonus Shot banked'), 1.0);
          } else {
            this.runCoins += 5;
            this.runScore += 40;
            this.spawnSparks(pk.x, py, '#f59e0b', 12);
          }
          if (this.cb.onSfx) this.cb.onSfx('coin');
          this.pickups.splice(i, 1);
          this.emitHud();
          continue;
        }
        if (pk.x < -50) this.pickups.splice(i, 1);
      }

      if (this.runnerDist >= this.runnerTarget) {
        if (this.hearts === 3) {
          this.shotsTotal = Math.min(6, this.shotsTotal + 1);
          this.shotsRemaining = this.shotsTotal;
          this.runCoins += 15;
        }
        this.phase = 'transition';
        this.transitionTimer = 1.35;
        this.showBanner(this.t('Gipfel-Strafraum erreicht · Finale!', 'Summit Box Reached · Shootout!'), 1.35);
        if (this.cb.onSfx) this.cb.onSfx('goal');
        this.emitHud();
      }
    }

    enterShootout() {
      this.phase = 'shootout';
      this.shotsRemaining = this.shotsTotal;
      this.resetNextShot();
      this.showBanner(this.t('Wische vom Ball in den Torwinkel', 'Swipe from the ball into the corner'), 1.8);
      this.emitHud();
    }

    resetNextShot() {
      this.shotBall = this.makeFreshShotBall();
      this.keeper.diving = false;
      this.keeper.x = 430;
      this.keeper.y = 228;
      this.targetRing.side = this.targetRing.side * -1;
      this.targetRing.x = this.targetRing.side < 0 ? (this.goalRect.x + 56) : (this.goalRect.x + this.goalRect.w - 56);
      this.targetRing.y = this.goalRect.y + 46;
    }

    updateShootout(dt) {
      if (this.netRipple > 0) this.netRipple = Math.max(0, this.netRipple - dt * 1.8);

      if (!this.keeper.diving) {
        this.keeper.swayPhase += dt * (2.6 + this.difficulty * 0.25);
        this.keeper.x = 430 + Math.sin(this.keeper.swayPhase) * 68;
        this.keeper.y = 228 + Math.abs(Math.cos(this.keeper.swayPhase * 2)) * 6;
      } else {
        const lerp = Math.min(1, dt * (6.2 + this.difficulty * 0.55));
        this.keeper.x += (this.keeper.targetX - this.keeper.x) * lerp;
        this.keeper.y += (this.keeper.targetY - this.keeper.y) * lerp;
      }

      if (this.shotBall.moving) {
        this.shotBall.z = Math.min(1, this.shotBall.z + this.shotBall.vz * dt);
        const z = this.shotBall.z;
        const curveOffset = Math.sin(z * Math.PI) * this.shotBall.curveX;
        const loftOffset = -Math.sin(z * Math.PI) * 58;
        this.shotBall.x = 430 + (this.shotBall.targetX - 430) * z + curveOffset * z;
        this.shotBall.y = 422 + (this.shotBall.targetY - 422) * z + loftOffset;

        if (z >= 1) {
          this.resolveShotAtGoalLine();
        }
      } else if (this.shotBall.resolved) {
        this.shotBall.resolveTimer -= dt;
        if (this.shotBall.resolveTimer <= 0) {
          this.shotsRemaining -= 1;
          this.emitHud();
          if (this.shotsRemaining > 0) {
            this.resetNextShot();
          } else {
            this.finishRun();
          }
        }
      }
    }

    resolveShotAtGoalLine() {
      this.shotBall.moving = false;
      this.shotBall.resolved = true;
      this.shotBall.resolveTimer = 1.25;

      const bx = this.shotBall.x;
      const by = this.shotBall.y;
      const g = this.goalRect;

      const nearLeftPost = Math.abs(bx - g.x) < 13 && by >= g.y - 10 && by <= g.y + g.h;
      const nearRightPost = Math.abs(bx - (g.x + g.w)) < 13 && by >= g.y - 10 && by <= g.y + g.h;
      const nearCrossbar = Math.abs(by - g.y) < 13 && bx >= g.x - 10 && bx <= g.x + g.w + 10;

      if (nearLeftPost || nearRightPost || nearCrossbar) {
        this.shotBall.outcome = 'post';
        this.spawnSparks(bx, by, '#faf7f0', 20);
        this.showBanner(this.t('Aluminium! Pfosten / Latte!', 'Crossbar / Post Clang!'), 1.2);
        if (this.cb.onSfx) this.cb.onSfx('whistle');
        return;
      }

      const insideGoal = bx > g.x + 8 && bx < g.x + g.w - 8 && by > g.y + 8 && by < g.y + g.h + 6;
      if (!insideGoal) {
        this.shotBall.outcome = 'miss';
        this.showBanner(this.t('Knapp am Gebirgstor vorbei', 'Just wide of the frame'), 1.2);
        if (this.cb.onSfx) this.cb.onSfx('whistle');
        return;
      }

      const kx = this.keeper.x;
      const ky = this.keeper.y;
      const hitKeeper = Math.abs(bx - kx) < 36 && Math.abs(by - ky) < 44;
      if (hitKeeper) {
        this.shotBall.outcome = 'saved';
        this.spawnSparks(bx, by, '#f59e0b', 14);
        this.showBanner(this.t('Glanzparade! Zieh höher in den Winkel', 'Keeper save! Aim higher into the corner'), 1.2);
        if (this.cb.onSfx) this.cb.onSfx('whistle');
        return;
      }

      const hitTopBins = Math.hypot(bx - this.targetRing.x, by - this.targetRing.y) <= this.targetRing.r + 14;
      this.shotBall.outcome = hitTopBins ? 'topbins' : 'goal';
      this.netRipple = 1.0;
      this.runGoals += 1;
      const coinAward = hitTopBins ? 30 : 15;
      const scoreAward = hitTopBins ? 300 : 150;
      this.runCoins += coinAward;
      this.runScore += scoreAward;

      this.spawnSparks(bx, by, '#e1000f', 24);
      this.spawnSparks(bx, by, '#faf7f0', 18);
      if (hitTopBins) {
        this.spawnSparks(bx, by, '#f59e0b', 22);
        this.showBanner(this.t('Gipfel-Traumtor in den Winkel · ×2 Bonus!', 'Alpine Top-Bins Screamer · ×2 Bonus!'), 1.25);
      } else {
        this.showBanner(this.t('Tor für Connor FC!', 'Goal for Connor FC!'), 1.25);
      }
      if (this.cb.onSfx) this.cb.onSfx('goal');
      this.emitHud();
    }

    finishRun() {
      this.phase = 'summary';
      if (this.cb.onRunComplete) {
        this.cb.onRunComplete({
          goals: this.runGoals,
          coins: this.runCoins,
          score: this.runScore,
          shotsTotal: this.shotsTotal
        });
      }
      this.drawFrame(0);
    }

    emitHud() {
      if (this.cb.onHudUpdate) {
        this.cb.onHudUpdate({
          phase: this.phase,
          coins: this.runCoins,
          goals: this.runGoals,
          score: this.runScore,
          hearts: this.hearts,
          shotsRemaining: this.shotsRemaining,
          shotsTotal: this.shotsTotal,
          progress: Math.min(1, this.runnerDist / this.runnerTarget)
        });
      }
    }

    /* ==================== ALPINE DUSK RENDERING ==================== */
    drawAlpineBackdrop(ctx, parallaxX, horizonY) {
      // Crisp Alpine Dusk Sky (No purple blobs — clean slate-pine twilight)
      const sky = ctx.createLinearGradient(0, 0, 0, horizonY);
      sky.addColorStop(0, '#0c1114');
      sky.addColorStop(0.62, '#162026');
      sky.addColorStop(1, '#202e35');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, 860, horizonY);

      // Subtle topographic elevation arcs in sky
      ctx.strokeStyle = 'rgba(250, 247, 240, 0.04)';
      ctx.lineWidth = 1;
      for (let r = 140; r <= 500; r += 60) {
        ctx.beginPath();
        ctx.arc(680, 70, r, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Far Snow-Capped Alpine Peaks (Zugspitze / Ridge silhouette)
      const farShift = (parallaxX * 0.18) % 860;
      for (let pass = -1; pass <= 1; pass++) {
        const ox = pass * 860 - farShift;
        ctx.fillStyle = '#1b272e';
        ctx.beginPath();
        ctx.moveTo(ox, horizonY);
        ctx.lineTo(ox + 110, horizonY - 128);
        ctx.lineTo(ox + 225, horizonY - 72);
        ctx.lineTo(ox + 370, horizonY - 168);
        ctx.lineTo(ox + 510, horizonY - 88);
        ctx.lineTo(ox + 665, horizonY - 152);
        ctx.lineTo(ox + 790, horizonY - 94);
        ctx.lineTo(ox + 860, horizonY);
        ctx.closePath();
        ctx.fill();

        // Crisp snow ridges on sunlit left slopes
        ctx.fillStyle = 'rgba(242, 239, 233, 0.22)';
        ctx.beginPath();
        ctx.moveTo(ox + 370, horizonY - 168);
        ctx.lineTo(ox + 328, horizonY - 126);
        ctx.lineTo(ox + 358, horizonY - 122);
        ctx.lineTo(ox + 382, horizonY - 140);
        ctx.closePath();
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(ox + 665, horizonY - 152);
        ctx.lineTo(ox + 626, horizonY - 114);
        ctx.lineTo(ox + 655, horizonY - 110);
        ctx.lineTo(ox + 678, horizonY - 128);
        ctx.closePath();
        ctx.fill();
      }

      // Near Pine Forest Treeline Silhouette
      const treeShift = (parallaxX * 0.55) % 360;
      ctx.fillStyle = '#0f1c18';
      ctx.fillRect(0, horizonY - 22, 860, 24);
      for (let x = -360; x < 1220; x += 28) {
        const tx = x - treeShift;
        const th = 26 + ((Math.abs(x) * 13) % 22);
        ctx.beginPath();
        ctx.moveTo(tx, horizonY - 14);
        ctx.lineTo(tx + 11, horizonY - 14 - th);
        ctx.lineTo(tx + 22, horizonY - 14);
        ctx.closePath();
        ctx.fill();
      }
    }

    drawFrame() {
      const ctx = this.ctx;
      ctx.save();
      ctx.scale(this.dpr * this.scale, this.dpr * this.scale);

      if (this.phase === 'shootout') {
        this.drawShootoutScene(ctx);
      } else {
        this.drawRunnerScene(ctx);
      }

      for (const p of this.particles) {
        ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Switch-style Cartridge HUD Toast Banner
      if (this.bannerTimer > 0 && this.bannerText) {
        ctx.save();
        ctx.fillStyle = '#13181b';
        this.roundRect(ctx, 190, 20, 480, 42, 10);
        ctx.fill();
        ctx.strokeStyle = '#e1000f';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = '#faf7f0';
        ctx.font = '700 16px "Chakra Petch", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(this.bannerText, 430, 46);
        ctx.restore();
      }

      if (this.phase === 'idle') {
        this.drawOverlayCard(
          ctx,
          this.t('Gipfel-Sprint & Torjäger', 'Alpine Sprint & Striker'),
          this.t('Etappe 1: Höhen-Sprint zum 16er  ·  Etappe 2: Wisch-Abschluss ins Gebirgstor', 'Stage 1: Ridge Sprint to the Box  ·  Stage 2: Swipe-Curve Striker Finale'),
          this.t('[A]  Lauf starten  (1 Token)', '[A]  Start Match Run  (1 Token)')
        );
      } else if (this.phase === 'summary') {
        this.drawOverlayCard(
          ctx,
          this.t('Abpfiff auf 2.962 m!', 'Full Time at 2,962 m!'),
          this.t(
            `Tore: ${this.runGoals}/${this.shotsTotal}   ·   Münzen: +${this.runCoins}   ·   Score: ${this.runScore}`,
            `Goals: ${this.runGoals}/${this.shotsTotal}   ·   Coins: +${this.runCoins}   ·   Score: ${this.runScore}`
          ),
          this.t('[A]  Neuer Lauf  (1 Token)', '[A]  Run Again  (1 Token)')
        );
      }

      ctx.restore();
    }

    drawRunnerScene(ctx) {
      this.drawAlpineBackdrop(ctx, this.runnerDist * 3.2, 260);

      // Timber & Eintracht Perimeter Barrier
      ctx.fillStyle = '#13181b';
      ctx.fillRect(0, 256, 860, 22);
      ctx.fillStyle = '#e1000f';
      ctx.fillRect(0, 256, 860, 3);
      ctx.font = '700 11px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      const boardOffset = (this.runnerDist * 4.5) % 310;
      for (let x = -310; x < 1170; x += 310) {
        ctx.fillStyle = '#e1000f';
        ctx.fillRect(x - boardOffset, 261, 8, 13);
        ctx.fillStyle = '#d6d3cb';
        ctx.fillText('CONNOR FC  //  HÖHENLAGER 2.962 M', x - boardOffset + 18, 271);
      }

      // Crisp Alpine Pitch Turf
      const turfScroll = (this.runnerDist * 8.5) % 120;
      for (let x = -120; x < 980; x += 60) {
        const even = Math.floor((x + 120) / 60) % 2 === 0;
        ctx.fillStyle = even ? '#185a37' : '#144d2f';
        ctx.fillRect(x - turfScroll, 278, 60, 202);
      }
      ctx.fillStyle = 'rgba(250, 247, 240, 0.78)';
      ctx.fillRect(0, 396, 860, 3);

      // Elevation Distance Gauge
      if (this.phase === 'runner') {
        const pct = Math.min(1, this.runnerDist / this.runnerTarget);
        ctx.fillStyle = '#13181b';
        this.roundRect(ctx, 22, 18, 216, 30, 8);
        ctx.fill();
        ctx.strokeStyle = '#2e3940';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.fillStyle = '#e1000f';
        this.roundRect(ctx, 26, 22, Math.max(12, 208 * pct), 22, 5);
        ctx.fill();
        ctx.fillStyle = '#faf7f0';
        ctx.font = '700 12px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`${Math.round(pct * 100)} m / 100 m`, 130, 37);

        ctx.fillStyle = 'rgba(19, 24, 27, 0.85)';
        this.roundRect(ctx, 636, 434, 204, 30, 8);
        ctx.fill();
        ctx.fillStyle = '#faf7f0';
        ctx.font = '600 12px "Chakra Petch", sans-serif';
        ctx.fillText(this.t('Tippen = Sprung · 2× = Doppelsprung', 'Tap = Jump · 2× = Double Jump'), 738, 453);
      }

      // Vector Pickups (Zero Raw Emojis!)
      for (const pk of this.pickups) {
        const py = pk.y + Math.sin(pk.bob) * 6;
        ctx.save();
        if (pk.kind === 'shot') {
          ctx.fillStyle = '#e1000f';
          ctx.beginPath(); ctx.arc(pk.x, py, 16, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = '#faf7f0'; ctx.lineWidth = 2; ctx.stroke();
          ctx.fillStyle = '#faf7f0';
          ctx.font = '800 11px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.fillText('+1S', pk.x, py + 4);
        } else {
          ctx.fillStyle = '#f59e0b';
          ctx.beginPath(); ctx.arc(pk.x, py, 13, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = '#fef3c7'; ctx.lineWidth = 2; ctx.stroke();
          // Crisp geometric diamond mark inside coin
          ctx.fillStyle = '#78350f';
          ctx.beginPath();
          ctx.moveTo(pk.x, py - 6);
          ctx.lineTo(pk.x + 6, py);
          ctx.lineTo(pk.x, py + 6);
          ctx.lineTo(pk.x - 6, py);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }

      // Obstacles
      for (const ob of this.obstacles) {
        ctx.save();
        if (ob.kind === 'tackle') {
          ctx.fillStyle = '#1e3a8a';
          this.roundRect(ctx, ob.x - 24, ob.y - 24, 48, 20, 7);
          ctx.fill();
          ctx.fillStyle = '#fed7aa';
          ctx.beginPath(); ctx.arc(ob.x + 18, ob.y - 26, 9, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#e1000f';
          ctx.fillRect(ob.x - 32, ob.y - 14, 14, 10);
        } else {
          // Alpine Slalom / Timber Gate Hurdle
          ctx.fillStyle = '#d6d3cb';
          ctx.fillRect(ob.x - 14, ob.y - ob.h, 5, ob.h);
          ctx.fillRect(ob.x + 9, ob.y - ob.h, 5, ob.h);
          ctx.fillStyle = '#e1000f';
          ctx.fillRect(ob.x - 16, ob.y - ob.h, 32, 11);
          ctx.fillStyle = '#faf7f0';
          ctx.fillRect(ob.x - 5, ob.y - ob.h, 10, 11);
        }
        ctx.restore();
      }

      this.drawRunnerPlayer(ctx);
    }

    drawRunnerPlayer(ctx) {
      const p = this.player;
      if (p.invuln > 0 && Math.floor(p.invuln * 14) % 2 === 0) return;

      const kit = KIT_PALETTES[this.kitId] || KIT_PALETTES['sge-home'];
      const ballPal = BALL_PALETTES[this.ballId] || BALL_PALETTES['classic'];
      const stride = p.y < this.groundY - 2 ? 0.9 : Math.sin(p.anim) * 11;

      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.beginPath();
      ctx.ellipse(p.x, this.groundY + 3, Math.max(10, 22 - (this.groundY - p.y) * 0.08), 5, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = kit.socks;
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(p.x - 4, p.y - 22);
      ctx.lineTo(p.x - 4 - stride, p.y - 4);
      ctx.moveTo(p.x + 5, p.y - 22);
      ctx.lineTo(p.x + 5 + stride, p.y - 4);
      ctx.stroke();

      ctx.fillStyle = kit.shorts;
      this.roundRect(ctx, p.x - 13, p.y - 33, 26, 13, 4);
      ctx.fill();

      ctx.fillStyle = kit.primary;
      this.roundRect(ctx, p.x - 14, p.y - 58, 28, 27, 6);
      ctx.fill();
      ctx.fillStyle = kit.stripe;
      ctx.fillRect(p.x - 9, p.y - 57, 6, 25);
      ctx.fillRect(p.x + 3, p.y - 57, 6, 25);

      ctx.fillStyle = '#fed7aa';
      ctx.beginPath();
      ctx.arc(p.x + 2, p.y - 69, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#3b1d0a';
      ctx.beginPath();
      ctx.arc(p.x, p.y - 73, 10.5, Math.PI * 0.95, Math.PI * 2.05);
      ctx.fill();

      const bx = p.x + 28 + Math.cos(p.anim) * 4;
      const by = Math.min(this.groundY - 9, p.y - 9);
      ctx.fillStyle = ballPal.base;
      ctx.beginPath(); ctx.arc(bx, by, 10, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#13181b'; ctx.lineWidth = 1.8; ctx.stroke();
      ctx.fillStyle = ballPal.patch;
      ctx.beginPath(); ctx.arc(bx + 2, by - 2, 3.5, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    drawShootoutScene(ctx) {
      this.drawAlpineBackdrop(ctx, 180, 268);

      // Perimeter Board
      ctx.fillStyle = '#13181b';
      ctx.fillRect(0, 262, 860, 28);
      ctx.fillStyle = '#e1000f';
      ctx.fillRect(0, 262, 860, 3);
      ctx.fillStyle = '#faf7f0';
      ctx.font = '700 12px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('CONNOR FC  //  ADLER-GIPFEL 2.962 M  //  TORJÄGER-FINALE', 430, 281);

      // Alpine Turf Penalty Box
      const grass = ctx.createLinearGradient(0, 290, 0, 480);
      grass.addColorStop(0, '#144d2f');
      grass.addColorStop(1, '#185a37');
      ctx.fillStyle = grass;
      ctx.fillRect(0, 290, 860, 190);

      ctx.strokeStyle = 'rgba(250, 247, 240, 0.72)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, 304); ctx.lineTo(860, 304);
      ctx.moveTo(185, 304); ctx.lineTo(90, 480);
      ctx.moveTo(675, 304); ctx.lineTo(770, 480);
      ctx.stroke();

      // Goal Net
      const g = this.goalRect;
      ctx.save();
      ctx.fillStyle = 'rgba(250, 247, 240, 0.06)';
      ctx.fillRect(g.x, g.y, g.w, g.h);
      ctx.strokeStyle = 'rgba(250, 247, 240, 0.22)';
      ctx.lineWidth = 1;
      const ripple = Math.sin(this.netRipple * 18) * this.netRipple * 8;
      for (let x = g.x; x <= g.x + g.w; x += 20) {
        ctx.beginPath();
        ctx.moveTo(x, g.y);
        ctx.quadraticCurveTo(x + ripple, g.y + g.h * 0.5, x, g.y + g.h);
        ctx.stroke();
      }
      for (let y = g.y; y <= g.y + g.h; y += 20) {
        ctx.beginPath();
        ctx.moveTo(g.x, y);
        ctx.quadraticCurveTo(g.x + g.w * 0.5, y - ripple, g.x + g.w, y);
        ctx.stroke();
      }

      // Top-Bins Target Ring
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 3.5;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.arc(this.targetRing.x, this.targetRing.y, this.targetRing.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(245, 158, 11, 0.18)';
      ctx.fill();
      ctx.fillStyle = '#fef3c7';
      ctx.font = '700 11px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('×2', this.targetRing.x, this.targetRing.y + 4);

      // Goal Frame
      ctx.strokeStyle = '#faf7f0';
      ctx.lineWidth = 10;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(g.x, g.y + g.h);
      ctx.lineTo(g.x, g.y);
      ctx.lineTo(g.x + g.w, g.y);
      ctx.lineTo(g.x + g.w, g.y + g.h);
      ctx.stroke();
      ctx.restore();

      this.drawGoalkeeper(ctx);

      if (this.swipe.active) {
        ctx.save();
        ctx.strokeStyle = 'rgba(225, 0, 15, 0.9)';
        ctx.lineWidth = 4;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.moveTo(430, 422);
        ctx.quadraticCurveTo(this.swipe.midX, (422 + this.swipe.cy) * 0.5, this.swipe.cx, this.swipe.cy);
        ctx.stroke();
        ctx.restore();
      }

      ctx.fillStyle = '#faf7f0';
      ctx.beginPath(); ctx.ellipse(430, 428, 7, 3, 0, 0, Math.PI * 2); ctx.fill();

      const b = this.shotBall;
      const ballPal = BALL_PALETTES[this.ballId] || BALL_PALETTES['classic'];
      const r = 21 * (1 - b.z * 0.48);
      const shadowY = 428 + (304 - 428) * b.z;

      ctx.fillStyle = 'rgba(0,0,0,0.32)';
      ctx.beginPath();
      ctx.ellipse(b.x, shadowY, r * 0.9, r * 0.32, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.shadowColor = ballPal.glow;
      ctx.shadowBlur = 12;
      ctx.fillStyle = ballPal.base;
      ctx.beginPath();
      ctx.arc(b.x, b.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = '#13181b';
      ctx.lineWidth = 2;
      ctx.stroke();

      const rot = b.z * 10 + b.spin;
      ctx.fillStyle = ballPal.patch;
      for (let i = 0; i < 3; i++) {
        const a = rot + (i * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.arc(b.x + Math.cos(a) * r * 0.42, b.y + Math.sin(a) * r * 0.42, r * 0.24, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      ctx.save();
      ctx.fillStyle = '#13181b';
      this.roundRect(ctx, 22, 428, 196, 34, 8);
      ctx.fill();
      ctx.strokeStyle = '#2e3940';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#faf7f0';
      ctx.font = '700 12px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillText(this.t(`SCHÜSSE: ${this.shotsRemaining}/${this.shotsTotal}`, `SHOTS: ${this.shotsRemaining}/${this.shotsTotal}`), 36, 449);
      ctx.restore();
    }

    drawGoalkeeper(ctx) {
      const k = this.keeper;
      ctx.save();
      ctx.translate(k.x, k.y);
      if (k.diving) ctx.rotate(k.diveDir * 0.52);

      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath(); ctx.ellipse(0, 62, 28, 6, 0, 0, Math.PI * 2); ctx.fill();

      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-10, 20); ctx.lineTo(-14, 56);
      ctx.moveTo(10, 20); ctx.lineTo(14, 56);
      ctx.stroke();

      ctx.fillStyle = '#f59e0b';
      this.roundRect(ctx, -18, -22, 36, 44, 8);
      ctx.fill();

      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(-16, -12); ctx.lineTo(-42, k.diving ? -28 : -4);
      ctx.moveTo(16, -12); ctx.lineTo(42, k.diving ? -28 : -4);
      ctx.stroke();

      ctx.fillStyle = '#faf7f0';
      ctx.beginPath();
      ctx.arc(-44, k.diving ? -30 : -4, 9, 0, Math.PI * 2);
      ctx.arc(44, k.diving ? -30 : -4, 9, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#fed7aa';
      ctx.beginPath(); ctx.arc(0, -34, 12, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#1e293b';
      ctx.beginPath(); ctx.arc(0, -38, 11, Math.PI, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    drawOverlayCard(ctx, title, sub, btnLabel) {
      ctx.save();
      ctx.fillStyle = 'rgba(13, 18, 21, 0.82)';
      ctx.fillRect(0, 0, 860, 480);

      // Cartridge Modal: Outer R=20, Pad=16 -> Inner Button R=10
      ctx.fillStyle = '#1a2125';
      this.roundRect(ctx, 155, 108, 550, 266, 20);
      ctx.fill();
      ctx.strokeStyle = '#2e3940';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#faf7f0';
      ctx.font = '700 28px "Chakra Petch", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(title, 430, 174);

      ctx.fillStyle = '#9fb0b9';
      ctx.font = '500 14px "Chakra Petch", sans-serif';
      ctx.fillText(sub, 430, 216);

      // Physical Switch [A] Button with 4px dark bottom bezel
      ctx.fillStyle = '#99000a';
      this.roundRect(ctx, 255, 282, 350, 56, 12);
      ctx.fill();
      ctx.fillStyle = '#e1000f';
      this.roundRect(ctx, 255, 278, 350, 54, 12);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.font = '700 17px "Chakra Petch", sans-serif';
      ctx.fillText(btnLabel, 430, 311);
      ctx.restore();
    }

    roundRect(ctx, x, y, w, h, r) {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
    }
  }

  window.AdlerArcadeGame = AdlerArcadeGame;
})();
