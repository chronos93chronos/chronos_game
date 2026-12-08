// --- INICIALIZACIÓN DE FIREBASE ---
const firebaseConfig = {
  apiKey: "AIzaSyD_eNXCcsiURGib4ekklMnbFKmzKjxLNBg",
  authDomain: "chronos-game-b4f9e.firebaseapp.com",
  databaseURL: "https://chronos-game-b4f9e-default-rtdb.firebaseio.com",
  projectId: "chronos-game-b4f9e",
  storageBucket: "chronos-game-b4f9e.firebasestorage.app",
  messagingSenderId: "638250259140",
  appId: "1:638250259140:web:aadfad122a66f5722d2f91"
};

let auth = null;
let db = null;
let rtdb = null;

try {
  if (typeof firebase !== 'undefined') {
    firebase.initializeApp(firebaseConfig);
    auth = firebase.auth();
    db = firebase.firestore();
    rtdb = firebase.database();
  }
} catch (_) {}

const canvas = document.getElementById('gameCanvas');
const ctx = canvas ? canvas.getContext('2d', { alpha: false }) : null;
const previewCanvas = document.getElementById('previewCanvas');
const previewCtx = previewCanvas ? previewCanvas.getContext('2d') : null;
const previewCanvasP2 = document.getElementById('previewCanvasP2');
const previewCtxP2 = previewCanvasP2 ? previewCanvasP2.getContext('2d') : null;
const menuBgCanvas = document.getElementById('menuBgCanvas');
const menuBgCtx = menuBgCanvas ? menuBgCanvas.getContext('2d', { alpha: false }) : null;

const BASE_WIDTH = 854;
const BASE_HEIGHT = 480;
const GRAVITY = 0.75;
const GROUND_Y = 410;
const MEGA_MIN_ENERGY = 70;
const FRAME_MS = 1000 / 60;

// --- SPRITES DE LUCHADORES (ESTADO BASE / IDLE) ---
// Los sprites de Chronos miran naturalmente a la izquierda (-1) y se invierten si facing === 1.
const FIGHTER_SPRITE_PATHS = {
  chronos: {
    baseFacing: -1,
    idle: [
      'sprites/chronos/sprite_0195.png',
      'sprites/chronos/sprite_0196.png',
      'sprites/chronos/sprite_0197.png',
      'sprites/chronos/sprite_0198.png',
      'sprites/chronos/sprite_0199.png'
    ]
  }
};

const loadedFighterSprites = {};

function preloadFighterSprites() {
  Object.entries(FIGHTER_SPRITE_PATHS).forEach(([charKey, animMap]) => {
    if (!loadedFighterSprites[charKey]) loadedFighterSprites[charKey] = {};
    Object.entries(animMap).forEach(([animKey, list]) => {
      if (!Array.isArray(list)) return;
      loadedFighterSprites[charKey][animKey] = list.map((src) => {
        const img = new Image();
        img.src = src;
        return img;
      });
    });
  });
}
preloadFighterSprites();

function getIdleSpriteFrame(charKey, animTick = 0, fps = 8) {
  const charSprites = loadedFighterSprites[charKey];
  const frames = charSprites && charSprites.idle;
  if (!frames || !frames.length) return null;
  const frameDurationTicks = Math.max(1, 60 / fps);
  const idx = Math.floor(animTick / frameDurationTicks) % frames.length;
  const img = frames[idx];
  if (!img || !img.complete || img.naturalWidth === 0) return null;
  return img;
}

// --- ANIMACIÓN DE SPRITES DEL TÍTULO EN MENÚ (PLAY ONCE Y ESTÁTICO EN EL ÚLTIMO FRAME) ---
const TITLE_SPRITES = [
  "imagenes/titulo/sprite_0002.png",
  "imagenes/titulo/sprite_0003.png",
  "imagenes/titulo/sprite_0004.png",
  "imagenes/titulo/sprite_0005.png",
  "imagenes/titulo/sprite_0006.png",
  "imagenes/titulo/sprite_0007.png",
  "imagenes/titulo/sprite_0008.png",
  "imagenes/titulo/sprite_0009.png",
  "imagenes/titulo/sprite_0010.png",
  "imagenes/titulo/sprite_0011.png",
  "imagenes/titulo/sprite_0011_2.png",
  "imagenes/titulo/sprite_0012.png",
  "imagenes/titulo/sprite_0013.png"
];

let titleAnimTimer = null;
let titleFrameIndex = 0;

function preloadTitleSprites() {
  TITLE_SPRITES.forEach((src) => {
    const img = new Image();
    img.src = src;
  });
}

function stopTitleAnimation() {
  if (titleAnimTimer !== null) {
    clearInterval(titleAnimTimer);
    titleAnimTimer = null;
  }
}

function startTitleAnimation(fps = 7) {
  stopTitleAnimation();
  const menuEl = document.getElementById('menu-screen');
  if (!menuEl || menuEl.classList.contains('hidden')) return;

  const imgEl = document.getElementById('title-sprite-img');
  if (!imgEl || TITLE_SPRITES.length === 0) return;

  titleFrameIndex = 0;
  imgEl.src = TITLE_SPRITES[titleFrameIndex];

  const intervalMs = Math.max(40, Math.round(1000 / fps));
  titleAnimTimer = setInterval(() => {
    const activeMenu = document.getElementById('menu-screen');
    if (gameRunning || !activeMenu || activeMenu.classList.contains('hidden')) {
      stopTitleAnimation();
      return;
    }

    if (titleFrameIndex < TITLE_SPRITES.length - 1) {
      titleFrameIndex++;
      imgEl.src = TITLE_SPRITES[titleFrameIndex];
    }

    if (titleFrameIndex >= TITLE_SPRITES.length - 1) {
      stopTitleAnimation();
    }
  }, intervalMs);
}

// --- ORIENTACIÓN EXCLUSIVA HORIZONTAL Y FULLSCREEN NO BLOQUEANTE ---
function isPortraitViewport() {
  return window.innerHeight > window.innerWidth && window.innerWidth <= 1024;
}

function lockLandscapeOrientation() {
  try {
    if (screen.orientation && typeof screen.orientation.lock === 'function') {
      const p = screen.orientation.lock('landscape');
      if (p && typeof p.catch === 'function') p.catch(() => {});
    }
  } catch (_) {}
}

function enterBattleFullscreen() {
  lockLandscapeOrientation();
  try {
    const target = document.documentElement;
    if (target && !document.fullscreenElement && typeof target.requestFullscreen === 'function') {
      const req = target.requestFullscreen({ navigationUI: 'hide' });
      if (req && typeof req.catch === 'function') req.catch(() => {});
    }
  } catch (_) {}
}

function exitBattleFullscreen() {
  try {
    if (document.fullscreenElement && typeof document.exitFullscreen === 'function') {
      const ext = document.exitFullscreen();
      if (ext && typeof ext.catch === 'function') ext.catch(() => {});
    }
  } catch (_) {}
}

function syncOrientationLockState() {
  if (isPortraitViewport()) {
    clearAllDirections();
    if (p1) p1.isBlocking = false;
  }
}

window.addEventListener('orientationchange', () => {
  lockLandscapeOrientation();
  syncOrientationLockState();
  resizeMenuBgCanvas();
});

// --- CALIDAD GRÁFICA (BAJA / MEDIA / ALTA) ---
const GRAPHICS_PRESETS = {
  low: {
    id: 'low',
    label: 'Baja',
    renderScale: 1.0,
    menuScale: 0.75,
    speedLineCount: 8,
    drawMenuGrid: false,
    drawStageDetails: false,
    drawCharacterDetails: false,
    drawImpactSparks: false,
    drawDashTrail: false
  },
  medium: {
    id: 'medium',
    label: 'Media',
    renderScale: 1.0,
    menuScale: 1.0,
    speedLineCount: 16,
    drawMenuGrid: true,
    drawStageDetails: true,
    drawCharacterDetails: true,
    drawImpactSparks: false,
    drawDashTrail: true
  },
  high: {
    id: 'high',
    label: 'Alta',
    renderScale: 1.25,
    menuScale: 1.25,
    speedLineCount: 28,
    drawMenuGrid: true,
    drawStageDetails: true,
    drawCharacterDetails: true,
    drawImpactSparks: true,
    drawDashTrail: true
  }
};

let currentQualityKey = localStorage.getItem('chronos_gfx_quality') || 'low';
if (!GRAPHICS_PRESETS[currentQualityKey]) currentQualityKey = 'low';

function getGfx() {
  return GRAPHICS_PRESETS[currentQualityKey];
}

function applyCanvasRenderScale() {
  if (!canvas || !ctx) return;
  const gfx = getGfx();
  canvas.width = Math.round(BASE_WIDTH * gfx.renderScale);
  canvas.height = Math.round(BASE_HEIGHT * gfx.renderScale);
  ctx.setTransform(gfx.renderScale, 0, 0, gfx.renderScale, 0, 0);
}

function updateGraphicsButtonsUI() {
  ['low', 'medium', 'high'].forEach((key) => {
    const btn = document.getElementById(`gfx-${key}`);
    if (btn) btn.classList.toggle('active', currentQualityKey === key);
  });
}

function setGraphicsQuality(level) {
  if (!GRAPHICS_PRESETS[level]) return;
  currentQualityKey = level;
  localStorage.setItem('chronos_gfx_quality', level);
  updateGraphicsButtonsUI();
  applyCanvasRenderScale();
  resizeMenuBgCanvas();
  const menuEl = document.getElementById('menu-screen');
  if (menuEl && !menuEl.classList.contains('hidden')) {
    drawMenuFrenzyBackground(1);
  }
}

// --- FONDO DEL MENÚ ---
let menuBgAnimId = null;
let menuBgTick = 0;
let lastMenuBgTime = 0;
const speedLines = Array.from({ length: 28 }, (_, i) => ({
  x: (i * 97) % 1200,
  y: (i * 53) % 700,
  len: 75 + (i % 5) * 32,
  spd: 13 + (i % 4) * 4,
  hue: i % 3 === 0 ? '#00f2fe' : (i % 3 === 1 ? '#ec4899' : '#388bfd'),
  alpha: 0.14 + (i % 4) * 0.04
}));

function resizeMenuBgCanvas() {
  if (!menuBgCanvas) return;
  const gfx = getGfx();
  const w = window.innerWidth || 1280;
  const h = window.innerHeight || 720;
  menuBgCanvas.width = Math.max(320, Math.round(w * gfx.menuScale));
  menuBgCanvas.height = Math.max(180, Math.round(h * gfx.menuScale));
}

