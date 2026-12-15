/* ==========================================================================
   ADLER-FREISTOSS PRO — Phaser 4.3 iPad Touch Free-Kick & Skill Games Engine
   Applies awesome-gamedev-agent-skills:
   - create-game-assets (cohesive Nano Banana athlete sprites + stadium backdrop)
   - phaser-core & physics-tuning (pure rules separation + 120 Hz fixed step)
   - game-feel (trauma^2 camera shake, hit-stop freeze frames, net ripple, sparks)
   - input-systems & game-ui-ux (RESIZE safe scaling + Timed Finishing + safe-areas)
   ========================================================================== */
(function () {
  'use strict';

  const KIT_PALETTES = {
    'sge-home': { tint: 0xffffff, accent: 0xd90429 },
    'sge-away': { tint: 0xe2e8f0, accent: 0xd90429 },
    'sge-euro': { tint: 0xfef3c7, accent: 0xf59e0b },
    'sge-keeper': { tint: 0xdcfce7, accent: 0x15803d },
    'sge-retro': { tint: 0xfecaca, accent: 0xd90429 }
  };

  const BALL_PALETTES = {
    'classic': { base: '#faf5e8', patch: '#162e26', trail: 0xfaf5e8 },
    'crimson': { base: '#fff1f2', patch: '#d90429', trail: 0xff2a39 },
    'gold': { base: '#fef3c7', patch: '#d97706', trail: 0xfbbf24 }
  };

  function hexToInt(hex) {
    return parseInt(String(hex || '#15803d').replace('#', ''), 16);
  }

  class AdlerFreistossGame {
    constructor(canvasOrContainer, callbacks) {
      this.hostEl = canvasOrContainer;
      if (canvasOrContainer && canvasOrContainer.tagName === 'CANVAS') {
        this.container = canvasOrContainer.parentElement;
        this.legacyCanvas = canvasOrContainer;
        this.legacyCanvas.style.display = 'none';
      } else {
        this.container = canvasOrContainer;
      }

      this.cb = callbacks || {};
      this.R = window.FreistossRules;

      this.lang = 'de';
      this.kitId = 'sge-home';
      this.ballId = 'classic';
      this.freePlay = false;
      this.exitUrl = '';
      this.unlockedBossIdx = 0;

      this.modeType = 'boss'; // 'boss' | 'skill'
      this.activeBossIdx = 0;
      this.activeDrillId = 'drill_targets';

      this.practiceCfg = {
        wallCount: 3,
        keeperActive: true,
        wind: 0,
        goalDist: 20.5,
        spotX: 0
      };

      this.phase = 'hub'; // 'hub' | 'aiming' | 'windup' | 'flight' | 'post_shot' | 'paused' | 'summary'
      this.prePausePhase = 'aiming';
      this.shotsLeft = 5;
      this.shotsTaken = 0;
      this.goalsScored = 0;
      this.scorePts = 0;
      this.streak = 0;
      this.runCoins = 0;
      this.spotX = 0;
      this.roundIdx = 0;
      this.showGhostPreview = true;
      this.showTuningDrawer = false;
      this.isPseudoFullscreen = false;

      this.swipePoints = [];
      this.isSwiping = false;
      this.previewShot = null;
      this.pendingShot = null;
      this.windupElapsed = 0;
      this.timedResult = null;
      this.sim = null;
      this.obstacles = { targets: [], rings: [], iceShields: [], lowBlockers: [] };
      this.stage = { goalDist: 20.5, wall: [], keeperActive: true, wind: 0, spotX: 0 };
      this.accum = 0;
      this.postShotTimer = 0;
      this.netRippleTimer = 0;
      this.netImpactX = 0;
      this.netImpactY = 1.2;

      this.trauma = 0;
      this.hitStopTimer = 0;
      this.reduceMotion = false;
      this.sparks = [];
      this.windDrops = [];
      for (let i = 0; i < 24; i++) {
        this.windDrops.push({ x: Math.random(), y: Math.random() * 0.72, spd: 0.6 + Math.random() * 0.8 });
      }

      this.bestSkillScores = this.loadBestScores();

      this.injectStyles();
      this.buildPhaserMountAndHud();
      this.bootPhaser();
      this.bindWindowAndHudEvents();
      this.prepareStageRound(true);
    }

    t(de, en) {
      return this.lang === 'en' ? en : de;
    }

    loadBestScores() {
      try {
        return JSON.parse(localStorage.getItem('connor_freistoss_best_v1') || '{}');
      } catch (e) {
        return {};
      }
    }

    saveBestScore(key, val) {
      if (!val || val <= (this.bestSkillScores[key] || 0)) return;
      this.bestSkillScores[key] = val;
      try {
        localStorage.setItem('connor_freistoss_best_v1', JSON.stringify(this.bestSkillScores));
      } catch (e) {}
    }

    setConfig(opts) {
      if (!opts) return;
      if (opts.lang) this.lang = opts.lang;
      if (opts.kitId && KIT_PALETTES[opts.kitId]) this.kitId = opts.kitId;
      if (opts.ballId && BALL_PALETTES[opts.ballId]) this.ballId = opts.ballId;
      if (typeof opts.freePlay === 'boolean') this.freePlay = opts.freePlay;
      if (typeof opts.exitUrl === 'string') this.exitUrl = opts.exitUrl;
      if (this.freePlay) this.unlockedBossIdx = this.R.BOSS_LEVELS.length - 1;
      this.refreshHud();
    }

    /* ==================== CSS & HTML HUD OVERLAY ==================== */
    injectStyles() {
      if (typeof document === 'undefined' || !document.head || document.getElementById('fspStageStyles')) return;
      const st = document.createElement('style');
      st.id = 'fspStageStyles';
      st.textContent = `
        .fsp-stage:fullscreen,
        .fsp-stage:-webkit-full-screen,
        .fsp-stage.fsp-pseudo-fullscreen {
          position: fixed !important;
          inset: 0 !important;
          width: 100vw !important;
          height: 100dvh !important;
          max-width: none !important;
          max-height: none !important;
          min-height: 0 !important;
          aspect-ratio: auto !important;
          margin: 0 !important;
          border: 0 !important;
          border-radius: 0 !important;
          z-index: 9999 !important;
          background: #16243b !important;
        }
        #fspHud {
          padding-top: max(10px, env(safe-area-inset-top));
          padding-right: max(10px, env(safe-area-inset-right));
          padding-bottom: max(10px, env(safe-area-inset-bottom));
          padding-left: max(10px, env(safe-area-inset-left));
        }
        #fspModalCard::-webkit-scrollbar { width: 4px; }
      `;
      document.head.appendChild(st);
    }

    buildPhaserMountAndHud() {
      if (!this.container || typeof document === 'undefined') return;
      this.container.style.position = this.container.style.position || 'relative';
      this.container.classList.add('fsp-stage');

      const mount = document.createElement('div');
      mount.id = 'fspPhaserMount';
      mount.className = 'w-full h-full relative touch-none select-none overflow-hidden';
      this.container.appendChild(mount);
      this.mountEl = mount;

      const hud = document.createElement('div');
      hud.id = 'fspHud';
      hud.className = 'absolute inset-0 pointer-events-none flex flex-col justify-between select-none z-20';
      hud.innerHTML = `
        <!-- TOP SCOREBUG & UTILITY BAR -->
        <div class="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
          <div class="flex items-center gap-1.5 sm:gap-2 flex-wrap">
            <div class="px-2.5 sm:px-3 py-1.5 rounded-xl bg-[#162e26]/90 text-[#faf5e8] border-2 border-[#faf5e8]/30 shadow-lg flex items-center gap-2 text-xs sm:text-sm font-black mono-math">
              <span id="fspModeTag" class="text-[#ff4d5e] text-[10px] sm:text-xs">FREISTOSS</span>
              <span class="h-3.5 w-px bg-white/25"></span>
              <span id="fspScorePrimary">0 : 3</span>
              <span class="h-3.5 w-px bg-white/25"></span>
              <span id="fspBallsCounter" class="text-[#fef3c7]">5 Bälle</span>
            </div>

            <div id="fspWindPill" class="hidden px-2.5 py-1.5 rounded-xl bg-[#162e26]/90 text-[#38bdf8] border border-white/25 text-xs font-extrabold mono-math">
              Wind
            </div>

            <div id="fspTelemetryPill" class="hidden px-2.5 py-1.5 rounded-xl bg-[#162e26]/90 text-[#faf5e8] border border-white/25 text-[11px] font-extrabold mono-math">
              92 km/h · 45% Effet
            </div>
          </div>

          <div class="flex items-center gap-1.5">
            <button type="button" id="fspTuneBtn" aria-label="Tuning" class="pointer-events-auto min-h-[36px] px-2.5 rounded-xl bg-[#162e26]/90 hover:bg-[#1b4332] active:scale-95 text-[#fef3c7] border border-white/30 text-xs font-extrabold">
              Setup
            </button>
            <button type="button" id="fspPauseBtn" aria-label="Pause" class="hidden pointer-events-auto min-h-[36px] min-w-[36px] px-2.5 rounded-xl bg-[#162e26]/90 hover:bg-[#1b4332] active:scale-95 text-[#faf5e8] border border-white/30 text-xs font-extrabold flex items-center justify-center">
              <span id="fspPauseIcon"><svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg></span>
            </button>
            <button type="button" id="fspFullscreenBtn" class="pointer-events-auto min-h-[36px] px-2.5 rounded-xl bg-[#162e26]/90 hover:bg-[#1b4332] active:scale-95 text-[#faf5e8] border border-white/30 text-xs font-extrabold">
              Vollbild
            </button>
          </div>
        </div>

        <!-- FLOATING TOP-RIGHT PROTOTYPE TUNING DRAWER (zero layout jump) -->
        <div id="fspTuningDrawer" class="hidden pointer-events-auto absolute top-14 right-3 z-35 max-w-xs w-full p-3 rounded-2xl bg-[#162e26]/95 text-[#faf5e8] border-2 border-[#f59e0b] shadow-2xl space-y-2 text-xs">
          <div class="flex items-center justify-between font-black text-[#fef3c7]">
            <span id="fspTuneTitle">Physik-Tuning &amp; Hilfe</span>
            <button type="button" id="fspCloseTuneBtn" class="px-2 py-0.5 rounded bg-white/10 text-white font-bold">X</button>
          </div>
          <label class="flex items-center justify-between gap-2 font-bold">
            <span id="fspLblGhost">Flugkurven-Vorschau</span>
            <input type="checkbox" id="fspChkGhost" checked class="w-4 h-4 accent-[#d90429]" />
          </label>
          <label class="flex items-center justify-between gap-2 font-bold">
            <span id="fspLblMotion">Weniger Wackeln</span>
            <input type="checkbox" id="fspChkMotion" class="w-4 h-4 accent-[#d90429]" />
          </label>
          <div class="space-y-1">
            <div class="flex justify-between mono-math font-bold"><span>Bananen-Effet (m)</span><span id="fspValCurve">3,45</span></div>
            <input type="range" id="fspRngCurve" min="1.5" max="5.0" step="0.15" value="3.45" class="w-full accent-[#f59e0b]" />
          </div>
          <div class="space-y-1">
            <div class="flex justify-between mono-math font-bold"><span>Schuss-Tempo (Max)</span><span id="fspValSpeed">34</span></div>
            <input type="range" id="fspRngSpeed" min="24" max="42" step="1" value="34" class="w-full accent-[#d90429]" />
          </div>
        </div>

        <!-- UPPER SKY CALLOUT (never blocks ball/striker/goal!) -->
        <div id="fspCallout" class="hidden absolute top-14 left-1/2 -translate-x-1/2 z-30 px-4 sm:px-5 py-1.5 sm:py-2 rounded-2xl bg-[#faf5e8] text-[#162e26] border-[3px] border-[#162e26] font-black text-sm sm:text-xl tracking-tight text-center shadow-2xl whitespace-nowrap max-w-[92%]">
          TRAUMTOR!
        </div>

        <!-- COMPACT HUB / PAUSE / SUMMARY CARD -->
        <div class="my-auto flex flex-col items-center justify-center min-h-0 flex-1 py-1">
          <div id="fspModalCard" class="pointer-events-auto max-w-lg w-[94%] max-h-full overflow-y-auto p-3 sm:p-4 rounded-[20px] bg-[#faf5e8] text-[#162e26] border-[3px] border-[#162e26] text-center space-y-2" style="box-shadow: 0 6px 0 #162e26;">
            <div class="flex items-center justify-center gap-2">
              <span id="fspModalBadge" class="px-2.5 py-0.5 rounded-full bg-[#1b4332] text-[#fef3c7] text-[10px] font-extrabold mono-math">ADLER-FREISTOSS PRO</span>
            </div>
            <h3 id="fspModalTitle" class="text-base sm:text-xl font-black tracking-tight">Freistoß &amp; Skills Training</h3>
            <p id="fspModalSub" class="text-xs text-[#496359] font-semibold leading-snug"></p>

            <!-- Compact 2-Column Mode & Level Cards -->
            <div id="fspHubPicker" class="space-y-1.5 text-left">
              <div class="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#e6dcc8] border-2 border-[#162e26]">
                <button type="button" id="fspTabBoss" class="py-1.5 rounded-lg text-xs font-extrabold transition bg-[#1b4332] text-[#faf5e8]">Gipfel-Bosses</button>
                <button type="button" id="fspTabSkills" class="py-1.5 rounded-lg text-xs font-extrabold transition text-[#162e26]">Skills-Training</button>
              </div>
              <div id="fspHubGrid" class="grid grid-cols-2 gap-1.5"></div>
            </div>

            <button type="button" id="fspPrimaryBtn" class="w-full py-2.5 sm:py-3 px-4 rounded-xl bg-[#d90429] hover:brightness-105 active:scale-[0.99] text-white font-black text-xs sm:text-sm border-2 border-[#162e26]" style="box-shadow: 0 3px 0 #162e26;">
              Anstoß
            </button>

            <div id="fspModalExtraRow" class="hidden flex items-center justify-center gap-2 pt-0.5">
              <button type="button" id="fspSecondaryBtn" class="hidden flex-1 py-2 px-3 rounded-xl bg-[#e6dcc8] hover:bg-[#ddd0b6] text-[#162e26] font-extrabold text-xs border-2 border-[#162e26]">
                Modus wählen
              </button>
              <a id="fspExitLink" href="index.html" class="hidden flex-1 py-2 px-3 rounded-xl bg-[#1b4332] hover:bg-[#162e26] text-[#faf5e8] font-extrabold text-xs border-2 border-[#162e26] text-center no-underline">
                Zur Expedition
              </a>
            </div>
          </div>
        </div>

        <!-- BOTTOM: SWIPE CUE OR PRACTICE CONTROLS -->
        <div class="flex flex-col items-center gap-1.5 z-20">
          <div id="fspPracticeBar" class="hidden pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 p-1.5 rounded-2xl bg-[#162e26]/90 border-2 border-[#faf5e8]/25 shadow-xl">
            <button type="button" id="fspPracWallBtn" class="px-2.5 py-1.5 rounded-xl bg-[#faf5e8] text-[#162e26] text-xs font-extrabold mono-math">Mauer: 3</button>
            <button type="button" id="fspPracKeeperBtn" class="px-2.5 py-1.5 rounded-xl bg-[#15803d] text-white text-xs font-extrabold">Torwart: An</button>
            <button type="button" id="fspPracWindBtn" class="px-2.5 py-1.5 rounded-xl bg-[#1e293b] text-[#38bdf8] border border-white/20 text-xs font-extrabold mono-math">Wind: 0</button>
            <button type="button" id="fspPracSpotBtn" class="px-2.5 py-1.5 rounded-xl bg-[#e6dcc8] text-[#162e26] text-xs font-extrabold mono-math">Neuer Winkel</button>
          </div>
          <div id="fspSwipeCue" class="px-3 py-1 rounded-full bg-[#162e26]/90 text-[#fef3c7] text-[11px] sm:text-xs font-extrabold tracking-wide text-center border border-white/15">
            Mit dem Finger Kurve nach oben ins Tor ziehen — beim Ring-Blitz 2. Mal tippen!
          </div>
        </div>
      `;

      this.container.appendChild(hud);
      this.hudEl = hud;
    }

    /* ==================== PHASER 4.3 SCENE & SPRITE PIPELINE ==================== */
    bootPhaser() {
      const Phaser = window.Phaser;
      if (!Phaser || !this.mountEl) return;

      const gameRef = this;

      class FreistossScene extends Phaser.Scene {
        constructor() {
          super('freistoss');
        }

        preload() {
          if (!this.load || typeof this.load.image !== 'function') return;
          this.load.image('bg_alpine', 'assets/alpine-arcade-backdrop.jpg');
          this.load.image('spr_striker', 'assets/sprites/striker.png');
          this.load.image('spr_keeper_ready', 'assets/sprites/keeper-ready.png');
          this.load.image('spr_keeper_dive', 'assets/sprites/keeper-dive.png');
          this.load.image('spr_defender', 'assets/sprites/defender.png');
        }

        create() {
          if (this.sys && this.sys.game && this.sys.game.canvas) {
            this.sys.game.canvas.style.touchAction = 'none';
          }

          this.createProceduralBallTextures();

          // Layered display hierarchy: sky fill (0) < Alpine stadium backdrop (1) < turf pitch (2) < goal back (3) < keeper (4) < goal frame (5) < wall (6) < ribbons/ball/striker (7..9)
          this.skyGfx = this.add.graphics().setDepth(0);

          this.bgImage = (typeof this.add.image === 'function' && this.textures && this.textures.exists('bg_alpine'))
            ? this.add.image(0, 0, 'bg_alpine').setOrigin(0.5, 0.65).setDepth(1)
            : null;

          this.pitchGfx = this.add.graphics().setDepth(2);

          this.goalBackGfx = this.add.graphics().setDepth(3);

          this.keeperSprite = (typeof this.add.image === 'function' && this.textures && this.textures.exists('spr_keeper_ready'))
            ? this.add.image(0, 0, 'spr_keeper_ready').setOrigin(0.5, 0.96).setDepth(4)
            : null;

          this.goalFrontGfx = this.add.graphics().setDepth(5);

          this.defenderSprites = [];
          if (typeof this.add.image === 'function' && this.textures && this.textures.exists('spr_defender')) {
            for (let i = 0; i < 5; i++) {
              this.defenderSprites.push(this.add.image(0, 0, 'spr_defender').setOrigin(0.5, 0.96).setDepth(6).setVisible(false));
            }
          }

          this.fgGfx = this.add.graphics().setDepth(7);

          this.ballSprite = (typeof this.add.image === 'function' && this.textures && this.textures.exists('ball_classic'))
            ? this.add.image(0, 0, 'ball_classic').setOrigin(0.5, 0.5).setDepth(8)
            : null;

          this.strikerSprite = (typeof this.add.image === 'function' && this.textures && this.textures.exists('spr_striker'))
            ? this.add.image(0, 0, 'spr_striker').setOrigin(0.42, 0.95).setDepth(9)
            : null;

          this.setupPointerGestures();

          // Trigger clean resize only AFTER Phaser scene & canvas are fully booted
          setTimeout(() => gameRef.resize(), 10);
        }

        createProceduralBallTextures() {
          if (!this.textures || typeof this.textures.createCanvas !== 'function') return;
          for (const [id, pal] of Object.entries(BALL_PALETTES)) {
            const key = 'ball_' + id;
            if (this.textures.exists(key)) continue;
            const ct = this.textures.createCanvas(key, 96, 96);
            if (!ct || !ct.context) continue;
            const c = ct.context;
            const grad = c.createRadialGradient(36, 30, 8, 48, 48, 44);
            grad.addColorStop(0, '#ffffff');
            grad.addColorStop(0.55, pal.base);
            grad.addColorStop(1, '#94a3b8');
            c.fillStyle = grad;
            c.beginPath();
            c.arc(48, 48, 43, 0, Math.PI * 2);
            c.fill();

            // Classic Pentagon Panels
            c.fillStyle = pal.patch;
            const drawPent = (cx, cy, r) => {
              c.beginPath();
              for (let k = 0; k < 5; k++) {
                const a = -Math.PI / 2 + (k * Math.PI * 2) / 5;
                const px = cx + Math.cos(a) * r;
                const py = cy + Math.sin(a) * r;
                if (k === 0) c.moveTo(px, py);
                else c.lineTo(px, py);
              }
              c.closePath();
              c.fill();
            };
            drawPent(48, 46, 15);
            drawPent(20, 28, 10);
            drawPent(76, 28, 10);
            drawPent(22, 72, 10);
            drawPent(74, 72, 10);

            c.lineWidth = 4;
            c.strokeStyle = '#162e26';
            c.beginPath();
            c.arc(48, 48, 43, 0, Math.PI * 2);
            c.stroke();
            ct.refresh();
          }
        }

        setupPointerGestures() {
          this.input.on('pointerdown', (pointer) => {
            if (gameRef.phase === 'windup') {
              gameRef.handleTimedFinishingTap();
              return;
            }
            if (gameRef.phase !== 'aiming') return;

            const h = this.scale.height;
            if (pointer.y < h * 0.22) return;

            gameRef.isSwiping = true;
            gameRef.swipePoints = [{ x: pointer.x, y: pointer.y, t: performance.now() }];
            gameRef.previewShot = null;
          });

          this.input.on('pointermove', (pointer) => {
            if (!gameRef.isSwiping || gameRef.phase !== 'aiming') return;
            const last = gameRef.swipePoints[gameRef.swipePoints.length - 1];
            if (last && Math.hypot(pointer.x - last.x, pointer.y - last.y) < 4) return;
            gameRef.swipePoints.push({ x: pointer.x, y: pointer.y, t: performance.now() });

            const vp = gameRef.R.createViewportCamera(this.scale.width, this.scale.height, gameRef.spotX, gameRef.stage.goalDist);
            const dec = gameRef.R.decodeSwipePath(gameRef.swipePoints, gameRef.spotX, gameRef.stage.goalDist, vp);
            gameRef.previewShot = dec.valid ? dec : null;
          });

          const finishSwipe = () => {
            if (!gameRef.isSwiping) return;
            gameRef.isSwiping = false;
            const vp = gameRef.R.createViewportCamera(this.scale.width, this.scale.height, gameRef.spotX, gameRef.stage.goalDist);
            const dec = gameRef.R.decodeSwipePath(gameRef.swipePoints, gameRef.spotX, gameRef.stage.goalDist, vp);

            if (dec.valid) {
              gameRef.launchKickWindup(dec);
            } else {
              gameRef.swipePoints = [];
              gameRef.previewShot = null;
            }
          };

          this.input.on('pointerup', finishSwipe);
          this.input.on('pointercancel', () => {
            gameRef.isSwiping = false;
            gameRef.swipePoints = [];
            gameRef.previewShot = null;
          });
        }

        update(time, deltaMs) {
          const realDt = Math.min(0.05, Math.max(0.001, deltaMs / 1000));
          gameRef.stepGame(realDt, time / 1000, this.cameras.main);
          gameRef.renderScene(this, this.scale.width, this.scale.height, time / 1000);
        }
      }

      const rect = this.mountEl.getBoundingClientRect();
      this.phaserGame = new Phaser.Game({
        type: Phaser.AUTO,
        parent: this.mountEl,
        width: Math.max(320, Math.round(rect.width || 860)),
        height: Math.max(240, Math.round(rect.height || 520)),
        backgroundColor: '#16243b',
        scale: {
          mode: Phaser.Scale.RESIZE,
          autoCenter: Phaser.Scale.CENTER_BOTH
        },
        scene: [FreistossScene]
      });
    }

    /* ==================== GAME LOOP, PHYSICS STEP & GAME FEEL ==================== */
    stepGame(realDt, timeSec, cam) {
      const wind = Number(this.stage.wind) || 0;
      for (const wd of this.windDrops) {
        wd.x = (wd.x + wind * 0.08 * realDt + 1.0) % 1.0;
        wd.y = (wd.y + 0.04 * realDt) % 0.65;
      }

      for (let i = this.sparks.length - 1; i >= 0; i--) {
        const sp = this.sparks[i];
        sp.vy -= 14 * realDt;
        sp.x += sp.vx * realDt;
        sp.y += sp.vy * realDt;
        sp.z += sp.vz * realDt;
        sp.life -= realDt;
        if (sp.life <= 0) this.sparks.splice(i, 1);
      }

      if (this.netRippleTimer > 0) this.netRippleTimer = Math.max(0, this.netRippleTimer - realDt);

      if (this.trauma > 0 && cam) {
        this.trauma = Math.max(0, this.trauma - realDt * 1.6);
        const shake = this.reduceMotion ? 0 : this.trauma * this.trauma * 15;
        cam.setScroll(
          shake * Math.sin(timeSec * 39.0),
          shake * 0.72 * Math.sin(timeSec * 53.0)
        );
      } else if (cam && (cam.scrollX !== 0 || cam.scrollY !== 0)) {
        cam.setScroll(0, 0);
      }

      if (this.phase === 'paused' || this.phase === 'hub' || this.phase === 'summary') return;

      if (this.hitStopTimer > 0) {
        this.hitStopTimer = Math.max(0, this.hitStopTimer - realDt);
        return;
      }

      if (this.obstacles && this.obstacles.targets) {
        for (const tgt of this.obstacles.targets) {
          if (tgt.vxOsc) {
            if (tgt._baseX === undefined) tgt._baseX = tgt.x;
            tgt.x = tgt._baseX + Math.sin(timeSec * 2.1) * tgt.vxOsc;
          }
        }
      }

      if (this.phase === 'windup') {
        this.windupElapsed += realDt;
        if (this.windupElapsed >= this.R.TUNING.TIMED_RING_DURATION) {
          this.fireShot(this.pendingShot, this.timedResult || 'normal');
        }
        return;
      }

      if (this.phase === 'flight' && this.sim) {
        this.accum += realDt;
        const step = this.R.TUNING.FIXED_DT;
        while (this.accum >= step && !this.sim.done) {
          this.accum -= step;
          const evs = this.R.stepSimulation(this.sim, step, this.stage, this.obstacles);
          this.processPhysicsEvents(evs);
        }
        if (this.sim.done) {
          this.finishShotFlight();
        }
        return;
      }

      if (this.phase === 'post_shot') {
        this.postShotTimer -= realDt;
        if (this.sim) {
          this.sim.vy -= 14 * realDt;
          this.sim.x += this.sim.vx * realDt * 0.35;
          this.sim.y = Math.max(this.R.TUNING.BALL_RADIUS, this.sim.y + this.sim.vy * realDt * 0.45);
          this.sim.z = Math.min(this.stage.goalDist + 1.6, this.sim.z + this.sim.vz * realDt * 0.2);
          if (this.sim.y <= this.R.TUNING.BALL_RADIUS && this.sim.vy < 0) this.sim.vy = -this.sim.vy * 0.35;
        }
        if (this.postShotTimer <= 0) {
          this.advanceAfterShot();
        }
      }
    }

    launchKickWindup(shotParams) {
      this.pendingShot = shotParams;
      this.windupElapsed = 0;
      this.timedResult = null;
      this.swipePoints = [];
      this.previewShot = null;
      this.phase = 'windup';
      if (this.cb.onSfx) this.cb.onSfx('tap');
    }

    handleTimedFinishingTap() {
      if (this.phase !== 'windup' || this.timedResult) return;
      const t = this.windupElapsed;
      const gMin = this.R.TUNING.GREEN_WINDOW_MIN;
      const gMax = this.R.TUNING.GREEN_WINDOW_MAX;
      if (t >= gMin && t <= gMax) {
        this.timedResult = 'green';
        if (this.cb.onSfx) this.cb.onSfx('coin');
        this.flashCallout(this.t('GRÜNES TIMING! +HYPER-EFFET!', 'GREEN TIMING! +HYPER CURVE!'), 0.9);
      } else if (t < gMin) {
        this.timedResult = 'early';
      } else {
        this.timedResult = 'late';
      }
    }

    fireShot(shotParams, timedRes) {
      const launch = this.R.buildLaunchPhysics(shotParams, this.spotX, this.stage.goalDist, timedRes);
      this.sim = this.R.createSimulationState(launch, this.stage);
      this.accum = 0;
      this.phase = 'flight';

      const tel = document.getElementById('fspTelemetryPill');
      if (tel) {
        tel.classList.remove('hidden');
        const curveStr = shotParams.curveIntensity > 10 ? ` · ${shotParams.curveIntensity}% Effet` : '';
        const tStr = timedRes === 'green' ? ' · HYPER' : '';
        tel.textContent = `${shotParams.kmh} km/h${curveStr}${tStr}`;
      }

      this.trauma = Math.min(1, this.trauma + (timedRes === 'green' ? 0.34 : 0.14));
      this.spawnSparks(this.spotX, 0.18, 0, timedRes === 'green' ? 0xff4500 : 0xfaf5e8, timedRes === 'green' ? 18 : 8, 5);
      if (this.cb.onSfx) this.cb.onSfx('kick');
    }

    processPhysicsEvents(evs) {
      for (const e of evs) {
        if (e.type === 'ring') {
          this.hitStopTimer = 0.04;
          this.trauma = Math.min(1, this.trauma + 0.25);
          this.spawnSparks(e.x, e.y, e.z, 0xfacc15, 22, 8);
          this.flashCallout(this.t('RING-PASS! +350', 'SWERVE RING! +350'), 0.85);
          if (this.cb.onSfx) this.cb.onSfx('coin');
        } else if (e.type === 'ice_shatter') {
          this.hitStopTimer = 0.085;
          this.trauma = Math.min(1, this.trauma + 0.65);
          this.spawnSparks(e.x, e.y, e.z, 0x7dd3fc, 34, 11);
          this.flashCallout(this.t('EIS-SCHILD ZERTRÜMMERT!', 'ICE SHIELD SHATTERED!'), 1.0);
          if (this.cb.onSfx) this.cb.onSfx('wood');
        } else if (e.type === 'target_hit') {
          this.hitStopTimer = 0.07;
          this.trauma = Math.min(1, this.trauma + 0.55);
          this.spawnSparks(e.x, e.y, e.z, 0xf59e0b, 28, 10);
          if (this.cb.onSfx) this.cb.onSfx('coin');
        } else if (e.type === 'post_hit' || e.type === 'wood_hit') {
          this.hitStopTimer = 0.05;
          this.trauma = Math.min(1, this.trauma + 0.52);
          this.spawnSparks(e.x, e.y, e.z, 0xffffff, 16, 7);
          if (this.cb.onSfx) this.cb.onSfx('wood');
        } else if (e.type === 'wall_hit' || e.type === 'gk_save') {
          this.trauma = Math.min(1, this.trauma + 0.36);
          this.spawnSparks(e.x, e.y, e.z, 0xe2e8f0, 14, 6);
          if (this.cb.onSfx) this.cb.onSfx('whistle');
        } else if (e.type === 'goal') {
          this.netRippleTimer = 0.95;
          this.netImpactX = e.x;
          this.netImpactY = e.y;
          this.hitStopTimer = e.isTopBins ? 0.07 : 0.04;
          this.trauma = Math.min(1, this.trauma + (e.isTopBins ? 0.72 : 0.48));
          this.spawnSparks(e.x, e.y, e.z, 0xd90429, 28, 10);
          this.spawnSparks(e.x, e.y, e.z, 0xfbbf24, 20, 9);
          if (this.cb.onSfx) this.cb.onSfx('goal');
        }
      }
    }

    finishShotFlight() {
      const s = this.sim;
      this.shotsTaken += 1;
      if (this.shotsLeft < 900) this.shotsLeft = Math.max(0, this.shotsLeft - 1);

      const isGoal = s.outcome === 'goal' || s.outcome === 'top_bins';
      if (isGoal) {
        this.goalsScored += 1;
        this.streak += 1;
        const mult = Math.min(4, this.streak);
        let pts = s.outcome === 'top_bins' ? 420 : 250;
        if (s.isHyper) pts += 180;
        if (s.passedRings > 0) pts = (pts + s.scoreDelta) * 2;
        else pts += s.scoreDelta;
        const gained = pts * (this.modeType === 'skill' ? mult : 1);
        this.scorePts += gained;
        this.runCoins += s.outcome === 'top_bins' ? 10 : 6;

        const label = s.outcome === 'top_bins'
          ? this.t(`TRAUMTOR IN DEN WINKEL!! +${gained}`, `TOP-BINS SCREAMER!! +${gained}`)
          : this.t(`TOOOOR! +${gained}`, `GOOOAL! +${gained}`);
        this.flashCallout(label, 1.35);
      } else {
        this.streak = 0;
        const msgMap = {
          saved: this.t('PARADE VOM TORWART!', 'KEEPER SAVED IT!'),
          wall: this.t('IN DIE MAUER! MEHR EFFET!', 'BLOCKED BY WALL! BEND AROUND!'),
          post: this.t('PFOSTEN / LATTE!', 'WOODWORK! SO CLOSE!'),
          miss: this.t('KNAPP VORBEI!', 'JUST WIDE!')
        };
        this.flashCallout(msgMap[s.outcome] || this.t('DANEBEN', 'MISS'), 1.15);
      }

      this.phase = 'post_shot';
      this.postShotTimer = 1.05;
      this.refreshHud();
    }

    advanceAfterShot() {
      this.roundIdx += 1;
      if (this.modeType === 'skill' && this.activeDrillId === 'drill_practice') {
        this.prepareStageRound(false);
        this.phase = 'aiming';
        this.refreshHud();
        return;
      }

      if (this.shotsLeft <= 0) {
        this.finishRunSummary();
        return;
      }

      if (this.modeType === 'skill' && this.activeDrillId === 'drill_targets') {
        const remaining = (this.obstacles.targets || []).filter((t) => !t.hit).length;
        if (remaining === 0) {
          this.scorePts += 400;
          this.flashCallout(this.t('ALLE ZIELE ABRÄUMT! +400 BONUS!', 'CLEAN SWEEP! +400 BONUS!'), 1.2);
          this.obstacles = this.R.buildSkillTargetsForDrill(this.activeDrillId, this.roundIdx, this.stage.goalDist);
        }
      } else if (this.modeType === 'skill' && this.activeDrillId === 'drill_slalom') {
        this.obstacles = this.R.buildSkillTargetsForDrill(this.activeDrillId, this.roundIdx, this.stage.goalDist);
      }

      this.setNextSpotForRound();
      this.sim = null;
      this.phase = 'aiming';
      this.refreshHud();
    }

    finishRunSummary() {
      this.phase = 'summary';
      let win = false;
      if (this.modeType === 'boss') {
        const boss = this.R.BOSS_LEVELS[this.activeBossIdx] || this.R.BOSS_LEVELS[0];
        win = this.goalsScored >= boss.goalsNeeded;
        if (win) {
          this.runCoins += boss.rewardCoins;
          this.unlockedBossIdx = Math.max(this.unlockedBossIdx, Math.min(this.R.BOSS_LEVELS.length - 1, this.activeBossIdx + 1));
        }
        this.saveBestScore(boss.id, this.goalsScored);
      } else {
        const drill = this.R.SKILL_DRILLS.find((d) => d.id === this.activeDrillId);
        const medal = this.R.evaluateSkillMedal(drill, this.scorePts);
        win = medal === 'GOLD' || medal === 'ADLER' || medal === 'SILBER';
        if (medal === 'ADLER') this.runCoins += 30;
        else if (medal === 'GOLD') this.runCoins += 20;
        else if (medal === 'SILBER') this.runCoins += 10;
        else if (medal === 'BRONZE') this.runCoins += 5;
        this.saveBestScore(this.activeDrillId, this.scorePts);
      }

      if (this.cb.onRunComplete) {
        this.cb.onRunComplete({
          goals: this.goalsScored,
          coins: this.runCoins,
          score: this.scorePts,
          shotsTotal: this.shotsTaken
        });
      }
      this.refreshHud();
    }

    /* ==================== STAGE & ROUND SETUP ==================== */
    prepareStageRound(keepHub) {
      this.shotsTaken = 0;
      this.goalsScored = 0;
      this.scorePts = 0;
      this.streak = 0;
      this.runCoins = 0;
      this.roundIdx = 0;
      this.sim = null;
      this.pendingShot = null;
      this.swipePoints = [];
      this.previewShot = null;

      if (this.modeType === 'boss') {
        const b = this.R.BOSS_LEVELS[this.activeBossIdx] || this.R.BOSS_LEVELS[0];
        this.shotsLeft = b.kicks;
        this.spotX = 0;
        const wall = this.R.buildWallFormation(b.wallCount, b.wallDist, 0, b.goalDist);
        this.stage = {
          goalDist: b.goalDist,
          spotX: 0,
          keeperActive: true,
          gkStartX: this.R.getKeeperStartX(0, wall.length),
          gkReaction: b.gkReaction,
          gkDiveSpeed: b.gkDiveSpeed,
          keeperKit: b.keeperKit,
          wind: b.wind,
          wall
        };
        this.obstacles = this.R.buildBossObstacles(b);
      } else {
        const d = this.R.SKILL_DRILLS.find((x) => x.id === this.activeDrillId) || this.R.SKILL_DRILLS[0];
        this.shotsLeft = d.shots;
        if (d.id === 'drill_practice') {
          this.spotX = this.practiceCfg.spotX;
          const wall = this.R.buildWallFormation(this.practiceCfg.wallCount, 9.15, this.practiceCfg.spotX, this.practiceCfg.goalDist);
          this.stage = {
            goalDist: this.practiceCfg.goalDist,
            spotX: this.practiceCfg.spotX,
            keeperActive: this.practiceCfg.keeperActive,
            gkStartX: this.R.getKeeperStartX(this.practiceCfg.spotX, wall.length),
            gkReaction: d.gkReaction,
            gkDiveSpeed: d.gkDiveSpeed,
            keeperKit: '#15803d',
            wind: this.practiceCfg.wind,
            wall
          };
          this.obstacles = { targets: [], rings: [], iceShields: [], lowBlockers: [] };
        } else {
          this.spotX = 0;
          const wall = this.R.buildWallFormation(d.wallCount, d.wallDist, 0, d.goalDist, d.wallHeightOverride);
          this.stage = {
            goalDist: d.goalDist,
            spotX: 0,
            keeperActive: !!d.keeperActive,
            gkStartX: this.R.getKeeperStartX(0, wall.length),
            gkReaction: d.gkReaction || 0.28,
            gkDiveSpeed: d.gkDiveSpeed || 5.4,
            keeperKit: '#0369a1',
            wind: 0,
            wall
          };
          this.obstacles = this.R.buildSkillTargetsForDrill(d.id, 0, d.goalDist);
        }
      }

      if (!keepHub) {
        this.phase = 'aiming';
      }
      this.refreshHud();
    }

    setNextSpotForRound() {
      if (this.modeType === 'boss') {
        const b = this.R.BOSS_LEVELS[this.activeBossIdx] || this.R.BOSS_LEVELS[0];
        const offsets = [0, -b.spotXRange * 0.6, b.spotXRange * 0.7, -b.spotXRange, b.spotXRange, 0];
        this.spotX = offsets[this.roundIdx % offsets.length];
        this.stage.spotX = this.spotX;
        this.stage.wall = this.R.buildWallFormation(b.wallCount, b.wallDist, this.spotX, b.goalDist);
        this.stage.gkStartX = this.R.getKeeperStartX(this.spotX, this.stage.wall.length);
      } else {
        this.spotX = 0;
        this.stage.spotX = 0;
        const d = this.R.SKILL_DRILLS.find((x) => x.id === this.activeDrillId) || this.R.SKILL_DRILLS[0];
        this.stage.wall = this.R.buildWallFormation(d.wallCount, d.wallDist, 0, d.goalDist, d.wallHeightOverride);
        this.stage.gkStartX = this.R.getKeeperStartX(0, this.stage.wall.length);
      }
    }

    startNewRun() {
      this.prepareStageRound(false);
      this.flashCallout(
        this.modeType === 'boss'
          ? this.t('KURVE ZIEHEN & TREFFEN!', 'SWIPE TO CURVE & SCORE!')
          : this.t('SKILLS TRAINING BEREIT!', 'SKILLS TRAINING READY!'),
        1.15
      );
      if (this.cb.onSfx) this.cb.onSfx('whistle');
    }

    /* ==================== PHASER COMPOSITE RENDERER ==================== */
    renderScene(scene, w, h, timeSec) {
      // Compatible with both full Phaser Scene and lightweight Node gfx mock
      const skyGfx = scene.skyGfx || scene.gfx;
      const pitchGfx = scene.pitchGfx || scene.gfx;
      const goalBackGfx = scene.goalBackGfx || scene.gfx;
      const goalFrontGfx = scene.goalFrontGfx || scene.gfx;
      const fgGfx = scene.fgGfx || scene.gfx;
      if (!pitchGfx || !fgGfx) return;

      if (skyGfx) skyGfx.clear();
      pitchGfx.clear();
      if (goalBackGfx !== pitchGfx) goalBackGfx.clear();
      if (goalFrontGfx !== pitchGfx) goalFrontGfx.clear();
      fgGfx.clear();

      const vp = this.R.createViewportCamera(w, h, this.spotX, this.stage.goalDist);
      const P = (wx, wy, wz) => this.R.projectWorld(wx, wy, wz, vp);

      // 1. Sky fallback behind stadium backdrop + Painted Alpine Stadium Backdrop
      if (skyGfx) {
        skyGfx.fillStyle(0x16243b, 1);
        skyGfx.fillRect(0, 0, w, vp.horizonY + 14);
      }
      if (scene.bgImage) {
        const bgTexW = scene.bgImage.width || 1600;
        const bgTexH = scene.bgImage.height || 900;
        const horizonPixelY = vp.horizonY + 8;
        const scaleX = (w + 60) / bgTexW;
        const scaleY = (horizonPixelY + 10) / (bgTexH * 0.65);
        const sc = Math.max(scaleX, scaleY);
        scene.bgImage.setPosition(w * 0.5 - vp.camX * 6, horizonPixelY);
        scene.bgImage.setScale(sc);
      }

      // 2. Seamless Full-Height Striped Perspective Pitch (extends to z = -5.1 past bottom of portrait/landscape screens!)
      const turfSlices = 14;
      const minZ = -5.1;
      const maxZ = this.stage.goalDist + 10;
      for (let i = 0; i < turfSlices; i++) {
        const z0 = minZ + (i / turfSlices) * (maxZ - minZ);
        const z1 = minZ + ((i + 1) / turfSlices) * (maxZ - minZ);
        const a = P(-32, 0, z0);
        const b = P(32, 0, z0);
        const c = P(32, 0, z1);
        const d = P(-32, 0, z1);
        if (!a || !b || !c || !d) continue;
        pitchGfx.fillStyle(i % 2 === 0 ? 0x1e6f40 : 0x185c34, 1);
        pitchGfx.fillPoints([a, b, c, d], true);
      }

      // Floodlight ground pool around free-kick spot
      const spotP = P(this.spotX, 0, 0);
      if (spotP) {
        pitchGfx.fillStyle(0xfef3c7, 0.08);
        pitchGfx.fillEllipse(spotP.x, spotP.y, spotP.scale * 3.4, spotP.scale * 1.15);
      }

      // Crisp chalk lines
      const gz = this.stage.goalDist;
      pitchGfx.lineStyle(2.5, 0xfaf5e8, 0.85);
      this.drawWorldLine(pitchGfx, vp, -22, 0, gz, 22, 0, gz);
      this.drawWorldLine(pitchGfx, vp, -13.5, 0, gz - 16.5, 13.5, 0, gz - 16.5);
      this.drawWorldLine(pitchGfx, vp, -13.5, 0, gz - 16.5, -13.5, 0, gz);
      this.drawWorldLine(pitchGfx, vp, 13.5, 0, gz - 16.5, 13.5, 0, gz);
      this.drawWorldLine(pitchGfx, vp, -6.5, 0, gz - 5.5, 6.5, 0, gz - 5.5);
      this.drawWorldLine(pitchGfx, vp, -6.5, 0, gz - 5.5, -6.5, 0, gz);
      this.drawWorldLine(pitchGfx, vp, 6.5, 0, gz - 5.5, 6.5, 0, gz);

      // 3. Goal Net Back, Obstacles & Shadows
      this.drawAlpineGoalNet(goalBackGfx, vp, gz);
      this.drawObstacles(goalBackGfx, fgGfx, vp, timeSec);

      // 4. Goalkeeper Sprite (Ready Crouch -> Full Dive)
      const gkX = this.sim ? this.sim.gkX : (typeof this.stage.gkStartX === 'number' ? this.stage.gkStartX : 0);
      const gkY = this.sim ? this.sim.gkY : 0.95;
      const gkZ = gz - 0.38;
      const isDiving = !!(this.sim && this.sim.gkDiving);
      const diveVX = isDiving ? (this.sim.gkDiveTargetX - gkX) : 0;
      if (this.stage.keeperActive) {
        const shP = P(gkX, 0, gkZ);
        if (shP) {
          pitchGfx.fillStyle(0x091612, 0.45);
          pitchGfx.fillEllipse(shP.x, shP.y, shP.scale * (isDiving ? 1.55 : 1.05), shP.scale * 0.32);
        }
        if (scene.keeperSprite) {
          scene.keeperSprite.setVisible(true);
          const feetP = P(gkX, isDiving ? Math.max(0.25, gkY - 0.4) : 0, gkZ);
          const topP = P(gkX, isDiving ? (gkY + 0.85) : 1.88, gkZ);
          if (feetP && topP) {
            const targetKey = isDiving && scene.textures.exists('spr_keeper_dive') ? 'spr_keeper_dive' : 'spr_keeper_ready';
            if (scene.keeperSprite.texture.key !== targetKey) {
              scene.keeperSprite.setTexture(targetKey);
            }
            const targetH = Math.max(36, feetP.y - topP.y);
            const sprScale = targetH / Math.max(1, scene.keeperSprite.height);
            scene.keeperSprite.setPosition(feetP.x, feetP.y);
            scene.keeperSprite.setScale(sprScale);
            if (isDiving) {
              const dir = (this.sim.gkDiveTargetX - (this.stage.gkStartX || 0)) >= 0 ? 1 : -1;
              scene.keeperSprite.setOrigin(0.5, 0.55);
              scene.keeperSprite.setFlipX(dir < 0);
              scene.keeperSprite.setRotation(dir * 0.08);
            } else {
              scene.keeperSprite.setOrigin(0.5, 0.96);
              scene.keeperSprite.setFlipX(false);
              scene.keeperSprite.setRotation(0);
            }
          }
        }
      } else if (scene.keeperSprite) {
        scene.keeperSprite.setVisible(false);
      }

      // 5. Crisp 3D-Beveled Goal Frame (in front of keeper)
      this.drawAlpineGoalFrame(goalFrontGfx, vp, gz);

      // 6. Defensive Wall Sprites
      const wall = this.stage.wall || [];
      const jumpOff = this.phase === 'flight' && this.sim && this.sim.elapsed < 0.55
        ? Math.sin((this.sim.elapsed / 0.55) * Math.PI) * 0.34
        : 0;
      if (scene.defenderSprites) {
        for (let i = 0; i < scene.defenderSprites.length; i++) {
          const spr = scene.defenderSprites[i];
          if (i < wall.length) {
            const man = wall[i];
            const shP = P(man.x, 0, man.z);
            if (shP) {
              pitchGfx.fillStyle(0x091612, 0.42);
              pitchGfx.fillEllipse(shP.x, shP.y, shP.scale * 0.65, shP.scale * 0.22);
            }
            const bP = P(man.x, jumpOff, man.z);
            const tP = P(man.x, man.height + jumpOff, man.z);
            if (bP && tP) {
              spr.setVisible(true);
              const targetH = Math.max(36, bP.y - tP.y);
              spr.setPosition(bP.x, bP.y);
              spr.setScale(targetH / Math.max(1, spr.height));
            }
          } else {
            spr.setVisible(false);
          }
        }
      }

      // 7. Wind Snow Streaks
      if (Math.abs(this.stage.wind) > 0.2) {
        fgGfx.fillStyle(0xfaf5e8, 0.48);
        for (const wd of this.windDrops) {
          fgGfx.fillCircle(wd.x * w, wd.y * h, 2.2);
        }
      }

      // 8. Aim Curve Preview & Finger Swipe Ribbon
      if (this.phase === 'aiming' && this.previewShot && this.showGhostPreview) {
        const frac = this.modeType === 'skill' ? 0.98 : Math.max(0.58, 0.96 - this.activeBossIdx * 0.08);
        const dots = this.R.sampleAimPreview(this.previewShot, this.spotX, gz, frac);
        for (let i = 0; i < dots.length; i++) {
          const dp = P(dots[i].x, dots[i].y, dots[i].z);
          if (!dp) continue;
          const alpha = 0.88 * (1 - (i / (dots.length + 2)) * 0.5);
          fgGfx.fillStyle(0xfef08a, alpha);
          fgGfx.fillCircle(dp.x, dp.y, Math.max(2.6, 6.4 - i * 0.14));
        }

        const tp = P(this.previewShot.targetX, this.previewShot.targetY, gz);
        if (tp) {
          fgGfx.lineStyle(3, 0xd90429, 0.95);
          fgGfx.strokeCircle(tp.x, tp.y, 13);
          fgGfx.fillStyle(0xfaf5e8, 0.98);
          fgGfx.fillCircle(tp.x, tp.y, 4.5);
        }
      }

      if (this.swipePoints.length >= 2) {
        fgGfx.lineStyle(6.5, 0xd90429, 0.45);
        fgGfx.beginPath();
        fgGfx.moveTo(this.swipePoints[0].x, this.swipePoints[0].y);
        for (let i = 1; i < this.swipePoints.length; i++) {
          fgGfx.lineTo(this.swipePoints[i].x, this.swipePoints[i].y);
        }
        fgGfx.strokePath();

        fgGfx.lineStyle(2.5, 0xfef3c7, 0.95);
        fgGfx.beginPath();
        fgGfx.moveTo(this.swipePoints[0].x, this.swipePoints[0].y);
        for (let i = 1; i < this.swipePoints.length; i++) {
          fgGfx.lineTo(this.swipePoints[i].x, this.swipePoints[i].y);
        }
        fgGfx.strokePath();
      }

      // 9. Ball Ground Shadow + Curved Trail + Spinning Ball Texture + Timed Finishing Ring
      const bx = this.sim ? this.sim.x : this.spotX;
      const by = this.sim ? this.sim.y : this.R.TUNING.BALL_RADIUS;
      const bz = this.sim ? this.sim.z : 0;

      const shadP = P(bx, 0, bz);
      const ballP = P(bx, by, bz);
      if (shadP) {
        const sRad = Math.max(4, shadP.scale * this.R.TUNING.BALL_RADIUS * (1.25 - Math.min(0.65, by * 0.15)));
        pitchGfx.fillStyle(0x091612, 0.48);
        pitchGfx.fillEllipse(shadP.x, shadP.y, sRad * 2.1, sRad * 0.72);
      }

      const ballPalette = BALL_PALETTES[this.ballId] || BALL_PALETTES.classic;
      if (this.sim && this.sim.trail.length >= 2) {
        const tCol = this.sim.isHyper ? 0xff4500 : ballPalette.trail;
        fgGfx.lineStyle(this.sim.isHyper ? 7 : 4.5, tCol, 0.72);
        fgGfx.beginPath();
        let moved = false;
        for (const tp of this.sim.trail) {
          const sp = P(tp.x, tp.y, tp.z);
          if (!sp) continue;
          if (!moved) { fgGfx.moveTo(sp.x, sp.y); moved = true; }
          else fgGfx.lineTo(sp.x, sp.y);
        }
        if (ballP && moved) fgGfx.lineTo(ballP.x, ballP.y);
        fgGfx.strokePath();
      }

      if (ballP) {
        const r = Math.max(6, ballP.scale * this.R.TUNING.BALL_RADIUS);
        if (this.phase === 'aiming' && !this.isSwiping) {
          const pulseR = r * (1.55 + Math.sin(timeSec * 5.2) * 0.22);
          fgGfx.lineStyle(2.5, 0xfef08a, 0.82);
          fgGfx.strokeCircle(ballP.x, ballP.y, pulseR);
        }

        if (this.phase === 'windup') {
          const ratio = Math.max(0, 1 - this.windupElapsed / this.R.TUNING.TIMED_RING_DURATION);
          const inGreen = this.windupElapsed >= this.R.TUNING.GREEN_WINDOW_MIN && this.windupElapsed <= this.R.TUNING.GREEN_WINDOW_MAX;
          const ringCol = inGreen ? 0x22c55e : 0xfacc15;
          fgGfx.lineStyle(inGreen ? 5 : 3, ringCol, 0.95);
          fgGfx.strokeCircle(ballP.x, ballP.y, r * (1.1 + ratio * 2.1));
        }

        if (this.sim && this.sim.isHyper) {
          fgGfx.fillStyle(0xff4500, 0.45);
          fgGfx.fillCircle(ballP.x, ballP.y, r * 1.5);
        }

        if (scene.ballSprite) {
          const texKey = 'ball_' + (BALL_PALETTES[this.ballId] ? this.ballId : 'classic');
          if (scene.ballSprite.texture.key !== texKey && scene.textures.exists(texKey)) {
            scene.ballSprite.setTexture(texKey);
          }
          scene.ballSprite.setVisible(true);
          scene.ballSprite.setPosition(ballP.x, ballP.y);
          scene.ballSprite.setScale((r * 2) / 88);
          scene.ballSprite.setRotation(this.sim ? this.sim.elapsed * 10 : 0);
        } else {
          fgGfx.fillStyle(hexToInt(ballPalette.base), 1);
          fgGfx.fillCircle(ballP.x, ballP.y, r);
        }
      } else if (scene.ballSprite) {
        scene.ballSprite.setVisible(false);
      }

      // 10. Hero #10 Eintracht Striker Sprite
      if (scene.strikerSprite) {
        const hideStriker = this.phase === 'flight' && this.sim && this.sim.elapsed > 0.55;
        if (hideStriker) {
          scene.strikerSprite.setVisible(false);
        } else {
          const prog = this.phase === 'windup'
            ? this.windupElapsed / this.R.TUNING.TIMED_RING_DURATION
            : (this.phase === 'flight' ? 1.0 : 0.0);
          const sx = this.spotX - 0.82 + prog * 0.44;
          const sz = -1.05 + prog * 0.72;
          const bP = P(sx, 0, sz);
          const tP = P(sx, 1.56, sz);
          if (bP && tP) {
            scene.strikerSprite.setVisible(true);
            pitchGfx.fillStyle(0x091612, 0.42);
            pitchGfx.fillEllipse(bP.x, bP.y, bP.scale * 0.9, bP.scale * 0.28);

            const targetH = Math.max(70, bP.y - tP.y);
            scene.strikerSprite.setPosition(bP.x, bP.y);
            scene.strikerSprite.setScale(targetH / Math.max(1, scene.strikerSprite.height));
            const kitCfg = KIT_PALETTES[this.kitId] || KIT_PALETTES['sge-home'];
            scene.strikerSprite.setTint(kitCfg.tint);
          }
        }
      }

      // 11. Impact Sparks & Ice Shards
      for (const sp of this.sparks) {
        const pt = P(sp.x, sp.y, sp.z);
        if (!pt) continue;
        const rad = Math.max(2, (pt.scale * 0.085) * (sp.life / sp.maxLife));
        fgGfx.fillStyle(sp.color, Math.min(1, sp.life * 2));
        fgGfx.fillCircle(pt.x, pt.y, rad);
      }
    }

    drawWorldLine(gfx, vp, x1, y1, z1, x2, y2, z2) {
      const a = this.R.projectWorld(x1, y1, z1, vp);
      const b = this.R.projectWorld(x2, y2, z2, vp);
      if (a && b) gfx.lineBetween(a.x, a.y, b.x, b.y);
    }

    drawAlpineGoalNet(gfx, vp, gz) {
      const hw = this.R.TUNING.GOAL_HALF_W;
      const gh = this.R.TUNING.GOAL_HEIGHT;
      const gd = this.R.TUNING.GOAL_DEPTH;

      const cols = 14;
      const rows = 5;
      const rippleAmp = this.netRippleTimer > 0 ? Math.sin(this.netRippleTimer * 28) * this.netRippleTimer * 0.38 : 0;

      // Subtle shaded back net backdrop
      const bl = this.R.projectWorld(-hw, 0, gz + gd, vp);
      const br = this.R.projectWorld(hw, 0, gz + gd, vp);
      const tr = this.R.projectWorld(hw, gh * 0.92, gz + gd, vp);
      const tl = this.R.projectWorld(-hw, gh * 0.92, gz + gd, vp);
      if (bl && br && tr && tl) {
        gfx.fillStyle(0x091612, 0.24);
        gfx.fillPoints([bl, br, tr, tl], true);
      }

      gfx.lineStyle(1.4, 0xfaf5e8, 0.45);
      for (let i = 0; i <= cols; i++) {
        const wx = -hw + (i / cols) * hw * 2;
        const distEffect = Math.max(0, 1 - Math.abs(wx - this.netImpactX) * 0.4) * rippleAmp;
        this.drawWorldLine(gfx, vp, wx, 0, gz + gd + distEffect, wx, gh, gz + gd * 0.8 + distEffect);
        this.drawWorldLine(gfx, vp, wx, gh, gz, wx, gh, gz + gd * 0.8 + distEffect);
      }
      for (let j = 0; j <= rows; j++) {
        const wy = (j / rows) * gh;
        this.drawWorldLine(gfx, vp, -hw, wy, gz + gd * 0.85, hw, wy, gz + gd * 0.85);
      }
    }

    drawAlpineGoalFrame(gfx, vp, gz) {
      const hw = this.R.TUNING.GOAL_HALF_W;
      const gh = this.R.TUNING.GOAL_HEIGHT;

      // Cast goal shadow along ground
      gfx.lineStyle(6, 0x091612, 0.35);
      this.drawWorldLine(gfx, vp, -hw, 0, gz, hw, 0, gz + 0.45);

      // Bold ink outer outline
      gfx.lineStyle(7, 0x162e26, 0.95);
      this.drawWorldLine(gfx, vp, -hw, 0, gz, -hw, gh, gz);
      this.drawWorldLine(gfx, vp, hw, 0, gz, hw, gh, gz);
      this.drawWorldLine(gfx, vp, -hw, gh, gz, hw, gh, gz);

      // Crisp chalk-white goalpost tubes
      gfx.lineStyle(4, 0xfaf5e8, 1);
      this.drawWorldLine(gfx, vp, -hw, 0, gz, -hw, gh, gz);
      this.drawWorldLine(gfx, vp, hw, 0, gz, hw, gh, gz);
      this.drawWorldLine(gfx, vp, -hw, gh, gz, hw, gh, gz);
    }

    drawObstacles(backGfx, fgGfx, vp, timeSec) {
      const obs = this.obstacles;
      if (!obs) return;

      if (obs.rings) {
        for (const r of obs.rings) {
          const cp = this.R.projectWorld(r.x, r.y, r.z, vp);
          if (!cp) continue;
          const rp = r.r * cp.scale;
          const col = r.passed ? 0x22c55e : 0xfacc15;
          fgGfx.lineStyle(6, 0x162e26, 0.85);
          fgGfx.strokeCircle(cp.x, cp.y, rp + Math.sin(timeSec * 4) * 2);
          fgGfx.lineStyle(3.5, col, 0.98);
          fgGfx.strokeCircle(cp.x, cp.y, rp + Math.sin(timeSec * 4) * 2);
        }
      }

      if (obs.lowBlockers) {
        for (const blk of obs.lowBlockers) {
          const bl = this.R.projectWorld(blk.x - blk.halfW, 0, blk.z, vp);
          const tr = this.R.projectWorld(blk.x + blk.halfW, blk.height, blk.z, vp);
          if (!bl || !tr) continue;
          backGfx.fillStyle(0x78350f, 0.95);
          backGfx.fillRect(bl.x, tr.y, tr.x - bl.x, bl.y - tr.y);
          backGfx.lineStyle(2.5, 0x162e26, 1);
          backGfx.strokeRect(bl.x, tr.y, tr.x - bl.x, bl.y - tr.y);
        }
      }

      if (obs.iceShields) {
        for (const sh of obs.iceShields) {
          if (!sh.intact) continue;
          const bl = this.R.projectWorld(sh.x - sh.halfW, sh.y - sh.halfH, sh.z, vp);
          const tr = this.R.projectWorld(sh.x + sh.halfW, sh.y + sh.halfH, sh.z, vp);
          if (!bl || !tr) continue;
          backGfx.fillStyle(0x38bdf8, 0.62);
          backGfx.fillRect(bl.x, tr.y, tr.x - bl.x, bl.y - tr.y);
          backGfx.lineStyle(3, 0xe0f2fe, 0.95);
          backGfx.strokeRect(bl.x, tr.y, tr.x - bl.x, bl.y - tr.y);
        }
      }

      if (obs.targets) {
        for (const t of obs.targets) {
          if (t.hit) continue;
          const cp = this.R.projectWorld(t.x, t.y, t.z, vp);
          if (!cp) continue;
          const rp = t.r * cp.scale;
          backGfx.fillStyle(0xd90429, 0.96);
          backGfx.fillCircle(cp.x, cp.y, rp);
          backGfx.fillStyle(0xfaf5e8, 1);
          backGfx.fillCircle(cp.x, cp.y, rp * 0.66);
          backGfx.fillStyle(0xd90429, 1);
          backGfx.fillCircle(cp.x, cp.y, rp * 0.34);
          backGfx.lineStyle(2.5, 0x162e26, 1);
          backGfx.strokeCircle(cp.x, cp.y, rp);
        }
      }
    }

    spawnSparks(x, y, z, color, count, speed) {
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = (0.4 + Math.random() * 0.6) * (speed || 7);
        this.sparks.push({
          x, y, z,
          vx: Math.cos(ang) * spd,
          vy: 2 + Math.random() * spd * 0.75,
          vz: Math.sin(ang) * spd * 0.4,
          color,
          life: 0.45 + Math.random() * 0.35,
          maxLife: 0.8
        });
      }
    }

    /* ==================== HUD SYNC & MODALS ==================== */
    refreshHud() {
      if (!this.hudEl) return;
      const q = (id) => this.hudEl.querySelector('#' + id);

      const modeTag = q('fspModeTag');
      const scorePrimary = q('fspScorePrimary');
      const ballsEl = q('fspBallsCounter');
      const windPill = q('fspWindPill');
      const pauseBtn = q('fspPauseBtn');
      const fsBtn = q('fspFullscreenBtn');
      const modalCard = q('fspModalCard');
      const hubPicker = q('fspHubPicker');
      const pracBar = q('fspPracticeBar');
      const swipeCue = q('fspSwipeCue');
      const primaryBtn = q('fspPrimaryBtn');
      const extraRow = q('fspModalExtraRow');
      const secBtn = q('fspSecondaryBtn');
      const exitLink = q('fspExitLink');

      if (fsBtn) {
        fsBtn.textContent = this.isInFullscreen() ? this.t('Beenden', 'Exit') : this.t('Vollbild', 'Fullscreen');
      }

      if (this.modeType === 'boss') {
        const b = this.R.BOSS_LEVELS[this.activeBossIdx] || this.R.BOSS_LEVELS[0];
        if (modeTag) modeTag.textContent = b.altitude;
        if (scorePrimary) scorePrimary.textContent = `${this.goalsScored} / ${b.goalsNeeded} ${this.t('Tore', 'Goals')}`;
        if (ballsEl) ballsEl.textContent = `${this.shotsLeft} ${this.t('Bälle', 'Kicks')}`;
      } else {
        const d = this.R.SKILL_DRILLS.find((x) => x.id === this.activeDrillId) || this.R.SKILL_DRILLS[0];
        if (modeTag) modeTag.textContent = this.t(d.tagDe, d.tagEn);
        if (scorePrimary) scorePrimary.textContent = `${this.scorePts} ${this.t('Pkt', 'Pts')}${this.streak >= 2 ? ` · ×${Math.min(4, this.streak)}` : ''}`;
        if (ballsEl) ballsEl.textContent = d.id === 'drill_practice' ? 'ENDLOS' : `${this.shotsLeft} ${this.t('Bälle', 'Kicks')}`;
      }

      if (windPill) {
        const wv = Number(this.stage.wind) || 0;
        if (Math.abs(wv) > 0.1) {
          windPill.classList.remove('hidden');
          windPill.textContent = `Wind ${wv > 0 ? '→' : '←'} ${Math.abs(wv).toFixed(1)}`;
        } else {
          windPill.classList.add('hidden');
        }
      }

      const inActivePlay = this.phase === 'aiming' || this.phase === 'windup' || this.phase === 'flight' || this.phase === 'post_shot';
      if (pauseBtn) {
        pauseBtn.classList.toggle('hidden', !inActivePlay && this.phase !== 'paused');
        const pIcon = q('fspPauseIcon');
        if (pIcon) {
          pIcon.innerHTML = this.phase === 'paused'
            ? '<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor"><polygon points="6,4 20,12 6,20"/></svg>'
            : '<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>';
        }
      }

      if (pracBar) {
        pracBar.classList.toggle('hidden', !(inActivePlay && this.modeType === 'skill' && this.activeDrillId === 'drill_practice'));
        if (this.activeDrillId === 'drill_practice') {
          q('fspPracWallBtn').textContent = `${this.t('Mauer', 'Wall')}: ${this.practiceCfg.wallCount}`;
          q('fspPracKeeperBtn').textContent = `${this.t('Torwart', 'GK')}: ${this.practiceCfg.keeperActive ? this.t('An', 'On') : this.t('Aus', 'Off')}`;
          const windStr = this.practiceCfg.wind === 0 ? '0' : (this.practiceCfg.wind > 0 ? `→ ${this.practiceCfg.wind}` : `← ${Math.abs(this.practiceCfg.wind)}`);
          q('fspPracWindBtn').textContent = `Wind: ${windStr}`;
        }
      }

      if (swipeCue) {
        swipeCue.classList.toggle('hidden', !inActivePlay);
        swipeCue.textContent = this.phase === 'windup'
          ? this.t('JETZT BEIM GRÜNEN BLITZ TIPPEN! (TIMED FINISHING)', 'TAP ON GREEN FLASH FOR HYPER POWER!')
          : this.t('Kurve mit dem Finger ins Tor ziehen (C-Bogen um die Mauer!)', 'Swipe a C-curve around the wall straight into top-bins!');
      }

      if (this.phase === 'hub') {
        modalCard.classList.remove('hidden');
        hubPicker.classList.remove('hidden');
        this.renderHubCards();
        q('fspModalBadge').textContent = 'ADLER-FREISTOSS PRO · FC IPAD EDITION';
        q('fspModalTitle').textContent = this.modeType === 'boss'
          ? this.t('Gipfel-Freistoß Turnier', 'Summit Free-Kick Gauntlet')
          : this.t('FC Skills-Training & Drills', 'FC Skills Training & Drills');
        if (this.modeType === 'boss') {
          const b = this.R.BOSS_LEVELS[this.activeBossIdx];
          q('fspModalSub').textContent = this.t(b.descDe, b.descEn);
          primaryBtn.textContent = this.freePlay
            ? this.t(`${b.altitude} Boss starten (Frei)`, `Start ${b.altitude} Boss (Free)`)
            : this.t(`${b.altitude} Boss spielen (1 Token)`, `Challenge ${b.altitude} Boss (1 Token)`);
        } else {
          const d = this.R.SKILL_DRILLS.find((x) => x.id === this.activeDrillId);
          q('fspModalSub').textContent = this.t(d.descDe, d.descEn);
          primaryBtn.textContent = (this.freePlay || d.id === 'drill_practice')
            ? this.t('Drill starten (Frei)', 'Start Drill (Free)')
            : this.t('Drill starten (1 Token)', 'Start Drill (1 Token)');
        }
        if (secBtn) secBtn.classList.add('hidden');
        if (exitLink) {
          exitLink.href = this.exitUrl || 'index.html';
          exitLink.textContent = this.t('Zur Mathe-Expedition', 'Back to Math');
          exitLink.classList.toggle('hidden', !this.exitUrl);
        }
        extraRow.classList.toggle('hidden', !this.exitUrl);
      } else if (this.phase === 'paused') {
        modalCard.classList.remove('hidden');
        hubPicker.classList.add('hidden');
        q('fspModalBadge').textContent = 'PAUSE';
        q('fspModalTitle').textContent = this.t('Spiel pausiert', 'Game Paused');
        q('fspModalSub').textContent = `${scorePrimary.textContent} · ${ballsEl.textContent}`;
        primaryBtn.textContent = this.t('Weiter spielen', 'Resume');
        secBtn.classList.remove('hidden');
        secBtn.textContent = this.t('Modus wechseln', 'Change Mode');
        if (exitLink) {
          exitLink.href = this.exitUrl || 'index.html';
          exitLink.textContent = this.t('Zur Expedition', 'Back to Math');
          exitLink.classList.toggle('hidden', !this.exitUrl);
        }
        extraRow.classList.remove('hidden');
      } else if (this.phase === 'summary') {
        modalCard.classList.remove('hidden');
        hubPicker.classList.add('hidden');
        if (this.modeType === 'boss') {
          const b = this.R.BOSS_LEVELS[this.activeBossIdx];
          const won = this.goalsScored >= b.goalsNeeded;
          q('fspModalBadge').textContent = won ? 'GIPFEL BEZWUNGEN' : 'ABPFIFF';
          q('fspModalTitle').textContent = won
            ? this.t(`Sieg auf ${b.altitude}!`, `Summit Victory at ${b.altitude}!`)
            : this.t(`${this.goalsScored} von ${b.goalsNeeded} Toren`, `${this.goalsScored} of ${b.goalsNeeded} Goals`);
          q('fspModalSub').textContent = this.t(
            `Tore: ${this.goalsScored} · Punkte: ${this.scorePts} · Prämie: +${this.runCoins} Münzen`,
            `Goals: ${this.goalsScored} · Score: ${this.scorePts} · Reward: +${this.runCoins} Coins`
          );
        } else {
          const d = this.R.SKILL_DRILLS.find((x) => x.id === this.activeDrillId);
          const medal = this.R.evaluateSkillMedal(d, this.scorePts) || 'BRONZE';
          q('fspModalBadge').textContent = `${this.t('MEDAILLE', 'MEDAL')}: ${medal}`;
          q('fspModalTitle').textContent = `${this.t(d.nameDe, d.nameEn)} — ${this.scorePts} ${this.t('Pkt', 'Pts')}`;
          q('fspModalSub').textContent = this.t(
            `Treffer: ${this.goalsScored}/${this.shotsTaken} · Prämie: +${this.runCoins} Münzen`,
            `Scored: ${this.goalsScored}/${this.shotsTaken} · Reward: +${this.runCoins} Coins`
          );
        }
        primaryBtn.textContent = this.freePlay
          ? this.t('Nochmal spielen (Frei)', 'Play Again (Free)')
          : this.t('Nochmal (1 Token)', 'Play Again (1 Token)');
        secBtn.classList.remove('hidden');
        secBtn.textContent = this.t('Zur Drill-Auswahl', 'Choose Mode / Drill');
        if (exitLink) {
          exitLink.href = this.exitUrl || 'index.html';
          exitLink.textContent = this.t('Zur Mathe-Expedition', 'Back to Math');
          exitLink.classList.toggle('hidden', !this.exitUrl);
        }
        extraRow.classList.remove('hidden');
      } else {
        modalCard.classList.add('hidden');
      }
    }

    renderHubCards() {
      const q = (id) => this.hudEl.querySelector('#' + id);
      const grid = q('fspHubGrid');
      const tabB = q('fspTabBoss');
      const tabS = q('fspTabSkills');
      if (!grid) return;

      tabB.className = 'py-1.5 rounded-lg text-xs font-extrabold transition ' +
        (this.modeType === 'boss' ? 'bg-[#1b4332] text-[#faf5e8]' : 'text-[#162e26]');
      tabS.className = 'py-1.5 rounded-lg text-xs font-extrabold transition ' +
        (this.modeType === 'skill' ? 'bg-[#d90429] text-white' : 'text-[#162e26]');

      grid.innerHTML = '';
      if (this.modeType === 'boss') {
        this.R.BOSS_LEVELS.forEach((b, idx) => {
          const unlocked = this.freePlay || idx <= this.unlockedBossIdx;
          const active = this.activeBossIdx === idx;
          const best = this.bestSkillScores[b.id] || 0;
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.disabled = !unlocked;
          btn.className = 'p-2 rounded-xl border-2 text-left transition ' +
            (active
              ? 'border-[#d90429] bg-[#fff5f6]'
              : (unlocked ? 'border-[#cfc3ab] bg-white hover:border-[#162e26]' : 'border-[#d6ccb8] bg-[#ebe2d0] opacity-60'));
          btn.innerHTML = `
            <div class="flex items-center justify-between gap-1 text-[10px] font-black mono-math">
              <span class="text-[#1b4332]">${b.altitude}</span>
              <span class="text-[#d97706]">${best > 0 ? `${best}/${b.goalsNeeded}` : `+${b.rewardCoins}`}</span>
            </div>
            <div class="font-extrabold text-[11px] sm:text-xs text-[#162e26] truncate">${this.t(b.nameDe, b.nameEn)}</div>
          `;
          btn.addEventListener('click', () => {
            this.activeBossIdx = idx;
            this.prepareStageRound(true);
          });
          grid.appendChild(btn);
        });
      } else {
        this.R.SKILL_DRILLS.forEach((d) => {
          const active = this.activeDrillId === d.id;
          const best = this.bestSkillScores[d.id] || 0;
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'p-2 rounded-xl border-2 text-left transition ' +
            (active ? 'border-[#d90429] bg-[#fff5f6]' : 'border-[#cfc3ab] bg-white hover:border-[#162e26]');
          btn.innerHTML = `
            <div class="flex items-center justify-between gap-1 text-[9px] sm:text-[10px] font-black mono-math">
              <span class="text-[#d90429]">${this.t(d.tagDe, d.tagEn)}</span>
              ${best > 0 ? `<span class="text-[#15803d]">${best}</span>` : ''}
            </div>
            <div class="font-extrabold text-[11px] sm:text-xs text-[#162e26] truncate">${this.t(d.nameDe, d.nameEn)}</div>
          `;
          btn.addEventListener('click', () => {
            this.activeDrillId = d.id;
            this.prepareStageRound(true);
          });
          grid.appendChild(btn);
        });
      }
    }

    flashCallout(text, dur) {
      const el = this.hudEl && this.hudEl.querySelector('#fspCallout');
      if (!el) return;
      el.textContent = text;
      el.classList.remove('hidden');
      clearTimeout(this._calloutTimer);
      this._calloutTimer = setTimeout(() => el.classList.add('hidden'), (dur || 1.1) * 1000);
    }

    /* ==================== PAUSE, FULLSCREEN & EVENT WIRING ==================== */
    pauseGame(silent) {
      if (this.phase === 'hub' || this.phase === 'summary' || this.phase === 'paused') return;
      this.prePausePhase = this.phase;
      this.phase = 'paused';
      this.isSwiping = false;
      this.swipePoints = [];
      this.refreshHud();
      if (!silent && this.cb.onSfx) this.cb.onSfx('tap');
    }

    resumeGame() {
      if (this.phase !== 'paused') return;
      this.phase = this.prePausePhase || 'aiming';
      this.refreshHud();
      if (this.cb.onSfx) this.cb.onSfx('tap');
    }

    togglePause() {
      if (this.phase === 'paused') this.resumeGame();
      else this.pauseGame(false);
    }

    isInFullscreen() {
      if (this.isPseudoFullscreen) return true;
      if (typeof document === 'undefined') return false;
      return !!(document.fullscreenElement || document.webkitFullscreenElement);
    }

    toggleFullscreen() {
      if (typeof document === 'undefined') return;
      const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
      if (fsEl || this.isPseudoFullscreen) {
        if (fsEl) {
          const ex = document.exitFullscreen || document.webkitExitFullscreen;
          if (typeof ex === 'function') { try { Promise.resolve(ex.call(document)).catch(() => {}); } catch (e) {} }
        }
        if (this.isPseudoFullscreen && this.container) {
          this.container.classList.remove('fsp-pseudo-fullscreen');
          document.body.style.overflow = this._prevOverflow || '';
          this.isPseudoFullscreen = false;
        }
        setTimeout(() => { this.refreshHud(); this.resize(); }, 60);
        return;
      }

      const target = this.container;
      const rect = target.getBoundingClientRect ? target.getBoundingClientRect() : { width: 800, height: 500 };
      const isEmbeddedSmaller = typeof window !== 'undefined' && (window.innerWidth - rect.width > 40 || window.innerHeight - rect.height > 40);
      const reqFn = target && (target.requestFullscreen || target.webkitRequestFullscreen || target.webkitRequestFullScreen);
      const canNative = !!(document.fullscreenEnabled || document.webkitFullscreenEnabled) && typeof reqFn === 'function';

      const doPseudo = () => {
        if (isEmbeddedSmaller && target) {
          this._prevOverflow = document.body.style.overflow;
          document.body.style.overflow = 'hidden';
          target.classList.add('fsp-pseudo-fullscreen');
          this.isPseudoFullscreen = true;
          this.refreshHud();
          this.resize();
        } else {
          this.flashCallout(this.t('iPad-Vollbild: Teilen → „Zum Home-Bildschirm“', 'iPad Fullscreen: Share → Add to Home Screen'), 2.8);
        }
      };

      if (canNative) {
        try {
          Promise.resolve(reqFn.call(target)).then(() => {
            this.refreshHud();
            setTimeout(() => this.resize(), 60);
          }).catch(doPseudo);
          return;
        } catch (e) {}
      }
      doPseudo();
    }

    resize() {
      // Strictly guard against calling Phaser ScaleManager.resize before canvas/boot completes!
      if (!this.phaserGame || !this.phaserGame.isBooted || !this.phaserGame.scale || !this.phaserGame.scale.canvas) return;
      if (!this.mountEl) return;
      const r = this.mountEl.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        this.phaserGame.scale.resize(Math.round(r.width), Math.round(r.height));
      }
    }

    bindWindowAndHudEvents() {
      if (typeof document !== 'undefined') {
        const onFs = () => { this.refreshHud(); setTimeout(() => this.resize(), 60); };
        document.addEventListener('fullscreenchange', onFs);
        document.addEventListener('webkitfullscreenchange', onFs);
        document.addEventListener('visibilitychange', () => {
          if (document.hidden) this.pauseGame(true);
        });
      }

      if (typeof window !== 'undefined') {
        const syncResize = () => this.resize();
        window.addEventListener('resize', syncResize);
        window.addEventListener('orientationchange', () => setTimeout(syncResize, 120));
        if (window.visualViewport && typeof window.visualViewport.addEventListener === 'function') {
          window.visualViewport.addEventListener('resize', syncResize);
        }
        if (typeof ResizeObserver === 'function' && this.mountEl) {
          this._ro = new ResizeObserver(syncResize);
          this._ro.observe(this.mountEl);
        }
        window.addEventListener('keydown', (e) => {
          if ((e.code === 'Escape' || e.code === 'KeyP') && !e.repeat) {
            if (this.phase !== 'hub' && this.phase !== 'summary') {
              e.preventDefault();
              this.togglePause();
            }
          }
        });
      }

      const q = (id) => this.hudEl && this.hudEl.querySelector('#' + id);
      const tabBoss = q('fspTabBoss');
      const tabSkills = q('fspTabSkills');
      if (tabBoss) tabBoss.addEventListener('click', () => { this.modeType = 'boss'; this.prepareStageRound(true); });
      if (tabSkills) tabSkills.addEventListener('click', () => { this.modeType = 'skill'; this.prepareStageRound(true); });

      const prim = q('fspPrimaryBtn');
      if (prim) {
        prim.addEventListener('click', () => {
          if (this.phase === 'paused') {
            this.resumeGame();
            return;
          }
          const isFreeRun = this.freePlay || (this.modeType === 'skill' && this.activeDrillId === 'drill_practice');
          if (!isFreeRun && this.cb.onRequestStart) {
            this.cb.onRequestStart();
          } else {
            this.startNewRun();
          }
        });
      }

      const sec = q('fspSecondaryBtn');
      if (sec) {
        sec.addEventListener('click', () => {
          this.phase = 'hub';
          this.prepareStageRound(true);
        });
      }

      const pauseBtn = q('fspPauseBtn');
      if (pauseBtn) pauseBtn.addEventListener('click', () => this.togglePause());

      const fsBtn = q('fspFullscreenBtn');
      if (fsBtn) fsBtn.addEventListener('click', () => this.toggleFullscreen());

      const tuneBtn = q('fspTuneBtn');
      const closeTune = q('fspCloseTuneBtn');
      const drawer = q('fspTuningDrawer');
      if (tuneBtn && drawer) {
        tuneBtn.addEventListener('click', () => {
          this.showTuningDrawer = !this.showTuningDrawer;
          drawer.classList.toggle('hidden', !this.showTuningDrawer);
        });
      }
      if (closeTune && drawer) {
        closeTune.addEventListener('click', () => {
          this.showTuningDrawer = false;
          drawer.classList.add('hidden');
        });
      }

      const chkG = q('fspChkGhost');
      if (chkG) chkG.addEventListener('change', (e) => { this.showGhostPreview = !!e.target.checked; });
      const chkM = q('fspChkMotion');
      if (chkM) chkM.addEventListener('change', (e) => { this.reduceMotion = !!e.target.checked; });

      const rngC = q('fspRngCurve');
      if (rngC) {
        rngC.addEventListener('input', (e) => {
          const val = Number(e.target.value);
          this.R.TUNING.MAX_CURVE_METERS = val;
          q('fspValCurve').textContent = val.toFixed(2).replace('.', ',');
        });
      }
      const rngS = q('fspRngSpeed');
      if (rngS) {
        rngS.addEventListener('input', (e) => {
          const val = Number(e.target.value);
          this.R.TUNING.MAX_SHOT_SPEED = val;
          q('fspValSpeed').textContent = String(val);
        });
      }

      const pWall = q('fspPracWallBtn');
      if (pWall) {
        pWall.addEventListener('click', () => {
          const nextW = [0, 2, 3, 4, 5];
          const curIdx = nextW.indexOf(this.practiceCfg.wallCount);
          this.practiceCfg.wallCount = nextW[(curIdx + 1) % nextW.length];
          this.prepareStageRound(false);
        });
      }
      const pGk = q('fspPracKeeperBtn');
      if (pGk) {
        pGk.addEventListener('click', () => {
          this.practiceCfg.keeperActive = !this.practiceCfg.keeperActive;
          this.prepareStageRound(false);
        });
      }
      const pWind = q('fspPracWindBtn');
      if (pWind) {
        pWind.addEventListener('click', () => {
          const winds = [0, 2.2, -2.2, 3.2, -3.2];
          const idx = winds.indexOf(this.practiceCfg.wind);
          this.practiceCfg.wind = winds[(idx + 1) % winds.length];
          this.prepareStageRound(false);
        });
      }
      const pSpot = q('fspPracSpotBtn');
      if (pSpot) {
        pSpot.addEventListener('click', () => {
          const spots = [0, -4.5, 4.5, -2.5, 2.5];
          const dists = [20.5, 22.5, 18.5];
          this.practiceCfg.spotX = spots[(spots.indexOf(this.practiceCfg.spotX) + 1) % spots.length];
          this.practiceCfg.goalDist = dists[(dists.indexOf(this.practiceCfg.goalDist) + 1) % dists.length];
          this.prepareStageRound(false);
        });
      }
    }
  }

  window.AdlerFreistossGame = AdlerFreistossGame;
})();
