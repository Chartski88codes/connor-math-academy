/* ==========================================================================
   ALPINE STRIKERS 3D (v2 — Skeletal .glb Athletes + GLSL Cel-Shader + Bloom)
   - True 28,374-vertex rigged SkinnedMesh athletes (assets/models/athlete.glb)
   - THREE.AnimationMixer skeletal mocap blending (idle <-> walk <-> run <-> agree)
   - Custom GLSL Nintendo Cel-Shader: 4-band toon ramp, Eintracht kit stripes,
     boots/socks/shorts/gloves/headband zones, Fresnel rim-light & black ink outline
   - GPU HDR Post-Processing: EffectComposer + UnrealBloomPass on floodlights,
     boost orbs, and Bullet-Time Slow-Mo HYPER-ADLER fire shots!
   ========================================================================== */
(function () {
  'use strict';

  const KIT_PALETTES = {
    'sge-home': { primary: '#15171a', stripe: '#e1000f', shorts: '#101214', socks: '#d90429', num: '#ffffff' },
    'sge-away': { primary: '#faf5e8', stripe: '#d90429', shorts: '#15171a', socks: '#faf5e8', num: '#15171a' },
    'sge-euro': { primary: '#141619', stripe: '#f59e0b', shorts: '#141619', socks: '#f59e0b', num: '#fbbf24' },
    'sge-keeper': { primary: '#1b4332', stripe: '#22c55e', shorts: '#162e26', socks: '#22c55e', num: '#faf5e8' },
    'sge-retro': { primary: '#d90429', stripe: '#15171a', shorts: '#faf5e8', socks: '#15171a', num: '#ffffff' }
  };

  const BALL_PALETTES = {
    'classic': { base: '#faf5e8', patch: '#162e26', glow: 0xffffff },
    'crimson': { base: '#fff1f2', patch: '#e1000f', glow: 0xff2a39 },
    'gold': { base: '#fef3c7', patch: '#d97706', glow: 0xfbbf24 }
  };

  const PITCH_HALF_X = 23.0;
  const PITCH_HALF_Z = 14.2;
  const GOAL_HALF_Z = 3.65;
  const GOAL_HEIGHT = 2.85;
  const GOAL_DEPTH = 2.4;
  const MATCH_DURATION = 75;

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  class AdlerArcadeGame {
    constructor(canvas, callbacks) {
      this.canvas = canvas;
      this.container = canvas.parentElement;
      this.cb = callbacks || {};

      this.lang = 'de';
      this.kitId = 'sge-home';
      this.ballId = 'classic';
      this.difficulty = 1;
      this.freePlay = false;

      this.phase = 'idle';
      this.matchTime = MATCH_DURATION;
      this.overtime = false;
      this.scoreHome = 0;
      this.scoreAway = 0;
      this.runCoins = 0;
      this.turbo = 75;
      this.hyperMeter = 50;
      this.oneTimerTimer = 0;

      this.timeScale = 1.0;
      this.shakeIntensity = 0;
      this.goalReplayTimer = 0;
      this.lastScorerTeam = 'home';

      this.input = {
        moveX: 0, moveZ: 0, aimX: 1, aimZ: 0,
        chargingShot: false, shotCharge: 0, hyperCharging: false,
        gamepadConnected: false, gamepadName: ''
      };
      this.keys = {};
      this.prevPadShoot = false;
      this.prevPadPass = false;

      this.players = [];
      this.boostPads = [];
      this.particles = [];
      this.netMeshes = [];
      this.glbTemplate = null;
      this.glbAnimations = [];

      this.rafId = null;
      this.lastTs = 0;

      this.initThreeScene();
      this.buildHudOverlay();
      this.bindInputs();
      this.resetPositions(true);
      this.resize();
      this.renderSingleFrame();
      this.loadRiggedAthleteGlb();
    }

    t(de, en) {
      return this.lang === 'en' ? en : de;
    }

    setConfig(opts) {
      if (opts.lang) this.lang = opts.lang;
      const kitChanged = opts.kitId && KIT_PALETTES[opts.kitId] && opts.kitId !== this.kitId;
      const ballChanged = opts.ballId && BALL_PALETTES[opts.ballId] && opts.ballId !== this.ballId;
      if (opts.kitId && KIT_PALETTES[opts.kitId]) this.kitId = opts.kitId;
      if (opts.ballId && BALL_PALETTES[opts.ballId]) this.ballId = opts.ballId;
      if (typeof opts.difficulty === 'number') this.difficulty = opts.difficulty;
      if (typeof opts.freePlay === 'boolean') this.freePlay = opts.freePlay;

      if (kitChanged) this.refreshHomeKitMaterials();
      if (ballChanged) this.refreshBallMaterial();
      this.updateHudText();
      this.renderSingleFrame();
    }

    /* ==================== GLSL NINTENDO CEL-SHADER & TOON RAMP ==================== */
    getToonGradientMap() {
      const THREE = window.THREE;
      if (this._toonRamp) return this._toonRamp;
      // 4-step crisp Nintendo Switch cel-shading ramp
      const colors = new Uint8Array([68, 128, 205, 255]);
      const tex = new THREE.DataTexture(colors, colors.length, 1, THREE.LuminanceFormat);
      tex.minFilter = THREE.NearestFilter;
      tex.magFilter = THREE.NearestFilter;
      tex.generateMipmaps = false;
      tex.needsUpdate = true;
      this._toonRamp = tex;
      return tex;
    }

    createCelKitMaterial(kit, skinHex, hairHex, isKeeper) {
      const THREE = window.THREE;
      const mat = new THREE.MeshToonMaterial({
        color: 0xffffff,
        gradientMap: this.getToonGradientMap(),
        skinning: true
      });

      const uniforms = {
        uPrimary: { value: new THREE.Color(kit.primary) },
        uStripe: { value: new THREE.Color(kit.stripe) },
        uShorts: { value: new THREE.Color(kit.shorts) },
        uSocks: { value: new THREE.Color(kit.socks) },
        uSkin: { value: new THREE.Color(skinHex || 0xf3c39b) },
        uHair: { value: new THREE.Color(hairHex || 0x2c1608) },
        uIsKeeper: { value: isKeeper ? 1.0 : 0.0 }
      };
      mat.userData.kitUniforms = uniforms;

      mat.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, uniforms);

        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vRestPos;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRestPos = position;');

        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <common>',
            `#include <common>
             varying vec3 vRestPos;
             uniform vec3 uPrimary;
             uniform vec3 uStripe;
             uniform vec3 uShorts;
             uniform vec3 uSocks;
             uniform vec3 uSkin;
             uniform vec3 uHair;
             uniform float uIsKeeper;`
          )
          .replace(
            '#include <color_fragment>',
            `#include <color_fragment>
             float ry = vRestPos.y;
             float ax = abs(vRestPos.x);
             vec3 zoneCol = uSkin;

             if (ry < 0.125) {
               // Pro Football Boots + Stud Accent
               zoneCol = (ry < 0.038 || (ry > 0.092 && vRestPos.z > 0.02)) ? uStripe : vec3(0.08, 0.09, 0.11);
             } else if (ry < 0.465) {
               // High Athletic Socks + Double Top Hoop
               zoneCol = (ry > 0.405 && ry < 0.448) ? uStripe : uSocks;
             } else if (ry < 0.565) {
               // Sculpted Knee Skin
               zoneCol = uSkin;
             } else if (ry < 0.945) {
               // Football Shorts + Side Trim
               zoneCol = (ax > 0.142) ? uStripe : uShorts;
             } else if (ry < 1.505) {
               if (ax < 0.345) {
                 // Vertical-Striped Eintracht Football Jersey + Collar/Cuff Trim
                 float stripeMask = smoothstep(-0.07, 0.07, sin(vRestPos.x * 58.0));
                 zoneCol = mix(uPrimary, uStripe, stripeMask);
                 if (ry > 1.455 || ax > 0.312) zoneCol = uStripe;
               } else {
                 // Sculpted Forearms, Wrist Tape & Keeper Gloves
                 if (uIsKeeper > 0.5 && ax > 0.66) {
                   zoneCol = (ax < 0.70) ? uStripe : vec3(0.97, 0.96, 0.92);
                 } else if (ax > 0.645 && ax < 0.682) {
                   zoneCol = vec3(0.96, 0.95, 0.93);
                 } else {
                   zoneCol = uSkin;
                 }
               }
             } else {
               // Neck, Face, Headband & Sculpted Hair
               if (ry >= 1.668 && ry < 1.693) {
                 zoneCol = uStripe;
               } else if (ry >= 1.693 || (ry > 1.575 && vRestPos.z < -0.012)) {
                 zoneCol = uHair;
               } else {
                 zoneCol = uSkin;
               }
             }
             diffuseColor.rgb *= zoneCol;`
          )
          .replace(
            '#include <dithering_fragment>',
            `#include <dithering_fragment>
             // Nintendo Switch Toon Fresnel Rim-Light & Crisp Black Ink Silhouette
             vec3 nView = normalize(vNormal);
             vec3 vDir = normalize(vViewPosition);
             float fresnel = 1.0 - abs(dot(nView, vDir));
             if (fresnel > 0.80) {
               gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.06, 0.08, 0.09), 0.82);
             } else if (fresnel > 0.62) {
               gl_FragColor.rgb += vec3(0.22, 0.14, 0.06) * smoothstep(0.62, 0.79, fresnel);
             }`
          );
      };

      mat.customProgramCacheKey = () => 'connor-cel-kit-v2';
      return mat;
    }

    makeBackNumberPlate(kit, numStr) {
      const THREE = window.THREE;
      const cvs = document.createElement('canvas');
      cvs.width = 128;
      cvs.height = 128;
      const ctx = cvs.getContext('2d');
      ctx.fillStyle = kit.primary;
      ctx.beginPath();
      ctx.arc(64, 64, 58, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 7;
      ctx.strokeStyle = kit.stripe;
      ctx.stroke();

      ctx.fillStyle = kit.num;
      ctx.font = '900 62px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(numStr, 64, 68);

      const tex = new THREE.CanvasTexture(cvs);
      const plane = new THREE.Mesh(
        new THREE.CircleGeometry(12.5, 18),
        new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide })
      );
      // Bone space is in centimeters; Spine2 back surface sits at z ≈ -13.5cm facing -Z
      plane.position.set(0, 3.0, -14.2);
      plane.rotation.y = Math.PI;
      return plane;
    }

    /* ==================== ASYNC .GLB SKELETAL ATHLETE LOADER ==================== */
    loadRiggedAthleteGlb() {
      const THREE = window.THREE;
      if (!THREE || !THREE.GLTFLoader || !THREE.SkeletonUtils) return;

      const loader = new THREE.GLTFLoader();
      loader.load(
        'assets/models/athlete.glb',
        (gltf) => {
          this.glbTemplate = gltf.scene;
          this.glbAnimations = gltf.animations || [];
          this.players.forEach((pl) => this.attachRiggedMeshToPlayer(pl));
          this.renderSingleFrame();
        },
        undefined,
        () => {
          // Keeps smooth organic capsule fallback if offline file:// blocks XHR
        }
      );
    }

    attachRiggedMeshToPlayer(pl) {
      const THREE = window.THREE;
      if (!this.glbTemplate || !THREE.SkeletonUtils) return;

      // Remove temporary smooth placeholder rig
      if (pl.placeholderRig) {
        pl.bodyPivot.remove(pl.placeholderRig);
        pl.placeholderRig = null;
      }

      const model = THREE.SkeletonUtils.clone(this.glbTemplate);
      // Scale 1.80m human to heroic 2.34m Mario-Strikers stadium proportions
      model.scale.setScalar(1.30);

      const celMat = this.createCelKitMaterial(pl.kit, pl.skinColor, pl.hairColor, pl.isKeeper);
      pl.celMaterial = celMat;

      model.traverse((child) => {
        if (child.isSkinnedMesh) {
          child.material = celMat;
          child.castShadow = true;
          child.receiveShadow = false;
          child.frustumCulled = false;
        }
      });

      // Attach crisp Jersey Back-Number Medallion directly to Spine2 bone!
      const spine2 = model.getObjectByName('mixamorigSpine2');
      if (spine2) {
        pl.backPlate = this.makeBackNumberPlate(pl.kit, pl.num);
        spine2.add(pl.backPlate);
        pl.spineBone = spine2;
      }
      pl.rightLegBone = model.getObjectByName('mixamorigRightUpLeg');

      pl.bodyPivot.add(model);
      pl.riggedModel = model;

      // Setup THREE.AnimationMixer with smooth Idle / Walk / Run / Celebrate mocap clips!
      const mixer = new THREE.AnimationMixer(model);
      const findClip = (name) => this.glbAnimations.find((c) => c.name === name);
      const idleClip = findClip('idle');
      const walkClip = findClip('walk');
      const runClip = findClip('run');
      const agreeClip = findClip('agree');

      pl.mixer = mixer;
      pl.actions = {
        idle: idleClip ? mixer.clipAction(idleClip) : null,
        walk: walkClip ? mixer.clipAction(walkClip) : null,
        run: runClip ? mixer.clipAction(runClip) : null,
        celebrate: agreeClip ? mixer.clipAction(agreeClip) : null
      };

      Object.values(pl.actions).forEach((act) => {
        if (act) {
          act.enabled = true;
          act.setEffectiveWeight(0);
          act.play();
        }
      });
      if (pl.actions.idle) pl.actions.idle.setEffectiveWeight(1);
      pl.activeAnimState = 'idle';
    }

    setPlayerAnimState(pl, nextState, runTimeScale) {
      if (!pl.actions) return;
      if (pl.actions.run && typeof runTimeScale === 'number') {
        pl.actions.run.timeScale = runTimeScale;
      }
      if (pl.activeAnimState === nextState) return;
      const prevAct = pl.actions[pl.activeAnimState];
      const nextAct = pl.actions[nextState];
      if (!nextAct) return;

      nextAct.reset();
      nextAct.enabled = true;
      nextAct.setEffectiveTimeScale(nextState === 'run' ? (runTimeScale || 1.15) : 1.0);
      nextAct.setEffectiveWeight(1);
      if (prevAct) {
        prevAct.crossFadeTo(nextAct, 0.16, false);
      }
      pl.activeAnimState = nextState;
    }

    /* ==================== THREE.JS SCENE & UNREALBLOOMPASS ==================== */
    initThreeScene() {
      const THREE = window.THREE;
      if (!THREE) return;

      this.scene = new THREE.Scene();
      this.scene.background = new THREE.Color(0xd97452);
      this.scene.fog = new THREE.FogExp2(0xd97854, 0.0078);

      this.camera = new THREE.PerspectiveCamera(43, 860 / 480, 0.5, 280);
      this.cameraPosTarget = new THREE.Vector3(0, 17.2, 22.4);
      this.cameraLookTarget = new THREE.Vector3(0, 0.9, 0);
      this.camera.position.copy(this.cameraPosTarget);
      this.camera.lookAt(this.cameraLookTarget);

      this.renderer = new THREE.WebGLRenderer({
        canvas: this.canvas,
        antialias: true,
        powerPreference: 'high-performance'
      });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      if (THREE.ACESFilmicToneMapping) {
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        this.renderer.toneMappingExposure = 1.06;
      }

      // GPU Post-Processing Pipeline: EffectComposer + UnrealBloomPass!
      this.composer = null;
      if (THREE.EffectComposer && THREE.RenderPass && THREE.UnrealBloomPass) {
        try {
          this.composer = new THREE.EffectComposer(this.renderer);
          const renderPass = new THREE.RenderPass(this.scene, this.camera);
          this.composer.addPass(renderPass);

          this.bloomPass = new THREE.UnrealBloomPass(
            new THREE.Vector2(860, 480),
            0.34, // strength: rich glow on floodlights, orbs & Hyper-Shots without washing out turf
            0.55, // radius
            0.82  // threshold: only bright emissives bloom!
          );
          this.composer.addPass(this.bloomPass);
        } catch (e) {
          this.composer = null;
        }
      }

      const hemi = new THREE.HemisphereLight(0xffe8cc, 0x1b4332, 0.78);
      this.scene.add(hemi);

      this.sunLight = new THREE.DirectionalLight(0xfff0db, 1.28);
      this.sunLight.position.set(-22, 34, 18);
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.width = 1024;
      this.sunLight.shadow.mapSize.height = 1024;
      this.sunLight.shadow.camera.near = 5;
      this.sunLight.shadow.camera.far = 95;
      this.sunLight.shadow.camera.left = -28;
      this.sunLight.shadow.camera.right = 28;
      this.sunLight.shadow.camera.top = 20;
      this.sunLight.shadow.camera.bottom = -20;
      this.sunLight.shadow.bias = -0.0005;
      this.scene.add(this.sunLight);

      const rimLight = new THREE.DirectionalLight(0xf97316, 0.55);
      rimLight.position.set(24, 15, -26);
      this.scene.add(rimLight);

      this.buildSkyAndAlps();
      this.buildCliffsideStadium();
      this.buildGoals();
      this.buildBoostPads();
      this.buildBall();
      this.buildSquads();
    }

    buildSkyAndAlps() {
      const THREE = window.THREE;

      const skyCvs = document.createElement('canvas');
      skyCvs.width = 64;
      skyCvs.height = 256;
      const sctx = skyCvs.getContext('2d');
      const grad = sctx.createLinearGradient(0, 0, 0, 256);
      grad.addColorStop(0.0, '#16243b');
      grad.addColorStop(0.32, '#3d3954');
      grad.addColorStop(0.6, '#c8553d');
      grad.addColorStop(0.82, '#f28f5c');
      grad.addColorStop(1.0, '#fbd38d');
      sctx.fillStyle = grad;
      sctx.fillRect(0, 0, 64, 256);
      const skyTex = new THREE.CanvasTexture(skyCvs);
      const skyDome = new THREE.Mesh(
        new THREE.SphereGeometry(170, 24, 16),
        new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false })
      );
      this.scene.add(skyDome);

      // HDR Blooming Alpenglow Sun Disc
      const sunMesh = new THREE.Mesh(
        new THREE.CircleGeometry(11, 24),
        new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false })
      );
      sunMesh.position.set(36, 36, -110);
      this.scene.add(sunMesh);

      const peakConfigs = [
        { x: -64, z: -58, r: 34, h: 56 },
        { x: -24, z: -68, r: 42, h: 74 },
        { x: 26,  z: -64, r: 38, h: 68 },
        { x: 68,  z: -52, r: 34, h: 54 },
        { x: -75, z: -12, r: 30, h: 46 },
        { x: 78,  z: -8,  r: 32, h: 48 }
      ];

      const rockMat = new THREE.MeshStandardMaterial({ color: 0x2a4849, roughness: 0.88, flatShading: true });
      const snowMat = new THREE.MeshStandardMaterial({ color: 0xfff3e6, roughness: 0.65, flatShading: true });

      peakConfigs.forEach((pk, idx) => {
        const grp = new THREE.Group();
        const base = new THREE.Mesh(new THREE.ConeGeometry(pk.r, pk.h, 7), rockMat);
        base.position.y = pk.h * 0.5 - 14;
        base.rotation.y = idx * 0.8;
        grp.add(base);

        const capH = pk.h * 0.44;
        const cap = new THREE.Mesh(new THREE.ConeGeometry(pk.r * 0.45, capH, 7), snowMat);
        cap.position.y = pk.h - capH * 0.5 - 13.8;
        cap.rotation.y = idx * 0.8;
        grp.add(cap);

        grp.position.set(pk.x, 0, pk.z);
        this.scene.add(grp);
      });

      const trunkMat = new THREE.MeshLambertMaterial({ color: 0x4a2c18 });
      const needleMat = new THREE.MeshStandardMaterial({ color: 0x163a2b, roughness: 0.85, flatShading: true });
      for (let i = 0; i < 26; i++) {
        const tree = new THREE.Group();
        const s = 0.85 + (i % 5) * 0.18;
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22 * s, 0.32 * s, 1.6 * s, 6), trunkMat);
        trunk.position.y = 0.8 * s;
        tree.add(trunk);

        for (let tier = 0; tier < 3; tier++) {
          const cone = new THREE.Mesh(
            new THREE.ConeGeometry((1.65 - tier * 0.38) * s, (2.3 - tier * 0.35) * s, 7),
            needleMat
          );
          cone.position.y = (2.1 + tier * 1.25) * s;
          tree.add(cone);
        }

        tree.position.set(-30 + (i / 25) * 60, -0.3, -18.2 - (i % 3) * 2.1);
        this.scene.add(tree);
      }
    }

    buildCliffsideStadium() {
      const THREE = window.THREE;

      const cliff = new THREE.Mesh(
        new THREE.CylinderGeometry(35, 29, 18, 12),
        new THREE.MeshStandardMaterial({ color: 0x37474f, roughness: 0.9, flatShading: true })
      );
      cliff.position.y = -9.15;
      this.scene.add(cliff);

      const pCvs = document.createElement('canvas');
      pCvs.width = 1024;
      pCvs.height = 640;
      const ctx = pCvs.getContext('2d');

      const stripes = 14;
      const sw = pCvs.width / stripes;
      for (let i = 0; i < stripes; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#1f6e3f' : '#1a5d35';
        ctx.fillRect(i * sw, 0, sw + 1, pCvs.height);
      }

      ctx.strokeStyle = 'rgba(250, 245, 232, 0.88)';
      ctx.lineWidth = 6;
      const padX = 44, padY = 40;
      ctx.strokeRect(padX, padY, pCvs.width - padX * 2, pCvs.height - padY * 2);

      ctx.beginPath();
      ctx.moveTo(pCvs.width / 2, padY);
      ctx.lineTo(pCvs.width / 2, pCvs.height - padY);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(pCvs.width / 2, pCvs.height / 2, 86, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = 'rgba(217, 4, 41, 0.28)';
      ctx.beginPath();
      ctx.arc(pCvs.width / 2, pCvs.height / 2, 26, 0, Math.PI * 2);
      ctx.fill();

      const boxW = 148, boxH = 310;
      ctx.strokeRect(padX, (pCvs.height - boxH) / 2, boxW, boxH);
      ctx.strokeRect(pCvs.width - padX - boxW, (pCvs.height - boxH) / 2, boxW, boxH);

      const turfTex = new THREE.CanvasTexture(pCvs);
      turfTex.anisotropy = 4;

      const pitchMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(PITCH_HALF_X * 2 + 2.4, PITCH_HALF_Z * 2 + 2.4),
        new THREE.MeshLambertMaterial({ map: turfTex })
      );
      pitchMesh.rotation.x = -Math.PI / 2;
      pitchMesh.receiveShadow = true;
      this.scene.add(pitchMesh);

      const timberMat = new THREE.MeshLambertMaterial({ color: 0x4e342e });
      const bannerRedMat = new THREE.MeshLambertMaterial({ color: 0xd90429 });
      const bannerDarkMat = new THREE.MeshLambertMaterial({ color: 0x162e26 });

      [-PITCH_HALF_Z - 0.35, PITCH_HALF_Z + 0.35].forEach((zPos) => {
        const wall = new THREE.Mesh(new THREE.BoxGeometry(PITCH_HALF_X * 2 + 0.8, 1.05, 0.5), timberMat);
        wall.position.set(0, 0.52, zPos);
        wall.castShadow = true;
        wall.receiveShadow = true;
        this.scene.add(wall);

        for (let seg = -5; seg <= 4; seg++) {
          const panel = new THREE.Mesh(
            new THREE.BoxGeometry(4.2, 0.65, 0.56),
            Math.abs(seg) % 2 === 0 ? bannerRedMat : bannerDarkMat
          );
          panel.position.set(seg * 4.5 + 2.25, 0.52, zPos);
          this.scene.add(panel);
        }
      });

      const sideSpan = (PITCH_HALF_Z - GOAL_HALF_Z);
      const sideCenterZ = GOAL_HALF_Z + sideSpan * 0.5;
      [-PITCH_HALF_X - 0.35, PITCH_HALF_X + 0.35].forEach((xPos) => {
        [-sideCenterZ, sideCenterZ].forEach((zPos) => {
          const endWall = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.05, sideSpan), timberMat);
          endWall.position.set(xPos, 0.52, zPos);
          endWall.castShadow = true;
          this.scene.add(endWall);
        });
      });

      // Blooming HDR Floodlight Banks
      const poleMat = new THREE.MeshLambertMaterial({ color: 0x3e2723 });
      const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      [
        [-PITCH_HALF_X - 1.5, -PITCH_HALF_Z - 1.5],
        [ PITCH_HALF_X + 1.5, -PITCH_HALF_Z - 1.5],
        [-PITCH_HALF_X - 1.5,  PITCH_HALF_Z + 1.5],
        [ PITCH_HALF_X + 1.5,  PITCH_HALF_Z + 1.5]
      ].forEach(([cx, cz]) => {
        const tower = new THREE.Group();
        const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 11, 6), poleMat);
        mast.position.y = 5.5;
        tower.add(mast);

        const head = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.15, 0.6), poleMat);
        head.position.y = 11.2;
        head.lookAt(0, 0, 0);
        tower.add(head);

        const glow = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 0.9), bulbMat);
        glow.position.y = 11.2;
        glow.lookAt(0, 1, 0);
        tower.add(glow);

        tower.position.set(cx, 0, cz);
        this.scene.add(tower);
      });
    }

    buildGoals() {
      const THREE = window.THREE;
      const postMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2, metalness: 0.25 });

      [-1, 1].forEach((dir) => {
        const gx = dir * PITCH_HALF_X;
        const goalGrp = new THREE.Group();

        [-GOAL_HALF_Z, GOAL_HALF_Z].forEach((gz) => {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, GOAL_HEIGHT, 12), postMat);
          post.position.set(gx, GOAL_HEIGHT * 0.5, gz);
          post.castShadow = true;
          goalGrp.add(post);
        });

        const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, GOAL_HALF_Z * 2 + 0.24, 12), postMat);
        bar.rotation.x = Math.PI / 2;
        bar.position.set(gx, GOAL_HEIGHT, 0);
        bar.castShadow = true;
        goalGrp.add(bar);

        const netMat = new THREE.MeshBasicMaterial({
          color: dir > 0 ? 0xfef3c7 : 0xff4d5e,
          wireframe: true,
          transparent: true,
          opacity: 0.36
        });
        const netBox = new THREE.Mesh(
          new THREE.BoxGeometry(GOAL_DEPTH, GOAL_HEIGHT, GOAL_HALF_Z * 2),
          netMat
        );
        netBox.position.set(gx + dir * (GOAL_DEPTH * 0.5), GOAL_HEIGHT * 0.5, 0);
        goalGrp.add(netBox);
        this.netMeshes.push({ dir, mesh: netBox, baseX: netBox.position.x, pulse: 0 });

        this.scene.add(goalGrp);
      });
    }

    buildBoostPads() {
      const THREE = window.THREE;
      const baseMat = new THREE.MeshLambertMaterial({ color: 0x162e26 });
      const orbMat = new THREE.MeshBasicMaterial({ color: 0xfff08a }); // Triggers UnrealBloomPass glow!

      [
        [-8.5, -8.8],
        [ 8.5, -8.8],
        [-8.5,  8.8],
        [ 8.5,  8.8]
      ].forEach(([bx, bz]) => {
        const grp = new THREE.Group();
        const pad = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.15, 0.1, 12), baseMat);
        pad.position.y = 0.05;
        grp.add(pad);

        const ring = new THREE.Mesh(
          new THREE.RingGeometry(0.68, 0.96, 16),
          new THREE.MeshBasicMaterial({ color: 0xfbbf24, side: THREE.DoubleSide })
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.12;
        grp.add(ring);

        const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.44, 1), orbMat);
        orb.position.y = 0.74;
        grp.add(orb);

        grp.position.set(bx, 0, bz);
        this.scene.add(grp);
        this.boostPads.push({ x: bx, z: bz, grp, orb, ring, cooldown: 0 });
      });
    }

    makeBallTexture(pal) {
      const THREE = window.THREE;
      const cvs = document.createElement('canvas');
      cvs.width = 256;
      cvs.height = 128;
      const ctx = cvs.getContext('2d');
      ctx.fillStyle = pal.base;
      ctx.fillRect(0, 0, 256, 128);
      ctx.fillStyle = pal.patch;
      [[42, 36], [128, 32], [212, 40], [84, 94], [172, 92]].forEach(([x, y]) => {
        ctx.beginPath();
        ctx.arc(x, y, 18, 0, Math.PI * 2);
        ctx.fill();
      });
      return new THREE.CanvasTexture(cvs);
    }

    buildBall() {
      const THREE = window.THREE;
      const pal = BALL_PALETTES[this.ballId] || BALL_PALETTES.classic;
      this.ballMat = new THREE.MeshToonMaterial({
        map: this.makeBallTexture(pal),
        gradientMap: this.getToonGradientMap()
      });
      this.ballMesh = new THREE.Mesh(new THREE.SphereGeometry(0.45, 22, 18), this.ballMat);
      this.ballMesh.castShadow = true;
      this.scene.add(this.ballMesh);

      this.hyperHalo = new THREE.Mesh(
        new THREE.SphereGeometry(0.7, 16, 12),
        new THREE.MeshBasicMaterial({ color: 0xff5522, transparent: true, opacity: 0.0, wireframe: true })
      );
      this.ballMesh.add(this.hyperHalo);

      this.ball = {
        x: 0, y: 0.45, z: 0,
        vx: 0, vy: 0, vz: 0, spinY: 0,
        owner: null, isHyperShot: false, pickupLockTimer: 0, lastShooter: null
      };
    }

    refreshBallMaterial() {
      if (!this.ballMat || !window.THREE) return;
      const pal = BALL_PALETTES[this.ballId] || BALL_PALETTES.classic;
      this.ballMat.map = this.makeBallTexture(pal);
      this.ballMat.needsUpdate = true;
    }

    createFootballerNode(cfg) {
      const THREE = window.THREE;
      const root = new THREE.Group();

      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.72, 0.96, 28),
        new THREE.MeshBasicMaterial({
          color: cfg.ringColor,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: cfg.isHuman ? 0.95 : 0.6
        })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.03;
      root.add(ring);

      let chargeRing = null;
      if (cfg.isHuman) {
        chargeRing = new THREE.Mesh(
          new THREE.RingGeometry(1.02, 1.32, 28),
          new THREE.MeshBasicMaterial({ color: 0xfff08a, side: THREE.DoubleSide, transparent: true, opacity: 0 })
        );
        chargeRing.rotation.x = -Math.PI / 2;
        chargeRing.position.y = 0.05;
        root.add(chargeRing);
      }

      const bodyPivot = new THREE.Group();
      root.add(bodyPivot);

      // Smooth Organic Capsule Fallback (only visible for ~80ms before athlete.glb hydrates!)
      const placeholder = new THREE.Group();
      const toonFallback = new THREE.MeshToonMaterial({ color: cfg.kit.primary, gradientMap: this.getToonGradientMap() });
      const bodyCyl = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.32, 1.15, 16), toonFallback);
      bodyCyl.position.y = 1.15;
      bodyCyl.castShadow = true;
      const headSph = new THREE.Mesh(
        new THREE.SphereGeometry(0.34, 16, 14),
        new THREE.MeshToonMaterial({ color: cfg.skinColor || 0xf3c39b, gradientMap: this.getToonGradientMap() })
      );
      headSph.position.y = 2.05;
      placeholder.add(bodyCyl, headSph);
      bodyPivot.add(placeholder);

      this.scene.add(root);

      const pl = {
        id: cfg.id,
        team: cfg.team,
        role: cfg.role,
        isHuman: !!cfg.isHuman,
        isKeeper: !!cfg.isKeeper,
        num: cfg.num,
        kit: cfg.kit,
        skinColor: cfg.skinColor || 0xf3c39b,
        hairColor: cfg.hairColor || 0x2c1608,
        root,
        bodyPivot,
        placeholderRig: placeholder,
        riggedModel: null,
        celMaterial: null,
        backPlate: null,
        spineBone: null,
        rightLegBone: null,
        mixer: null,
        actions: null,
        activeAnimState: 'idle',
        ring,
        chargeRing,
        x: cfg.homeX, y: 0, z: cfg.homeZ,
        vx: 0, vz: 0,
        homeX: cfg.homeX, homeZ: cfg.homeZ,
        facing: cfg.team === 'home' ? 0 : Math.PI,
        animPhase: Math.random() * 6.28,
        kickAnimTimer: 0,
        stunTimer: 0,
        tackleTimer: 0,
        dashTimer: 0,
        diveTimer: 0,
        diveDirZ: 0,
        aiDecisionTimer: 0
      };

      if (this.glbTemplate) {
        this.attachRiggedMeshToPlayer(pl);
      }
      return pl;
    }

    buildSquads() {
      const homeKit = KIT_PALETTES[this.kitId] || KIT_PALETTES['sge-home'];
      const homeKeeperKit = { primary: '#1b4332', stripe: '#22c55e', shorts: '#162e26', socks: '#22c55e', num: '#ffffff' };
      const awayKit = { primary: '#1d4ed8', stripe: '#38bdf8', shorts: '#0f172a', socks: '#38bdf8', num: '#ffffff' };
      const awayKeeperKit = { primary: '#ea580c', stripe: '#fbbf24', shorts: '#162e26', socks: '#ea580c', num: '#ffffff' };

      this.connor = this.createFootballerNode({
        id: 'connor', team: 'home', role: 'human', isHuman: true, num: '10',
        kit: homeKit, ringColor: 0xff2a39, homeX: -4.5, homeZ: 0.5, hairColor: 0x3b1d0a
      });
      this.wingman = this.createFootballerNode({
        id: 'wingman', team: 'home', role: 'wingman', num: '7',
        kit: homeKit, ringColor: 0xfbbf24, homeX: -6.5, homeZ: -6.5, hairColor: 0x18181b
      });
      this.homeKeeper = this.createFootballerNode({
        id: 'hkeeper', team: 'home', role: 'keeper', isKeeper: true, num: '1',
        kit: homeKeeperKit, ringColor: 0x22c55e, homeX: -PITCH_HALF_X + 1.3, homeZ: 0, hairColor: 0x78350f
      });

      const rivalChaser = this.createFootballerNode({
        id: 'rchaser', team: 'away', role: 'chaser', num: '4',
        kit: awayKit, ringColor: 0x38bdf8, homeX: 5.0, homeZ: 1.5, hairColor: 0x92400e
      });
      const rivalMid = this.createFootballerNode({
        id: 'rmid', team: 'away', role: 'mid', num: '9',
        kit: awayKit, ringColor: 0x38bdf8, homeX: 9.5, homeZ: -5.2, hairColor: 0x0f172a
      });
      this.awayKeeper = this.createFootballerNode({
        id: 'akeeper', team: 'away', role: 'keeper', isKeeper: true, num: '1',
        kit: awayKeeperKit, ringColor: 0xf97316, homeX: PITCH_HALF_X - 1.3, homeZ: 0, hairColor: 0x27272a
      });

      this.players = [this.connor, this.wingman, this.homeKeeper, rivalChaser, rivalMid, this.awayKeeper];
    }

    refreshHomeKitMaterials() {
      const THREE = window.THREE;
      if (!THREE || !this.connor) return;
      const kit = KIT_PALETTES[this.kitId] || KIT_PALETTES['sge-home'];
      [this.connor, this.wingman].forEach((pl) => {
        pl.kit = kit;
        if (pl.celMaterial && pl.celMaterial.userData.kitUniforms) {
          const u = pl.celMaterial.userData.kitUniforms;
          u.uPrimary.value.set(kit.primary);
          u.uStripe.value.set(kit.stripe);
          u.uShorts.value.set(kit.shorts);
          u.uSocks.value.set(kit.socks);
        }
        if (pl.spineBone && pl.backPlate) {
          pl.spineBone.remove(pl.backPlate);
          pl.backPlate = this.makeBackNumberPlate(kit, pl.num);
          pl.spineBone.add(pl.backPlate);
        }
      });
    }

    /* ==================== HUD & TWIN-STICK OVERLAY ==================== */
    buildHudOverlay() {
      if (!this.container || typeof document === 'undefined' || !document.createElement) return;
      this.container.style.position = 'relative';

      const hud = document.createElement('div');
      hud.id = 'strikers3dHud';
      hud.className = 'absolute inset-0 pointer-events-none flex flex-col justify-between p-2.5 sm:p-4 select-none';
      hud.innerHTML = `
        <div class="flex items-start justify-between gap-2 z-20">
          <div class="px-3 py-1.5 rounded-xl bg-[#162e26]/92 text-[#faf5e8] border-2 border-[#faf5e8]/25 shadow-lg flex items-center gap-2.5 text-xs sm:text-sm font-black mono-math">
            <span class="text-[#ff4d5e]">CFC</span>
            <span id="s3dScoreHome" class="text-base sm:text-lg">0</span>
            <span class="text-[#c7dfd4]">:</span>
            <span id="s3dScoreAway" class="text-base sm:text-lg">0</span>
            <span class="text-[#38bdf8]">ALP</span>
            <span class="h-4 w-px bg-white/20 mx-0.5"></span>
            <span id="s3dClock" class="text-[#fef3c7]">01:15</span>
          </div>

          <div class="flex items-center gap-2">
            <div class="hidden sm:flex flex-col gap-1 bg-[#162e26]/90 px-2.5 py-1.5 rounded-xl border border-white/20 w-36">
              <div class="flex justify-between text-[10px] font-extrabold text-[#fef3c7]">
                <span>HYPER-ADLER</span>
                <span id="s3dHyperPct" class="mono-math">50%</span>
              </div>
              <div class="h-2 rounded-full bg-black/50 overflow-hidden">
                <div id="s3dHyperFill" class="h-full bg-gradient-to-r from-[#f59e0b] to-[#e1000f] transition-all duration-100" style="width:50%"></div>
              </div>
            </div>

            <span id="s3dPadBadge" class="hidden px-2.5 py-1.5 rounded-xl bg-[#15803d] text-white text-[11px] font-extrabold">Gamepad</span>

            <button type="button" id="s3dFullscreenBtn" class="pointer-events-auto min-h-[36px] px-2.5 rounded-xl bg-[#162e26]/90 hover:bg-[#1b4332] text-[#faf5e8] border border-white/25 text-xs font-extrabold">
              Vollbild
            </button>
          </div>
        </div>

        <div class="my-auto flex flex-col items-center justify-center z-20">
          <div id="s3dCallout" class="hidden px-5 py-2.5 rounded-2xl bg-[#faf5e8] text-[#162e26] border-[3px] border-[#162e26] font-black text-lg sm:text-2xl tracking-tight shadow-2xl">
            TOOOR!
          </div>

          <div id="s3dModalCard" class="pointer-events-auto max-w-md w-full mx-3 p-5 rounded-[22px] bg-[#faf5e8] text-[#162e26] border-[3px] border-[#162e26] text-center space-y-3" style="box-shadow: 0 6px 0 #162e26;">
            <div class="inline-block px-2.5 py-0.5 rounded-full bg-[#1b4332] text-[#fef3c7] text-[11px] font-extrabold mono-math">CEL-SHADED GLTF 3D · BLOOM</div>
            <h3 id="s3dModalTitle" class="text-xl sm:text-2xl font-black tracking-tight">Alpine Strikers 3D</h3>
            <p id="s3dModalSub" class="text-xs sm:text-sm text-[#496359] font-semibold leading-relaxed">
              Dribble in 360°, spiele Doppelpässe mit #7, sammle leuchtende Boost-Kristalle und halte [A] für den Zeitlupen-Hyper-Adler-Schuss!
            </p>
            <button type="button" id="s3dStartMatchBtn" class="w-full py-3.5 px-5 rounded-xl bg-[#d90429] hover:brightness-105 text-white font-black text-sm sm:text-base border-2 border-[#162e26]" style="box-shadow: 0 4px 0 #162e26;">
              [A] 3D-Match anpfeifen
            </button>
          </div>
        </div>

        <div id="s3dTouchControls" class="hidden items-end justify-between w-full z-20 pb-1">
          <div id="s3dStickZone" class="pointer-events-auto relative w-28 h-28 sm:w-32 sm:h-32 rounded-full bg-[#162e26]/45 border-2 border-[#faf5e8]/35 flex items-center justify-center touch-none">
            <div id="s3dStickKnob" class="w-12 h-12 rounded-full bg-[#faf5e8]/90 border-2 border-[#162e26] shadow-md pointer-events-none"></div>
          </div>

          <div class="pointer-events-auto flex items-end gap-2 sm:gap-3 touch-none">
            <button type="button" id="s3dBtnPass" class="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-[#faf5e8]/92 active:scale-95 text-[#162e26] border-[2.5px] border-[#162e26] font-black text-xs flex flex-col items-center justify-center shadow-lg">
              <span class="mono-math text-[11px] text-[#15803d]">B</span>
              <span id="s3dLblPass">PASS</span>
            </button>
            <div class="flex flex-col gap-2 items-center">
              <button type="button" id="s3dBtnTurbo" class="h-11 px-3 rounded-2xl bg-[#f59e0b]/95 active:scale-95 text-[#162e26] border-2 border-[#162e26] font-black text-[11px] flex items-center justify-center shadow-md">
                ZR BOOST
              </button>
              <button type="button" id="s3dBtnShoot" class="w-[72px] h-[72px] sm:w-20 sm:h-20 rounded-full bg-[#d90429]/95 active:scale-95 text-white border-[3px] border-[#faf5e8] font-black text-xs flex flex-col items-center justify-center shadow-xl">
                <span class="mono-math text-xs">A</span>
                <span id="s3dLblShoot">SCHUSS</span>
              </button>
            </div>
          </div>
        </div>
      `;

      this.container.appendChild(hud);
      this.hudEl = hud;
      this.updateHudText();
    }

    updateHudText() {
      if (!this.hudEl) return;
      const q = (id) => this.hudEl.querySelector('#' + id);
      const modalCard = q('s3dModalCard');
      const touchRow = q('s3dTouchControls');
      const startBtn = q('s3dStartMatchBtn');
      const fsBtn = q('s3dFullscreenBtn');

      if (fsBtn) fsBtn.textContent = this.t('Vollbild', 'Fullscreen');

      if (this.phase === 'idle') {
        if (modalCard) modalCard.classList.remove('hidden');
        if (touchRow) { touchRow.classList.add('hidden'); touchRow.classList.remove('flex'); }
        if (q('s3dModalTitle')) q('s3dModalTitle').textContent = 'Alpine Strikers 3D';
        if (q('s3dModalSub')) {
          q('s3dModalSub').textContent = this.t(
            'Cel-Shaded 3v3 Gebirgs-Arena: Links steuern (oder WASD / Switch-Controller), [B] Doppelpass mit #7, [ZR] Turbo-Dash und [A] halten für Zeitlupen-Hyper-Adler-Schuss!',
            'Cel-Shaded 3v3 Cliffside Arena: Steer with Left Stick (or WASD / Switch Controller), [B] 1-2 Pass with #7, [ZR] Turbo-Dash, and hold [A] for Slow-Mo Hyper-Strike!'
          );
        }
        if (startBtn) {
          startBtn.textContent = this.freePlay
            ? this.t('[A] Freies 3D-Testmatch starten', '[A] Start Free 3D Test Match')
            : this.t('[A] 3D-Match anpfeifen (1 Token)', '[A] Kick Off 3D Match (1 Token)');
        }
      } else if (this.phase === 'summary') {
        if (modalCard) modalCard.classList.remove('hidden');
        if (touchRow) { touchRow.classList.add('hidden'); touchRow.classList.remove('flex'); }
        const won = this.scoreHome > this.scoreAway;
        const draw = this.scoreHome === this.scoreAway;
        if (q('s3dModalTitle')) {
          q('s3dModalTitle').textContent = won
            ? this.t(`Gipfelsieg! ${this.scoreHome} : ${this.scoreAway}`, `Summit Victory! ${this.scoreHome} : ${this.scoreAway}`)
            : (draw ? `${this.scoreHome} : ${this.scoreAway}` : this.t(`Abpfiff · ${this.scoreHome} : ${this.scoreAway}`, `Full Time · ${this.scoreHome} : ${this.scoreAway}`));
        }
        if (q('s3dModalSub')) {
          q('s3dModalSub').textContent = this.t(
            `Connor FC Tore: ${this.scoreHome}  ·  Prämie: +${this.runCoins} Münzen`,
            `Connor FC Goals: ${this.scoreHome}  ·  Reward: +${this.runCoins} Coins`
          );
        }
        if (startBtn) {
          startBtn.textContent = this.freePlay
            ? this.t('[A] Revanche spielen (Test-Modus)', '[A] Play Rematch (Free Test)')
            : this.t('[A] Neues Match (1 Token)', '[A] Play Again (1 Token)');
        }
      } else {
        if (modalCard) modalCard.classList.add('hidden');
        if (touchRow) { touchRow.classList.remove('hidden'); touchRow.classList.add('flex'); }
      }
    }

    refreshLiveScorebug() {
      if (!this.hudEl) return;
      const q = (id) => this.hudEl.querySelector('#' + id);
      if (q('s3dScoreHome')) q('s3dScoreHome').textContent = String(this.scoreHome);
      if (q('s3dScoreAway')) q('s3dScoreAway').textContent = String(this.scoreAway);

      if (q('s3dClock')) {
        if (this.overtime) {
          q('s3dClock').textContent = 'GOLDEN GOAL';
        } else {
          const secs = Math.max(0, Math.ceil(this.matchTime));
          const m = Math.floor(secs / 60);
          const s = String(secs % 60).padStart(2, '0');
          q('s3dClock').textContent = `0${m}:${s}`;
        }
      }

      const hp = Math.round(clamp(this.hyperMeter, 0, 100));
      if (q('s3dHyperPct')) q('s3dHyperPct').textContent = hp >= 100 ? 'READY!' : `${hp}%`;
      if (q('s3dHyperFill')) q('s3dHyperFill').style.width = `${hp}%`;

      const weHaveBall = this.ball && this.ball.owner && this.ball.owner.team === 'home';
      if (q('s3dLblShoot')) {
        q('s3dLblShoot').textContent = weHaveBall
          ? (hp >= 100 ? 'HYPER!' : this.t('SCHUSS', 'SHOOT'))
          : this.t('GRÄTSCHE', 'TACKLE');
      }
      if (q('s3dLblPass')) {
        q('s3dLblPass').textContent = (this.ball && this.ball.owner === this.wingman)
          ? this.t('HIERHER!', 'CALL!')
          : 'PASS';
      }

      const padBadge = q('s3dPadBadge');
      if (padBadge) padBadge.classList.toggle('hidden', !this.input.gamepadConnected);
    }

    flashCallout(text, durationSec) {
      if (!this.hudEl) return;
      const el = this.hudEl.querySelector('#s3dCallout');
      if (!el) return;
      el.textContent = text;
      el.classList.remove('hidden');
      clearTimeout(this._calloutTimer);
      this._calloutTimer = setTimeout(() => el.classList.add('hidden'), (durationSec || 1.4) * 1000);
    }

    /* ==================== INPUTS ==================== */
    bindInputs() {
      if (typeof window === 'undefined') return;
      window.addEventListener('resize', () => this.resize());

      window.addEventListener('keydown', (e) => {
        if (this.phase !== 'playing') return;
        this.keys[e.code] = true;
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
        if ((e.code === 'Space' || e.code === 'KeyJ') && !e.repeat) this.onActionADown();
        if ((e.code === 'KeyK' || e.code === 'KeyE' || e.code === 'Enter') && !e.repeat) this.onActionBPress();
        if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyL') this.onTurboTrigger();
      });

      window.addEventListener('keyup', (e) => {
        this.keys[e.code] = false;
        if (e.code === 'Space' || e.code === 'KeyJ') this.onActionAUp();
      });

      window.addEventListener('gamepadconnected', (e) => {
        this.input.gamepadConnected = true;
        this.input.gamepadName = (e.gamepad && e.gamepad.id) || 'Controller';
        this.refreshLiveScorebug();
      });

      if (!this.hudEl) return;

      const startBtn = this.hudEl.querySelector('#s3dStartMatchBtn');
      if (startBtn) {
        startBtn.addEventListener('click', (e) => {
          e.preventDefault();
          if (this.cb.onRequestStart) this.cb.onRequestStart();
        });
      }

      const fsBtn = this.hudEl.querySelector('#s3dFullscreenBtn');
      if (fsBtn) {
        fsBtn.addEventListener('click', () => {
          const target = this.container || this.canvas;
          if (!document.fullscreenElement && target.requestFullscreen) target.requestFullscreen().catch(() => {});
          else if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
        });
      }

      const stickZone = this.hudEl.querySelector('#s3dStickZone');
      const stickKnob = this.hudEl.querySelector('#s3dStickKnob');
      if (stickZone && stickKnob) {
        let stickPointerId = null;
        const updateStick = (clientX, clientY) => {
          const r = stickZone.getBoundingClientRect();
          const cx = r.left + r.width * 0.5;
          const cy = r.top + r.height * 0.5;
          const maxR = r.width * 0.42;
          let dx = clientX - cx;
          let dy = clientY - cy;
          const dist = Math.hypot(dx, dy);
          if (dist > maxR) { dx = (dx / dist) * maxR; dy = (dy / dist) * maxR; }
          stickKnob.style.transform = `translate(${dx}px, ${dy}px)`;
          this.touchMoveX = dx / maxR;
          this.touchMoveZ = dy / maxR;
        };
        const resetStick = () => {
          stickPointerId = null;
          stickKnob.style.transform = 'translate(0px, 0px)';
          this.touchMoveX = 0;
          this.touchMoveZ = 0;
        };

        stickZone.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          stickPointerId = e.pointerId;
          if (stickZone.setPointerCapture) stickZone.setPointerCapture(e.pointerId);
          updateStick(e.clientX, e.clientY);
        }, { passive: false });
        stickZone.addEventListener('pointermove', (e) => {
          if (e.pointerId !== stickPointerId) return;
          e.preventDefault();
          updateStick(e.clientX, e.clientY);
        }, { passive: false });
        stickZone.addEventListener('pointerup', (e) => { if (e.pointerId === stickPointerId) resetStick(); });
        stickZone.addEventListener('pointercancel', (e) => { if (e.pointerId === stickPointerId) resetStick(); });
      }

      const btnShoot = this.hudEl.querySelector('#s3dBtnShoot');
      if (btnShoot) {
        btnShoot.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          if (btnShoot.setPointerCapture) btnShoot.setPointerCapture(e.pointerId);
          this.onActionADown();
        }, { passive: false });
        btnShoot.addEventListener('pointerup', (e) => { e.preventDefault(); this.onActionAUp(); }, { passive: false });
        btnShoot.addEventListener('pointercancel', () => this.onActionAUp());
      }

      const btnPass = this.hudEl.querySelector('#s3dBtnPass');
      if (btnPass) {
        btnPass.addEventListener('pointerdown', (e) => { e.preventDefault(); this.onActionBPress(); }, { passive: false });
      }

      const btnTurbo = this.hudEl.querySelector('#s3dBtnTurbo');
      if (btnTurbo) {
        btnTurbo.addEventListener('pointerdown', (e) => { e.preventDefault(); this.onTurboTrigger(); }, { passive: false });
      }
    }

    pollInputs() {
      let mx = this.touchMoveX || 0;
      let mz = this.touchMoveZ || 0;

      if (this.keys.KeyW || this.keys.ArrowUp) mz -= 1;
      if (this.keys.KeyS || this.keys.ArrowDown) mz += 1;
      if (this.keys.KeyA || this.keys.ArrowLeft) mx -= 1;
      if (this.keys.KeyD || this.keys.ArrowRight) mx += 1;

      if (typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function') {
        const pads = navigator.getGamepads() || [];
        for (let i = 0; i < pads.length; i++) {
          const gp = pads[i];
          if (!gp || !gp.connected) continue;
          this.input.gamepadConnected = true;
          const ax0 = Math.abs(gp.axes[0] || 0) > 0.16 ? gp.axes[0] : 0;
          const ax1 = Math.abs(gp.axes[1] || 0) > 0.16 ? gp.axes[1] : 0;
          if (ax0 || ax1) { mx = ax0; mz = ax1; }

          const shootPressed = !!(gp.buttons[0] && gp.buttons[0].pressed) || !!(gp.buttons[2] && gp.buttons[2].pressed);
          const passPressed = !!(gp.buttons[1] && gp.buttons[1].pressed);
          const turboPressed = !!(gp.buttons[7] && gp.buttons[7].pressed) || !!(gp.buttons[5] && gp.buttons[5].pressed);

          if (shootPressed && !this.prevPadShoot) this.onActionADown();
          if (!shootPressed && this.prevPadShoot) this.onActionAUp();
          if (passPressed && !this.prevPadPass) this.onActionBPress();
          if (turboPressed && this.connor.dashTimer <= 0) this.onTurboTrigger();

          this.prevPadShoot = shootPressed;
          this.prevPadPass = passPressed;
          break;
        }
      }

      const len = Math.hypot(mx, mz);
      if (len > 1) { mx /= len; mz /= len; }
      this.input.moveX = mx;
      this.input.moveZ = mz;
      if (len > 0.18) {
        this.input.aimX = mx / len;
        this.input.aimZ = mz / len;
      }
    }

    /* ==================== MATCH ACTIONS ==================== */
    onActionADown() {
      if (this.phase !== 'playing') return;
      if (this.ball.owner === this.connor) {
        this.input.chargingShot = true;
        this.input.shotCharge = 0.08;
      } else if (this.ball.owner === this.wingman) {
        this.executePlayerShot(this.wingman, 0.72, false);
      } else {
        this.triggerSlideTackle(this.connor);
      }
    }

    onActionAUp() {
      if (!this.input.chargingShot) return;
      this.input.chargingShot = false;
      this.timeScale = 1.0;
      if (this.connor.chargeRing) this.connor.chargeRing.material.opacity = 0;

      if (this.ball.owner === this.connor) {
        const isHyper = this.hyperMeter >= 100 && this.input.shotCharge >= 0.58;
        this.executePlayerShot(this.connor, this.input.shotCharge, isHyper);
      }
      this.input.shotCharge = 0;
      this.input.hyperCharging = false;
    }

    onActionBPress() {
      if (this.phase !== 'playing') return;
      if (this.ball.owner === this.connor) {
        this.executePass(this.connor, this.wingman);
      } else if (this.ball.owner === this.wingman) {
        this.executePass(this.wingman, this.connor);
        this.oneTimerTimer = 1.1;
      } else {
        this.onTurboTrigger();
      }
    }

    onTurboTrigger() {
      if (this.phase !== 'playing' || !this.connor) return;
      if (this.turbo >= 22 && this.connor.dashTimer <= 0 && this.connor.stunTimer <= 0) {
        this.turbo = Math.max(0, this.turbo - 24);
        this.connor.dashTimer = 0.36;
        this.spawn3DBurst(this.connor.x, 0.5, this.connor.z, 0xfff08a, 12, 7);
        if (this.cb.onSfx) this.cb.onSfx('jump');
      }
    }

    executePass(fromPl, toPl) {
      fromPl.kickAnimTimer = 0.25;
      this.ball.owner = null;
      this.ball.pickupLockTimer = 0.18;
      this.ball.lastShooter = fromPl;
      this.ball.isHyperShot = false;

      const tx = toPl.x + toPl.vx * 0.28;
      const tz = toPl.z + toPl.vz * 0.28;
      const dx = tx - fromPl.x;
      const dz = tz - fromPl.z;
      const dist = Math.max(1, Math.hypot(dx, dz));
      const passSpd = clamp(16 + dist * 0.45, 17, 25);

      this.ball.x = fromPl.x + (dx / dist) * 0.82;
      this.ball.y = 0.48;
      this.ball.z = fromPl.z + (dz / dist) * 0.82;
      this.ball.vx = (dx / dist) * passSpd;
      this.ball.vy = 2.4;
      this.ball.vz = (dz / dist) * passSpd;
      this.ball.spinY = 0;

      if (fromPl.team === 'home') {
        this.hyperMeter = clamp(this.hyperMeter + 18, 0, 100);
        this.oneTimerTimer = 1.15;
      }
      this.spawn3DBurst(this.ball.x, 0.45, this.ball.z, 0xfaf5e8, 8, 5);
      if (this.cb.onSfx) this.cb.onSfx('tap');
    }

    executePlayerShot(shooter, charge, isHyper) {
      shooter.kickAnimTimer = 0.32;
      this.ball.owner = null;
      this.ball.pickupLockTimer = 0.24;
      this.ball.lastShooter = shooter;
      this.ball.isHyperShot = !!isHyper;

      const attackDir = shooter.team === 'home' ? 1 : -1;
      const goalX = attackDir * PITCH_HALF_X;

      let aimCornerZ = clamp(this.input.aimZ * (GOAL_HALF_Z - 0.55), -GOAL_HALF_Z + 0.45, GOAL_HALF_Z - 0.45);
      if (!shooter.isHuman) {
        aimCornerZ = (Math.random() < 0.5 ? -1 : 1) * (1.5 + Math.random() * 1.4);
      }

      const dx = goalX - shooter.x;
      const dz = aimCornerZ - shooter.z;
      const dist = Math.max(1, Math.hypot(dx, dz));

      const oneTimerBonus = (shooter.team === 'home' && this.oneTimerTimer > 0) ? 1.18 : 1.0;
      const power = (isHyper ? 37 : (22 + charge * 11)) * oneTimerBonus;

      this.ball.x = shooter.x + (dx / dist) * 0.88;
      this.ball.y = isHyper ? 1.35 : 0.52;
      this.ball.z = shooter.z + (dz / dist) * 0.88;
      this.ball.vx = (dx / dist) * power;
      this.ball.vy = isHyper ? 3.2 : (2.6 + charge * 4.2);
      this.ball.vz = (dz / dist) * power;
      this.ball.spinY = (isHyper ? 11 : 6.5) * (aimCornerZ >= 0 ? -1 : 1);

      if (isHyper) {
        this.hyperMeter = 0;
        this.shakeIntensity = 0.55;
        this.flashCallout(this.t('HYPER-ADLER-SCHUSS!!', 'HYPER EAGLE STRIKE!!'), 1.2);
        this.spawn3DBurst(this.ball.x, 1.2, this.ball.z, 0xff3b1d, 30, 13);
        this.spawn3DBurst(this.ball.x, 1.2, this.ball.z, 0xfff08a, 22, 11);
      } else {
        this.shakeIntensity = 0.18;
        this.spawn3DBurst(this.ball.x, 0.5, this.ball.z, 0xfaf5e8, 12, 7);
      }

      const targetKeeper = shooter.team === 'home' ? this.awayKeeper : this.homeKeeper;
      this.triggerKeeperDive(targetKeeper, aimCornerZ, isHyper);
      if (this.cb.onSfx) this.cb.onSfx('kick');
    }

    triggerSlideTackle(tackler) {
      if (tackler.tackleTimer > 0 || tackler.stunTimer > 0) return;
      tackler.tackleTimer = 0.42;
      const dx = this.ball.x - tackler.x;
      const dz = this.ball.z - tackler.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.2 && dist < 8) tackler.facing = Math.atan2(dz, dx);
      tackler.vx = Math.cos(tackler.facing) * 14.5;
      tackler.vz = Math.sin(tackler.facing) * 14.5;
      this.spawn3DBurst(tackler.x, 0.2, tackler.z, 0xe6dcc8, 10, 5);
      if (this.cb.onSfx) this.cb.onSfx('jump');
    }

    triggerKeeperDive(keeper, predictedZ, isHyper) {
      if (!keeper) return;
      keeper.diveTimer = 0.72;
      const oneTimerActive = this.oneTimerTimer > 0;
      const misreadChance = isHyper ? 0.82 : (oneTimerActive ? 0.62 : 0.24);
      const misread = Math.random() < misreadChance;
      const targetZ = misread ? (-predictedZ * 0.65) : clamp(predictedZ, -GOAL_HALF_Z + 0.4, GOAL_HALF_Z - 0.4);
      keeper.diveDirZ = targetZ >= keeper.z ? 1 : -1;
      keeper.vz = (targetZ - keeper.z) * 5.6;
    }

    startNewRun() {
      this.scoreHome = 0;
      this.scoreAway = 0;
      this.runCoins = 0;
      this.matchTime = MATCH_DURATION;
      this.overtime = false;
      this.turbo = 75;
      this.hyperMeter = 50;
      this.timeScale = 1.0;

      this.resetPositions(true);
      this.phase = 'playing';
      this.updateHudText();
      this.refreshLiveScorebug();
      this.flashCallout(this.t('ANSTOSS · 2.962 M!', 'KICK OFF · 2,962 M!'), 1.4);
      if (this.cb.onSfx) this.cb.onSfx('goal');

      if (!this.rafId && typeof requestAnimationFrame === 'function') {
        this.lastTs = performance.now();
        const loop = (ts) => {
          const rawDt = Math.min(0.05, Math.max(0.001, (ts - this.lastTs) / 1000));
          this.lastTs = ts;
          this.update(rawDt);
          this.renderSingleFrame();
          if (this.phase === 'playing' || this.phase === 'goal_replay') {
            this.rafId = requestAnimationFrame(loop);
          } else {
            this.rafId = null;
          }
        };
        this.rafId = requestAnimationFrame(loop);
      }
    }

    resetPositions(homeKickoff) {
      this.players.forEach((p) => {
        p.x = p.homeX; p.y = 0; p.z = p.homeZ;
        p.vx = 0; p.vz = 0;
        p.stunTimer = 0; p.tackleTimer = 0; p.dashTimer = 0; p.diveTimer = 0; p.kickAnimTimer = 0;
        p.bodyPivot.rotation.set(0, 0, 0);
        p.bodyPivot.position.y = 0;
        this.setPlayerAnimState(p, 'idle', 1.0);
      });

      this.ball.x = homeKickoff ? -1.2 : 1.2;
      this.ball.y = 0.45;
      this.ball.z = 0;
      this.ball.vx = 0; this.ball.vy = 0; this.ball.vz = 0;
      this.ball.spinY = 0;
      this.ball.isHyperShot = false;
      this.ball.owner = homeKickoff ? this.connor : null;
      this.input.chargingShot = false;
      this.input.shotCharge = 0;
      this.timeScale = 1.0;
    }

    /* ==================== UPDATE & SKELETAL ANIMATION LOOP ==================== */
    update(rawDt) {
      const dt = rawDt * this.timeScale;

      if (this.shakeIntensity > 0) this.shakeIntensity = Math.max(0, this.shakeIntensity - rawDt * 1.8);
      if (this.oneTimerTimer > 0) this.oneTimerTimer = Math.max(0, this.oneTimerTimer - rawDt);

      this.updateParticles(rawDt);

      this.netMeshes.forEach((nm) => {
        if (nm.pulse > 0) {
          nm.pulse = Math.max(0, nm.pulse - rawDt * 2.4);
          nm.mesh.scale.x = 1 + Math.sin(nm.pulse * 18) * nm.pulse * 0.28;
        } else {
          nm.mesh.scale.x = 1;
        }
      });

      if (this.phase === 'goal_replay') {
        this.goalReplayTimer -= rawDt;
        this.players.forEach((p) => { if (p.mixer) p.mixer.update(rawDt); });
        this.updateCamera(rawDt);
        if (this.goalReplayTimer <= 0) {
          if (this.overtime) this.endMatch();
          else {
            this.phase = 'playing';
            this.resetPositions(this.lastScorerTeam !== 'home');
          }
        }
        return;
      }

      if (this.phase !== 'playing') return;

      if (!this.overtime) {
        this.matchTime -= rawDt;
        if (this.matchTime <= 0) {
          this.matchTime = 0;
          if (this.scoreHome === this.scoreAway) {
            this.overtime = true;
            this.flashCallout('GOLDEN GOAL!', 1.8);
            if (this.cb.onSfx) this.cb.onSfx('whistle');
          } else {
            this.endMatch();
            return;
          }
        }
      }

      this.turbo = clamp(this.turbo + rawDt * 9, 0, 100);

      this.pollInputs();
      this.updateShotCharge(rawDt);
      this.updatePlayers(dt);
      this.updateBoostPads(dt);
      this.updateBallPhysics(dt);
      this.updateCamera(rawDt);
      this.refreshLiveScorebug();
    }

    updateShotCharge(rawDt) {
      if (!this.input.chargingShot) return;
      if (this.ball.owner !== this.connor) {
        this.input.chargingShot = false;
        this.timeScale = 1.0;
        if (this.connor.chargeRing) this.connor.chargeRing.material.opacity = 0;
        return;
      }

      this.input.shotCharge = clamp(this.input.shotCharge + rawDt * 1.45, 0, 1.0);
      const isHyperReady = this.hyperMeter >= 100 && this.input.shotCharge >= 0.55;

      if (this.connor.chargeRing) {
        this.connor.chargeRing.material.opacity = 0.95;
        this.connor.chargeRing.scale.setScalar(0.75 + this.input.shotCharge * 0.55);
        this.connor.chargeRing.material.color.setHex(isHyperReady ? 0xff3b1d : 0xfff08a);
      }

      if (isHyperReady) {
        this.timeScale = 0.24;
        this.input.hyperCharging = true;
        this.connor.bodyPivot.position.y = Math.min(1.35, this.connor.bodyPivot.position.y + rawDt * 3.2);
        this.connor.bodyPivot.rotation.x = -0.45;
        if (Math.random() < 0.6) this.spawn3DBurst(this.connor.x, 1.2, this.connor.z, 0xfff08a, 2, 4.5);
      }

      if (this.input.shotCharge >= 1.0) this.onActionAUp();
    }

    updatePlayers(dt) {
      for (const p of this.players) {
        if (p.stunTimer > 0) p.stunTimer = Math.max(0, p.stunTimer - dt);
        if (p.tackleTimer > 0) p.tackleTimer = Math.max(0, p.tackleTimer - dt);
        if (p.dashTimer > 0) p.dashTimer = Math.max(0, p.dashTimer - dt);
        if (p.diveTimer > 0) p.diveTimer = Math.max(0, p.diveTimer - dt);
        if (p.kickAnimTimer > 0) p.kickAnimTimer = Math.max(0, p.kickAnimTimer - dt);

        if (p.stunTimer > 0) {
          p.vx *= 0.85; p.vz *= 0.85;
          p.bodyPivot.rotation.x = 0.55;
        } else if (p.tackleTimer > 0) {
          p.vx *= 0.94; p.vz *= 0.94;
          p.bodyPivot.rotation.x = -1.05;
          p.bodyPivot.position.y = 0.25;
          this.checkSlideTackleHit(p);
        } else if (p.isKeeper) {
          this.updateGoalkeeperAI(p, dt);
        } else if (p.isHuman) {
          this.updateHumanPlayer(p, dt);
        } else {
          this.updateFieldAI(p, dt);
        }

        p.x = clamp(p.x + p.vx * dt, -PITCH_HALF_X + 0.6, PITCH_HALF_X - 0.6);
        p.z = clamp(p.z + p.vz * dt, -PITCH_HALF_Z + 0.6, PITCH_HALF_Z - 0.6);

        // Drive THREE.AnimationMixer skeletal blend based on real movement speed!
        const spd = Math.hypot(p.vx, p.vz);
        p.animPhase += dt * Math.max(2, spd) * 1.3;
        if (p.mixer) {
          if (spd > 4.2) {
            this.setPlayerAnimState(p, 'run', clamp(spd / 8.2, 0.95, 1.55));
          } else if (spd > 0.45) {
            this.setPlayerAnimState(p, 'walk', 1.15);
          } else {
            this.setPlayerAnimState(p, 'idle', 1.0);
          }
          p.mixer.update(dt);

          // Procedural Football Kick Leg Swing layered cleanly onto right thigh bone!
          if (p.rightLegBone && p.kickAnimTimer > 0) {
            p.rightLegBone.rotation.x -= Math.sin((p.kickAnimTimer / 0.32) * Math.PI) * 1.15;
          }
        }

        if (p.stunTimer <= 0 && p.tackleTimer <= 0 && p.diveTimer <= 0 && !(p.isHuman && this.input.hyperCharging)) {
          p.bodyPivot.rotation.set(0, 0, 0);
          p.bodyPivot.position.y = 0;
        }

        p.root.position.set(p.x, p.y, p.z);
        p.root.rotation.y = -p.facing + Math.PI * 0.5;
      }
    }

    updateHumanPlayer(p) {
      const baseSpd = p.dashTimer > 0 ? 15.2 : (this.ball.owner === p ? 9.4 : 10.4);
      p.vx = this.input.moveX * baseSpd;
      p.vz = this.input.moveZ * baseSpd;
      if (Math.hypot(p.vx, p.vz) > 0.35) {
        p.facing = Math.atan2(p.vz, p.vx);
      } else if (this.ball.owner === p) {
        p.facing = 0;
      }
      if (p.dashTimer > 0 && Math.random() < 0.6) {
        this.spawn3DBurst(p.x, 0.25, p.z, 0xfff08a, 1, 2.5);
      }
    }

    updateFieldAI(p, dt) {
      p.aiDecisionTimer -= dt;
      const b = this.ball;

      if (p.role === 'wingman') {
        if (b.owner === p) {
          p.vx = 8.4;
          p.vz = clamp(-p.z * 0.35, -3, 3);
          p.facing = Math.atan2(p.vz, p.vx);
          if (p.aiDecisionTimer <= 0) {
            p.aiDecisionTimer = 0.55;
            if (this.connor.x > p.x - 3 || p.x > 13.5) {
              if (p.x > 16.5 && Math.abs(p.z) < 5.5 && Math.random() < 0.4) {
                this.executePlayerShot(p, 0.65, false);
              } else {
                this.executePass(p, this.connor);
              }
            }
          }
        } else if (b.owner && b.owner.team === 'home') {
          const targetX = clamp(this.connor.x + 5.5, -6, 17.5);
          const targetZ = this.connor.z >= 0 ? -6.8 : 6.8;
          this.steerTowards(p, targetX, targetZ, 9.2);
        } else {
          const dWing = Math.hypot(b.x - p.x, b.z - p.z);
          const dCon = Math.hypot(b.x - this.connor.x, b.z - this.connor.z);
          if (dWing < dCon - 1.5) this.steerTowards(p, b.x, b.z, 8.8);
          else this.steerTowards(p, clamp(b.x - 4, -14, 8), -4.5, 8.0);
        }
        return;
      }

      const aiSpd = 8.45 + this.difficulty * 0.38;
      if (b.owner === p) {
        const evadeZ = Math.sin(p.animPhase * 0.35) * 4.5;
        this.steerTowards(p, -PITCH_HALF_X + 3, evadeZ, aiSpd * 0.96);
        if (p.x < -10.5 && p.aiDecisionTimer <= 0) {
          p.aiDecisionTimer = 0.75;
          this.executePlayerShot(p, 0.58, false);
        }
      } else if (p.role === 'chaser') {
        const leadX = b.owner ? b.owner.x + 1.1 : b.x;
        const leadZ = b.owner ? b.owner.z * 0.92 : b.z;
        this.steerTowards(p, leadX, leadZ, aiSpd);
        if (b.owner && b.owner.team === 'home' && p.aiDecisionTimer <= 0 && b.owner.dashTimer <= 0) {
          const d = Math.hypot(b.owner.x - p.x, b.owner.z - p.z);
          if (d < 1.15) {
            p.aiDecisionTimer = 1.4;
            b.owner.stunTimer = 0.65;
            b.owner = p;
            this.spawn3DBurst(p.x, 0.5, p.z, 0x38bdf8, 10, 6);
            if (this.cb.onSfx) this.cb.onSfx('tap');
          } else if (d < 2.8) {
            p.aiDecisionTimer = 1.65;
            if (Math.random() < 0.65) this.triggerSlideTackle(p);
          }
        }
      } else {
        const tx = clamp(b.x + 4.8, 3, 18);
        const tz = clamp(b.z * 0.65, -7.5, 7.5);
        this.steerTowards(p, tx, tz, aiSpd * 0.92);
        if (b.owner && b.owner.team === 'home' && p.aiDecisionTimer <= 0 && b.owner.dashTimer <= 0) {
          const d = Math.hypot(b.owner.x - p.x, b.owner.z - p.z);
          if (d < 1.2) {
            p.aiDecisionTimer = 1.4;
            b.owner.stunTimer = 0.65;
            b.owner = p;
          }
        }
      }
    }

    updateGoalkeeperAI(k, dt) {
      const guardX = k.team === 'home' ? (-PITCH_HALF_X + 1.35) : (PITCH_HALF_X - 1.35);
      k.x += (guardX - k.x) * Math.min(1, dt * 8);
      k.facing = k.team === 'home' ? 0 : Math.PI;

      if (k.diveTimer > 0) {
        k.bodyPivot.rotation.z = k.diveDirZ * 1.18;
        k.bodyPivot.position.y = 0.45;
        k.z = clamp(k.z + k.vz * dt, -GOAL_HALF_Z + 0.4, GOAL_HALF_Z - 0.4);
      } else {
        const trackZ = clamp(this.ball.z * 0.62, -GOAL_HALF_Z + 0.65, GOAL_HALF_Z - 0.65);
        k.vz = (trackZ - k.z) * (4.5 + this.difficulty * 0.35);
        k.z = clamp(k.z + k.vz * dt, -GOAL_HALF_Z + 0.5, GOAL_HALF_Z - 0.5);
      }

      if (this.ball.owner === k) {
        if (k.team === 'home') this.executePass(k, this.connor);
        else {
          const targetRival = this.players.find((pl) => pl.team === 'away' && !pl.isKeeper);
          if (targetRival) this.executePass(k, targetRival);
        }
      }
    }

    steerTowards(p, tx, tz, speed) {
      const dx = tx - p.x;
      const dz = tz - p.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.25) { p.vx = 0; p.vz = 0; return; }
      p.vx = (dx / d) * speed;
      p.vz = (dz / d) * speed;
      p.facing = Math.atan2(p.vz, p.vx);
    }

    checkSlideTackleHit(tackler) {
      const owner = this.ball.owner;
      if (!owner || owner.team === tackler.team || owner.dashTimer > 0) return;
      if (Math.hypot(owner.x - tackler.x, owner.z - tackler.z) < 1.55) {
        owner.stunTimer = 1.25;
        this.ball.owner = tackler;
        this.ball.isHyperShot = false;
        this.shakeIntensity = 0.22;
        this.spawn3DBurst(owner.x, 0.6, owner.z, 0xfff08a, 16, 8);
        if (tackler.team === 'home') this.hyperMeter = clamp(this.hyperMeter + 28, 0, 100);
        if (this.cb.onSfx) this.cb.onSfx('whistle');
      }
    }

    updateBoostPads(dt) {
      for (const bp of this.boostPads) {
        bp.orb.rotation.y += dt * 2.8;
        if (bp.cooldown > 0) {
          bp.cooldown = Math.max(0, bp.cooldown - dt);
          bp.orb.visible = false;
          bp.ring.visible = false;
          continue;
        }
        bp.orb.visible = true;
        bp.ring.visible = true;

        for (const pl of [this.connor, this.wingman]) {
          if (Math.hypot(pl.x - bp.x, pl.z - bp.z) < 1.45) {
            bp.cooldown = 7.5;
            this.turbo = 100;
            this.hyperMeter = clamp(this.hyperMeter + 40, 0, 100);
            this.runCoins += 5;
            this.spawn3DBurst(bp.x, 0.7, bp.z, 0xfff08a, 18, 9);
            if (this.cb.onSfx) this.cb.onSfx('coin');
            break;
          }
        }
      }
    }

    updateBallPhysics(dt) {
      const b = this.ball;
      if (b.pickupLockTimer > 0) b.pickupLockTimer = Math.max(0, b.pickupLockTimer - dt);

      if (b.owner) {
        const o = b.owner;
        b.x = o.x + Math.cos(o.facing) * 0.86;
        b.z = o.z + Math.sin(o.facing) * 0.86;
        b.y = 0.45 + Math.abs(Math.sin(o.animPhase)) * 0.07;
        b.vx = o.vx; b.vz = o.vz; b.vy = 0;
        b.isHyperShot = false;
        this.ballMesh.rotation.z -= Math.hypot(o.vx, o.vz) * dt * 1.6;
      } else {
        b.vy -= 22.0 * dt;
        if (Math.abs(b.spinY) > 0.1) {
          const horizSpd = Math.hypot(b.vx, b.vz);
          if (horizSpd > 2) b.vz += (-b.vx / horizSpd) * b.spinY * dt * 1.4;
          b.spinY *= (1 - dt * 1.1);
        }

        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.z += b.vz * dt;

        if (b.y <= 0.45) {
          b.y = 0.45;
          b.vy = b.vy < -2.2 ? (-b.vy * 0.58) : 0;
          b.vx *= (1 - dt * 1.35);
          b.vz *= (1 - dt * 1.35);
        }

        this.ballMesh.rotation.z -= b.vx * dt * 1.5;
        this.ballMesh.rotation.x += b.vz * dt * 1.5;

        if (b.isHyperShot) {
          this.spawn3DBurst(b.x, b.y, b.z, Math.random() < 0.5 ? 0xff3b1d : 0xfff08a, 2, 3.5);
        }

        if (Math.abs(b.z) < GOAL_HALF_Z - 0.18 && b.y < GOAL_HEIGHT - 0.1) {
          if (b.x >= PITCH_HALF_X + 0.32) { this.onGoalScored('home'); return; }
          if (b.x <= -PITCH_HALF_X - 0.32) { this.onGoalScored('away'); return; }
        }

        if (Math.abs(Math.abs(b.x) - PITCH_HALF_X) < 0.48) {
          const hitPost = Math.abs(Math.abs(b.z) - GOAL_HALF_Z) < 0.38 && b.y <= GOAL_HEIGHT + 0.2;
          const hitBar = Math.abs(b.z) <= GOAL_HALF_Z && Math.abs(b.y - GOAL_HEIGHT) < 0.34;
          if (hitPost || hitBar) {
            b.vx = -b.vx * 0.72;
            b.vy = Math.abs(b.vy) * 0.5 + 2.5;
            b.isHyperShot = false;
            this.shakeIntensity = 0.32;
            this.flashCallout(this.t('ALUMINIUM!', 'CROSSBAR!'), 0.9);
            this.spawn3DBurst(b.x, b.y, b.z, 0xffffff, 16, 9);
            if (this.cb.onSfx) this.cb.onSfx('whistle');
          }
        }

        if (b.z > PITCH_HALF_Z - 0.45) {
          b.z = PITCH_HALF_Z - 0.45;
          b.vz = -Math.abs(b.vz) * 0.78;
          this.spawn3DBurst(b.x, b.y, b.z, 0xe6dcc8, 6, 4);
        } else if (b.z < -PITCH_HALF_Z + 0.45) {
          b.z = -PITCH_HALF_Z + 0.45;
          b.vz = Math.abs(b.vz) * 0.78;
          this.spawn3DBurst(b.x, b.y, b.z, 0xe6dcc8, 6, 4);
        }

        if (Math.abs(b.z) >= GOAL_HALF_Z || b.y >= GOAL_HEIGHT) {
          if (b.x > PITCH_HALF_X - 0.45) { b.x = PITCH_HALF_X - 0.45; b.vx = -Math.abs(b.vx) * 0.75; }
          else if (b.x < -PITCH_HALF_X + 0.45) { b.x = -PITCH_HALF_X + 0.45; b.vx = Math.abs(b.vx) * 0.75; }
        }

        if (b.pickupLockTimer <= 0) {
          for (const p of this.players) {
            if (p.stunTimer > 0) continue;
            const d = Math.hypot(b.x - p.x, b.z - p.z);
            const reach = p.isKeeper ? (p.diveTimer > 0 ? 2.28 : 1.72) : 1.22;
            const heightReach = p.isKeeper ? 2.75 : 1.85;

            if (d <= reach && b.y <= heightReach) {
              const ballSpd = Math.hypot(b.vx, b.vz);
              if (p.isKeeper && ballSpd > 17) {
                if (b.isHyperShot && Math.random() < 0.72) {
                  p.stunTimer = 1.1;
                  this.spawn3DBurst(p.x, 1.1, p.z, 0xff3b1d, 18, 10);
                  continue;
                }
                b.vx = (p.team === 'home' ? 1 : -1) * (10 + Math.random() * 5);
                b.vz = (Math.random() - 0.5) * 14;
                b.vy = 4.2;
                b.isHyperShot = false;
                b.pickupLockTimer = 0.25;
                this.flashCallout(this.t('GLANZPARADE!', 'GREAT SAVE!'), 1.0);
                this.spawn3DBurst(b.x, b.y, b.z, 0xfff08a, 16, 8);
                if (this.cb.onSfx) this.cb.onSfx('whistle');
                break;
              } else {
                b.owner = p;
                b.isHyperShot = false;
                break;
              }
            }
          }
        }
      }

      this.ballMesh.position.set(b.x, b.y, b.z);
      if (this.hyperHalo) {
        this.hyperHalo.material.opacity = b.isHyperShot ? 0.85 : 0.0;
        this.hyperHalo.rotation.y += dt * 9;
      }
    }

    onGoalScored(scoringTeam) {
      this.phase = 'goal_replay';
      this.goalReplayTimer = 2.1;
      this.lastScorerTeam = scoringTeam;
      this.timeScale = 1.0;
      this.input.chargingShot = false;
      this.shakeIntensity = 0.65;

      const netObj = this.netMeshes.find((n) => (scoringTeam === 'home' ? n.dir > 0 : n.dir < 0));
      if (netObj) netObj.pulse = 1.0;

      this.players.forEach((pl) => {
        if (pl.team === scoringTeam) this.setPlayerAnimState(pl, 'celebrate', 1.0);
        else this.setPlayerAnimState(pl, 'idle', 1.0);
      });

      if (scoringTeam === 'home') {
        this.scoreHome += 1;
        this.runCoins += 20;
        this.flashCallout(this.t('TOOOR FÜR CONNOR FC!', 'GOOOAL FOR CONNOR FC!'), 1.9);
        this.spawn3DBurst(PITCH_HALF_X, 1.5, 0, 0xff2a39, 36, 14);
        this.spawn3DBurst(PITCH_HALF_X, 1.5, 0, 0xfff08a, 28, 12);
        if (this.cb.onSfx) this.cb.onSfx('goal');
      } else {
        this.scoreAway += 1;
        this.flashCallout(this.t('GEGENTOR · AUF GEHT’S!', 'RIVAL GOAL · STRIKE BACK!'), 1.7);
        this.spawn3DBurst(-PITCH_HALF_X, 1.5, 0, 0x38bdf8, 26, 11);
        if (this.cb.onSfx) this.cb.onSfx('whistle');
      }
      this.refreshLiveScorebug();
    }

    endMatch() {
      this.phase = 'summary';
      this.timeScale = 1.0;
      if (this.scoreHome > this.scoreAway) this.runCoins += 45;
      const matchScore = this.scoreHome * 250 + Math.max(0, this.scoreHome - this.scoreAway) * 150 + this.runCoins * 5;
      this.updateHudText();

      if (this.cb.onRunComplete) {
        this.cb.onRunComplete({
          goals: this.scoreHome,
          coins: this.runCoins,
          score: matchScore,
          shotsTotal: this.scoreHome + this.scoreAway
        });
      }
    }

    updateCamera(rawDt) {
      if (!this.camera) return;
      if (this.phase === 'goal_replay') {
        const focusX = this.lastScorerTeam === 'home' ? (PITCH_HALF_X - 4) : (-PITCH_HALF_X + 4);
        this.cameraPosTarget.set(focusX * 0.72, 7.2, 13.0);
        this.cameraLookTarget.set(focusX, 1.45, 0);
      } else if (this.input.hyperCharging && this.connor) {
        this.cameraPosTarget.set(this.connor.x - 6.2, 4.8, this.connor.z + 6.4);
        this.cameraLookTarget.set(this.connor.x + 8.0, 1.4, this.connor.z * 0.4);
      } else {
        const fx = (this.ball.x * 0.62 + this.connor.x * 0.38);
        const fz = (this.ball.z * 0.5 + this.connor.z * 0.5);
        this.cameraPosTarget.set(clamp(fx * 0.58, -11, 11), 16.2, 21.6 + fz * 0.28);
        this.cameraLookTarget.set(fx * 0.72, 0.9, fz * 0.35);
      }

      this.camera.position.lerp(this.cameraPosTarget, Math.min(1, rawDt * 6.5));
      if (this.shakeIntensity > 0) {
        this.camera.position.x += (Math.random() - 0.5) * this.shakeIntensity;
        this.camera.position.y += (Math.random() - 0.5) * this.shakeIntensity;
      }
      this._curLook = this._curLook || this.cameraLookTarget.clone();
      this._curLook.lerp(this.cameraLookTarget, Math.min(1, rawDt * 8.5));
      this.camera.lookAt(this._curLook);
    }

    spawn3DBurst(x, y, z, hexColor, count, speed) {
      const THREE = window.THREE;
      if (!THREE || !this.scene) return;
      if (!this._partGeo) this._partGeo = new THREE.OctahedronGeometry(0.18, 0);

      for (let i = 0; i < count; i++) {
        const m = new THREE.Mesh(this._partGeo, new THREE.MeshBasicMaterial({ color: hexColor }));
        m.position.set(x, y, z);
        const ang = Math.random() * Math.PI * 2;
        const spd = (0.35 + Math.random() * 0.65) * (speed || 7);
        this.scene.add(m);
        this.particles.push({
          mesh: m,
          vx: Math.cos(ang) * spd,
          vy: 2.2 + Math.random() * (speed || 7) * 0.75,
          vz: Math.sin(ang) * spd,
          life: 0.45 + Math.random() * 0.35,
          maxLife: 0.8
        });
      }
    }

    updateParticles(dt) {
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.vy -= 18 * dt;
        p.mesh.position.x += p.vx * dt;
        p.mesh.position.y = Math.max(0.1, p.mesh.position.y + p.vy * dt);
        p.mesh.position.z += p.vz * dt;
        p.mesh.rotation.x += dt * 6;
        p.mesh.rotation.y += dt * 5;
        p.life -= dt;
        p.mesh.scale.setScalar(Math.max(0.01, p.life / p.maxLife));
        if (p.life <= 0) {
          this.scene.remove(p.mesh);
          p.mesh.material.dispose();
          this.particles.splice(i, 1);
        }
      }
    }

    resize() {
      if (!this.renderer || !this.camera) return;
      const rect = (this.container || this.canvas).getBoundingClientRect();
      const w = Math.max(320, Math.round(rect.width || 860));
      const h = Math.max(180, Math.round(rect.height || w * (480 / 860)));
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h, false);
      if (this.composer) {
        this.composer.setSize(w, h);
      }
      this.renderSingleFrame();
    }

    renderSingleFrame() {
      if (!this.renderer || !this.scene || !this.camera) return;
      if (this.composer) {
        this.composer.render();
      } else {
        this.renderer.render(this.scene, this.camera);
      }
    }
  }

  window.AdlerArcadeGame = AdlerArcadeGame;
})();