function drawMenuFrenzyBackground(stepFactor = 1) {
  if (!menuBgCanvas || !menuBgCtx) return;
  const gfx = getGfx();
  menuBgTick += stepFactor;
  const w = menuBgCanvas.width;
  const h = menuBgCanvas.height;

  menuBgCtx.save();
  try {
    const bgGrad = menuBgCtx.createLinearGradient(0, 0, w, h);
    bgGrad.addColorStop(0, '#070b19');
    bgGrad.addColorStop(0.5, '#130c2e');
    bgGrad.addColorStop(1, '#081224');
    menuBgCtx.fillStyle = bgGrad;
    menuBgCtx.fillRect(0, 0, w, h);

    const activeLines = speedLines.slice(0, gfx.speedLineCount);
    for (const line of activeLines) {
      line.x -= line.spd * 1.35 * stepFactor;
      line.y += line.spd * 0.25 * stepFactor;
      if (line.x + line.len < 0 || line.y > h) {
        line.x = w + Math.random() * 140;
        line.y = Math.random() * (h * 0.85);
      }
      menuBgCtx.strokeStyle = line.hue;
      menuBgCtx.globalAlpha = line.alpha;
      menuBgCtx.lineWidth = 2;
      menuBgCtx.beginPath();
      menuBgCtx.moveTo(line.x, line.y);
      menuBgCtx.lineTo(line.x + line.len, line.y - line.len * 0.18);
      menuBgCtx.stroke();
    }

    menuBgCtx.globalAlpha = 1;
    const floorTop = h * 0.72;
    if (gfx.drawMenuGrid) {
      menuBgCtx.strokeStyle = 'rgba(0, 242, 254, 0.14)';
      menuBgCtx.lineWidth = 1;
      const scrollOffset = (menuBgTick * 4) % 48;
      for (let gx = -scrollOffset; gx < w + 48; gx += 48) {
        menuBgCtx.beginPath();
        menuBgCtx.moveTo(gx, floorTop);
        menuBgCtx.lineTo(gx - (w * 0.5 - gx) * 0.25, h);
        menuBgCtx.stroke();
      }
      for (let gy = floorTop; gy < h; gy += 22) {
        menuBgCtx.beginPath();
        menuBgCtx.moveTo(0, gy);
        menuBgCtx.lineTo(w, gy);
        menuBgCtx.stroke();
      }
    }

    const bobL = Math.sin(menuBgTick * 0.14) * 7;
    const bobR = Math.cos(menuBgTick * 0.14) * 7;
    const surge = Math.sin(menuBgTick * 0.09) * 18;
    const baseGround = h * 0.77;

    menuBgCtx.globalAlpha = 0.24;

    const lx = w * 0.24 + surge;
    const ly = baseGround + bobL;
    menuBgCtx.fillStyle = '#38bdf8';
    menuBgCtx.fillRect(lx - 18, ly - 95, 36, 58);
    menuBgCtx.beginPath();
    menuBgCtx.arc(lx, ly - 108, 15, 0, Math.PI * 2);
    menuBgCtx.fill();

    const rx = w * 0.76 - surge;
    const ry = baseGround + bobR;
    menuBgCtx.fillStyle = '#f472b6';
    menuBgCtx.fillRect(rx - 18, ry - 95, 36, 58);
    menuBgCtx.beginPath();
    menuBgCtx.arc(rx, ry - 108, 15, 0, Math.PI * 2);
    menuBgCtx.fill();
  } finally {
    menuBgCtx.restore();
  }
}

function startMenuBgLoop() {
  if (!menuBgCanvas || menuBgAnimId) return;
  updateGraphicsButtonsUI();
  applyCanvasRenderScale();
  resizeMenuBgCanvas();
  preloadTitleSprites();
  startTitleAnimation(7);
  lastMenuBgTime = performance.now();

  function tickMenuBg(now) {
    const menuEl = document.getElementById('menu-screen');
    if (!gameRunning && menuEl && !menuEl.classList.contains('hidden')) {
      const elapsed = Math.min(Math.max(now - lastMenuBgTime, 0), 50);
      lastMenuBgTime = now;
      drawMenuFrenzyBackground(elapsed / FRAME_MS);
    } else {
      lastMenuBgTime = now;
    }
    menuBgAnimId = requestAnimationFrame(tickMenuBg);
  }
  menuBgAnimId = requestAnimationFrame(tickMenuBg);
}

window.addEventListener('resize', () => {
  syncOrientationLockState();
  resizeMenuBgCanvas();
});
startMenuBgLoop();

// --- AUDIO ---
const STAGE_MUSIC = {
  core: 'audio/stage_core.mp3',
  neon: 'audio/stage_neon.mp3',
  solar: 'audio/stage_solar.mp3',
  abyss: 'audio/stage_abyss.mp3'
};

const ROUND_AUDIO = {
  1: { src: 'sonidos_rounds/ROUND_1.mp3', durationMs: 1200 },
  2: { src: 'sonidos_rounds/ROUND_2.mp3', durationMs: 1200 },
  3: { src: 'sonidos_rounds/FINAL_ROUND.mp3', durationMs: 1200 }
};

const FIGHT_AUDIO_SRC = 'sonidos_rounds/FIGHT.mp3';

let bgMusic = null;
let activeRoundAudio = null;
let activeFightAudio = null;
let roundStartTimeout = null;
let fightBannerTimeout = null;
let soundEnabled = true;
let audioCtx = null;

function clearRoundStartTimeout() {
  if (roundStartTimeout) {
    clearTimeout(roundStartTimeout);
    roundStartTimeout = null;
  }
}

function clearFightBannerTimeout() {
  if (fightBannerTimeout) {
    clearTimeout(fightBannerTimeout);
    fightBannerTimeout = null;
  }
}

function playStageMusic(stageId) {
  stopStageMusic();
  if (!soundEnabled) return;
  const src = STAGE_MUSIC[stageId];
  if (!src) return;
  try {
    bgMusic = new Audio(src);
    bgMusic.loop = true;
    bgMusic.volume = 0.24;
    bgMusic.preload = 'none';
    bgMusic.play().catch(() => {});
  } catch (_) {}
}

function stopStageMusic() {
  if (bgMusic) {
    try {
      bgMusic.pause();
      bgMusic.currentTime = 0;
    } catch (_) {}
    bgMusic = null;
  }
}

function stopRoundAudio() {
  if (activeRoundAudio) {
    try {
      activeRoundAudio.pause();
      activeRoundAudio.currentTime = 0;
    } catch (_) {}
    activeRoundAudio = null;
  }
}

function stopFightAudio() {
  if (activeFightAudio) {
    try {
      activeFightAudio.pause();
      activeFightAudio.currentTime = 0;
    } catch (_) {}
    activeFightAudio = null;
  }
}

function playRoundAudio(roundNum) {
  stopRoundAudio();
  if (!soundEnabled) return;
  ensureAudio();
  const cfg = ROUND_AUDIO[roundNum];
  if (!cfg || !cfg.src) return;
  try {
    const sfx = new Audio();
    sfx.preload = 'auto';
    sfx.volume = 0.72;
    sfx.src = cfg.src;
    activeRoundAudio = sfx;
    sfx.play().catch(() => {});
  } catch (_) {}
}

function playFightAudio() {
  stopFightAudio();
  if (!soundEnabled || !FIGHT_AUDIO_SRC) return;
  ensureAudio();
  try {
    const sfx = new Audio();
    sfx.preload = 'auto';
    sfx.volume = 0.78;
    sfx.src = FIGHT_AUDIO_SRC;
    activeFightAudio = sfx;
    sfx.play().catch(() => {});
  } catch (_) {}
}

function hideFightImage() {
  clearFightBannerTimeout();
  const img = document.getElementById('fight-banner-img');
  if (img) {
    img.classList.remove('show');
    img.classList.add('hidden');
  }
}

function showFightImage(duration = 700, onDone) {
  hideFightImage();
  const img = document.getElementById('fight-banner-img');
  playFightAudio();

  const banner = document.getElementById('round-banner');
  if (banner) {
    banner.textContent = 'FIGHT!';
    banner.classList.remove('hidden');
  }

  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    hideFightImage();
    if (banner) banner.classList.add('hidden');
    if (onDone) onDone();
  };

  if (img) {
    img.classList.remove('hidden');
    requestAnimationFrame(() => img.classList.add('show'));
  }

  fightBannerTimeout = setTimeout(() => {
    fightBannerTimeout = null;
    finish();
  }, duration);
}

function ensureAudio() {
  if (!soundEnabled) return null;
  try {
    if (!audioCtx) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (AudioContextClass) audioCtx = new AudioContextClass();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
  } catch (_) {}
  return audioCtx;
}

function playSfx(type) {
  const ac = ensureAudio();
  if (!ac) return;
  try {
    const now = ac.currentTime;

    if (type === 'win') {
      [440, 554.37, 659.25, 880].forEach((freq, idx) => {
        const nOsc = ac.createOscillator();
        const nGain = ac.createGain();
        nOsc.type = 'triangle';
        nOsc.frequency.setValueAtTime(freq, now + idx * 0.09);
        nGain.gain.setValueAtTime(0.16, now + idx * 0.09);
        nGain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.09 + 0.16);
        nOsc.connect(nGain);
        nGain.connect(ac.destination);
        nOsc.start(now + idx * 0.09);
        nOsc.stop(now + idx * 0.09 + 0.17);
      });
      return;
    }

    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.connect(gain);
    gain.connect(ac.destination);

    const map = {
      light: ['triangle', 340, 110, 0.08, 0.16],
      kick: ['sawtooth', 260, 85, 0.12, 0.18],
      heavy: ['square', 190, 55, 0.18, 0.22],
      dash: ['sine', 220, 540, 0.09, 0.12],
      block: ['square', 520, 280, 0.07, 0.12],
      sp1: ['sawtooth', 480, 160, 0.22, 0.2],
      sp2: ['triangle', 180, 660, 0.24, 0.2],
      mega: ['sawtooth', 140, 65, 0.4, 0.26],
      ko: ['sawtooth', 220, 42, 0.45, 0.25]
    };
    const cfg = map[type] || map.light;
    osc.type = cfg[0];
    osc.frequency.setValueAtTime(cfg[1], now);
    osc.frequency.exponentialRampToValueAtTime(cfg[2], now + cfg[3]);
    gain.gain.setValueAtTime(cfg[4], now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + cfg[3] + 0.01);
    osc.start(now);
    osc.stop(now + cfg[3] + 0.01);
  } catch (_) {}
}

function toggleSound() {
  soundEnabled = !soundEnabled;
  const btn = document.getElementById('btn-sound');
  if (btn) btn.textContent = `🔊 Audio: ${soundEnabled ? 'ON' : 'OFF'}`;
  if (soundEnabled) {
    ensureAudio();
    if (gameRunning && selectedStage) playStageMusic(selectedStage);
  } else {
    stopStageMusic();
    stopRoundAudio();
    stopFightAudio();
  }
}

// --- PERSONAJES Y ESCENARIOS ---
const MOVE_LABELS = {
  light: 'Puño',
  kick: 'Patada',
  crouchKick: '▼+Patada',
  jumpKick: '▲+Patada',
  heavy: 'Fuerte',
  sp1: 'Poder 1',
  sp2: 'Poder 2'
};

