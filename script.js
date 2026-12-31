(() => {
  "use strict";

  const RECIPIENT_NAME = " لاميرتي 💌";
  const FOCAL          = 1085.0;
  const CAM_Z_START    = 385.0;
  const CAM_Z_END      = 980.0;

  const BOW_TIE_TIME = 21.3;
  const STAGE1_END = 4.2;
  const STAGE2_END = 6.5;
  const EMERGE_START = 5.8;
  const EMERGE_DUR = 3.0;
  const LEAF_START = 12.0;
  const WRAP_START = 14.0;
  const RIBBON_START = 17.5;
  const TIGHTEN_START = BOW_TIE_TIME - 1.0;
  const CLOSING_BOX_TIME = BOW_TIE_TIME + 1.0;

  const INTRO_FILL = 0.87;          
  const MAIN_SPIN  = Math.PI * 2;    

  const SCATTER_DELAY = 0.10, SCATTER_STAGGER = 0.05, SCATTER_DUR = 1.5;
  const EXTRA_DELAY   = 0.35, EXTRA_STAGGER   = 0.07, EXTRA_DUR   = 1.45;
  const REVEAL_END = Math.max(
    SCATTER_DELAY + 6 * SCATTER_STAGGER + SCATTER_DUR,
    EXTRA_DELAY + 6 * EXTRA_STAGGER + EXTRA_DUR
  );
  const WRAP_DIM_DUR = 0.3;          // wrapper disappears immediately after ribbon pull

  const ROSE_WORDS    = "besorynoeptfosmoolbhsublushsoftpeonybloomrose";
  const SURFACE_CHARS = "abcdefghijklmnopqrstuvwxyz";

  // Maroon roses (#5c0a0a), white wrapper, red ribbon, green foliage
  const PALETTE = {
    shadow:  [ 28,   3,   4],
    core:    [ 92,  10,  10],
    mid:     [136,  24,  26],
    outer:   [186,  74,  78],
    rim:     [255, 140, 140],
    aura:    [ 70,   6,  10],
    wrapLo:  [186, 190, 204],
    wrapHi:  [255, 255, 255],
    stemLo:  [ 26,  70,  46],
    stemHi:  [ 86, 170, 112],
    ribHi:   [255,  96, 110],
    ribLo:   [150,  18,  34],
    text:    "#f8b6c4",
    heart:   "#c41e3a",
  };

  const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  let reducedMotion = reducedMotionQuery.matches;
  reducedMotionQuery.addEventListener("change", (e) => { reducedMotion = e.matches; });

  const canvas       = document.getElementById("scene");
  const ctx          = canvas.getContext("2d", { alpha: false });
  const startScreen  = document.getElementById("start-screen");
  const startBtn     = document.getElementById("start-btn");
  const openingEl    = document.getElementById("opening-caption");
  const closingEl    = document.getElementById("closing-caption");
  const closingBlock = document.getElementById("closing-block");
  const signatureEl  = document.getElementById("dev-signature");
  const greetingCard = document.getElementById("greeting-card");

  let width = 0, height = 0, dpr = 1;
  let started = false;
  let simTime = 0;
  let lastTs = 0;
  let rafId = null;
  let audioCtx = null;

  const bgm = document.getElementById("bgm");
  const musicToggle      = document.getElementById("music-toggle");
  const musicToggleLabel = document.getElementById("music-toggle-label");
  let userPaused = false;
  let audioFailed = false;
  bgm.addEventListener("error", () => { audioFailed = true; });
  let musicPlaying = false;

  function updateMusicToggle() {
    if (!musicToggleLabel || !musicToggle) return;
    musicToggleLabel.textContent = musicPlaying ? "إيقاف الأغنية" : "تشغيل الأغنية";
    musicToggle.setAttribute("aria-label", musicPlaying ? "إيقاف الأغنية" : "تشغيل الأغنية");
    musicToggle.setAttribute("aria-pressed", musicPlaying ? "true" : "false");
  }

  bgm.addEventListener("play",  () => { musicPlaying = true;  updateMusicToggle(); });
  bgm.addEventListener("pause", () => { musicPlaying = false; updateMusicToggle(); });

  if (musicToggle) {
    musicToggle.addEventListener("click", () => {
      if (bgm.paused) {
        userPaused = false;
        bgm.play().catch(() => {});
      } else {
        userPaused = true;
        bgm.pause();
      }
    });
  }

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) bgm.pause();
    else if (started && !userPaused) bgm.play().catch(() => {});
  });

  const mouse = { x: -9999, y: -9999 };
  const parallax = { x: 0, y: 0, tx: 0, ty: 0 };

  function updateParallax(e) {
    if (!width || !height) return;
    parallax.tx = Math.max(-1, Math.min(1, (e.clientX / width - 0.5) * 2));
    parallax.ty = Math.max(-1, Math.min(1, (e.clientY / height - 0.5) * 2));
  }

  const movePointer = (e) => {
    mouse.x = e.clientX;
    mouse.y = e.clientY;
    updateParallax(e);
  };
  window.addEventListener("pointermove", movePointer);
  window.addEventListener("pointerdown", movePointer);
  ["pointerup", "pointercancel"].forEach((n) => window.addEventListener(n, (e) => {
    if (e.pointerType !== "mouse") mouse.x = mouse.y = -9999;
  }));

  const BOW_THRESHOLD = 105;
  const CARD_DELAY_MS = 3000;
  const TAIL_GRIP_V = 0.6;
  let cardTimer = null;

  const bow = {
    dragging: false, opened: false, openTime: 0, pointerId: null,
    startX: 0, startY: 0, ox: 0, oy: 0, vx: 0, vy: 0,
    side: 1, grabV: 1, openedAt: 0, threshold: BOW_THRESHOLD,
    tails: [], gx: 0, gy: 0, restSX: 0, restSY: 0, hitRadius: 24,
  };

  // Easing
  const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
  const smoothstep = (x) => { const t = clamp01(x); return t * t * (3 - 2 * t); };
  const smootherstep = (x) => {
    const t = clamp01(x);
    return t * t * t * (t * (t * 6 - 15) + 10);
  };
  const easeOutCubic = (x) => 1 - Math.pow(1 - clamp01(x), 3);
  const easeOutQuint = (x) => 1 - Math.pow(1 - clamp01(x), 5);
  const easeInOutCubic = (x) => {
    const t = clamp01(x);
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  };
  const easeInOutQuint = (x) => {
    const t = clamp01(x);
    return t < 0.5 ? 16 * t * t * t * t * t : 1 - Math.pow(-2 * t + 2, 5) / 2;
  };
  const lerp = (a, b, t) => a + (b - a) * t;
  const lerp3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

  function rotateXYZ(x, y, z, rx, ry, rz) {
    const cx = Math.cos(rx), sx = Math.sin(rx);
    const y1 = y * cx - z * sx;
    const z1 = y * sx + z * cx;
    const cy = Math.cos(ry), sy = Math.sin(ry);
    const x2 = x * cy + z1 * sy;
    const z2 = -x * sy + z1 * cy;
    const cz = Math.cos(rz), sz = Math.sin(rz);
    return [x2 * cz - y1 * sz, x2 * sz + y1 * cz, z2];
  }

  let rngState = 1337;
  const rand = () => {
    rngState = (rngState * 1664525 + 1013904223) >>> 0;
    return rngState / 4294967296;
  };

  function playStartChord() {
    if (!window.AudioContext && !window.webkitAudioContext) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!audioCtx) audioCtx = new AC();
      if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
      const now = audioCtx.currentTime;
      const freqs = [261.63, 329.63, 392.0, 493.88, 659.25];
      freqs.forEach((f, i) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(f, now + i * 0.08);
        gain.gain.setValueAtTime(0.0001, now + i * 0.08);
        gain.gain.exponentialRampToValueAtTime(0.04, now + i * 0.08 + 0.12);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.08 + 2.4);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now + i * 0.08);
        osc.stop(now + i * 0.08 + 2.5);
      });
    } catch (_) {}
  }

  // Bouquet geometry
  const waistY = 148;
  const ROSE_SPECS = [
    { dx: 0, dy: -102, dz: 60, scale: 1.00, tx: 0.56, tz: 0.00, b0: 0.15, b1: 4.00,
      nPet: 32, pu: 9, pv: 6, delay: 0.15 },
    { dx: -144, dy: -118, dz: 20, scale: 0.68, tx: 0.52, tz: -0.32, b0: 6.50, b1: 8.50,
      nPet: 22, pu: 7, pv: 5, delay: 0.00 },
    { dx: 142, dy: -124, dz: 24, scale: 0.70, tx: 0.54, tz: 0.34, b0: 7.50, b1: 9.50,
      nPet: 22, pu: 7, pv: 5, delay: 0.04 },
    { dx: -182, dy: -46, dz: 10, scale: 0.62, tx: 0.58, tz: -0.46, b0: 8.50, b1: 10.50,
      nPet: 22, pu: 7, pv: 5, delay: 0.08 },
    { dx: 180, dy: -44, dz: 14, scale: 0.56, tx: 0.56, tz: 0.46, b0: 9.50, b1: 11.50,
      nPet: 22, pu: 7, pv: 5, delay: 0.12 },
    { dx: -76, dy: -188, dz: -32, scale: 0.72, tx: 0.46, tz: -0.18, b0: 10.50, b1: 12.50,
      nPet: 22, pu: 7, pv: 5, delay: 0.16 },
    { dx: 80, dy: -186, dz: -28, scale: 0.70, tx: 0.46, tz: 0.18, b0: 11.50, b1: 13.50,
      nPet: 22, pu: 7, pv: 5, delay: 0.20 },
  ];

  // 14 scatter targets: [nx, ny, size] — 7 bouquet roses + 7 extra cloned roses
  const SCATTER_TARGETS = [
    [0.52, 0.15, 0.92],
    [0.10, 0.14, 0.80],
    [0.91, 0.14, 0.82],
    [0.07, 0.44, 0.78],
    [0.93, 0.44, 0.80],
    [0.26, 0.88, 0.76],
    [0.74, 0.88, 0.78],
    [0.32, 0.10, 0.72],
    [0.72, 0.10, 0.74],
    [0.10, 0.72, 0.70],
    [0.50, 0.89, 0.72],
    [0.90, 0.72, 0.70],
    [0.24, 0.58, 0.68],
    [0.76, 0.58, 0.68],
  ];

  const golden = 2.399963229728653;
  const roses = [];
  const extraRoses = [];
  const wrapParticles = [];
  const ribbonParticles = [];
  const leafParticles = [];
  let charIdx = 0;

  function buildRoseData(spec, rIndex) {
    const petalPts = [];
    for (let p = 0; p < spec.nPet; p++) {
      const t = p / Math.max(1, spec.nPet - 1);
      const baseAngle = p * golden;
      const ringR = (14 + 122 * Math.pow(t, 0.78)) * spec.scale;
      const openAngle = 0.16 + 0.92 * Math.pow(t, 1.15);
      const petalSpan = 0.44 + 0.34 * t;
      const petalH = (54 + 24 * (1 - 0.3 * t)) * spec.scale;
      const caO = Math.cos(openAngle), saO = Math.sin(openAngle);

      for (let iv = 0; iv < spec.pv; iv++) {
        const v = 0.12 + (iv / (spec.pv - 1)) * 0.88;
        const w = Math.sqrt(Math.max(0, 1 - Math.pow((v - 0.62) / 0.66, 2))) * petalSpan;
        const lip = Math.pow(v, 3) * 18 * t * spec.scale;
        for (let iu = 0; iu < spec.pu; iu++) {
          const u = -1 + (iu / (spec.pu - 1)) * 2;
          const theta = baseAngle + u * w;
          const cup = -(u * u) * 14 * (0.45 + 0.55 * t) * spec.scale;
          const sLen = v * petalH;
          const r = ringR + sLen * saO * 0.72 + lip + cup * 0.4;
          const ly = -sLen * caO + Math.pow(t, 1.3) * 28 * spec.scale + (u * u) * 10 * v * spec.scale;
          const lx = Math.cos(theta) * r;
          const lz = Math.sin(theta) * r;
          const ch = (p + iv) % 6 === 0 ? "." : ROSE_WORDS[charIdx % ROSE_WORDS.length];
          charIdx++;
          petalPts.push({ lx, ly, lz, v, t, ch, baseSize: 1.0, ox: 0, oy: 0, vx: 0, vy: 0 });
        }
      }
    }

    const stemPts = [];
    const stemLen = waistY - spec.dy;
    const stemVecX = -spec.dx * 0.88;
    const stemVecZ = -spec.dz * 0.72;
    for (let s = 0; s < 2; s++) {
      const sideOffset = (s === 0 ? -4 : 4);
      for (let iv = 0; iv < 16; iv++) {
        const frac = iv / 15;
        const sx = stemVecX * Math.pow(frac, 1.15) + sideOffset + Math.sin(frac * Math.PI + rIndex) * 6;
        const sy = 14 + stemLen * frac;
        const sz = stemVecZ * Math.pow(frac, 1.1);
        stemPts.push({
          lx: sx, ly: sy, lz: sz, frac, shade: rand(),
          ch: SURFACE_CHARS[Math.floor(rand() * SURFACE_CHARS.length)], baseSize: 1.05,
        });
      }
    }
    for (let l = 0; l < 18; l++) {
      const u = rand() * 2 - 1;
      const v = rand() * 2 - 1;
      if (u * u + v * v > 1) continue;
      stemPts.push({
        lx: stemVecX * 0.22 + u * 20, ly: 38 + v * 14,
        lz: stemVecZ * 0.22 + (rand() - 0.5) * 14, frac: 0.22,
        shade: 0.48 + 0.52 * (1 - (u * u + v * v)),
        ch: SURFACE_CHARS[Math.floor(rand() * SURFACE_CHARS.length)], baseSize: 0.94,
      });
    }
    return { spec, petals: petalPts, stem: stemPts };
  }

  ROSE_SPECS.forEach((spec, i) => roses.push(buildRoseData(spec, i)));

  for (let i = 0; i < 7; i++) {
    const src = ROSE_SPECS[(i % 6) + 1];
    const sp = Object.assign({}, src, { scale: src.scale * (0.78 + (i % 3) * 0.07) });
    extraRoses.push(buildRoseData(sp, i + 7));
  }

  const leafCenters = [
    [-192, -52, -16], [-164, 10, 34], [-140, -104, -40], [-208, -12, 6],
    [192, -48, -14],  [170, 12, 38],  [146, -106, -36],  [208, -8, 8],
    [-98, 48, 74],    [102, 46, 70],  [-38, 60, 86],     [44, 56, 82],
  ];
  leafCenters.forEach(([lx, ly, lz]) => {
    for (let i = 0; i < 20; i++) {
      const u = rand() * 2 - 1;
      const v = rand() * 2 - 1;
      if (u * u + v * v > 1) continue;
      leafParticles.push({
        x: lx + u * 26, y: ly + v * 19, z: lz + (rand() - 0.5) * 20,
        shade: 0.45 + 0.55 * (1 - (u * u + v * v)),
        ch: SURFACE_CHARS[Math.floor(rand() * SURFACE_CHARS.length)], baseSize: 0.95,
      });
    }
  });

  // WHITE wrapper
  for (let iv = 0; iv < 20; iv++) {
    const v = iv / 19;
    const y = -240 + v * (waistY + 240);
    const rx = 248 * (1 - v * 0.82);
    const rz = 80 * (1 - v * 0.70);
    const n = Math.floor(34 - 12 * v);
    for (let j = 0; j < n; j++) {
      const ang = (j / n) * Math.PI * 2;
      wrapParticles.push({
        x: Math.cos(ang) * rx,
        y,
        z: Math.sin(ang) * rz + 150,
        pleat: 0.5 + 0.5 * Math.cos(ang * 14),
        front: Math.max(0, Math.sin(ang)),
        ch: rand() < 0.25 ? "." : SURFACE_CHARS[(j + iv) % SURFACE_CHARS.length],
        baseSize: 1.02,
      });
    }
  }
  for (let iv = 0; iv < 16; iv++) {
    const v = iv / 15;
    const y = waistY + v * 162;
    const rx = 42 + v * 52;
    const rz = 26 + v * 30;
    const n = 22;
    for (let j = 0; j < n; j++) {
      const ang = (j / n) * Math.PI * 2;
      wrapParticles.push({
        x: Math.cos(ang) * rx, y, z: Math.sin(ang) * rz + 60,
        pleat: 0.5 + 0.5 * Math.cos(ang * 10), front: Math.max(0, Math.sin(ang)),
        ch: rand() < 0.15 ? ":" : SURFACE_CHARS[(j * 3 + iv) % SURFACE_CHARS.length],
        baseSize: 1.02,
      });
    }
  }

  // RED ribbon
  [-1, 1].forEach((side) => {
    for (let s = 0; s < 40; s++) {
      const t = s / 39;
      const ang = t * Math.PI * 2;
      const rLoop = Math.sin(ang * 0.5);
      const lx = side * (rLoop * 148 * (0.85 + 0.15 * Math.cos(ang)));
      const ly = waistY - 4 + Math.sin(ang) * 44 * (0.65 + 0.35 * rLoop) - rLoop * 14;
      const lz = 52 + 16 * Math.sin(ang);
      for (let w = -10; w <= 10; w += 5) {
        ribbonParticles.push({
          part: "loop", side, t, w, x: lx, y: ly + w, z: lz,
          fold: 0.65 + 0.35 * Math.cos((w / 10) * Math.PI * 0.5),
          ch: Math.abs(w) >= 10 ? ":" : SURFACE_CHARS[s % SURFACE_CHARS.length], baseSize: 0.96,
        });
      }
    }
  });
  for (let u = -16; u <= 16; u += 5) {
    for (let v = -16; v <= 16; v += 5) {
      if (u * u + v * v > 280) continue;
      ribbonParticles.push({
        part: "knot", side: 0, x: u, y: waistY + v - 2, z: 62 - (u * u + v * v) * 0.03,
        fold: 0.72 + 0.28 * (1 - (u * u + v * v) / 280),
        ch: Math.abs(u) < 4 && Math.abs(v) < 4 ? "*" : "a", baseSize: 0.98,
      });
    }
  }
  [-1, 1].forEach((side) => {
    for (let iv = 0; iv < 28; iv++) {
      const v = iv / 27;
      const cxT = side * (16 + v * 74 + Math.sin(v * Math.PI) * 14);
      const cyT = waistY + 10 + v * 168;
      const czT = 56 - v * 16;
      for (let w = -10; w <= 10; w += 5) {
        ribbonParticles.push({
          part: "tail", side, v, x: cxT + w, y: cyT, z: czT,
          fold: 0.65 + 0.35 * (1 - Math.abs(w) / 10),
          ch: SURFACE_CHARS[(iv + Math.abs(w)) % SURFACE_CHARS.length], baseSize: 0.96,
        });
      }
    }
  });

  const fallingPetals = [];
  for (let i = 0; i < 16; i++) {
    const local = [];
    for (let iu = 0; iu < 4; iu++) {
      const u = -1 + (iu / 3) * 2;
      for (let iv = 0; iv < 4; iv++) {
        const v = 0.1 + (iv / 3) * 0.9;
        const w = Math.sin(v * Math.PI * 0.92) * 16;
        local.push({
          lx: u * w, ly: (v - 0.5) * 22, lz: Math.sin(v * Math.PI) * 6, v,
          ch: ROSE_WORDS[(i * 5 + iv) % ROSE_WORDS.length],
        });
      }
    }
    fallingPetals.push({
      local,
      x0: (rand() - 0.5) * 860, y0: (rand() - 0.5) * 980, z0: (rand() - 0.5) * 420,
      speedY: 20 + rand() * 42, swayAmp: 16 + rand() * 32, swayFreq: 0.55 + rand() * 1.0,
      phase: rand() * Math.PI * 2, rotSpeed: (rand() - 0.5) * 1.8, scale: 0.72 + rand() * 0.45,
    });
  }

  const haloCrown = [];
  for (let i = 0; i < 420; i++) {
    const ang = rand() * Math.PI * 2;
    const rad = 150 + rand() * 300;
    const y = -120 - rand() * 210 + Math.sin(ang) * 48;
    haloCrown.push({
      x: Math.cos(ang) * rad, y, z: Math.sin(ang) * rad * 0.55 - 30 + rand() * 90,
      phase: rand() * Math.PI * 2, speed: 1.2 + rand() * 2.8, size: 0.55 + rand() * 1.35,
    });
  }

  const renderList = [];

  let introCamZ = CAM_Z_START, introCX = 0, introCY = 0;

  // Screen bounds of the fully bloomed main rose, relative to the camera centre
  function mainRoseBounds(camZ, stageScale) {
    const spec = ROSE_SPECS[0];
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const p of roses[0].petals) {
      const [rx, ry, rz] = rotateXYZ(p.lx * 1.012, p.ly * 1.012, p.lz * 1.012, spec.tx, 0.12, spec.tz);
      const proj = (FOCAL * stageScale) / (rz + 20 + camZ);
      const sx = rx * proj, sy = (ry - 30) * proj;
      x0 = Math.min(x0, sx); x1 = Math.max(x1, sx);
      y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
    }
    return { x0, x1, y0, y1 };
  }

  // Find the closest camera distance at which the opening rose fits the screen
  function fitIntroCamera() {
    const stageScale = Math.min(width / 760, height / 980) * 1.08;
    let lo = CAM_Z_START, hi = CAM_Z_END;
    for (let i = 0; i < 14; i++) {
      const mid = (lo + hi) / 2;
      const b = mainRoseBounds(mid, stageScale);
      if (b.x1 - b.x0 > width * INTRO_FILL || b.y1 - b.y0 > height * INTRO_FILL) lo = mid;
      else hi = mid;
    }
    introCamZ = hi;
    const b = mainRoseBounds(hi, stageScale);
    introCX = width / 2 - (b.x0 + b.x1) / 2;
    introCY = height / 2 - (b.y0 + b.y1) / 2;
  }

  // Falling white stars on the start screen
  const stars = document.getElementById("stars");
  for (let i = 0; i < 70; i++) {
    const star = document.createElement("i");
    const size = 1 + Math.random() * 2.2;
    const dur = 7 + Math.random() * 9;
    star.style.cssText = `left:${Math.random() * 100}%;width:${size}px;height:${size}px;` +
      `opacity:${0.25 + Math.random() * 0.55};animation-duration:${dur}s;animation-delay:${-Math.random() * dur}s;--y:${Math.random() * 100}%`;
    stars.appendChild(star);
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = canvas.clientWidth || window.innerWidth;
    height = canvas.clientHeight || window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    fitIntroCamera();
  }
  window.addEventListener("resize", resize);
  if (window.visualViewport) window.visualViewport.addEventListener("resize", resize);
  resize();

  startBtn.addEventListener("click", () => {
    if (started) return;
    started = true;
    simTime = 0;
    lastTs = performance.now();
    startScreen.classList.add("fade-out");
    if (musicToggle) musicToggle.classList.add("visible");
    bgm.volume = 0.8;
    const playing = bgm.play();
    if (playing) playing.catch(() => { audioFailed = true; playStartChord(); });
    if (rafId) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(loop);
  });

  function isBowInteractive() {
    return started && !bow.opened && simTime >= BOW_TIE_TIME;
  }

  function tailAt(px, py) {
    let best = null, bestD = bow.hitRadius;
    for (const { side, pts } of bow.tails) {
      if (py < pts[0].y - 6) continue;
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        const abx = b.x - a.x, aby = b.y - a.y;
        const k = clamp01(((px - a.x) * abx + (py - a.y) * aby) / (abx * abx + aby * aby || 1));
        const d = Math.hypot(px - a.x - abx * k, py - a.y - aby * k);
        if (d <= bestD) { bestD = d; best = { side, v: lerp(a.v, b.v, k) }; }
      }
    }
    return best;
  }

  function pullWeight(part, side, v) {
    if (part === "tail" && side === bow.side) {
      return 0.12 + 0.88 * Math.pow(clamp01(v / bow.grabV), 1.6);
    }
    if (part === "tail") return 0.12 * (1 - v);
    if (part === "loop") return side === bow.side ? 0.12 : 0.07;
    return 0.12;
  }

  canvas.addEventListener("pointerdown", (e) => {
    if (bow.dragging || !e.isPrimary || e.button !== 0 || !isBowInteractive()) return;
    const hit = tailAt(e.clientX, e.clientY);
    if (!hit) return;
    e.preventDefault();
    if (hit.side !== bow.side) bow.ox = bow.oy = 0;
    bow.side = hit.side;
    bow.grabV = hit.v;
    bow.vx = bow.vy = 0;
    bow.dragging = true;
    bow.pointerId = e.pointerId;
    bow.startX = e.clientX - bow.ox;
    bow.startY = e.clientY - bow.oy;
    canvas.classList.remove("bow-hover");
    canvas.classList.add("bow-dragging");
    try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
  });

  canvas.addEventListener("pointermove", (e) => {
    if (bow.dragging && e.pointerId === bow.pointerId) {
      bow.ox = Math.max(-220, Math.min(220, e.clientX - bow.startX));
      bow.oy = Math.max(-140, Math.min(260, e.clientY - bow.startY));
      const pulled = Math.hypot(Math.max(0, bow.ox * bow.side), Math.max(0, bow.oy));
      if (pulled >= bow.threshold) triggerBowOpen();
      return;
    }
    canvas.classList.toggle("bow-hover", isBowInteractive() && !!tailAt(e.clientX, e.clientY));
  });

  function endBowDrag(e) {
    if (!bow.dragging) return;
    if (e && bow.pointerId !== null && e.pointerId !== bow.pointerId) return;
    bow.dragging = false;
    bow.pointerId = null;
    canvas.classList.remove("bow-dragging");
  }

  canvas.addEventListener("pointerup", endBowDrag);
  canvas.addEventListener("pointercancel", endBowDrag);
  canvas.addEventListener("lostpointercapture", endBowDrag);

  function scheduleCard() {
    clearTimeout(cardTimer);
    cardTimer = setTimeout(() => {
      greetingCard.classList.add("visible");
      greetingCard.setAttribute("aria-hidden", "false");
    }, Math.max(0, CARD_DELAY_MS - (performance.now() - bow.openedAt)));
  }
  window.addEventListener("pagehide", () => clearTimeout(cardTimer));
  window.addEventListener("pageshow", (e) => { if (e.persisted && bow.opened) scheduleCard(); });

  function triggerBowOpen() {
    if (bow.opened) return;
    bow.opened = true;
    bow.dragging = false;
    bow.openTime = simTime;
    bow.openedAt = performance.now();
    scheduleCard();
    canvas.classList.remove("bow-hover", "bow-dragging");
    if (bow.pointerId !== null) {
      try { canvas.releasePointerCapture(bow.pointerId); } catch (_) {}
      bow.pointerId = null;
    }
  }

  function roseColor(v, t) {
    let r, g, b;
    if (v < 0.32) {
      const k = v / 0.32;
      [r, g, b] = lerp3(PALETTE.shadow, PALETTE.core, k);
    } else if (v < 0.68) {
      const k = (v - 0.32) / 0.36;
      [r, g, b] = lerp3(PALETTE.core, PALETTE.mid, k);
    } else {
      const k = (v - 0.68) / 0.32;
      [r, g, b] = lerp3(PALETTE.mid, PALETTE.outer, k);
    }
    const rimK = Math.pow(t, 1.6) * Math.pow(clamp01((v - 0.55) / 0.45), 1.2);
    r = lerp(r, PALETTE.rim[0], rimK * 0.55);
    g = lerp(g, PALETTE.rim[1], rimK * 0.55);
    b = lerp(b, PALETTE.rim[2], rimK * 0.55);
    const ao = 0.56 + 0.44 * Math.pow(t, 0.55) * (0.45 + 0.55 * v);
    return [r * ao, g * ao, b * ao];
  }

  function drawGiftTag(anchorX, anchorY, scale, alpha, swingAngle) {
    if (alpha <= 0.01) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    const tx = anchorX + 150 * scale;
    const ty = anchorY + 72 * scale;
    ctx.strokeStyle = "rgba(255, 220, 226, 0.82)";
    ctx.lineWidth = Math.max(1.2, 1.8 * scale);
    ctx.beginPath();
    ctx.moveTo(anchorX, anchorY);
    ctx.lineTo(tx - 54 * scale, ty - 22 * scale);
    ctx.stroke();
    ctx.translate(tx, ty);
    ctx.rotate(0.36 + swingAngle);
    const tw = 140 * scale;
    const thh = 52 * scale;
    ctx.fillStyle = "rgba(30, 2, 8, 0.9)";
    ctx.strokeStyle = "rgba(255, 210, 220, 0.88)";
    ctx.lineWidth = Math.max(1.2, 1.6 * scale);
    ctx.beginPath();
    ctx[ctx.roundRect ? "roundRect" : "rect"](-tw / 2, -thh / 2, tw, thh, 8 * scale);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(-tw / 2 + 16 * scale, 0, 4.5 * scale, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = PALETTE.text;
    ctx.font = `${Math.max(11, Math.round(18 * scale))}px "Cascadia Mono","Consolas","Courier New",monospace`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(RECIPIENT_NAME, 10 * scale, 1);
    ctx.restore();
  }

  function loop(ts) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    const realDt = Math.min(0.25, Math.max(0, (ts - lastTs) / 1000));
    lastTs = ts;
    const motionScale = reducedMotion ? 0.35 : 1.0;
    // قبل الشدة: الأنيميشن يمشي على وقت الأغنية. بعدها أو بلا صوت: وقت عادي
    if (!audioFailed && !bgm.paused && simTime < BOW_TIE_TIME + 0.2) {
      const drift = bgm.currentTime - (simTime + realDt);
      simTime = Math.abs(drift) > 0.25 ? bgm.currentTime : simTime + realDt + drift * 0.1;
    } else {
      simTime += realDt;
    }

    parallax.x += (parallax.tx - parallax.x) * Math.min(1, dt * 5);
    parallax.y += (parallax.ty - parallax.y) * Math.min(1, dt * 5);

    const sec = simTime;
    const openElapsed = bow.opened ? sec - bow.openTime : 0;

    if (!bow.dragging && !bow.opened) {
      const stiffness = 0.045;
      const damping = 0.86;
      bow.vx = (bow.vx - bow.ox * stiffness) * damping;
      bow.vy = (bow.vy - bow.oy * stiffness) * damping;
      bow.ox += bow.vx;
      bow.oy += bow.vy;
      if (Math.abs(bow.ox) < 0.08 && Math.abs(bow.vx) < 0.08) { bow.ox = 0; bow.vx = 0; }
      if (Math.abs(bow.oy) < 0.08 && Math.abs(bow.vy) < 0.08) { bow.oy = 0; bow.vy = 0; }
    } else if (bow.opened) {
      bow.ox *= 0.992;
      bow.oy += 36 * dt * (1 - clamp01(openElapsed / 1.8));
    }

    const stageScale = Math.min(width / 760, height / 980) * 1.08;
    const stageCY = height * 0.49;

    let camPull = 0;
    if (sec > STAGE1_END) {
      camPull = easeInOutQuint(clamp01((sec - STAGE1_END) / (STAGE2_END - STAGE1_END)));
    }
    camPull = clamp01(camPull);

    const camZ = lerp(introCamZ, CAM_Z_END, camPull);
    const cx = lerp(introCX, width * 0.5, camPull);
    const camCY = lerp(introCY, stageCY, camPull);

    // Main rose spin: a full turn, so it lands in exactly its original pose
    const mainSpin = reducedMotion ? 0
      : MAIN_SPIN * smootherstep((sec - STAGE1_END) / (STAGE2_END - STAGE1_END));

    const emergeT = clamp01((sec - EMERGE_START) / EMERGE_DUR);
    const emergeY = (1 - easeInOutQuint(emergeT)) * 180;
    const bowAppear = sec >= RIBBON_START ? 1 : 0;
    const loose = 1 - easeInOutCubic(sec - TIGHTEN_START); // 0 بالضبط عند الشدة
    const swayYaw = Math.sin(sec * 0.42) * 0.14 * motionScale;
    const breath = 1 + Math.sin(sec * 1.1) * 0.012 * motionScale;

    const waistWorldY = waistY + emergeY;
    const [kX, kY, kZ] = rotateXYZ(0, waistWorldY, 60, 0.08, swayYaw, 0);
    const knotProj = (FOCAL * stageScale) / (kZ + camZ);
    bow.restSX = cx + kX * knotProj;
    bow.restSY = camCY + kY * knotProj;
    bow.hitRadius = Math.max(22, Math.min(30, 26 * knotProj));
    bow.threshold = Math.max(64, Math.min(BOW_THRESHOLD, BOW_THRESHOLD * knotProj));

    const idle = isBowInteractive() && !bow.dragging;
    const swayAt = (side, v) =>
      idle ? Math.sin(sec * 2.1 + side * 1.3) * 6 * knotProj * v * v * v * motionScale : 0;

    const projectTail = (side, v) => {
      const [x, y, z] = rotateXYZ(
        side * (16 + v * 74 + Math.sin(v * Math.PI) * 14) * breath,
        (waistWorldY + 10 + v * 168) * breath,
        (56 - v * 16) * breath,
        0.08, swayYaw, 0
      );
      const proj = (FOCAL * stageScale) / (z + camZ);
      return { x: cx + x * proj, y: camCY + y * proj, v };
    };

    bow.tails = [-1, 1].map((side) => ({
      side,
      pts: [TAIL_GRIP_V, 0.7, 0.8, 0.9, 1].map((v) => {
        const p = projectTail(side, v);
        const w = pullWeight("tail", side, v);
        p.x += bow.ox * w + swayAt(side, v);
        p.y += bow.oy * w;
        return p;
      }),
    }));

    const grip = projectTail(bow.side, bow.grabV);
    bow.gx = grip.x;
    bow.gy = grip.y;

    const bowWorldOX = bow.ox / Math.max(0.25, knotProj);
    const bowWorldOY = bow.oy / Math.max(0.25, knotProj);

    // Wrapper and leaves stay fully visible until the ribbon is pulled, then disappear fast.
    // Bouquet stems also disappear immediately after the pull.
    const wrapAlpha = (bow.opened ? 1 - smootherstep(openElapsed / WRAP_DIM_DUR) : 1);
    const stemFade = bow.opened ? 1 - smootherstep(openElapsed / 0.3) : 1;
    const ribbonFade = bow.opened ? 1 - smootherstep((openElapsed - 0.2) / 0.9) : 1;
    const ribbonAlpha = bowAppear * ribbonFade;

    ctx.fillStyle = "#080003";
    ctx.fillRect(0, 0, width, height);

    const auraR = Math.min(width, height) * 0.62 * (0.94 + 0.06 * Math.sin(sec * 0.85) * motionScale);
    const grad = ctx.createRadialGradient(cx, stageCY - 20, 10, cx, stageCY - 20, auraR);
    grad.addColorStop(0, `rgba(${PALETTE.aura[0]}, ${PALETTE.aura[1]}, ${PALETTE.aura[2]}, 0.62)`);
    grad.addColorStop(0.45, `rgba(${PALETTE.shadow[0]}, ${PALETTE.shadow[1]}, ${PALETTE.shadow[2]}, 0.30)`);
    grad.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    renderList.length = 0;

    let mainX = 0, mainY = -30, mainZ = 20;
    if (sec > STAGE1_END) {
      const t2 = easeInOutQuint(clamp01((sec - STAGE1_END) / (STAGE2_END - STAGE1_END)));
      mainX = lerp(0, ROSE_SPECS[0].dx, t2);
      mainY = lerp(-30, ROSE_SPECS[0].dy, t2);
      mainZ = lerp(20, ROSE_SPECS[0].dz, t2);
    }

    const baseProjEnd = (FOCAL * stageScale) / CAM_Z_END;

    for (let rIdx = 0; rIdx < roses.length; rIdx++) {
      const roseObj = roses[rIdx];
      const spec = roseObj.spec;

      let bloom = 0;
      if (sec >= spec.b0) {
        bloom = smootherstep((sec - spec.b0) / Math.max(0.001, spec.b1 - spec.b0));
      }
      if (bloom <= 0.001) continue;
      const roseAlpha = smoothstep(Math.min(1, bloom * 1.6));

      let baseX, baseY, baseZ;
      if (rIdx === 0) { baseX = mainX; baseY = mainY; baseZ = mainZ; }
      else { baseX = spec.dx; baseY = spec.dy + emergeY; baseZ = spec.dz; }

      const dShiftX = bow.opened ? 0 : bowWorldOX * 0.055;
      const dShiftY = bow.opened ? 0 : bowWorldOY * 0.055;

      if (!bow.opened) {
        const petals = roseObj.petals;
        for (let i = 0; i < petals.length; i++) {
          const p = petals[i];
          const petalOpen = smootherstep(clamp01((bloom - p.t * 0.35) / 0.65));
          const spread = lerp(0.28, 1.0, petalOpen);
          const lyFactor = lerp(1 + 0.6 * p.t, 1.0, petalOpen);
          const sc = breath;

          const [rx, ry, rz] = rotateXYZ(
            p.lx * spread * sc, p.ly * lyFactor * sc, p.lz * spread * sc,
            spec.tx, rIdx === 0 ? swayYaw + mainSpin : swayYaw, spec.tz
          );
          const depth = (rz + baseZ) + camZ;
          if (depth <= 80) continue;
          const proj = (FOCAL * stageScale) / depth;
          const sx = cx + (rx + baseX + dShiftX) * proj;
          const sy = camCY + (ry + baseY + dShiftY) * proj;
          if (sx < -30 || sx > width + 30 || sy < -30 || sy > height + 30) continue;

          const span = spec.b1 - spec.b0;
          const g = easeOutCubic((sec - spec.b0 - p.t * span * 0.45) / (span * 0.55));
          if (g <= 0) continue;
          const swirl = reducedMotion ? 0 : (1 - g) * (30 + (i % 17) * 7) * proj;
          const ang = i * golden + (1 - g) * 4;

          const rgb = roseColor(p.v, p.t);
          const shade = Math.max(0.4, Math.min(1.25, 1.28 - (depth - 450) / 1450));
          const targetSz = 10.5 * proj * p.baseSize * 0.33;
          const sz = Math.max(1.2, Math.min(8.5, targetSz));
          const rimK = Math.pow(p.t, 1.5) * Math.pow(clamp01((p.v - 0.55) / 0.45), 1.2);
          renderList.push({
            sx: sx + Math.cos(ang) * swirl, sy: sy + Math.sin(ang) * swirl,
            depth, sz, alpha: roseAlpha * g,
            r: Math.min(255, Math.round(rgb[0] * shade)),
            g: Math.min(255, Math.round(rgb[1] * shade)),
            b: Math.min(255, Math.round(rgb[2] * shade)),
            glow: rimK > 0.2 ? rimK : 0,
            rim: rimK,
          });
        }
      }

      // Bouquet stems fade fast after open (fix for leftover green)
      const stemStart = Math.max(spec.b0, EMERGE_START);
      const stemReveal = smootherstep((sec - stemStart) / 2.0);
      const stemAlpha = smootherstep((sec - stemStart) / 0.8) * stemFade;
      if (stemAlpha > 0.01 && stemReveal > 0.001) {
        const stem = roseObj.stem;
        const minFrac = 1 - stemReveal;
        for (let i = 0; i < stem.length; i++) {
          const st = stem[i];
          if (st.frac < minFrac) continue;
          const [rx, ry, rz] = rotateXYZ(st.lx * breath, st.ly * breath, st.lz * breath, 0.08, swayYaw, 0);
          const depth = (rz + baseZ) + camZ;
          if (depth <= 80) continue;
          const proj = (FOCAL * stageScale) / depth;
          const sx = cx + (rx + baseX + dShiftX) * proj;
          const sy = camCY + (ry + baseY + dShiftY) * proj;
          if (sx < -30 || sx > width + 30 || sy < -30 || sy > height + 30) continue;
          const shade = Math.max(0.45, Math.min(1.25, 1.3 - (depth - 450) / 1500));
          renderList.push({
            sx, sy, depth,
            sz: Math.max(1.2, Math.min(4.6, 10 * proj * st.baseSize * 0.35)),
            alpha: stemAlpha,
            r: Math.min(255, Math.round(lerp(PALETTE.stemLo[0], PALETTE.stemHi[0], st.shade) * shade)),
            g: Math.min(255, Math.round(lerp(PALETTE.stemLo[1], PALETTE.stemHi[1], st.shade) * shade)),
            b: Math.min(255, Math.round(lerp(PALETTE.stemLo[2], PALETTE.stemHi[2], st.shade) * shade)),
            glow: 0, rim: 0,
          });
        }
      }

      if (bow.opened) {
        const projRose = (FOCAL * stageScale) / (spec.dz + camZ);
        const bx = cx + spec.dx * projRose;
        const by = camCY + (rIdx === 0 ? spec.dy : spec.dy + emergeY) * projRose;

        const flyRaw = clamp01((openElapsed - SCATTER_DELAY - rIdx * SCATTER_STAGGER) / SCATTER_DUR);
        const fly = easeInOutCubic(flyRaw);
        const target = SCATTER_TARGETS[rIdx];
        const nx = target[0], ny = target[1], sizeF = target[2];
        const tx = nx * width;
        const ty = ny * height;
        const scatProj = baseProjEnd * sizeF;
        const drawProj = lerp(projRose, scatProj, fly);

        const settle = smootherstep(clamp01((openElapsed - 1.0) / 1.2));
        const pFactor = 0.75 + (rIdx % 3) * 0.16;
        const seed = rIdx;

        let sxC = lerp(bx, tx, fly);
        let syC = lerp(by, ty, fly);
        sxC += Math.sin(sec * 0.52 + seed * 1.7) * 20 * motionScale * settle;
        syC += Math.cos(sec * 0.45 + seed * 2.3) * 16 * motionScale * settle;
        sxC += parallax.x * 26 * settle * pFactor * motionScale;
        syC += parallax.y * 20 * settle * pFactor * motionScale;

        const roseYaw = Math.sin(sec * 0.36 + seed * 1.4) * 0.55 * motionScale * settle;
        const tiltX = lerp(spec.tx, 0.62 + Math.sin(sec * 0.30 + seed) * 0.22 * motionScale * settle, fly);
        const tiltZ = lerp(spec.tz, Math.sin(sec * 0.28 + seed * 2) * 0.28 * motionScale * settle, fly);
        const spinZ = Math.sin(sec * 0.22 + seed * 1.1) * 0.35 * motionScale * settle;

        const sc = drawProj * breath;
        const petals = roseObj.petals;
        for (let i = 0; i < petals.length; i++) {
          const p = petals[i];
          p.vx = (p.vx - p.ox * 0.03) * 0.88;
          p.vy = (p.vy - p.oy * 0.03) * 0.88;
          p.ox += p.vx;
          p.oy += p.vy;

          const petalOpen = smootherstep(clamp01((bloom - p.t * 0.35) / 0.65));
          const spread = lerp(0.28, 1.0, petalOpen);
          const lyFactor = lerp(1 + 0.6 * p.t, 1.0, petalOpen);

          const [rx, ry, rz] = rotateXYZ(
            p.lx * spread * sc, p.ly * lyFactor * sc, p.lz * spread * sc,
            tiltX, roseYaw, tiltZ + spinZ
          );

          let sx = sxC + rx;
          let sy = syC + ry;
          if (sx < -40 || sx > width + 40 || sy < -40 || sy > height + 40) continue;

          if (fly > 0.15 && openElapsed > 0.8) {
            const dx = sx - mouse.x, dy = sy - mouse.y;
            const reach = Math.max(70, Math.min(width, height) * 0.16);
            const d = Math.hypot(dx, dy) || 1;
            if (d < reach) {
              const push = (1 - d / reach) * (reducedMotion ? 0.3 : 1.0) * (0.6 + p.t) * 0.9;
              p.vx += (dx / d) * push;
              p.vy += (dy / d) * push;
            }
          }

          sx += p.ox;
          sy += p.oy;

          const rgb = roseColor(p.v, p.t);
          const sz = Math.max(1.2, Math.min(8.5, 10.5 * drawProj * 0.33));
          const rimK = Math.pow(p.t, 1.5) * Math.pow(clamp01((p.v - 0.55) / 0.45), 1.2);
          renderList.push({
            sx, sy,
            depth: 500 + rIdx * 5 - rz * 0.25,
            sz, alpha: roseAlpha,
            r: Math.round(rgb[0]),
            g: Math.round(rgb[1]),
            b: Math.round(rgb[2]),
            glow: rimK > 0.2 ? rimK : 0,
            rim: rimK,
          });
        }

        // Attached stem travels WITH the scattered rose
        const stemPts = roseObj.stem;
        const stemSc = drawProj * 0.6;
        const stemScatAlpha = roseAlpha * smoothstep(clamp01(flyRaw / 0.4));
        if (stemScatAlpha > 0.01) {
          for (let i = 0; i < stemPts.length; i++) {
            const st = stemPts[i];
            const [rx, ry, rz] = rotateXYZ(
              st.lx * stemSc, st.ly * stemSc, st.lz * stemSc,
              tiltX, roseYaw, tiltZ + spinZ
            );
            const sx = sxC + rx;
            const sy = syC + ry;
            if (sx < -40 || sx > width + 40 || sy < -40 || sy > height + 40) continue;
            renderList.push({
              sx, sy,
              depth: 500 + rIdx * 5 - rz * 0.25 - 0.6,
              sz: Math.max(1.1, Math.min(3.4, 10 * stemSc * st.baseSize * 0.42)),
              alpha: stemScatAlpha,
              r: Math.round(lerp(PALETTE.stemLo[0], PALETTE.stemHi[0], st.shade)),
              g: Math.round(lerp(PALETTE.stemLo[1], PALETTE.stemHi[1], st.shade)),
              b: Math.round(lerp(PALETTE.stemLo[2], PALETTE.stemHi[2], st.shade)),
              glow: 0, rim: 0,
            });
          }
        }
      }
    }

    if (bow.opened) {
      for (let eIdx = 0; eIdx < extraRoses.length; eIdx++) {
        const roseObj = extraRoses[eIdx];
        const target = SCATTER_TARGETS[7 + eIdx];
        const nx = target[0], ny = target[1], sizeF = target[2];
        const flyRaw = clamp01((openElapsed - EXTRA_DELAY - eIdx * EXTRA_STAGGER) / EXTRA_DUR);
        if (flyRaw <= 0) continue;
        const fly = easeInOutCubic(flyRaw);
        const pop = lerp(0.32, 1, easeOutCubic(clamp01(flyRaw / 0.55)));
        const alpha = smoothstep(clamp01(flyRaw / 0.4));
        if (alpha <= 0.005) continue;

        const projStart = (FOCAL * stageScale) / (40 + camZ);
        const bx = cx;
        const by = camCY + (-80 + emergeY) * projStart;

        const tx = nx * width;
        const ty = ny * height;
        const drawProj = baseProjEnd * sizeF * pop;

        const settle = smootherstep(clamp01((openElapsed - 1.0) / 1.2));
        const pFactor = 0.75 + (eIdx % 3) * 0.16;
        const seed = eIdx + 7;

        let sxC = lerp(bx, tx, fly);
        let syC = lerp(by, ty, fly);
        sxC += Math.sin(sec * 0.50 + seed * 1.7) * 20 * motionScale * settle;
        syC += Math.cos(sec * 0.43 + seed * 2.3) * 16 * motionScale * settle;
        sxC += parallax.x * 26 * settle * pFactor * motionScale;
        syC += parallax.y * 20 * settle * pFactor * motionScale;

        const roseYaw = Math.sin(sec * 0.36 + seed * 1.4) * 0.55 * motionScale * settle;
        const tiltX = 0.62 + Math.sin(sec * 0.30 + seed) * 0.22 * motionScale * settle;
        const tiltZ = Math.sin(sec * 0.28 + seed * 2) * 0.28 * motionScale * settle;
        const spinZ = Math.sin(sec * 0.22 + seed * 1.1) * 0.35 * motionScale * settle;

        const sc = drawProj * breath;
        const petals = roseObj.petals;
        for (let i = 0; i < petals.length; i++) {
          const p = petals[i];
          p.vx = (p.vx - p.ox * 0.03) * 0.88;
          p.vy = (p.vy - p.oy * 0.03) * 0.88;
          p.ox += p.vx;
          p.oy += p.vy;

          const [rx, ry, rz] = rotateXYZ(
            p.lx * sc, p.ly * sc, p.lz * sc,
            tiltX, roseYaw, tiltZ + spinZ
          );

          let sx = sxC + rx;
          let sy = syC + ry;
          if (sx < -40 || sx > width + 40 || sy < -40 || sy > height + 40) continue;

          if (fly > 0.15 && openElapsed > 0.8) {
            const dx = sx - mouse.x, dy = sy - mouse.y;
            const reach = Math.max(70, Math.min(width, height) * 0.16);
            const d = Math.hypot(dx, dy) || 1;
            if (d < reach) {
              const push = (1 - d / reach) * (reducedMotion ? 0.3 : 1.0) * (0.6 + p.t) * 0.9;
              p.vx += (dx / d) * push;
              p.vy += (dy / d) * push;
            }
          }

          sx += p.ox;
          sy += p.oy;

          const rgb = roseColor(p.v, p.t);
          const sz = Math.max(1.2, Math.min(8.5, 10.5 * drawProj * 0.33));
          const rimK = Math.pow(p.t, 1.5) * Math.pow(clamp01((p.v - 0.55) / 0.45), 1.2);
          renderList.push({
            sx, sy,
            depth: 500 + (7 + eIdx) * 5 - rz * 0.25,
            sz, alpha,
            r: Math.round(rgb[0]),
            g: Math.round(rgb[1]),
            b: Math.round(rgb[2]),
            glow: rimK > 0.2 ? rimK : 0,
            rim: rimK,
          });
        }

        const stemPts = roseObj.stem;
        const stemSc = drawProj * 0.6;
        for (let i = 0; i < stemPts.length; i++) {
          const st = stemPts[i];
          const [rx, ry, rz] = rotateXYZ(
            st.lx * stemSc, st.ly * stemSc, st.lz * stemSc,
            tiltX, roseYaw, tiltZ + spinZ
          );
          const sx = sxC + rx;
          const sy = syC + ry;
          if (sx < -40 || sx > width + 40 || sy < -40 || sy > height + 40) continue;
          renderList.push({
            sx, sy,
            depth: 500 + (7 + eIdx) * 5 - rz * 0.25 - 0.6,
            sz: Math.max(1.1, Math.min(3.4, 10 * stemSc * st.baseSize * 0.42)),
            alpha,
            r: Math.round(lerp(PALETTE.stemLo[0], PALETTE.stemHi[0], st.shade)),
            g: Math.round(lerp(PALETTE.stemLo[1], PALETTE.stemHi[1], st.shade)),
            b: Math.round(lerp(PALETTE.stemLo[2], PALETTE.stemHi[2], st.shade)),
            glow: 0, rim: 0,
          });
        }
      }
    }

    if (wrapAlpha > 0.01) {
      for (let i = 0; i < leafParticles.length; i++) {
        const lp = leafParticles[i];
        const [rx, ry, rz] = rotateXYZ(lp.x * breath, (lp.y + emergeY) * breath, lp.z * breath, 0.08, swayYaw, 0);
        const depth = rz + camZ;
        if (depth <= 80) continue;
        const grow = easeOutCubic((sec - LEAF_START - (i % 40) * 0.05) / 1.0);
        if (grow <= 0) continue;
        const proj = (FOCAL * stageScale) / depth;
        const sx = cx + rx * proj;
        const sy = camCY + ry * proj;
        if (sx < -25 || sx > width + 25 || sy < -25 || sy > height + 25) continue;
        renderList.push({
          sx, sy, depth,
          sz: Math.max(1.2, Math.min(4.2, 10 * proj * lp.baseSize * 0.33 * grow)),
          alpha: wrapAlpha * grow,
          r: Math.round(lerp(PALETTE.stemLo[0], PALETTE.stemHi[0], lp.shade)),
          g: Math.round(lerp(PALETTE.stemLo[1], PALETTE.stemHi[1], lp.shade)),
          b: Math.round(lerp(PALETTE.stemLo[2], PALETTE.stemHi[2], lp.shade)),
          glow: 0, rim: 0,
        });
      }
    }

    if (wrapAlpha > 0.01) {
      for (let i = 0; i < wrapParticles.length; i++) {
        const wp = wrapParticles[i];
        const [rx, ry, rz] = rotateXYZ(wp.x * breath, (wp.y + emergeY) * breath, wp.z * breath, 0.08, swayYaw, 0);
        const depth = rz + camZ;
        if (depth <= 80) continue;
        const proj = (FOCAL * stageScale) / depth;
        const sx = cx + rx * proj;
        const sy = camCY + ry * proj;
        if (sx < -25 || sx > width + 25 || sy < -25 || sy > height + 25) continue;
        const rise = (waistY + 162 - wp.y) / (waistY + 402);
        const weave = easeOutCubic((sec - WRAP_START - rise * 2.7) / 0.8);
        if (weave <= 0) continue;
        const f = 0.62 + 0.38 * wp.front;
        renderList.push({
          sx, sy: sy + (1 - weave) * 34, depth,
          sz: Math.max(1.2, Math.min(4.6, 10 * proj * wp.baseSize * 0.35)),
          alpha: wrapAlpha * weave,
          r: Math.round(lerp(PALETTE.wrapLo[0], PALETTE.wrapHi[0], wp.pleat * 0.8) * f),
          g: Math.round(lerp(PALETTE.wrapLo[1], PALETTE.wrapHi[1], wp.pleat * 0.8) * f),
          b: Math.round(lerp(PALETTE.wrapLo[2], PALETTE.wrapHi[2], wp.pleat * 0.8) * f),
          glow: 0, rim: 0,
        });
      }
    }

    if (ribbonAlpha > 0.01) {
      const ribbonPull = bow.opened ? 1 : clamp01(Math.hypot(bow.ox, bow.oy) / bow.threshold);
      const calm = reducedMotion ? 0.3 : 1;
      for (let i = 0; i < ribbonParticles.length; i++) {
        const rb = ribbonParticles[i];
        let x = rb.x, y = rb.y, z = rb.z, s = 0.5, sheen = 0, slide = 0;
        const pulled = rb.side === bow.side;

        if (rb.part === "loop") {
          s = Math.sin(rb.t * Math.PI);
          const k = bow.opened ? easeInOutQuint((openElapsed - (pulled ? 0 : 0.3)) / 0.95) : 0;
          const tight = 1 - ribbonPull * (pulled ? 0.34 : 0.08);
          x *= tight;
          y = waistY + (y - waistY) * tight + ribbonPull * s * (pulled ? 16 : 5);
          x = lerp(x, rb.side * (10 + s * 62), k);
          y = lerp(y, waistY + s * (pulled ? 185 : 150) + rb.w * 0.5, k);
        } else if (rb.part === "tail") {
          s = rb.v;
          const k = bow.opened ? easeInOutQuint((openElapsed - 0.2) / 1.2) : 0;
          x += rb.side * s * s * 46 * k;
          y += s * (pulled ? 58 : 24) * k;
        } else {
          const k = bow.opened ? easeOutQuint((openElapsed - 0.55) / 0.7) : 0;
          x *= 1 - ribbonPull * 0.16 + k * 0.9;
          y = waistY + (y - waistY) * (1 + ribbonPull * 0.1 - k * 0.65);
        }

        const order = rb.part === "loop" ? rb.t : rb.part === "tail" ? 1 - rb.v : 1;
        const arrive = easeOutCubic((sec - RIBBON_START - order * 2.0) / 0.8);
        if (arrive <= 0) continue;
        if (loose > 0) {
          if (rb.part === "loop") { x *= 1 + 0.3 * loose; y = waistY + (y - waistY) * (1 + 0.4 * loose); }
          else if (rb.part === "tail") x += rb.side * rb.v * 34 * loose;
          else { x *= 1 + 0.8 * loose; y = waistY + (y - waistY) * (1 + 0.8 * loose); }
        }
        x += rb.side * 240 * (1 - arrive);
        y += Math.sin(order * 9 + sec * 3) * 40 * (1 - arrive);

        if (bow.opened) {
          const t = Math.max(0, openElapsed - 0.9 - (1 - s) * 0.25);
          slide = 150 * t * t;
          const air = clamp01(openElapsed / 0.8) * s * calm;
          const phase = s * 7 - openElapsed * 6 + rb.side;
          x += Math.sin(phase) * 15 * air;
          z += Math.cos(phase) * 26 * air;
          const twist = 1 - Math.cos(s * 5 - openElapsed * 4);
          if (rb.part === "tail") {
            x -= (rb.x - rb.side * (16 + s * 74 + Math.sin(s * Math.PI) * 14)) * twist * 0.4 * air;
          }
          if (rb.part === "loop") y -= rb.w * twist * 0.4 * air;
          sheen = Math.sin(phase * 1.3) * 0.3;
        }

        const [rx, ry, rz] = rotateXYZ(x * breath, (y + slide + emergeY) * breath, z * breath, 0.08, swayYaw, 0);
        const weight = pullWeight(rb.part, rb.side, rb.v || 0);
        const depth = rz + camZ;
        if (depth <= 80) continue;
        const proj = (FOCAL * stageScale) / depth;
        const sx = cx + rx * proj + bow.ox * weight + (rb.part === "tail" ? swayAt(rb.side, rb.v) : 0);
        const sy = camCY + ry * proj + bow.oy * weight;
        if (sx < -25 || sx > width + 25 || sy < -25 || sy > height + 25) continue;

        const light = clamp01(rb.fold + sheen);
        renderList.push({
          sx, sy, depth,
          sz: Math.max(1.2, Math.min(4.2, 10 * proj * rb.baseSize * 0.33)),
          alpha: ribbonAlpha * arrive,
          r: Math.round(lerp(PALETTE.ribLo[0], PALETTE.ribHi[0], light)),
          g: Math.round(lerp(PALETTE.ribLo[1], PALETTE.ribHi[1], light)),
          b: Math.round(lerp(PALETTE.ribLo[2], PALETTE.ribHi[2], light)),
          glow: 0.12, rim: 0,
        });
      }
    }

    const haloAlpha = smootherstep((sec - 5.2) / 1.8) * (bow.opened ? 1 - smootherstep(openElapsed / 0.9) : 1);
    if (haloAlpha > 0.01) {
      for (let i = 0; i < haloCrown.length; i++) {
        const h = haloCrown[i];
        const tw = 0.45 + 0.55 * Math.sin(sec * h.speed + h.phase);
        if (tw <= 0.02) continue;
        const [rx, ry, rz] = rotateXYZ(h.x * breath, (h.y + emergeY) * breath, h.z * breath, 0.08, swayYaw, 0);
        const depth = rz + camZ;
        if (depth <= 80) continue;
        const proj = (FOCAL * stageScale) / depth;
        const sx = cx + rx * proj;
        const sy = camCY + ry * proj;
        if (sx < -25 || sx > width + 25 || sy < -25 || sy > height + 25) continue;
        const alpha = haloAlpha * (0.35 + 0.65 * Math.max(0, tw));
        renderList.push({
          sx, sy, depth,
          sz: Math.max(1, Math.min(3.5, 10 * proj * 0.25 * h.size)),
          alpha,
          r: PALETTE.outer[0], g: PALETTE.outer[1], b: PALETTE.outer[2],
          glow: 0.8, rim: 0.5,
        });
      }
    }

    for (let i = 0; i < fallingPetals.length; i++) {
      const fp = fallingPetals[i];
      const yPos = ((fp.y0 + sec * fp.speedY * motionScale + 540) % 1080) - 540;
      const xPos = fp.x0 + Math.sin(sec * fp.swayFreq + fp.phase) * fp.swayAmp * motionScale;
      const zPos = fp.z0 + Math.cos(sec * fp.swayFreq * 0.7 + fp.phase) * 24;
      for (let j = 0; j < fp.local.length; j++) {
        const lp = fp.local[j];
        const [rx, ry, rz] = rotateXYZ(
          lp.lx * fp.scale, lp.ly * fp.scale, lp.lz * fp.scale,
          sec * fp.rotSpeed * motionScale + fp.phase,
          sec * fp.rotSpeed * 0.7 * motionScale,
          fp.phase * 0.5
        );
        const depth = (rz + zPos) + camZ;
        if (depth <= 80) continue;
        const proj = (FOCAL * stageScale) / depth;
        const sx = cx + (rx + xPos) * proj;
        const sy = camCY + (ry + yPos) * proj;
        if (sx < -25 || sx > width + 25 || sy < -25 || sy > height + 25) continue;
        const col = lerp3(PALETTE.shadow, PALETTE.outer, lp.v);
        renderList.push({
          sx, sy, depth,
          sz: Math.max(1.2, Math.min(3.8, 10 * proj * 0.32)),
          alpha: i < 5 ? 0.78 : 0.78 * (bow.opened ? 1 - clamp01(openElapsed / 2) : 1),
          r: Math.round(col[0]), g: Math.round(col[1]), b: Math.round(col[2]),
          glow: 0.1, rim: 0,
        });
      }
    }

    renderList.sort((a, b) => b.depth - a.depth);

    for (let i = 0; i < renderList.length; i++) {
      const it = renderList[i];
      const sz = it.sz;

      if (it.glow > 0.05) {
        ctx.globalAlpha = it.alpha * 0.22 * it.glow;
        ctx.fillStyle = `rgb(${it.r},${it.g},${it.b})`;
        const gs = sz * 3.2;
        ctx.fillRect(it.sx - gs * 0.5, it.sy - gs * 0.5, gs, gs);
      }

      ctx.globalAlpha = it.alpha;
      ctx.fillStyle = `rgb(${it.r},${it.g},${it.b})`;
      ctx.fillRect(it.sx - sz * 0.5, it.sy - sz * 0.5, sz, sz);

      if (it.rim > 0.25) {
        ctx.globalAlpha = it.alpha * Math.min(1, it.rim * 0.65);
        ctx.fillStyle = `rgb(${PALETTE.rim[0]},${PALETTE.rim[1]},${PALETTE.rim[2]})`;
        const rs = sz * 0.55;
        ctx.fillRect(it.sx - rs * 0.5, it.sy - rs * 0.5, rs, rs);
      }
    }
    ctx.globalAlpha = 1;

    if (isBowInteractive() && bowAppear > 0.35) {
      const pulse = reducedMotion ? 0.26 : 0.26 + 0.12 * Math.sin(sec * 2.6);
      const radius = bow.hitRadius * 1.15;
      for (const { pts } of bow.tails) {
        const end = pts[pts.length - 1];
        const glow = ctx.createRadialGradient(end.x, end.y, 1, end.x, end.y, radius);
        glow.addColorStop(0, `rgba(255, 150, 160, ${pulse})`);
        glow.addColorStop(1, "rgba(196, 30, 58, 0)");
        ctx.fillStyle = glow;
        ctx.fillRect(end.x - radius, end.y - radius, radius * 2, radius * 2);
      }
    }

    const burst = (sec - BOW_TIE_TIME) / 1.6;
    if (burst >= 0 && burst < 1 && !bow.opened && !reducedMotion) {
      const R = 190 * knotProj;
      const flash = ctx.createRadialGradient(bow.restSX, bow.restSY, 1, bow.restSX, bow.restSY, R);
      flash.addColorStop(0, `rgba(255, 214, 220, ${0.55 * Math.pow(1 - burst, 2)})`);
      flash.addColorStop(1, "rgba(196, 30, 58, 0)");
      ctx.fillStyle = flash;
      ctx.fillRect(bow.restSX - R, bow.restSY - R, R * 2, R * 2);
      ctx.fillStyle = "#ffe6ee";
      ctx.globalAlpha = 1 - burst;
      for (let i = 0; i < 90; i++) {
        const d = easeOutCubic(burst) * (90 + (i % 13) * 24) * knotProj;
        ctx.fillRect(bow.restSX + Math.cos(i * golden) * d, bow.restSY + Math.sin(i * golden) * d + burst * burst * 40, 2.2, 2.2);
      }
      ctx.globalAlpha = 1;
    }

    const tagIntro = smootherstep((sec - BOW_TIE_TIME) / 0.9);
    const tagExit = bow.opened ? 1 - smootherstep(openElapsed / 1.1) : 1;
    const tagAlpha = tagIntro * tagExit;
    if (tagAlpha > 0.01) {
      const tagAnchorX = bow.restSX + bow.ox * 0.12 + 18 * knotProj;
      const tagAnchorY = bow.restSY + bow.oy * 0.12 + 12 * knotProj + (bow.opened ? openElapsed * 28 : 0);
      const swing = Math.max(-0.45, Math.min(0.45, -bow.ox * 0.0022));
      drawGiftTag(tagAnchorX, tagAnchorY, knotProj, tagAlpha, swing);
    }

    // Opening caption removed
    openingEl.style.opacity = "0";
    openingEl.textContent = "";

    // Closing glass box: hidden until bouquet animation finishes
    closingBlock.classList.toggle("visible", sec >= CLOSING_BOX_TIME);

    // Closing caption removed — only developer signature remains inside box
    closingEl.style.opacity = "0";
    closingEl.textContent = "";

    if (sec >= CLOSING_BOX_TIME + 0.2) {
      signatureEl.classList.add("visible");
    } else {
      signatureEl.classList.remove("visible");
    }

    rafId = requestAnimationFrame(loop);
  }
})();
