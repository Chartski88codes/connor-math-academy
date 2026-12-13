/* ==========================================================================
   CONNOR FC — ALPINE EXPEDITION ARCADE ENGINE (60fps HTML5 Canvas 2D)
   Design System: Alpine Expedition (Field Parchment, Alpine Spruce, Alpenglow)
   Stage 1: Gipfel-Sprint (17s punchy Alpine ridge hurdle & tackle sprint)
   Stage 2: Gebirgstor-Finale (3D-perspective swipe-curve shootout + ×2 rings)
   ========================================================================== */
(function () {
  'use strict';

  const KIT_PALETTES = {
    'sge-home': { primary: '#141619', stripe: '#d90429', shorts: '#101214', socks: '#d90429', num: '#ffffff' },
    'sge-away': { primary: '#faf5e8', stripe: '#d90429', shorts: '#faf5e8', socks: '#141619', num: '#141619' },
    'sge-euro': { primary: '#141619', stripe: '#d97706', shorts: '#141619', socks: '#d97706', num: '#fbbf24' },
    'sge-keeper': { primary: '#1b4332', stripe: '#2d6a4f', shorts: '#162e26', socks: '#40916c', num: '#faf5e8' },
    'sge-retro': { primary: '#d90429', stripe: '#141619', shorts: '#faf5e8', socks: '#141619', num: '#ffffff' }
  };

  const BALL_PALETTES = {
    'classic': { base: '#faf5e8', patch: '#162e26', trail: 'rgba(250, 245, 232, 0.45)' },
    'crimson': { base: '#fff1f2', patch: '#d90429', trail: 'rgba(217, 4, 41, 0.55)' },
    'gold': { base: '#fef3c7', patch: '#d97706', trail: 'rgba(245, 158, 11, 0.6)' }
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
      this.freePlay = false;

      // Load bespoke generated Alpine stadium backdrop image
      this.backdropImg = new Image();
      this.backdropReady = false;
      this.backdropImg.onload = () => {
        this.backdropReady = true;
        if (this.phase === 'idle' || this.phase === 'summary') this.drawFrame(0);
      };
      this.backdropImg.src = 'assets/alpine-arcade-backdrop.jpg';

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
      this.runnerTarget = 820; // Punchy ~17s sprint to penalty box
      this.runnerSpeed = 365;
      this.groundY = 396;
      this.player = { x: 148, y: 396, vy: 0, jumps: 0, invuln: 0, anim: 0 };
      this.obstacles = [];
      this.pickups = [];
      this.particles = [];
      this.popups = [];
      this.nextObstacleAt = 390;
      this.nextPickupAt = 240;
      this.bannerText = '';
      this.bannerTimer = 0;

      this.goalRect = { x: 200, y: 108, w: 460, h: 196 };
      this.keeper = {
        x: 430, y: 230, targetX: 430, targetY: 230,
        diving: false, diveDir: 0, swayPhase: 0
      };
      this.targetRing = { x: 258, y: 154, r: 34, side: 1 };
      this.shotBall = this.makeFreshShotBall();
      this.ballTrail = [];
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
      if (typeof opts.freePlay === 'boolean') this.freePlay = opts.freePlay;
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
          // Allow quick-skip to Shootout button top-right in freePlay test mode
          if (this.freePlay && pt.x >= 680 && pt.y <= 56) {
            this.runnerDist = this.runnerTarget;
            return;
          }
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
          if (pt.x >= 230 && pt.x <= 630 && pt.y >= 265 && pt.y <= 365) {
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
      this.runnerSpeed = 365;
      this.player = { x: 148, y: this.groundY, vy: 0, jumps: 0, invuln: 0, anim: 0 };
      this.obstacles = [];
      this.pickups = [];
      this.particles = [];
      this.popups = [];
      this.ballTrail = [];
      this.nextObstacleAt = 390;
      this.nextPickupAt = 240;

      this.phase = 'runner';
      this.showBanner(this.t('ETAPPE 1 · GIPFEL-SPRINT ZUM 16ER', 'STAGE 1 · ALPINE SPRINT TO THE BOX'), 1.6);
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

    addPopup(x, y, text, color) {
      this.popups.push({ x, y, text, color: color || '#faf5e8', life: 0.95, maxLife: 0.95 });
    }

    triggerJump() {
      if (this.player.jumps < 2) {
        this.player.vy = this.player.jumps === 0 ? -625 : -545;
        this.player.jumps += 1;
        this.spawnSparks(this.player.x, this.player.y, this.player.jumps === 2 ? '#f59e0b' : '#faf5e8', 10);
        if (this.player.jumps === 2) {
          this.addPopup(this.player.x, this.player.y - 75, '2× BOOST', '#fef3c7');
        }
        if (this.cb.onSfx) this.cb.onSfx('jump');
      }
    }

    launchSwipeShot() {
      const dx = this.swipe.cx - this.swipe.sx;
      const dy = this.swipe.cy - this.swipe.sy;
      const dist = Math.hypot(dx, dy);
      if (dist < 26 || dy > -16) {
        this.showBanner(this.t('Wische vom Ball nach oben aufs Tor!', 'Swipe upward from the ball toward goal!'), 1.1);
        return;
      }

      const elapsed = Math.max(60, Math.min(450, performance.now() - this.swipe.t0));
      const speedFactor = Math.min(1.35, Math.max(0.82, (dist / elapsed) * 0.9));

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
      const flightDuration = 0.62 / speedFactor;
      this.shotBall.moving = true;
      this.shotBall.vz = 1 / flightDuration;
      this.shotBall.targetX = aimX;
      this.shotBall.targetY = aimY;
      this.shotBall.curveX = Math.max(-110, Math.min(110, curveDelta));
      this.shotBall.spin = this.shotBall.curveX * 0.12;
      this.ballTrail = [];

      const guessWrongWay = Math.random() < 0.36;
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
        const spd = 65 + Math.random() * 195;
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

      for (let i = this.popups.length - 1; i >= 0; i--) {
        const pop = this.popups[i];
        pop.y -= 36 * dt;
        pop.life -= dt;
        if (pop.life <= 0) this.popups.splice(i, 1);
      }

      if (this.phase === 'runner') this.updateRunner(dt);
      else if (this.phase === 'transition') {
        this.transitionTimer -= dt;
        if (this.transitionTimer <= 0) this.enterShootout();
      } else if (this.phase === 'shootout') this.updateShootout(dt);
    }

    updateRunner(dt) {
      const spd = this.runnerSpeed;
      this.runnerDist += spd * dt * 0.13;
      this.runnerSpeed = Math.min(465, this.runnerSpeed + dt * 5);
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
      if (this.nextObstacleAt <= 0 && this.runnerDist < this.runnerTarget - 85) {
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
        this.nextObstacleAt = 245 + Math.random() * 180;
      }

      this.nextPickupAt -= spd * dt;
      if (this.nextPickupAt <= 0 && this.runnerDist < this.runnerTarget - 55) {
        const isBonusShot = Math.random() < 0.28 && this.shotsTotal < 6;
        this.pickups.push({
          x: 920,
          y: this.groundY - (65 + Math.random() * 95),
          r: 17,
          kind: isBonusShot ? 'shot' : 'coin',
          bob: Math.random() * 6.28
        });
        this.nextPickupAt = 165 + Math.random() * 135;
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
          this.runnerSpeed = Math.max(310, this.runnerSpeed - 45);
          this.spawnSparks(this.player.x, this.player.y - 25, '#d90429', 16);
          this.addPopup(this.player.x, this.player.y - 60, 'FOUL!', '#fca5a5');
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
            this.addPopup(pk.x, py - 14, '+1 SCHUSS!', '#fef3c7');
          } else {
            this.runCoins += 5;
            this.runScore += 40;
            this.spawnSparks(pk.x, py, '#f59e0b', 12);
            this.addPopup(pk.x, py - 14, '+5', '#fde68a');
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
        this.transitionTimer = 1.25;
        this.showBanner(this.t('STRAFRAUM ERREICHT · TORJÄGER-FINALE!', 'PENALTY BOX REACHED · SHOOTOUT!'), 1.25);
        if (this.cb.onSfx) this.cb.onSfx('goal');
        this.emitHud();
      }
    }

    enterShootout() {
      this.phase = 'shootout';
      this.shotsRemaining = this.shotsTotal;
      this.resetNextShot();
      this.showBanner(this.t('WISCHE VOM BALL IN DEN TORWINKEL!', 'SWIPE FROM THE BALL INTO THE CORNER!'), 1.8);
      this.emitHud();
    }

    resetNextShot() {
      this.shotBall = this.makeFreshShotBall();
      this.ballTrail = [];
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

        this.ballTrail.push({ x: this.shotBall.x, y: this.shotBall.y, r: 18 * (1 - z * 0.48) });
        if (this.ballTrail.length > 12) this.ballTrail.shift();

        if (z >= 1) this.resolveShotAtGoalLine();
      } else if (this.shotBall.resolved) {
        this.shotBall.resolveTimer -= dt;
        if (this.shotBall.resolveTimer <= 0) {
          this.shotsRemaining -= 1;
          this.emitHud();
          if (this.shotsRemaining > 0) this.resetNextShot();
          else this.finishRun();
        }
      }
    }

    resolveShotAtGoalLine() {
      this.shotBall.moving = false;
      this.shotBall.resolved = true;
      this.shotBall.resolveTimer = 1.2;

      const bx = this.shotBall.x;
      const by = this.shotBall.y;
      const g = this.goalRect;

      const nearLeftPost = Math.abs(bx - g.x) < 13 && by >= g.y - 10 && by <= g.y + g.h;
      const nearRightPost = Math.abs(bx - (g.x + g.w)) < 13 && by >= g.y - 10 && by <= g.y + g.h;
      const nearCrossbar = Math.abs(by - g.y) < 13 && bx >= g.x - 10 && bx <= g.x + g.w + 10;

      if (nearLeftPost || nearRightPost || nearCrossbar) {
        this.shotBall.outcome = 'post';
        this.spawnSparks(bx, by, '#faf5e8', 20);
        this.addPopup(bx, by - 15, 'ALUMINIUM!', '#fde68a');
        this.showBanner(this.t('ALUMINIUM! LATTE / PFOSTEN!', 'CROSSBAR / POST CLANG!'), 1.15);
        if (this.cb.onSfx) this.cb.onSfx('whistle');
        return;
      }

      const insideGoal = bx > g.x + 8 && bx < g.x + g.w - 8 && by > g.y + 8 && by < g.y + g.h + 6;
      if (!insideGoal) {
        this.shotBall.outcome = 'miss';
        this.showBanner(this.t('Knapp am Gebirgstor vorbei!', 'Just wide of the mountain goal!'), 1.15);
        if (this.cb.onSfx) this.cb.onSfx('whistle');
        return;
      }

      const hitKeeper = Math.abs(bx - this.keeper.x) < 36 && Math.abs(by - this.keeper.y) < 44;
      if (hitKeeper) {
        this.shotBall.outcome = 'saved';
        this.spawnSparks(bx, by, '#f59e0b', 14);
        this.addPopup(bx, by - 16, 'PARADE!', '#fde68a');
        this.showBanner(this.t('Parade! Zieh mit Bogen in den Winkel!', 'Saved! Curve it into the top corners!'), 1.15);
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

      this.spawnSparks(bx, by, '#d90429', 24);
      this.spawnSparks(bx, by, '#faf5e8', 18);
      if (hitTopBins) {
        this.spawnSparks(bx, by, '#f59e0b', 22);
        this.addPopup(bx, by - 18, '+300 ×2 WINKEL!', '#fef08a');
        this.showBanner(this.t('TRAUMTOR IN DEN WINKEL · ×2 BONUS!', 'TOP-BINS SCREAMER · ×2 BONUS!'), 1.2);
      } else {
        this.addPopup(bx, by - 18, '+150 TOR!', '#ffffff');
        this.showBanner(this.t('TOOOR FÜR CONNOR FC!', 'GOOOAL FOR CONNOR FC!'), 1.2);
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

    /* ==================== ALPINE EXPEDITION RENDERING ==================== */
    drawAlpenglowBackdrop(ctx, parallaxX, horizonY) {
      if (this.backdropReady && this.backdropImg.naturalWidth > 0) {
        const natW = this.backdropImg.naturalWidth;
        const natH = this.backdropImg.naturalHeight;
        const srcH = Math.round(natH * 0.745); // exact timber banner fence horizon
        const shift = (parallaxX * 0.2) % 860;
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, 860, horizonY);
        ctx.clip();
        ctx.drawImage(this.backdropImg, 0, 0, natW, srcH, -shift, 0, 860, horizonY);
        ctx.drawImage(this.backdropImg, 0, 0, natW, srcH, 860 - shift, 0, 860, horizonY);
        ctx.restore();
        return;
      }

      // Warm Alpenglow Sunset Fallback while high-res PNG decodes
      const sky = ctx.createLinearGradient(0, 0, 0, horizonY);
      sky.addColorStop(0, '#c85a32');
      sky.addColorStop(0.48, '#e76f51');
      sky.addColorStop(1, '#f4a261');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, 860, horizonY);

      // Sun disc
      ctx.fillStyle = 'rgba(254, 243, 199, 0.82)';
      ctx.beginPath();
      ctx.arc(670, 74, 36, 0, Math.PI * 2);
      ctx.fill();

      const farShift = (parallaxX * 0.18) % 860;
      for (let pass = -1; pass <= 1; pass++) {
        const ox = pass * 860 - farShift;
        ctx.fillStyle = '#2d6a4f';
        ctx.beginPath();
        ctx.moveTo(ox, horizonY);
        ctx.lineTo(ox + 115, horizonY - 134);
        ctx.lineTo(ox + 230, horizonY - 76);
        ctx.lineTo(ox + 380, horizonY - 172);
        ctx.lineTo(ox + 520, horizonY - 88);
        ctx.lineTo(ox + 670, horizonY - 154);
        ctx.lineTo(ox + 860, horizonY);
        ctx.closePath();
        ctx.fill();
      }

      const treeShift = (parallaxX * 0.52) % 360;
      ctx.fillStyle = '#162e26';
      ctx.fillRect(0, horizonY - 20, 860, 22);
      for (let x = -360; x < 1220; x += 26) {
        const tx = x - treeShift;
        const th = 26 + ((Math.abs(x) * 13) % 22);
        ctx.beginPath();
        ctx.moveTo(tx, horizonY - 12);
        ctx.lineTo(tx + 11, horizonY - 12 - th);
        ctx.lineTo(tx + 22, horizonY - 12);
        ctx.closePath();
        ctx.fill();
      }
    }

    drawFrame() {
      const ctx = this.ctx;
      ctx.save();
      ctx.scale(this.dpr * this.scale, this.dpr * this.scale);

      if (this.phase === 'shootout') this.drawShootoutScene(ctx);
      else this.drawRunnerScene(ctx);

      for (const p of this.particles) {
        ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }

      for (const pop of this.popups) {
        ctx.globalAlpha = Math.max(0, pop.life / pop.maxLife);
        ctx.font = '800 15px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#162e26';
        ctx.fillText(pop.text, pop.x + 1.5, pop.y + 1.5);
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, pop.x, pop.y);
      }
      ctx.globalAlpha = 1;

      if (this.bannerTimer > 0 && this.bannerText) {
        ctx.save();
        ctx.fillStyle = '#faf5e8';
        this.roundRect(ctx, 185, 18, 490, 42, 12);
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = '#162e26';
        ctx.stroke();
        ctx.fillStyle = '#162e26';
        ctx.font = '800 15px "Archivo", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(this.bannerText, 430, 44);
        ctx.restore();
      }

      if (this.phase === 'idle') {
        const cta = this.freePlay
          ? this.t('[A]  FREIES TESTSPIEL STARTEN', '[A]  START FREE TEST RUN')
          : this.t('[A]  EXPEDITIONS-LAUF STARTEN (1 TOKEN)', '[A]  START EXPEDITION RUN (1 TOKEN)');
        this.drawOverlayCard(
          ctx,
          this.t('Gipfel-Sprint & Torjäger', 'Alpine Sprint & Striker'),
          this.t('Etappe 1: Höhen-Sprint über Hürden  ·  Etappe 2: Wisch-Schüsse ins Gebirgstor', 'Stage 1: Alpine Hurdle Sprint  ·  Stage 2: Swipe-Curve Striker Finale'),
          cta
        );
      } else if (this.phase === 'summary') {
        const cta = this.freePlay
          ? this.t('[A]  NOCHMAL SPIELEN (TEST-MODUS)', '[A]  PLAY AGAIN (FREE TEST)')
          : this.t('[A]  NEUER LAUF (1 TOKEN)', '[A]  RUN AGAIN (1 TOKEN)');
        this.drawOverlayCard(
          ctx,
          this.t('Abpfiff am Adler-Gipfel (2.962 m)!', 'Full Time at Eagle Peak (2,962 m)!'),
          this.t(
            `Tore: ${this.runGoals} / ${this.shotsTotal}   ·   Münzen: +${this.runCoins}   ·   Score: ${this.runScore}`,
            `Goals: ${this.runGoals} / ${this.shotsTotal}   ·   Coins: +${this.runCoins}   ·   Score: ${this.runScore}`
          ),
          cta
        );
      }

      ctx.restore();
    }

    drawRunnerScene(ctx) {
      this.drawAlpenglowBackdrop(ctx, this.runnerDist * 3.2, 266);

      // Timber & Eintracht Trail Fence
      ctx.fillStyle = '#162e26';
      ctx.fillRect(0, 260, 860, 22);
      ctx.fillStyle = '#d90429';
      ctx.fillRect(0, 260, 860, 3.5);
      ctx.font = '800 11px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      const boardOffset = (this.runnerDist * 4.5) % 320;
      for (let x = -320; x < 1180; x += 320) {
        ctx.fillStyle = '#d90429';
        ctx.fillRect(x - boardOffset, 265, 9, 13);
        ctx.fillStyle = '#faf5e8';
        ctx.fillText('CONNOR FC  ·  EXPEDITION ZUGSPITZE 2.962 M', x - boardOffset + 18, 275);
      }

      // Lush Alpine Grass Stripes
      const turfScroll = (this.runnerDist * 8.5) % 120;
      for (let x = -120; x < 980; x += 60) {
        const even = Math.floor((x + 120) / 60) % 2 === 0;
        ctx.fillStyle = even ? '#236e42' : '#1d5c37';
        ctx.fillRect(x - turfScroll, 282, 60, 198);
      }
      ctx.fillStyle = 'rgba(250, 245, 232, 0.85)';
      ctx.fillRect(0, 398, 860, 3);

      if (this.phase === 'runner') {
        const pct = Math.min(1, this.runnerDist / this.runnerTarget);
        ctx.fillStyle = '#faf5e8';
        this.roundRect(ctx, 20, 16, 220, 32, 10);
        ctx.fill();
        ctx.strokeStyle = '#162e26';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = '#d90429';
        this.roundRect(ctx, 24, 20, Math.max(14, 212 * pct), 24, 7);
        ctx.fill();
        ctx.fillStyle = pct > 0.45 ? '#ffffff' : '#162e26';
        ctx.font = '800 12px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`${Math.round(pct * 100)}% -> 16ER`, 130, 36);

        if (this.freePlay) {
          ctx.fillStyle = '#faf5e8';
          this.roundRect(ctx, 690, 16, 150, 32, 10);
          ctx.fill();
          ctx.strokeStyle = '#162e26';
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.fillStyle = '#162e26';
          ctx.font = '800 11px "Archivo", sans-serif';
          ctx.fillText(this.t('Zum Torschuss >>', 'Skip to Goal >>'), 765, 36);
        }

        ctx.fillStyle = 'rgba(22, 46, 38, 0.9)';
        this.roundRect(ctx, 616, 434, 224, 30, 9);
        ctx.fill();
        ctx.fillStyle = '#faf5e8';
        ctx.font = '700 12px "Archivo", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(this.t('Tippen = Sprung · 2× = Doppelsprung', 'Tap = Jump · 2× = Double Jump'), 728, 453);
      }

      for (const pk of this.pickups) {
        const py = pk.y + Math.sin(pk.bob) * 6;
        ctx.save();
        if (pk.kind === 'shot') {
          ctx.fillStyle = '#d90429';
          ctx.beginPath(); ctx.arc(pk.x, py, 16, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = '#faf5e8'; ctx.lineWidth = 2.5; ctx.stroke();
          ctx.fillStyle = '#faf5e8';
          ctx.font = '800 11px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.fillText('+1S', pk.x, py + 4);
        } else {
          ctx.fillStyle = '#f59e0b';
          ctx.beginPath(); ctx.arc(pk.x, py, 13, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = '#162e26'; ctx.lineWidth = 2; ctx.stroke();
          ctx.fillStyle = '#fef3c7';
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

      for (const ob of this.obstacles) {
        ctx.save();
        if (ob.kind === 'tackle') {
          ctx.fillStyle = '#1e3a8a';
          this.roundRect(ctx, ob.x - 24, ob.y - 24, 48, 20, 7);
          ctx.fill();
          ctx.fillStyle = '#fed7aa';
          ctx.beginPath(); ctx.arc(ob.x + 18, ob.y - 26, 9, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#d90429';
          ctx.fillRect(ob.x - 32, ob.y - 14, 14, 10);
        } else {
          // Timber & Crimson Alpine Trail Gate Hurdle
          ctx.fillStyle = '#78350f';
          ctx.fillRect(ob.x - 14, ob.y - ob.h, 6, ob.h);
          ctx.fillRect(ob.x + 8, ob.y - ob.h, 6, ob.h);
          ctx.fillStyle = '#d90429';
          ctx.fillRect(ob.x - 16, ob.y - ob.h, 32, 12);
          ctx.fillStyle = '#faf5e8';
          ctx.fillRect(ob.x - 5, ob.y - ob.h, 10, 12);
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
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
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
      ctx.strokeStyle = '#162e26'; ctx.lineWidth = 1.8; ctx.stroke();
      ctx.fillStyle = ballPal.patch;
      ctx.beginPath(); ctx.arc(bx + 2, by - 2, 3.5, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    drawShootoutScene(ctx) {
      this.drawAlpenglowBackdrop(ctx, 140, 268);

      ctx.fillStyle = '#162e26';
      ctx.fillRect(0, 262, 860, 28);
      ctx.fillStyle = '#d90429';
      ctx.fillRect(0, 262, 860, 3.5);
      ctx.fillStyle = '#faf5e8';
      ctx.font = '800 12px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('CONNOR FC  ·  ADLER-GIPFEL 2.962 M  ·  TORJÄGER-FINALE', 430, 281);

      const grass = ctx.createLinearGradient(0, 290, 0, 480);
      grass.addColorStop(0, '#1d5c37');
      grass.addColorStop(1, '#236e42');
      ctx.fillStyle = grass;
      ctx.fillRect(0, 290, 860, 190);

      ctx.strokeStyle = 'rgba(250, 245, 232, 0.78)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, 304); ctx.lineTo(860, 304);
      ctx.moveTo(185, 304); ctx.lineTo(90, 480);
      ctx.moveTo(675, 304); ctx.lineTo(770, 480);
      ctx.stroke();

      const g = this.goalRect;
      ctx.save();
      ctx.fillStyle = 'rgba(22, 46, 38, 0.28)';
      ctx.fillRect(g.x, g.y, g.w, g.h);
      ctx.strokeStyle = 'rgba(250, 245, 232, 0.28)';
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

      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 4;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.arc(this.targetRing.x, this.targetRing.y, this.targetRing.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(245, 158, 11, 0.24)';
      ctx.fill();
      ctx.fillStyle = '#fef3c7';
      ctx.font = '800 11px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('×2', this.targetRing.x, this.targetRing.y + 4);

      ctx.strokeStyle = '#faf5e8';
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
        ctx.strokeStyle = '#d90429';
        ctx.lineWidth = 4.5;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.moveTo(430, 422);
        ctx.quadraticCurveTo(this.swipe.midX, (422 + this.swipe.cy) * 0.5, this.swipe.cx, this.swipe.cy);
        ctx.stroke();
        ctx.restore();
      }

      const ballPal = BALL_PALETTES[this.ballId] || BALL_PALETTES['classic'];

      // Comet Spin Ribbon behind flying shot
      for (let i = 0; i < this.ballTrail.length; i++) {
        const tr = this.ballTrail[i];
        ctx.globalAlpha = ((i + 1) / this.ballTrail.length) * 0.42;
        ctx.fillStyle = ballPal.trail;
        ctx.beginPath();
        ctx.arc(tr.x, tr.y, tr.r * 0.72, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      ctx.fillStyle = '#faf5e8';
      ctx.beginPath(); ctx.ellipse(430, 428, 7, 3, 0, 0, Math.PI * 2); ctx.fill();

      const b = this.shotBall;
      const r = 21 * (1 - b.z * 0.48);
      const shadowY = 428 + (304 - 428) * b.z;

      ctx.fillStyle = 'rgba(0,0,0,0.32)';
      ctx.beginPath();
      ctx.ellipse(b.x, shadowY, r * 0.9, r * 0.32, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.fillStyle = ballPal.base;
      ctx.beginPath();
      ctx.arc(b.x, b.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#162e26';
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
      ctx.fillStyle = '#faf5e8';
      this.roundRect(ctx, 20, 428, 198, 34, 10);
      ctx.fill();
      ctx.strokeStyle = '#162e26';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#162e26';
      ctx.font = '800 12px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillText(this.t(`SCHÜSSE: ${this.shotsRemaining} / ${this.shotsTotal}`, `SHOTS: ${this.shotsRemaining} / ${this.shotsTotal}`), 34, 450);
      ctx.restore();
    }

    drawGoalkeeper(ctx) {
      const k = this.keeper;
      ctx.save();
      ctx.translate(k.x, k.y);
      if (k.diving) ctx.rotate(k.diveDir * 0.52);

      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath(); ctx.ellipse(0, 62, 28, 6, 0, 0, Math.PI * 2); ctx.fill();

      ctx.strokeStyle = '#162e26';
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-10, 20); ctx.lineTo(-14, 56);
      ctx.moveTo(10, 20); ctx.lineTo(14, 56);
      ctx.stroke();

      ctx.fillStyle = '#e76f51';
      this.roundRect(ctx, -18, -22, 36, 44, 8);
      ctx.fill();

      ctx.strokeStyle = '#e76f51';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(-16, -12); ctx.lineTo(-42, k.diving ? -28 : -4);
      ctx.moveTo(16, -12); ctx.lineTo(42, k.diving ? -28 : -4);
      ctx.stroke();

      ctx.fillStyle = '#faf5e8';
      ctx.beginPath();
      ctx.arc(-44, k.diving ? -30 : -4, 9, 0, Math.PI * 2);
      ctx.arc(44, k.diving ? -30 : -4, 9, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#fed7aa';
      ctx.beginPath(); ctx.arc(0, -34, 12, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#162e26';
      ctx.beginPath(); ctx.arc(0, -38, 11, Math.PI, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    drawOverlayCard(ctx, title, sub, btnLabel) {
      ctx.save();
      ctx.fillStyle = 'rgba(22, 46, 38, 0.72)';
      ctx.fillRect(0, 0, 860, 480);

      // Field Logbook Parchment Modal with Alpine Spruce 3px Ink Frame & Shadow
      ctx.fillStyle = '#162e26';
      this.roundRect(ctx, 150, 114, 560, 266, 22);
      ctx.fill();

      ctx.fillStyle = '#faf5e8';
      this.roundRect(ctx, 150, 108, 560, 264, 22);
      ctx.fill();
      ctx.strokeStyle = '#162e26';
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.fillStyle = '#162e26';
      ctx.font = '900 27px "Archivo", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(title, 430, 172);

      ctx.fillStyle = '#355247';
      ctx.font = '700 14px "Archivo", sans-serif';
      ctx.fillText(sub, 430, 214);

      // Tactile Eintracht Trail Blaze Red Button
      ctx.fillStyle = '#162e26';
      this.roundRect(ctx, 240, 280, 380, 56, 14);
      ctx.fill();
      ctx.fillStyle = '#d90429';
      this.roundRect(ctx, 240, 275, 380, 56, 14);
      ctx.fill();
      ctx.strokeStyle = '#162e26';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.font = '900 16px "Archivo", sans-serif';
      ctx.fillText(btnLabel, 430, 309);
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