const CHARACTERS = {
  chronos: {
    id: 'chronos',
    name: 'CHRONOS',
    role: 'EQUILIBRADO',
    bio: 'Guardián del tiempo con amplia reserva vital, 5 combos tácticos, pulso temporal y Mega Crono.',
    color: '#388bfd',
    accent: '#00f2fe',
    maxHp: 210,
    moveSpeed: 6.2,
    dashSpeed: 16,
    lightDmg: 5,
    kickDmg: 7,
    heavyDmg: 11,
    sp1Name: 'Pulso Crono',
    sp1Input: '▼ → + Puño/Patada (25% EN)',
    sp1Dmg: 13,
    sp2Name: 'Ráfaga Temporal',
    sp2Input: '▼ ← + Fuerte/Patada (40% EN)',
    sp2Dmg: 16,
    megaName: 'Mega Colapso Temporal',
    megaInput: '▼ → ▼ → + Fuerte/Patada (≥70% EN)',
    megaDmg: 30,
    defenseMult: 1.0,
    stats: { spd: 72, atk: 72, def: 72 },
    combos: [
      { seq: ['light', 'light', 'kick'], name: 'RÁFAGA TEMPORAL', bonusDmg: 6 },
      { seq: ['crouchKick', 'heavy'], name: 'BARRIDO CRONO', bonusDmg: 7 },
      { seq: ['jumpKick', 'light'], name: 'CAÍDA ASTRO', bonusDmg: 5 },
      { seq: ['heavy', 'sp1'], name: 'IMPACTO PARADOJA', bonusDmg: 8 },
      { seq: ['light', 'kick', 'heavy'], name: 'TRIÁNGULO DEL TIEMPO', bonusDmg: 9 }
    ]
  },
  valkiria: {
    id: 'valkiria',
    name: 'VALKIRIA',
    role: 'VELOZ / RUSH',
    bio: 'Presión relámpago con patadas rápidas, combos encadenados y combates de ritmo sostenido.',
    color: '#ec4899',
    accent: '#f472b6',
    maxHp: 185,
    moveSpeed: 7.4,
    dashSpeed: 18,
    lightDmg: 4,
    kickDmg: 7,
    heavyDmg: 10,
    sp1Name: 'Dardo Valquiria',
    sp1Input: '▼ → + Puño/Patada (25% EN)',
    sp1Dmg: 12,
    sp2Name: 'Vórtice Ascendente',
    sp2Input: '▼ ← + Fuerte/Patada (40% EN)',
    sp2Dmg: 15,
    megaName: 'Mega Tormenta de Alas',
    megaInput: '▼ → ▼ → + Fuerte/Patada (≥70% EN)',
    megaDmg: 28,
    defenseMult: 1.06,
    stats: { spd: 96, atk: 66, def: 55 },
    combos: [
      { seq: ['light', 'light', 'light'], name: 'HURACÁN DE GOLPES', bonusDmg: 5 },
      { seq: ['kick', 'kick', 'heavy'], name: 'TORMENTA DE PATADAS', bonusDmg: 8 },
      { seq: ['crouchKick', 'kick'], name: 'TIJERA VELOZ', bonusDmg: 6 },
      { seq: ['jumpKick', 'heavy'], name: 'ALAS DE FURIA', bonusDmg: 7 },
      { seq: ['light', 'kick', 'sp2'], name: 'VALKIRIA ASCENDENTE', bonusDmg: 9 }
    ]
  },
  titan: {
    id: 'titan',
    name: 'TITÁN',
    role: 'PESADO / TANQUE',
    bio: 'Gran resistencia vital, golpes sísmicos medidos y Mega Cataclismo.',
    color: '#f97316',
    accent: '#facc15',
    maxHp: 250,
    moveSpeed: 5.2,
    dashSpeed: 14,
    lightDmg: 6,
    kickDmg: 9,
    heavyDmg: 14,
    sp1Name: 'Onda Sísmica',
    sp1Input: '▼ → + Puño/Patada (25% EN)',
    sp1Dmg: 15,
    sp2Name: 'Carga Colosal',
    sp2Input: '▼ ← + Fuerte/Patada (40% EN)',
    sp2Dmg: 18,
    megaName: 'Mega Cataclismo',
    megaInput: '▼ → ▼ → + Fuerte/Patada (≥70% EN)',
    megaDmg: 34,
    defenseMult: 0.85,
    stats: { spd: 48, atk: 95, def: 94 },
    combos: [
      { seq: ['heavy', 'heavy'], name: 'DEMOLICIÓN DOBLE', bonusDmg: 8 },
      { seq: ['crouchKick', 'heavy'], name: 'TEMBLOR DE TIERRA', bonusDmg: 9 },
      { seq: ['kick', 'heavy'], name: 'MARTILLO COLOSO', bonusDmg: 8 },
      { seq: ['light', 'heavy', 'sp1'], name: 'SEÍSMO DE ACERO', bonusDmg: 10 },
      { seq: ['jumpKick', 'sp2'], name: 'METEORO TITÁN', bonusDmg: 11 }
    ]
  },
  sombra: {
    id: 'sombra',
    name: 'SOMBRA',
    role: 'TÉCNICO / CRÍTICO',
    bio: 'Encadenamientos precisos, emboscadas desde las sombras y Mega Eclipse.',
    color: '#a855f7',
    accent: '#c084fc',
    maxHp: 200,
    moveSpeed: 6.8,
    dashSpeed: 17,
    lightDmg: 5,
    kickDmg: 8,
    heavyDmg: 12,
    sp1Name: 'Lanza Umbría',
    sp1Input: '▼ → + Puño/Patada (25% EN)',
    sp1Dmg: 13,
    sp2Name: 'Paso Espectral',
    sp2Input: '▼ ← + Fuerte/Patada (40% EN)',
    sp2Dmg: 16,
    megaName: 'Mega Eclipse Total',
    megaInput: '▼ → ▼ → + Fuerte/Patada (≥70% EN)',
    megaDmg: 31,
    defenseMult: 0.96,
    stats: { spd: 82, atk: 84, def: 65 },
    combos: [
      { seq: ['light', 'kick', 'kick'], name: 'DANZA DE SOMBRAS', bonusDmg: 7 },
      { seq: ['crouchKick', 'light', 'heavy'], name: 'EMBOSCADA NOCTURNA', bonusDmg: 8 },
      { seq: ['jumpKick', 'kick'], name: 'CUCHILLA AÉREA', bonusDmg: 6 },
      { seq: ['kick', 'sp1'], name: 'VACÍO SOMBRÍO', bonusDmg: 8 },
      { seq: ['light', 'heavy', 'sp2'], name: 'ECLIPSE TOTAL', bonusDmg: 10 }
    ]
  }
};

const STAGES = [
  { id: 'core', name: 'Núcleo Chronos', tag: '⚡' },
  { id: 'neon', name: 'Azotea Neón', tag: '🌃' },
  { id: 'solar', name: 'Templo Solar', tag: '☀️' },
  { id: 'abyss', name: 'Forja Abismal', tag: '🔥' }
];

const RANKS = [
  { name: 'BRONCE', min: 0, color: '#cd7f32' },
  { name: 'PLATA', min: 1000, color: '#a8b2bd' },
  { name: 'ORO', min: 1400, color: '#eab308' },
  { name: 'PLATINO', min: 1800, color: '#06b6d4' },
  { name: 'DIAMANTE', min: 2200, color: '#3b82f6' },
  { name: 'GRAN MASTER', min: 2600, color: '#ef4444' }
];

const DEFAULT_LOCAL_STATS = {
  nickname: localStorage.getItem('arena_nickname') || 'Invitado',
  customNicknameSet: Boolean(localStorage.getItem('arena_nickname')),
  elo: parseInt(localStorage.getItem('arena_elo'), 10) || 850,
  wins: parseInt(localStorage.getItem('arena_wins'), 10) || 0,
  losses: parseInt(localStorage.getItem('arena_losses'), 10) || 0,
  currentStreak: parseInt(localStorage.getItem('arena_streak'), 10) || 0,
  bestStreak: parseInt(localStorage.getItem('arena_best_streak'), 10) || 0,
  createdAt: localStorage.getItem('arena_created_at') || new Date().toISOString()
};
localStorage.setItem('arena_created_at', DEFAULT_LOCAL_STATS.createdAt);

let currentUser = null;
let playerProfile = { ...DEFAULT_LOCAL_STATS };
let selectedP1Char = 'chronos';
let selectedP2Char = 'valkiria';
let selectedStage = 'core';
let pendingMode = 'cpu';
let previewAnimId = null;
let impactSparks = [];

function spawnImpactSparks(x, y, color) {
  if (!getGfx().drawImpactSparks) return;
  for (let i = 0; i < 8; i++) {
    const angle = (Math.PI * 2 * i) / 8 + Math.random() * 0.4;
    const speed = 2.5 + Math.random() * 4.5;
    impactSparks.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 1.5,
      life: 14,
      color
    });
  }
}

function updateAndDrawSparks(dt = 1) {
  if (!ctx || !impactSparks.length) return;
  ctx.save();
  try {
    for (let i = impactSparks.length - 1; i >= 0; i--) {
      const sp = impactSparks[i];
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      sp.vy += 0.25 * dt;
      sp.life -= dt;
      if (sp.life <= 0) {
        impactSparks.splice(i, 1);
        continue;
      }
      ctx.fillStyle = sp.color;
      ctx.fillRect(sp.x - 2.5, sp.y - 2.5, 5, 5);
    }
  } finally {
    ctx.restore();
  }
}

function getRankInfo(elo) {
  let current = RANKS[0];
  for (const r of RANKS) {
    if (elo >= r.min) current = r;
  }
  return current;
}

function formatCreatedDate(rawDate) {
  if (!rawDate) return 'No disponible';
  const dateObj = rawDate.toDate ? rawDate.toDate() : new Date(rawDate);
  if (isNaN(dateObj.getTime())) return 'No disponible';
  return dateObj.toLocaleDateString('es-CL', { day: '2-digit', month: 'short', year: 'numeric' });
}

function getDisplayNickname() {
  if (playerProfile.customNicknameSet && playerProfile.nickname) return playerProfile.nickname;
  return currentUser ? 'Sin nickname' : 'Invitado';
}

function updateProfileUI() {
  const rank = getRankInfo(playerProfile.elo);
  const displayName = getDisplayNickname();
  const badge = document.getElementById('player-rank');
  if (badge) {
    badge.textContent = `${rank.name} • ${playerProfile.elo} ELO`;
    badge.style.background = rank.color;
  }
  const hudRank = document.getElementById('hud-rank');
  if (hudRank) hudRank.textContent = `[${rank.name}]`;
  const pName = document.getElementById('player-name');
  if (pName) {
    pName.textContent = currentUser
      ? `${displayName} • ${currentUser.email}`
      : `${displayName} • Crea tu nickname en Perfil`;
  }
  const p1Label = document.getElementById('p1-label');
  if (p1Label) p1Label.textContent = displayName.toUpperCase();
}
updateProfileUI();

// --- PERFIL Y AUTH ---
function openProfileModal() {
  const rank = getRankInfo(playerProfile.elo);
  const totalMatches = (playerProfile.wins || 0) + (playerProfile.losses || 0);
  const winrate = totalMatches > 0 ? Math.round((playerProfile.wins / totalMatches) * 100) : 0;

  const pBadge = document.getElementById('profile-rank-badge');
  pBadge.textContent = `${rank.name} • ${playerProfile.elo} ELO`;
  pBadge.style.background = rank.color;

  document.getElementById('profile-email-info').textContent = currentUser
    ? `Correo vinculado: ${currentUser.email}`
    : 'Sesión local (Inicia sesión con Gmail para respaldar en la nube)';
  document.getElementById('profile-created-date').textContent =
    `Cuenta creada: ${formatCreatedDate(playerProfile.createdAt)}`;

  const nickInput = document.getElementById('nickname-input');
  nickInput.value = playerProfile.customNicknameSet ? playerProfile.nickname : '';
  document.getElementById('nickname-status').textContent = '';
  document.getElementById('pstat-elo').textContent = playerProfile.elo;
  document.getElementById('pstat-total').textContent = totalMatches;
  document.getElementById('pstat-wins').textContent = playerProfile.wins || 0;
  document.getElementById('pstat-losses').textContent = playerProfile.losses || 0;
  document.getElementById('pstat-winrate').textContent = `${winrate}%`;
  document.getElementById('pstat-best-streak').textContent = playerProfile.bestStreak || 0;
  document.getElementById('pstat-current-streak').textContent = playerProfile.currentStreak || 0;

  document.getElementById('profile-modal').classList.remove('hidden');
}

function closeProfileModal() {
  document.getElementById('profile-modal').classList.add('hidden');
}

async function saveNickname() {
  const raw = document.getElementById('nickname-input').value.trim().replace(/\s+/g, ' ');
  const statusEl = document.getElementById('nickname-status');
  if (raw.length < 3 || raw.length > 16) {
    statusEl.style.color = '#f85149';
    statusEl.textContent = 'El nickname debe tener entre 3 y 16 caracteres.';
    return;
  }
  playerProfile.nickname = raw;
  playerProfile.customNicknameSet = true;
  localStorage.setItem('arena_nickname', raw);
  updateProfileUI();
  statusEl.style.color = '#3fb950';
  statusEl.textContent = '✓ Nickname guardado.';

  if (currentUser && db) {
    try {
      await db.collection('players').doc(currentUser.uid).set({
        name: raw,
        nickname: raw,
        customNicknameSet: true,
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
      }, { merge: true });
    } catch (_) {}
  }
}

function loginWithGoogle() {
  if (!auth) return;
  ensureAudio();
  const provider = new firebase.auth.GoogleAuthProvider();
  auth.signInWithPopup(provider).catch((err) => alert('Error al iniciar sesión: ' + err.message));
}

function logoutGoogle() {
  if (auth) auth.signOut();
}

if (auth) {
  auth.onAuthStateChanged(async (user) => {
    currentUser = user;
    if (user && db) {
      document.getElementById('btn-login').classList.add('hidden');
      document.getElementById('btn-logout').classList.remove('hidden');
      try {
        const userRef = db.collection('players').doc(user.uid);
        const snap = await userRef.get();
        if (snap.exists) {
          const data = snap.data();
          const hasCustomNick = Boolean(data.customNicknameSet && (data.nickname || data.name));
          playerProfile.customNicknameSet = hasCustomNick;
          playerProfile.nickname = hasCustomNick ? (data.nickname || data.name) : '';
          playerProfile.elo = data.elo ?? 850;
          playerProfile.wins = data.wins ?? 0;
          playerProfile.losses = data.losses ?? 0;
          playerProfile.currentStreak = data.currentStreak ?? 0;
          playerProfile.bestStreak = data.bestStreak ?? 0;
          playerProfile.createdAt = data.createdAt || user.metadata?.creationTime || new Date().toISOString();
        }
      } catch (_) {}
    } else {
      document.getElementById('btn-login').classList.remove('hidden');
      document.getElementById('btn-logout').classList.add('hidden');
    }
    updateProfileUI();
  });
}

async function saveMatchResultToCloud(won) {
  if (won) {
    playerProfile.wins = (playerProfile.wins || 0) + 1;
    playerProfile.currentStreak = (playerProfile.currentStreak || 0) + 1;
    playerProfile.bestStreak = Math.max(playerProfile.bestStreak || 0, playerProfile.currentStreak);
  } else {
    playerProfile.losses = (playerProfile.losses || 0) + 1;
    playerProfile.currentStreak = 0;
  }
  localStorage.setItem('arena_elo', playerProfile.elo);
  localStorage.setItem('arena_wins', playerProfile.wins);
  localStorage.setItem('arena_losses', playerProfile.losses);
  localStorage.setItem('arena_streak', playerProfile.currentStreak);
  localStorage.setItem('arena_best_streak', playerProfile.bestStreak);

  if (currentUser && db) {
    try {
      await db.collection('players').doc(currentUser.uid).set({
        name: getDisplayNickname(),
        nickname: playerProfile.nickname,
        customNicknameSet: playerProfile.customNicknameSet,
        email: currentUser.email,
        elo: playerProfile.elo,
        rank: getRankInfo(playerProfile.elo).name,
        wins: playerProfile.wins,
        losses: playerProfile.losses,
        currentStreak: playerProfile.currentStreak,
        bestStreak: playerProfile.bestStreak,
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
      }, { merge: true });
    } catch (_) {}
  }
}

async function openLeaderboard() {
  document.getElementById('leaderboard-modal').classList.remove('hidden');
  const listEl = document.getElementById('leaderboard-list');
  if (!db) {
    listEl.innerHTML = '<p>Ranking no disponible sin conexión.</p>';
    return;
  }
  listEl.innerHTML = 'Cargando clasificación...';
  try {
    const snap = await db.collection('players').orderBy('elo', 'desc').limit(10).get();
    if (snap.empty) {
      listEl.innerHTML = '<p>Aún no hay jugadores registrados.</p>';
      return;
    }
    let html = '';
    let pos = 1;
    snap.forEach((doc) => {
      const p = doc.data();
      const r = getRankInfo(p.elo);
      const shownName = (p.customNicknameSet && p.nickname) ? p.nickname : (p.name || 'Luchador');
      html += `<div class="lb-row"><span><strong>#${pos}</strong> ${shownName}</span><span style="color:${r.color};font-weight:bold;">${r.name} (${p.elo})</span></div>`;
      pos++;
    });
    listEl.innerHTML = html;
  } catch (e) {
    listEl.innerHTML = `<p>Error cargando ranking: ${e.message}</p>`;
  }
}

function closeLeaderboard() {
  document.getElementById('leaderboard-modal').classList.add('hidden');
}

// --- SPRITE DE LUCHADOR (IDLE SPRITES + MAQUETA FALLBACK) ---
function drawCharacterMaqueta(targetCtx, charKey, x, y, w, h, facing, options = {}) {
  if (!targetCtx) return;
  const gfx = getGfx();
  const char = CHARACTERS[charKey] || CHARACTERS.chronos;
  const {
    hitstun = 0,
    isBlocking = false,
    isCrouching = false,
    isDashing = false,
    isKnockedDown = false,
    isVictoryPose = false,
    isAttacking = false,
    animTick = 0
  } = options;

  targetCtx.save();
  try {
    if (options.groundY && gfx.drawCharacterDetails) {
      targetCtx.fillStyle = 'rgba(0, 0, 0, 0.42)';
      targetCtx.beginPath();
      targetCtx.ellipse(x + w / 2, options.groundY + 2, w * 0.56, 7, 0, 0, Math.PI * 2);
      targetCtx.fill();
    }

    const useIdleSprite =
      !isKnockedDown &&
      !isVictoryPose &&
      !isBlocking &&
      !isCrouching &&
      !isDashing &&
      !isAttacking &&
      hitstun <= 0;

    const idleImg = useIdleSprite ? getIdleSpriteFrame(charKey, animTick, 8) : null;
    if (idleImg) {
      const baseFacing = FIGHTER_SPRITE_PATHS[charKey]?.baseFacing || -1;
      const shouldFlip = facing !== baseFacing;
      const anchorBottomY = options.groundY || (y + h);
      const drawH = Math.max(h * 1.16, 128);
      const ratio = idleImg.naturalWidth / idleImg.naturalHeight || 0.72;
      const drawW = drawH * ratio;
      const centerX = x + w / 2;

      targetCtx.save();
      targetCtx.translate(centerX, anchorBottomY);
      if (shouldFlip) {
        targetCtx.scale(-1, 1);
      }
      targetCtx.drawImage(idleImg, -drawW / 2, -drawH, drawW, drawH);
      targetCtx.restore();
      return;
    }

    if (isKnockedDown) {
      const groundY = options.groundY || (y + h);
      targetCtx.translate(x + w / 2, groundY - 12);
      targetCtx.rotate(facing === 1 ? -Math.PI / 2.15 : Math.PI / 2.15);
      targetCtx.fillStyle = char.color;
      targetCtx.fillRect(-w / 2 + 4, -h + 36, w - 8, h - 56);
      targetCtx.fillRect(-w / 2 + 9, -h + 12, w - 18, 24);
      return;
    }

    const breathOffset = isVictoryPose ? Math.sin(animTick * 0.16) * 4 : Math.sin(animTick * 0.12) * 3;
    const crouchOffset = isCrouching ? 26 : 0;
    const effectiveH = Math.max(64, h - crouchOffset);
    const bodyY = y + crouchOffset + breathOffset;

    if (isDashing && gfx.drawDashTrail) {
      targetCtx.fillStyle = `${char.accent}66`;
      targetCtx.fillRect(x - facing * 18, bodyY + 6, w, effectiveH - 10);
    }

    const legSwing = isVictoryPose ? 0 : Math.sin(animTick * 0.14) * 3;
    targetCtx.fillStyle = hitstun > 0 ? '#ffffff' : '#1f2937';
    targetCtx.fillRect(x + 8, bodyY + effectiveH - 24 + legSwing * 0.4, 12, 24 - legSwing * 0.4);
    targetCtx.fillRect(x + w - 20, bodyY + effectiveH - 24 - legSwing * 0.4, 12, 24 + legSwing * 0.4);

    targetCtx.fillStyle = hitstun > 0 ? '#ffffff' : char.color;
    targetCtx.fillRect(x + 4, bodyY + 20, w - 8, Math.max(20, effectiveH - 42));

    if (gfx.drawCharacterDetails) {
      targetCtx.fillStyle = char.accent;
      targetCtx.fillRect(x + 12, bodyY + 28, w - 24, 5);
    }

    if (isVictoryPose) {
      targetCtx.fillStyle = char.accent;
      const armX = facing === 1 ? x + w - 14 : x + 2;
      targetCtx.fillRect(armX, bodyY - 14, 12, 34);
    }

    targetCtx.fillStyle = hitstun > 0 ? '#ffffff' : char.color;
    targetCtx.fillRect(x + 9, bodyY, w - 18, 22);

    targetCtx.fillStyle = '#070a0f';
    const visorX = facing === 1 ? x + w - 23 : x + 9;
    targetCtx.fillRect(visorX, bodyY + 6, 14, 6);

    if (gfx.drawCharacterDetails) {
      targetCtx.fillStyle = char.accent;
      const glowX = facing === 1 ? x + w - 15 : x + 11;
      targetCtx.fillRect(glowX, bodyY + 8, 5, 3);
    }

    if (isBlocking) {
      targetCtx.strokeStyle = '#eab308';
      targetCtx.lineWidth = 3.5;
      targetCtx.strokeRect(x - 5, bodyY - 5, w + 10, effectiveH + 10);
    }
  } finally {
    targetCtx.restore();
  }
}

// --- SELECCIÓN ---
function openSelectScreen(mode) {
  stopTitleAnimation();
  ensureAudio();
  lockLandscapeOrientation();
  pendingMode = mode;
  document.getElementById('menu-screen').classList.add('hidden');
  document.getElementById('select-screen').classList.remove('hidden');

  const modeLabels = {
    training: 'ENTRENAMIENTO • ELIGE LUCHADOR',
    cpu: 'VS CPU • ELIGE TU LUCHADOR',
    ranked: 'RANKING ELO • ELIGE TU LUCHADOR',
    online: '1 VS 1 ONLINE • ELIGE TU LUCHADOR'
  };
  document.getElementById('select-mode-title').textContent = modeLabels[mode] || 'ELIGE TU LUCHADOR';

  const keys = Object.keys(CHARACTERS);
  const candidates = keys.filter((k) => k !== selectedP1Char);
  selectedP2Char = candidates[Math.floor(Math.random() * candidates.length)] || keys[0];

  renderRoster();
  renderStages();
  updateDetailPanel();
  startPreviewLoop();
}

function cycleP2Character() {
  const keys = Object.keys(CHARACTERS);
  const idx = keys.indexOf(selectedP2Char);
  selectedP2Char = keys[(idx + 1) % keys.length];
  updateDetailPanel();
}

function cancelSelection() {
  stopPreviewLoop();
  document.getElementById('select-screen').classList.add('hidden');
  if (pendingMode === 'online' && onlineRoomRef) {
    onlineRoomRef.off();
    if (onlineRole === 'host') onlineRoomRef.remove();
    onlineRoomRef = null;
  }
  document.getElementById('menu-screen').classList.remove('hidden');
  startTitleAnimation(7);
}

function renderRoster() {
  const grid = document.getElementById('roster-grid');
  if (!grid) return;
  grid.innerHTML = '';
  Object.values(CHARACTERS).forEach((char) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `char-card ${selectedP1Char === char.id ? 'active' : ''}`;
    btn.onclick = () => {
      selectedP1Char = char.id;
      renderRoster();
      updateDetailPanel();
    };
    btn.innerHTML = `
      <div class="char-card-top">
        <span class="char-card-name">${char.name}</span>
        <span class="char-swatch" style="background:${char.color};"></span>
      </div>
      <span class="char-card-role">${char.role} • ${char.maxHp} HP</span>
    `;
    grid.appendChild(btn);
  });
}

function renderMovelist(char) {
  const container = document.getElementById('movelist-content');
  if (!container || !char) return;
  let html = `
    <div class="move-item special-row"><span class="move-title">🔮 ${char.sp1Name}</span><span class="move-input">${char.sp1Input}</span></div>
    <div class="move-item special-row"><span class="move-title">🌪️ ${char.sp2Name}</span><span class="move-input">${char.sp2Input}</span></div>
    <div class="move-item mega-row"><span class="move-title">🌟 ${char.megaName}</span><span class="move-input">${char.megaInput}</span></div>
  `;
  char.combos.forEach((c, idx) => {
    const seqText = c.seq.map((step) => MOVE_LABELS[step] || step).join(' → ');
    html += `<div class="move-item"><span class="move-title">C${idx + 1}: ${c.name} (+${c.bonusDmg})</span><span class="move-input">${seqText}</span></div>`;
  });
  container.innerHTML = html;
}

function renderStages() {
  const stageGrid = document.getElementById('stage-grid');
  if (!stageGrid) return;
  stageGrid.innerHTML = '';
  STAGES.forEach((st) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `stage-btn ${selectedStage === st.id ? 'active' : ''}`;
    btn.textContent = `${st.tag} ${st.name}`;
    btn.onclick = () => {
      selectedStage = st.id;
      renderStages();
    };
    stageGrid.appendChild(btn);
  });
}

function updateDetailPanel() {
  const char = CHARACTERS[selectedP1Char] || CHARACTERS.chronos;
  const p2Char = CHARACTERS[selectedP2Char] || CHARACTERS.valkiria;

  document.getElementById('preview-name').textContent = char.name;
  document.getElementById('preview-name').style.color = char.accent;
  document.getElementById('preview-role').textContent = `${char.role} • ${char.maxHp} HP`;
  document.getElementById('preview-bio').textContent = char.bio;
  document.getElementById('stat-spd').style.width = `${char.stats.spd}%`;
  document.getElementById('stat-atk').style.width = `${char.stats.atk}%`;
  document.getElementById('stat-def').style.width = `${char.stats.def}%`;

  const p2NameEl = document.getElementById('p2-preview-name');
  const p2RoleEl = document.getElementById('p2-preview-role');
  if (p2NameEl) {
    p2NameEl.textContent = p2Char.name;
    p2NameEl.style.color = p2Char.accent;
  }
  if (p2RoleEl) {
    p2RoleEl.textContent = `${p2Char.role} • ${p2Char.maxHp} HP`;
  }

  renderMovelist(char);
}

let previewTick = 0;
function startPreviewLoop() {
  stopPreviewLoop();
  if ((!previewCtx || !previewCanvas) && (!previewCtxP2 || !previewCanvasP2)) return;
  function drawPreview() {
    previewTick++;
    if (previewCtx && previewCanvas) {
      previewCtx.save();
      try {
        previewCtx.clearRect(0, 0, previewCanvas.width, previewCanvas.height);
        previewCtx.fillStyle = '#1f2937';
        previewCtx.fillRect(15, 148, 140, 4);
        drawCharacterMaqueta(previewCtx, selectedP1Char, 58, 36, 54, 112, 1, {
          animTick: previewTick,
          groundY: 148
        });
      } finally {
        previewCtx.restore();
      }
    }
    if (previewCtxP2 && previewCanvasP2) {
      previewCtxP2.save();
      try {
        previewCtxP2.clearRect(0, 0, previewCanvasP2.width, previewCanvasP2.height);
        previewCtxP2.fillStyle = '#1f2937';
        previewCtxP2.fillRect(15, 148, 140, 4);
        drawCharacterMaqueta(previewCtxP2, selectedP2Char, 58, 36, 54, 112, -1, {
          animTick: previewTick,
          groundY: 148
        });
      } finally {
        previewCtxP2.restore();
      }
    }
    previewAnimId = requestAnimationFrame(drawPreview);
  }
  drawPreview();
}

function stopPreviewLoop() {
  if (previewAnimId) {
    cancelAnimationFrame(previewAnimId);
    previewAnimId = null;
  }
}

function confirmSelection() {
  stopPreviewLoop();
  const selectEl = document.getElementById('select-screen');
  if (selectEl) selectEl.classList.add('hidden');

  if (pendingMode === 'online' && onlineRoomRef) {
    const myKey = onlineRole === 'host' ? 'host' : 'guest';
    onlineRoomRef.child(myKey).update({ char: selectedP1Char, ready: true });
    if (onlineRole === 'host') onlineRoomRef.update({ stage: selectedStage });
    showBanner('ESPERANDO RIVAL...', 2000);
    const gameEl = document.getElementById('game-container');
    if (gameEl) gameEl.classList.remove('hidden');
    setTimeout(() => enterBattleFullscreen(), 60);
    return;
  }

  startGame(pendingMode);
  setTimeout(() => enterBattleFullscreen(), 60);
}

// --- ESCENARIOS ---
let stageTick = 0;

function drawStageBackground(stageId, dtScale = 1) {
  if (!ctx) return;
  const gfx = getGfx();
  stageTick += dtScale;
  const w = BASE_WIDTH;
  const h = BASE_HEIGHT;

  ctx.save();
  try {
    if (stageId === 'neon') {
      ctx.fillStyle = '#140929';
      ctx.fillRect(0, 0, w, GROUND_Y);
      if (gfx.drawStageDetails) {
        ctx.fillStyle = '#261047';
        [40, 140, 620, 740].forEach((tx, idx) => {
          ctx.fillRect(tx, GROUND_Y - (130 + idx * 20), 68, 130 + idx * 20);
        });
      }
      ctx.fillStyle = '#120d26';
      ctx.fillRect(0, GROUND_Y, w, h - GROUND_Y);
      ctx.fillStyle = '#ec4899';
      ctx.fillRect(0, GROUND_Y, w, 3);
      return;
    }

    if (stageId === 'solar') {
      ctx.fillStyle = '#2c1308';
      ctx.fillRect(0, 0, w, GROUND_Y);
      if (gfx.drawStageDetails) {
        ctx.fillStyle = '#4a1d0b';
        [70, 185, 620, 735].forEach((px) => ctx.fillRect(px, GROUND_Y - 150, 38, 150));
      }
      ctx.fillStyle = '#241108';
      ctx.fillRect(0, GROUND_Y, w, h - GROUND_Y);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(0, GROUND_Y, w, 3);
      return;
    }

    if (stageId === 'abyss') {
      ctx.fillStyle = '#22080e';
      ctx.fillRect(0, 0, w, GROUND_Y);
      if (gfx.drawStageDetails) {
        ctx.fillStyle = '#3b0c15';
        ctx.fillRect(30, GROUND_Y - 120, 130, 120);
        ctx.fillRect(w - 160, GROUND_Y - 120, 130, 120);
      }
      ctx.fillStyle = '#18070b';
      ctx.fillRect(0, GROUND_Y, w, h - GROUND_Y);
      ctx.fillStyle = '#fb923c';
      ctx.fillRect(0, GROUND_Y, w, 3);
      return;
    }

    ctx.fillStyle = '#0c1f36';
    ctx.fillRect(0, 0, w, GROUND_Y);
    if (gfx.drawStageDetails) {
      ctx.strokeStyle = 'rgba(0, 242, 254, 0.25)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(w * 0.5, 235, 76, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = '#0e1726';
    ctx.fillRect(0, GROUND_Y, w, h - GROUND_Y);
    ctx.fillStyle = '#00f2fe';
    ctx.fillRect(0, GROUND_Y, w, 3);
  } finally {
    ctx.restore();
  }
}

// --- ONLINE ---
let onlineRoomRef = null;
let onlineRole = null;
let onlineOpponentName = 'Rival Online';
let lastSyncTime = 0;

function openOnlineModal() {
  document.getElementById('online-modal').classList.remove('hidden');
  document.getElementById('room-created-info').classList.add('hidden');
}

function closeOnlineModal() {
  if (onlineRoomRef && !gameRunning) {
    onlineRoomRef.off();
    if (onlineRole === 'host') onlineRoomRef.remove();
    onlineRoomRef = null;
  }
  document.getElementById('online-modal').classList.add('hidden');
}

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}

function createOnlineRoom() {
  if (!rtdb) return;
  const code = generateRoomCode();
  onlineRole = 'host';
  onlineRoomRef = rtdb.ref('rooms/' + code);
  onlineRoomRef.set({
    status: 'waiting',
    stage: selectedStage,
    host: { name: getDisplayNickname(), char: selectedP1Char, ready: false, x: 180, y: 300, hp: 210, energy: 0, facing: 1, attacking: false, blocking: false },
    guest: null
  });
  document.getElementById('room-code-display').textContent = code;
  document.getElementById('room-created-info').classList.remove('hidden');

  onlineRoomRef.on('value', (snap) => {
    const data = snap.val();
    if (!data) return;
    if (data.status === 'playing' && data.guest && !gameRunning) {
      onlineOpponentName = data.guest.name || 'Invitado';
      document.getElementById('online-modal').classList.add('hidden');
      openSelectScreen('online');
    }
    if (data.host?.ready && data.guest?.ready && !gameRunning) {
      selectedStage = data.stage || 'core';
      selectedP1Char = data.host.char || 'chronos';
      selectedP2Char = data.guest.char || 'valkiria';
      document.getElementById('select-screen').classList.add('hidden');
      startGame('online');
    }
  });
}

function joinOnlineRoom() {
  if (!rtdb) return;
  const code = document.getElementById('join-code-input').value.trim().toUpperCase();
  if (code.length !== 4) {
    alert('Ingresa un código válido de 4 caracteres.');
    return;
  }
  onlineRole = 'guest';
  onlineRoomRef = rtdb.ref('rooms/' + code);
  onlineRoomRef.once('value', (snap) => {
    const data = snap.val();
    if (!data || data.status !== 'waiting') {
      alert('Sala no encontrada o ya está llena.');
      return;
    }
    onlineOpponentName = data.host.name || 'Anfitrión';
    selectedStage = data.stage || 'core';
    onlineRoomRef.update({
      status: 'playing',
      guest: { name: getDisplayNickname(), char: selectedP1Char, ready: false, x: 620, y: 300, hp: 210, energy: 0, facing: -1, attacking: false, blocking: false }
    });
    document.getElementById('online-modal').classList.add('hidden');
    openSelectScreen('online');
  });
}

function setupOnlineSync() {
  if (!onlineRoomRef) return;
  const enemyKey = onlineRole === 'host' ? 'guest' : 'host';
  onlineRoomRef.child(enemyKey).on('value', (snap) => {
    const enemy = snap.val();
    if (!enemy || !p2) return;
    p2.x = enemy.x;
    p2.y = enemy.y;
    p2.facing = enemy.facing;
    p2.isBlocking = Boolean(enemy.blocking);
    p2.isCrouching = Boolean(enemy.crouching);
    p2.energy = enemy.energy || 0;
    p2.isDashing = Boolean(enemy.dashing);
    if (enemy.attacking && !p2.attackBox.active) {
      p2.attack(enemy.attackType || 'light', true);
    }
  });
}

function pushMyOnlineState() {
  if (!onlineRoomRef || !p1) return;
  const now = performance.now();
  if (now - lastSyncTime < 75) return;
  lastSyncTime = now;
  const myKey = onlineRole === 'host' ? 'host' : 'guest';
  onlineRoomRef.child(myKey).update({
    x: Math.round(p1.x),
    y: Math.round(p1.y),
    hp: p1.hp,
    energy: p1.energy,
    facing: p1.facing,
    blocking: p1.isBlocking,
    crouching: p1.isCrouching,
    dashing: p1.isDashing,
    attacking: p1.attackBox.active,
    attackType: p1.attackBox.type
  });
}

// --- MOTOR DE COMBATE ---
let gameMode = 'cpu';
let dummyBehavior = 'idle';
let showHitboxes = true;
let gameRunning = false;
let roundActive = false;
let matchEndedVisual = false;
let currentRound = 1;
let p1RoundWins = 0;
let p2RoundWins = 0;
let timer = 60;
let timerInterval = null;
let animationId = null;
let lastFrameTime = 0;

const dirState = { up: false, down: false, left: false, right: false };
let dirHistory = [];
let dirHistoryDecay = 0;
let bufferedAttack = null;
let bufferTimer = 0;

function clearAllDirections() {
  dirState.up = false;
  dirState.down = false;
  dirState.left = false;
  dirState.right = false;
  document.querySelectorAll('.dir-btn.active').forEach((el) => el.classList.remove('active'));
}

function recordDirToken(token) {
  if (!token) return;
  const last = dirHistory[dirHistory.length - 1];
  if (last !== token) {
    dirHistory.push(token);
    if (dirHistory.length > 8) dirHistory.shift();
  }
  dirHistoryDecay = 36;
}

function setDirectionFlags(dirCode, active) {
  dirState.up = false;
  dirState.down = false;
  dirState.left = false;
  dirState.right = false;

  if (!active || !dirCode || isPortraitViewport()) return;
  if (dirCode.includes('n')) dirState.up = true;
  if (dirCode.includes('s')) dirState.down = true;
  if (dirCode.includes('w')) dirState.left = true;
  if (dirCode.includes('e')) dirState.right = true;

  if (dirState.down) recordDirToken('down');
  if (dirState.right) recordDirToken('right');
  if (dirState.left) recordDirToken('left');
}

function endsWithPattern(pattern) {
  if (dirHistory.length < pattern.length) return false;
  const tail = dirHistory.slice(-pattern.length);
  return pattern.every((p, i) => tail[i] === p);
}

function resolveDirectionalSpecialOrAttack(baseAttackType) {
  if (!p1 || !gameRunning || !roundActive || isPortraitViewport()) return;

  const forwardToken = p1.facing === 1 ? 'right' : 'left';
  const backToken = p1.facing === 1 ? 'left' : 'right';

  if ((baseAttackType === 'heavy' || baseAttackType === 'kick') && p1.energy >= MEGA_MIN_ENERGY && endsWithPattern(['down', forwardToken, 'down', forwardToken])) {
    dirHistory = [];
    p1.attack('mega');
    return;
  }
  if ((baseAttackType === 'light' || baseAttackType === 'kick') && p1.energy >= 25 && endsWithPattern(['down', forwardToken])) {
    dirHistory = [];
    p1.attack('sp1');
    return;
  }
  if ((baseAttackType === 'heavy' || baseAttackType === 'kick') && p1.energy >= 40 && endsWithPattern(['down', backToken])) {
    dirHistory = [];
    p1.attack('sp2');
    return;
  }
  p1.attack(baseAttackType);
}

class Fighter {
  constructor({ x, y, charKey, facing, id }) {
    const profile = CHARACTERS[charKey] || CHARACTERS.chronos;
    this.id = id;
    this.charKey = profile.id;
    this.profile = profile;
    this.x = x;
    this.y = y;
    this.width = 52;
    this.height = 110;
    this.vx = 0;
    this.vy = 0;
    this.facing = facing;
    this.hp = profile.maxHp;
    this.maxHp = profile.maxHp;
    this.energy = 0;
    this.maxEnergy = 100;
    this.isGrounded = false;
    this.isBlocking = false;
    this.isCrouching = false;
    this.isDashing = false;
    this.isKnockedDown = false;
    this.isVictoryPose = false;
    this.dashTimer = 0;
    this.dashCooldown = 0;
    this.attackCooldown = 0;
    this.attackActiveTimer = 0;
    this.hitstun = 0;
    this.animTick = 0;

    this.comboCount = 0;
    this.comboTimer = 0;
    this.lastComboName = '';
    this.inputHistory = [];
    this.historyTimer = 0;

    this.attackBox = {
      active: false,
      type: 'light',
      width: 65,
      height: 40,
      damage: profile.lightDmg,
      hasHit: false
    };
  }

  gainEnergy(amount) {
    this.energy = Math.min(this.maxEnergy, this.energy + amount);
  }

  recordMove(moveCode) {
    this.inputHistory.push(moveCode);
    if (this.inputHistory.length > 5) this.inputHistory.shift();
    this.historyTimer = 82;
  }

  checkSpecialComboBonus() {
    for (const combo of this.profile.combos) {
      const seq = combo.seq;
      if (this.inputHistory.length >= seq.length) {
        const tail = this.inputHistory.slice(-seq.length);
        if (seq.every((step, i) => tail[i] === step)) {
          this.lastComboName = combo.name;
          this.inputHistory = [];
          return combo.bonusDmg;
        }
      }
    }
    return 0;
  }

  registerComboHit() {
    this.comboCount++;
    this.comboTimer = 105;
    this.updateComboUI();
  }

  updateComboUI() {
    const el = document.getElementById(this.id === 'p1' ? 'combo-p1' : 'combo-p2');
    if (!el) return;
    if (this.comboCount >= 2) {
      const suffix = this.lastComboName ? ` • ${this.lastComboName}` : '';
      el.textContent = `${this.comboCount} HITS${suffix}!`;
      el.classList.remove('hidden');
    } else {
      el.classList.add('hidden');
      this.lastComboName = '';
    }
  }

  dash() {
    if (!gameRunning || !roundActive || isPortraitViewport() || this.dashCooldown > 0 || this.hitstun > 0 || this.isBlocking) return;
    this.isDashing = true;
    this.dashTimer = 9;
    this.dashCooldown = 36;
    this.vx = this.facing * this.profile.dashSpeed;
    playSfx('dash');
  }

  getAttackCoords() {
    return {
      x: this.facing === 1 ? this.x + this.width : this.x - this.attackBox.width,
      y: this.attackBox.type === 'mega'
        ? this.y + 5
        : this.attackBox.type === 'crouchKick'
          ? this.y + 62
          : this.y + 24,
      width: this.attackBox.width,
      height: this.attackBox.height
    };
  }

  attack(type, forceRemote = false) {
    if ((!gameRunning || !roundActive || (!forceRemote && isPortraitViewport())) && !forceRemote) return;
    if (!forceRemote && (this.attackCooldown > 0 || this.hitstun > 0 || this.isBlocking)) {
      if (this.attackCooldown > 0 && this.attackCooldown <= 8) {
        bufferedAttack = type;
        bufferTimer = 8;
      }
      return;
    }

    if (type === 'mega') {
      if (!forceRemote && this.energy < MEGA_MIN_ENERGY) return;
      this.energy = Math.max(0, this.energy - MEGA_MIN_ENERGY);
      this.attackBox.type = 'mega';
      this.attackBox.width = 175;
      this.attackBox.height = 85;
      this.attackBox.damage = this.profile.megaDmg;
      this.attackCooldown = 46;
      this.attackActiveTimer = 18;
      this.vx = this.facing * 10;
      playSfx('mega');
      this.attackBox.active = true;
      this.attackBox.hasHit = false;
      return;
    }

    if (type === 'sp1') {
      if (!forceRemote && this.energy < 25) return;
      if (!forceRemote) this.energy = Math.max(0, this.energy - 25);
      this.recordMove('sp1');
      this.attackBox.type = 'sp1';
      this.attackBox.width = 120;
      this.attackBox.height = 46;
      this.attackBox.damage = this.profile.sp1Dmg;
      this.attackCooldown = 28;
      this.attackActiveTimer = 14;
      playSfx('sp1');
      this.attackBox.active = true;
      this.attackBox.hasHit = false;
      return;
    }

    if (type === 'sp2') {
      if (!forceRemote && this.energy < 40) return;
      if (!forceRemote) this.energy = Math.max(0, this.energy - 40);
      this.recordMove('sp2');
      this.attackBox.type = 'sp2';
      this.attackBox.width = 135;
      this.attackBox.height = 58;
      this.attackBox.damage = this.profile.sp2Dmg;
      this.attackCooldown = 34;
      this.attackActiveTimer = 15;
      this.vx = this.facing * 11;
      playSfx('sp2');
      this.attackBox.active = true;
      this.attackBox.hasHit = false;
      return;
    }

    if (type === 'kick') {
      const moveTag = !this.isGrounded ? 'jumpKick' : (this.isCrouching ? 'crouchKick' : 'kick');
      this.recordMove(moveTag);
      this.attackBox.type = moveTag;
      this.attackBox.width = moveTag === 'crouchKick' ? 88 : 78;
      this.attackBox.height = 38;
      this.attackBox.damage = this.profile.kickDmg + (moveTag === 'jumpKick' ? 2 : 0);
      this.attackCooldown = 20;
      this.attackActiveTimer = 12;
      playSfx('kick');
      this.attackBox.active = true;
      this.attackBox.hasHit = false;
      return;
    }

    this.attackBox.active = true;
    this.attackBox.hasHit = false;

    if (type === 'light') {
      this.recordMove('light');
      this.attackBox.type = 'light';
      this.attackBox.width = 62;
      this.attackBox.height = 40;
      this.attackBox.damage = this.profile.lightDmg;
      this.attackCooldown = 15;
      this.attackActiveTimer = 10;
      playSfx('light');
    } else {
      this.recordMove('heavy');
      this.attackBox.type = 'heavy';
      this.attackBox.width = 84;
      this.attackBox.height = 45;
      this.attackBox.damage = this.profile.heavyDmg;
      this.attackCooldown = 28;
      this.attackActiveTimer = 14;
      playSfx('heavy');
    }
  }

  jump() {
    if (!gameRunning || !roundActive || isPortraitViewport()) return;
    if (this.isGrounded && this.hitstun <= 0 && !this.isBlocking) {
      this.vy = -15.5;
      this.isGrounded = false;
      this.isCrouching = false;
      playSfx('dash');
    }
  }

  takeDamage(amount, knockbackDir, isSuperOrMega = false) {
    if (this.isDashing && !isSuperOrMega) return;
    const scaled = Math.max(1, Math.round(amount * this.profile.defenseMult));

    if (this.isBlocking && !isSuperOrMega) {
      this.hp = Math.max(0, this.hp - Math.ceil(scaled * 0.16));
      this.gainEnergy(8);
      this.vx = knockbackDir * 4.5;
      playSfx('block');
      spawnImpactSparks(this.x + this.width / 2, this.y + 45, '#facc15');
      return;
    }

    this.hp = Math.max(0, this.hp - scaled);
    this.gainEnergy(Math.ceil(scaled * 0.85));
    this.hitstun = isSuperOrMega ? 18 : 11;
    this.vx = knockbackDir * (isSuperOrMega ? 12 : 7);
    this.vy = isSuperOrMega ? -6 : -3;
    spawnImpactSparks(this.x + this.width / 2, this.y + 45, isSuperOrMega ? '#f97316' : '#ef4444');
  }

  update(opponent, isRemote = false, dt = 1) {
    this.animTick += dt;
    if (this.attackCooldown > 0) this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    if (this.dashCooldown > 0) this.dashCooldown = Math.max(0, this.dashCooldown - dt);
    if (this.hitstun > 0) this.hitstun = Math.max(0, this.hitstun - dt);

    if (this.dashTimer > 0) {
      this.dashTimer = Math.max(0, this.dashTimer - dt);
      if (this.dashTimer === 0) this.isDashing = false;
    }

    if (this.attackActiveTimer > 0) {
      this.attackActiveTimer = Math.max(0, this.attackActiveTimer - dt);
      this.attackBox.active = this.attackActiveTimer > 0;
    } else {
      this.attackBox.active = false;
    }

    if (this.id === 'p1' && bufferTimer > 0) {
      bufferTimer = Math.max(0, bufferTimer - dt);
      if (this.attackCooldown === 0 && this.hitstun === 0 && bufferedAttack) {
        const nextAtk = bufferedAttack;
        bufferedAttack = null;
        this.attack(nextAtk);
      } else if (bufferTimer === 0) {
        bufferedAttack = null;
      }
    }

    if (this.historyTimer > 0) {
      this.historyTimer = Math.max(0, this.historyTimer - dt);
      if (this.historyTimer === 0) this.inputHistory = [];
    }

    if (this.comboTimer > 0) {
      this.comboTimer = Math.max(0, this.comboTimer - dt);
      if (this.comboTimer === 0) {
        this.comboCount = 0;
        this.updateComboUI();
      }
    }

    if (isRemote) return;

    if (this.isGrounded && !this.attackBox.active && this.hitstun <= 0 && opponent) {
      this.facing = opponent.x >= this.x ? 1 : -1;
    }

    this.vy += GRAVITY * dt;
    this.x += this.vx * dt;
    this.y += this.vy * dt;

    if (!this.isDashing && this.hitstun <= 0) {
      this.vx = 0;
    } else {
      this.vx *= Math.pow(0.85, dt);
    }

    if (this.x < 20) this.x = 20;
    if (this.x + this.width > BASE_WIDTH - 20) this.x = BASE_WIDTH - 20 - this.width;

    if (this.y + this.height >= GROUND_Y) {
      this.y = GROUND_Y - this.height;
      this.vy = 0;
      this.isGrounded = true;
    }
  }

  draw() {
    if (!ctx) return;
    drawCharacterMaqueta(ctx, this.charKey, this.x, this.y, this.width, this.height, this.facing, {
      hitstun: this.hitstun,
      isBlocking: this.isBlocking,
      isCrouching: this.isCrouching,
      isDashing: this.isDashing,
      isKnockedDown: this.isKnockedDown,
      isVictoryPose: this.isVictoryPose,
      isAttacking: this.attackBox.active,
      animTick: this.animTick,
      groundY: GROUND_Y
    });

    if (this.attackBox.active) {
      ctx.save();
      try {
        const box = this.getAttackCoords();
        if (this.attackBox.type === 'mega') {
          ctx.fillStyle = 'rgba(245, 158, 11, 0.88)';
          ctx.fillRect(box.x, box.y, box.width, box.height);
          ctx.strokeStyle = '#fef08a';
          ctx.lineWidth = 3;
          ctx.strokeRect(box.x, box.y, box.width, box.height);
        } else if (this.attackBox.type === 'sp1' || this.attackBox.type === 'sp2') {
          ctx.fillStyle = this.attackBox.type === 'sp1' ? 'rgba(168, 85, 247, 0.82)' : 'rgba(6, 182, 212, 0.82)';
          ctx.fillRect(box.x, box.y, box.width, box.height);
        } else {
          ctx.fillStyle = showHitboxes ? 'rgba(248, 81, 73, 0.72)' : `${this.profile.accent}88`;
          ctx.fillRect(box.x, box.y, box.width, box.height);
        }
      } finally {
        ctx.restore();
      }
    }
  }
}

let p1 = null;
let p2 = null;

// --- CONTROLES TÁCTILES Y TECLADO ---
function bindTouch(id, onStart, onEnd) {
  const btn = document.getElementById(id);
  if (!btn) return;

  let activePointerId = null;

  const handlePress = (e) => {
    if (isPortraitViewport()) return;
    if (e.cancelable) e.preventDefault();
    if (activePointerId !== null && e.pointerId !== undefined && activePointerId !== e.pointerId) return;
    activePointerId = e.pointerId !== undefined ? e.pointerId : 'touch';
    try {
      if (btn.setPointerCapture && e.pointerId !== undefined) {
        btn.setPointerCapture(e.pointerId);
      }
    } catch (_) {}
    btn.classList.add('active');
    onStart();
  };

  const handleRelease = (e) => {
    if (e && activePointerId !== null && activePointerId !== 'touch' && e.pointerId !== undefined && e.pointerId !== activePointerId) {
      return;
    }
    if (e && e.cancelable) e.preventDefault();
    if (btn && activePointerId !== null && activePointerId !== 'touch') {
      try {
        if (btn.hasPointerCapture && btn.hasPointerCapture(activePointerId)) {
          btn.releasePointerCapture(activePointerId);
        }
      } catch (_) {}
    }
    activePointerId = null;
    btn.classList.remove('active');
    if (onEnd) onEnd();
  };

  btn.addEventListener('pointerdown', handlePress, { passive: false });
  btn.addEventListener('pointerup', handleRelease, { passive: false });
  btn.addEventListener('pointercancel', handleRelease, { passive: false });
  btn.addEventListener('lostpointercapture', handleRelease);
}

['nw', 'n', 'ne', 'w', 'e', 'sw', 's', 'se'].forEach((dir) => {
  bindTouch(
    `dir-${dir}`,
    () => {
      setDirectionFlags(dir, true);
      if (dirState.up && p1) p1.jump();
    },
    () => setDirectionFlags(dir, false)
  );
});

bindTouch('btn-dash', () => p1 && p1.dash());
bindTouch('btn-light', () => resolveDirectionalSpecialOrAttack('light'));
bindTouch('btn-kick', () => resolveDirectionalSpecialOrAttack('kick'));
bindTouch('btn-heavy', () => resolveDirectionalSpecialOrAttack('heavy'));
bindTouch('btn-block', () => { if (p1 && !isPortraitViewport()) p1.isBlocking = true; }, () => { if (p1) p1.isBlocking = false; });

window.addEventListener('blur', clearAllDirections);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) clearAllDirections();
});

window.addEventListener('keydown', (e) => {
  if (!p1 || !gameRunning || isPortraitViewport()) return;
  const k = e.key.toLowerCase();
  if (k === 'a' || e.key === 'ArrowLeft') { dirState.left = true; recordDirToken('left'); }
  if (k === 'd' || e.key === 'ArrowRight') { dirState.right = true; recordDirToken('right'); }
  if (k === 's' || e.key === 'ArrowDown') { dirState.down = true; recordDirToken('down'); }
  if (k === 'w' || e.key === 'ArrowUp') { dirState.up = true; p1.jump(); }
  if (k === 'l') p1.isBlocking = true;
  if (k === 'q' || k === 'e' || e.key === 'Control') p1.dash();
  if (k === 'j' || k === 'z' || e.key === 'Enter') { e.preventDefault(); resolveDirectionalSpecialOrAttack('light'); }
  if (k === 'i' || k === 'v') { e.preventDefault(); resolveDirectionalSpecialOrAttack('kick'); }
  if (k === 'k' || k === 'x' || e.key === 'Shift') { e.preventDefault(); resolveDirectionalSpecialOrAttack('heavy'); }
});

window.addEventListener('keyup', (e) => {
  if (!p1) return;
  const k = e.key.toLowerCase();
  if (k === 'a' || e.key === 'ArrowLeft') dirState.left = false;
  if (k === 'd' || e.key === 'ArrowRight') dirState.right = false;
  if (k === 's' || e.key === 'ArrowDown') dirState.down = false;
  if (k === 'w' || e.key === 'ArrowUp') dirState.up = false;
  if (k === 'l') p1.isBlocking = false;
});

function updateAI(dt = 1) {
  if (gameMode === 'online' || !p1 || !p2) return;

  if (gameMode === 'training') {
    p2.isBlocking = dummyBehavior === 'block';
    if (dummyBehavior === 'jump' && p2.isGrounded) p2.jump();
    if (p2.hp < 50) p2.hp = p2.maxHp;
    return;
  }

  if (!roundActive || p2.hitstun > 0) return;

  const dist = Math.abs(p1.x - p2.x);
  const probScale = Math.min(dt, 1.5);

  if (p2.energy >= MEGA_MIN_ENERGY && dist < 170 && Math.random() < 0.05 * probScale) {
    p2.attack('mega');
    return;
  }
  if (p2.energy >= 40 && dist < 140 && Math.random() < 0.04 * probScale) {
    p2.attack('sp2');
    return;
  }
  if (p2.energy >= 25 && dist > 120 && Math.random() < 0.04 * probScale) {
    p2.attack('sp1');
    return;
  }
  if (p1.attackBox.active && dist < 115 && Math.random() < 0.35 * probScale) {
    p2.isBlocking = true;
    return;
  } else {
    p2.isBlocking = false;
  }

  if (dist > 220 && Math.random() < 0.025 * probScale) {
    p2.dash();
  } else if (dist > 85) {
    p2.vx = p1.x > p2.x ? p2.profile.moveSpeed * 0.75 : -p2.profile.moveSpeed * 0.75;
  } else if (Math.random() < 0.055 * probScale) {
    const roll = Math.random();
    if (roll < 0.45) p2.attack('light');
    else if (roll < 0.78) p2.attack('kick');
    else p2.attack('heavy');
  }
}

function checkCombatCollisions() {
  if (!p1 || !p2 || !roundActive) return;
  [
    { attacker: p1, defender: p2 },
    { attacker: p2, defender: p1 }
  ].forEach(({ attacker, defender }) => {
    if (attacker.attackBox.active && !attacker.attackBox.hasHit) {
      const box = attacker.getAttackCoords();
      if (
        box.x < defender.x + defender.width &&
        box.x + box.width > defender.x &&
        box.y < defender.y + defender.height &&
        box.y + box.height > defender.y
      ) {
        attacker.attackBox.hasHit = true;
        const isMegaOrSp = ['mega', 'sp1', 'sp2'].includes(attacker.attackBox.type);
        const comboBonus = isMegaOrSp ? attacker.checkSpecialComboBonus() : 0;
        defender.takeDamage(attacker.attackBox.damage + comboBonus, attacker.facing, isMegaOrSp);
        if (!defender.isDashing || isMegaOrSp) {
          attacker.registerComboHit();
          if (attacker.attackBox.type === 'light') attacker.gainEnergy(12);
          else if (attacker.attackBox.type === 'kick') attacker.gainEnergy(15);
          else if (attacker.attackBox.type === 'heavy') attacker.gainEnergy(19);
        }
      }
    }
  });
}

function updateRoundDotsUI() {
  document.querySelectorAll('#p1-rounds .dot').forEach((d, idx) => d.classList.toggle('won', idx < p1RoundWins));
  document.querySelectorAll('#p2-rounds .dot').forEach((d, idx) => d.classList.toggle('won', idx < p2RoundWins));
}

function showBanner(text, duration = 1100) {
  const banner = document.getElementById('round-banner');
  if (!banner) return;
  banner.textContent = text;
  banner.classList.remove('hidden');
  setTimeout(() => banner.classList.add('hidden'), duration);
}

function createFightersForRound() {
  const isGuest = gameMode === 'online' && onlineRole === 'guest';
  const prevP1Energy = p1 ? p1.energy : 0;
  const prevP2Energy = p2 ? p2.energy : 0;

  p1 = new Fighter({
    id: 'p1',
    x: isGuest ? 620 : 180,
    y: GROUND_Y - 110,
    charKey: selectedP1Char,
    facing: isGuest ? -1 : 1
  });
  p1.isGrounded = true;

  p2 = new Fighter({
    id: 'p2',
    x: isGuest ? 180 : 620,
    y: GROUND_Y - 110,
    charKey: selectedP2Char,
    facing: isGuest ? 1 : -1
  });
  p2.isGrounded = true;

  p1.energy = prevP1Energy;
  p2.energy = prevP2Energy;
  p1.updateComboUI();
  p2.updateComboUI();
}

function initRound(roundNum) {
  clearRoundStartTimeout();
  stopFightAudio();
  currentRound = roundNum;
  roundActive = false;
  matchEndedVisual = false;
  impactSparks = [];
  hideFightImage();
  clearAllDirections();
  dirHistory = [];
  bufferedAttack = null;
  bufferTimer = 0;
  timer = 60;
  const timerEl = document.getElementById('timer');
  if (timerEl) timerEl.textContent = timer;

  createFightersForRound();

  if (gameMode === 'training') {
    roundActive = true;
    return;
  }

  const cfg = ROUND_AUDIO[roundNum] || { durationMs: 1200 };
  const label = roundNum === 3 ? 'FINAL ROUND' : `ROUND ${roundNum}`;
  showBanner(label, cfg.durationMs);
  playRoundAudio(roundNum);

  roundStartTimeout = setTimeout(() => {
    roundStartTimeout = null;
    if (!gameRunning) return;
    showFightImage(700, () => {
      if (gameRunning) roundActive = true;
    });
  }, cfg.durationMs);
}

function handleRoundEnd() {
  if (!roundActive || !p1 || !p2) return;
  clearRoundStartTimeout();
  roundActive = false;
  clearAllDirections();
  hideFightImage();
  stopRoundAudio();
  stopFightAudio();
  playSfx('ko');

  const p1Ratio = p1.hp / p1.maxHp;
  const p2Ratio = p2.hp / p2.maxHp;

  if (p1Ratio >= p2Ratio) {
    p1RoundWins++;
    p2.isKnockedDown = true;
    showBanner('K.O. - RONDA GANADA', 1200);
  } else {
    p2RoundWins++;
    p1.isKnockedDown = true;
    showBanner('K.O. - RONDA PERDIDA', 1200);
  }
  updateRoundDotsUI();

  setTimeout(() => {
    if (!gameRunning) return;
    if (p1RoundWins >= 2 || p2RoundWins >= 2) {
      endMatch();
    } else {
      initRound(currentRound + 1);
    }
  }, 1400);
}

function startGame(mode) {
  stopTitleAnimation();
  ensureAudio();
  applyCanvasRenderScale();
  gameMode = mode;
  p1RoundWins = 0;
  p2RoundWins = 0;
  updateRoundDotsUI();

  document.getElementById('menu-screen')?.classList.add('hidden');
  document.getElementById('select-screen')?.classList.add('hidden');
  document.getElementById('result-screen')?.classList.add('hidden');
  document.getElementById('game-container')?.classList.remove('hidden');

  document.getElementById('training-controls')?.classList.toggle('hidden', mode !== 'training');
  const p2Profile = CHARACTERS[selectedP2Char] || CHARACTERS.chronos;
  const p2NameEl = document.getElementById('p2-name');
  if (p2NameEl) {
    p2NameEl.textContent =
      mode === 'training' ? `DUMMY (${p2Profile.name})` :
      mode === 'online' ? `${onlineOpponentName.toUpperCase()} (${p2Profile.name})` :
      `${p2Profile.name} (${mode === 'ranked' ? 'RANKED' : 'CPU'})`;
  }

  gameRunning = true;
  lastFrameTime = performance.now();
  createFightersForRound();
  initRound(1);
  playStageMusic(selectedStage);

  if (mode === 'online') setupOnlineSync();

  clearInterval(timerInterval);
  timerInterval = setInterval(() => {
    if (!gameRunning || !roundActive || gameMode === 'training' || isPortraitViewport()) return;
    timer--;
    const timerEl = document.getElementById('timer');
    if (timerEl) timerEl.textContent = timer;
    if (timer <= 0) handleRoundEnd();
  }, 1000);

  cancelAnimationFrame(animationId);
  animationId = requestAnimationFrame(loop);
}

function setDummyMode(mode) { dummyBehavior = mode; }
function fillTrainingEnergy() { if (p1) p1.energy = 100; }
function toggleHitboxes() {
  showHitboxes = !showHitboxes;
  const btn = document.getElementById('btn-hitbox');
  if (btn) btn.textContent = `👁️ Hitboxes: ${showHitboxes ? 'ON' : 'OFF'}`;
}

async function endMatch() {
  clearRoundStartTimeout();
  roundActive = false;
  matchEndedVisual = true;
  clearAllDirections();
  hideFightImage();
  stopRoundAudio();
  stopFightAudio();
  if (bgMusic) bgMusic.volume = 0.08;
  clearInterval(timerInterval);

  if (onlineRoomRef) {
    onlineRoomRef.off();
    if (onlineRole === 'host') onlineRoomRef.remove();
    onlineRoomRef = null;
  }

  if (gameMode === 'training') {
    stopStageMusic();
    returnToMenu();
    return;
  }

  const p1Won = p1RoundWins >= 2;
  const winnerChar = p1Won ? p1.profile : p2.profile;
  const loserFighter = p1Won ? p2 : p1;
  const winnerFighter = p1Won ? p1 : p2;

  if (loserFighter) { loserFighter.isKnockedDown = true; loserFighter.isVictoryPose = false; }
  if (winnerFighter) { winnerFighter.isKnockedDown = false; winnerFighter.isVictoryPose = true; }

  playSfx('win');
  showBanner(`GANADOR ${winnerChar.name}`, 1600);

  document.getElementById('result-winner').textContent = `GANADOR ${winnerChar.name}`;
  const resultTitle = document.getElementById('result-title');
  const resultElo = document.getElementById('result-elo');
  resultTitle.textContent = p1Won ? `¡VICTORIA! (${p1RoundWins}-${p2RoundWins})` : `DERROTA (${p1RoundWins}-${p2RoundWins})`;
  resultTitle.style.color = p1Won ? '#3fb950' : '#f85149';

  if (gameMode === 'ranked') {
    const change = p1Won ? +25 : -20;
    playerProfile.elo = Math.max(0, playerProfile.elo + change);
    updateProfileUI();
    await saveMatchResultToCloud(p1Won);
    resultElo.textContent = `${change > 0 ? '+' : ''}${change} ELO (${getRankInfo(playerProfile.elo).name})`;
  } else if (gameMode === 'online') {
    resultElo.textContent = `Duelo 1 VS 1 contra ${onlineOpponentName}`;
  } else {
    resultElo.textContent = 'Partida amistosa VS CPU';
  }

  setTimeout(() => {
    stopStageMusic();
    gameRunning = false;
    cancelAnimationFrame(animationId);
    document.getElementById('result-screen').classList.remove('hidden');
  }, 1700);
}

function returnToMenu() {
  stopPreviewLoop();
  clearRoundStartTimeout();
  clearAllDirections();
  hideFightImage();
  stopStageMusic();
  stopRoundAudio();
  stopFightAudio();
  exitBattleFullscreen();
  gameRunning = false;
  roundActive = false;
  matchEndedVisual = false;
  clearInterval(timerInterval);
  cancelAnimationFrame(animationId);
  if (onlineRoomRef) {
    onlineRoomRef.off();
    if (onlineRole === 'host') onlineRoomRef.remove();
    onlineRoomRef = null;
  }
  document.getElementById('game-container')?.classList.add('hidden');
  document.getElementById('select-screen')?.classList.add('hidden');
  document.getElementById('menu-screen')?.classList.remove('hidden');
  resizeMenuBgCanvas();
  startTitleAnimation(7);
}

function syncHud() {
  if (!p1 || !p2) return;
  const p1HpPct = Math.max(0, (p1.hp / p1.maxHp) * 100);
  const p2HpPct = Math.max(0, (p2.hp / p2.maxHp) * 100);

  const p1HealthEl = document.getElementById('p1-health');
  const p2HealthEl = document.getElementById('p2-health');
  if (p1HealthEl) {
    p1HealthEl.style.width = `${p1HpPct}%`;
    p1HealthEl.style.filter = p1HpPct <= 30 ? 'hue-rotate(-38deg) saturate(1.35)' : 'none';
  }
  if (p2HealthEl) {
    p2HealthEl.style.width = `${p2HpPct}%`;
    p2HealthEl.style.filter = p2HpPct <= 30 ? 'brightness(1.18) saturate(1.3)' : 'none';
  }

  const p1EnergyEl = document.getElementById('p1-energy');
  const p2EnergyEl = document.getElementById('p2-energy');
  if (p1EnergyEl) {
    p1EnergyEl.style.width = `${Math.min(100, Math.max(0, p1.energy))}%`;
    p1EnergyEl.classList.toggle('mega-ready', p1.energy >= MEGA_MIN_ENERGY);
  }
  if (p2EnergyEl) {
    p2EnergyEl.style.width = `${Math.min(100, Math.max(0, p2.energy))}%`;
    p2EnergyEl.classList.toggle('mega-ready', p2.energy >= MEGA_MIN_ENERGY);
  }
}

function loop(now = performance.now()) {
  if (!gameRunning) return;

  try {
    if (!ctx || !canvas) {
      animationId = requestAnimationFrame(loop);
      return;
    }

    const rawElapsed = now - lastFrameTime;
    lastFrameTime = now;
    const dt = Math.min(Math.max(rawElapsed / FRAME_MS, 0.5), 1.35);

    if (!p1 || !p2) {
      createFightersForRound();
    }

    if (dirHistoryDecay > 0) {
      dirHistoryDecay = Math.max(0, dirHistoryDecay - dt);
      if (dirHistoryDecay === 0) dirHistory = [];
    }

    const allowPlayerControl = roundActive && !matchEndedVisual && !isPortraitViewport();
    if (p1 && allowPlayerControl && p1.hitstun <= 0 && !p1.isBlocking && !p1.isDashing) {
      p1.isCrouching = p1.isGrounded && dirState.down;
      if (!p1.isCrouching) {
        if (dirState.left) p1.vx = -p1.profile.moveSpeed;
        if (dirState.right) p1.vx = p1.profile.moveSpeed;
      }
    } else if (p1) {
      p1.isCrouching = false;
    }

    try { updateAI(dt); } catch (_) {}
    try { if (p1) p1.update(p2, false, dt); } catch (_) {}
    try { if (p2) p2.update(p1, gameMode === 'online', dt); } catch (_) {}
    try { checkCombatCollisions(); } catch (_) {}

    if (gameMode === 'online') {
      try { pushMyOnlineState(); } catch (_) {}
    }

    try { syncHud(); } catch (_) {}

    ctx.save();
    try {
      ctx.clearRect(0, 0, BASE_WIDTH, BASE_HEIGHT);
      drawStageBackground(selectedStage, dt);
      if (p1) p1.draw();
      if (p2) p2.draw();
      updateAndDrawSparks(dt);
    } finally {
      ctx.restore();
    }

    if (roundActive && p1 && p2 && (p1.hp <= 0 || p2.hp <= 0)) {
      handleRoundEnd();
    }
  } catch (_) {}

  animationId = requestAnimationFrame(loop);
}