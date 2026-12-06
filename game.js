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

firebase.initializeApp(firebaseConfig);
const auth = firebase.auth();
const db = firebase.firestore();
const rtdb = firebase.database();

const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d', { alpha: false, desynchronized: true });
const previewCanvas = document.getElementById('previewCanvas');
const previewCtx = previewCanvas.getContext('2d');
const menuBgCanvas = document.getElementById('menuBgCanvas');
const menuBgCtx = menuBgCanvas ? menuBgCanvas.getContext('2d', { alpha: false }) : null;

const BASE_WIDTH = 854;
const BASE_HEIGHT = 480;

// --- SISTEMA DE CALIDAD GRÁFICA (BAJA / MEDIA / ALTA) ---
// Pensado para probar en dispositivos de bajos requerimientos como Galaxy A16 5G
const GRAPHICS_PRESETS = {
  low: {
    id: 'low',
    label: 'Baja',
    renderScale: 0.75,
    menuScale: 0.65,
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
  if (!document.getElementById('menu-screen').classList.contains('hidden')) {
    drawMenuFrenzyBackground(1);
  }
}

// --- PANTALLA COMPLETA AL INICIAR COMBATE O SELECCIÓN (NO EN CADA TOQUE) ---
function requestAutoFullscreen() {
  const elem = document.documentElement;
  if (document.fullscreenElement || document.webkitFullscreenElement) return;
  try {
    if (elem.requestFullscreen) {
      const p = elem.requestFullscreen();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } else if (elem.webkitRequestFullscreen) {
      elem.webkitRequestFullscreen();
    }
  } catch (_) {}
}

// --- ANIMACIÓN DE FONDO FRENÉTICO DE BASE PARA EL MENÚ INICIAL ---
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

  const bgGrad = menuBgCtx.createLinearGradient(0, 0, w, h);
  bgGrad.addColorStop(0, '#070b19');
  bgGrad.addColorStop(0.5, '#130c2e');
  bgGrad.addColorStop(1, '#081224');
  menuBgCtx.fillStyle = bgGrad;
  menuBgCtx.fillRect(0, 0, w, h);

  const pulse = 0.5 + 0.5 * Math.sin(menuBgTick * 0.08);
  const arenaGrad = menuBgCtx.createRadialGradient(w * 0.5, h * 0.56, 20, w * 0.5, h * 0.56, w * 0.45);
  arenaGrad.addColorStop(0, `rgba(0, 242, 254, ${0.12 + pulse * 0.08})`);
  arenaGrad.addColorStop(0.55, `rgba(236, 72, 153, ${0.07 + pulse * 0.05})`);
  arenaGrad.addColorStop(1, 'rgba(5, 8, 17, 0)');
  menuBgCtx.fillStyle = arenaGrad;
  menuBgCtx.fillRect(0, 0, w, h);

  const activeLines = speedLines.slice(0, gfx.speedLineCount);
  menuBgCtx.save();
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
  menuBgCtx.restore();

  const floorTop = h * 0.72;
  if (gfx.drawMenuGrid) {
    menuBgCtx.save();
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
    menuBgCtx.restore();
  }

  const bobL = Math.sin(menuBgTick * 0.14) * 7;
  const bobR = Math.cos(menuBgTick * 0.14) * 7;
  const surge = Math.sin(menuBgTick * 0.09) * 18;
  const baseGround = h * 0.77;

  menuBgCtx.save();
  menuBgCtx.globalAlpha = 0.24;

  const lx = w * 0.24 + surge;
  const ly = baseGround + bobL;
  menuBgCtx.fillStyle = '#38bdf8';
  menuBgCtx.fillRect(lx - 18, ly - 95, 36, 58);
  menuBgCtx.beginPath();
  menuBgCtx.arc(lx, ly - 108, 15, 0, Math.PI * 2);
  menuBgCtx.fill();
  menuBgCtx.fillRect(lx + 14, ly - 80, 32, 10);

  const rx = w * 0.76 - surge;
  const ry = baseGround + bobR;
  menuBgCtx.fillStyle = '#f472b6';
  menuBgCtx.fillRect(rx - 18, ry - 95, 36, 58);
  menuBgCtx.beginPath();
  menuBgCtx.arc(rx, ry - 108, 15, 0, Math.PI * 2);
  menuBgCtx.fill();
  menuBgCtx.fillRect(rx - 46, ry - 80, 32, 10);

  if (gfx.drawStageDetails) {
    menuBgCtx.strokeStyle = '#facc15';
    menuBgCtx.lineWidth = 3;
    menuBgCtx.beginPath();
    menuBgCtx.arc(w * 0.5, baseGround - 72, 18 + pulse * 14, 0, Math.PI * 2);
    menuBgCtx.stroke();
  }
  menuBgCtx.restore();
}

function startMenuBgLoop() {
  if (!menuBgCanvas || menuBgAnimId) return;
  updateGraphicsButtonsUI();
  applyCanvasRenderScale();
  resizeMenuBgCanvas();
  lastMenuBgTime = performance.now();

  function tickMenuBg(now) {
    if (!gameRunning && !document.getElementById('menu-screen').classList.contains('hidden')) {
      const elapsed = Math.min(now - lastMenuBgTime, 50);
      lastMenuBgTime = now;
      drawMenuFrenzyBackground(elapsed / (1000 / 60));
    } else {
      lastMenuBgTime = now;
    }
    menuBgAnimId = requestAnimationFrame(tickMenuBg);
  }
  menuBgAnimId = requestAnimationFrame(tickMenuBg);
}

window.addEventListener('resize', resizeMenuBgCanvas);
startMenuBgLoop();

// --- MÚSICA POR ESCENARIO (CARPETA audio/) Y SONIDOS DE ROUND (CARPETA sonidos_rounds/) ---
const STAGE_MUSIC = {
  core: 'audio/stage_core.mp3',
  neon: 'audio/stage_neon.mp3',
  solar: 'audio/stage_solar.mp3',
  abyss: 'audio/stage_abyss.mp3'
};

const ROUND_AUDIO = {
  1: { src: 'sonidos_rounds/ROUND_1.mp3', durationMs: 3000 },
  2: { src: 'sonidos_rounds/ROUND_2.mp3', durationMs: 3000 },
  3: { src: 'sonidos_rounds/FINAL_ROUND.mp3', durationMs: 2000 }
};

let bgMusic = null;
let currentMusicStage = null;
let activeRoundAudio = null;

function playStageMusic(stageId) {
  stopStageMusic();
  if (!soundEnabled) return;

  const src = STAGE_MUSIC[stageId];
  if (!src) return;

  currentMusicStage = stageId;
  bgMusic = new Audio(src);
  bgMusic.loop = true;
  bgMusic.volume = 0.24;
  bgMusic.preload = 'none';
  bgMusic.play().catch(() => {});
}

function stopStageMusic() {
  if (bgMusic) {
    bgMusic.pause();
    bgMusic.currentTime = 0;
    bgMusic = null;
  }
  currentMusicStage = null;
}

function stopRoundAudio() {
  if (activeRoundAudio) {
    activeRoundAudio.pause();
    activeRoundAudio.currentTime = 0;
    activeRoundAudio = null;
  }
}

function playRoundAudio(roundNum) {
  stopRoundAudio();
  if (!soundEnabled) return;
  ensureAudio();

  const cfg = ROUND_AUDIO[roundNum];
  if (!cfg || !cfg.src) return;

  const sfx = new Audio();
  sfx.preload = 'auto';
  sfx.volume = 0.72;
  sfx.src = cfg.src;
  activeRoundAudio = sfx;
  sfx.play().catch(() => {});
}

// --- IMAGEN PNG DE FIGHT ANTES DE INICIAR LA PELEA ---
let fightImgTimeout = null;

function hideFightImage() {
  if (fightImgTimeout) {
    clearTimeout(fightImgTimeout);
    fightImgTimeout = null;
  }
  const img = document.getElementById('fight-banner-img');
  if (img) {
    img.classList.remove('show');
    img.classList.add('hidden');
  }
}

function showFightImage(duration = 700, onDone) {
  hideFightImage();
  const img = document.getElementById('fight-banner-img');
  if (!img) {
    if (onDone) onDone();
    return;
  }
  img.classList.remove('hidden');
  requestAnimationFrame(() => img.classList.add('show'));

  fightImgTimeout = setTimeout(() => {
    hideFightImage();
    if (gameRunning && onDone) onDone();
  }, duration);
}

// --- MOTOR DE SONIDO DE PELEA (WEB AUDIO API) ---
let soundEnabled = true;
let audioCtx = null;

function ensureAudio() {
  if (!soundEnabled) return null;
  if (!audioCtx) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (AudioContextClass) audioCtx = new AudioContextClass();
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playSfx(type) {
  const ac = ensureAudio();
  if (!ac) return;
  const now = ac.currentTime;

  if (type === 'win') {
    const notes = [440, 554.37, 659.25, 880];
    notes.forEach((freq, idx) => {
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

  if (type === 'light') {
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.08);
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.start(now);
    osc.stop(now + 0.085);
  } else if (type === 'kick') {
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(260, now);
    osc.frequency.exponentialRampToValueAtTime(85, now + 0.12);
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.start(now);
    osc.stop(now + 0.125);
  } else if (type === 'heavy') {
    osc.type = 'square';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(55, now + 0.18);
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.start(now);
    osc.stop(now + 0.19);
  } else if (type === 'dash') {
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(540, now + 0.09);
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.start(now);
    osc.stop(now + 0.095);
  } else if (type === 'block') {
    osc.type = 'square';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(280, now + 0.07);
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.start(now);
    osc.stop(now + 0.075);
  } else if (type === 'sp1') {
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(480, now);
    osc.frequency.exponentialRampToValueAtTime(160, now + 0.22);
    gain.gain.setValueAtTime(0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.start(now);
    osc.stop(now + 0.23);
  } else if (type === 'sp2') {
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(180, now);
    osc.frequency.exponentialRampToValueAtTime(660, now + 0.24);
    gain.gain.setValueAtTime(0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.start(now);
    osc.stop(now + 0.25);
  } else if (type === 'mega') {
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.linearRampToValueAtTime(780, now + 0.16);
    osc.frequency.exponentialRampToValueAtTime(65, now + 0.42);
    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    osc.start(now);
    osc.stop(now + 0.43);
  } else if (type === 'ko') {
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.48);
    gain.gain.setValueAtTime(0.26, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    osc.start(now);
    osc.stop(now + 0.5);
  }
}

function toggleSound() {
  soundEnabled = !soundEnabled;
  document.getElementById('btn-sound').textContent = `🔊 Audio: ${soundEnabled ? 'ON' : 'OFF'}`;
  if (soundEnabled) {
    ensureAudio();
    if (gameRunning && selectedStage) playStageMusic(selectedStage);
  } else {
    stopStageMusic();
    stopRoundAudio();
  }
}

// --- ROSTER DE 4 PERSONAJES ---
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
    dashSpeed: 18,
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
    moveSpeed: 7.6,
    dashSpeed: 21,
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
    moveSpeed: 5.0,
    dashSpeed: 15,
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
    dashSpeed: 19.5,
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

// --- 4 ESCENARIOS DE PELEA ---
const STAGES = [
  { id: 'core', name: 'Núcleo Chronos', tag: '⚡' },
  { id: 'neon', name: 'Azotea Neón', tag: '🌃' },
  { id: 'solar', name: 'Templo Solar', tag: '☀️' },
  { id: 'abyss', name: 'Forja Abismal', tag: '🔥' }
];

// --- CONFIGURACIÓN DE RANGOS (6 NIVELES) ---
const RANKS = [
  { name: 'BRONCE', min: 0, color: '#cd7f32' },
  { name: 'PLATA', min: 1000, color: '#a8b2bd' },
  { name: 'ORO', min: 1400, color: '#eab308' },
  { name: 'PLATINO', min: 1800, color: '#06b6d4' },
  { name: 'DIAMANTE', min: 2200, color: '#3b82f6' },
  { name: 'GRAN MASTER', min: 2600, color: '#ef4444' }
];

const DEFAULT_LOCAL_STATS = {
  nickname: 'Invitado',
  customNicknameSet: false,
  elo: parseInt(localStorage.getItem('arena_elo')) || 850,
  wins: parseInt(localStorage.getItem('arena_wins')) || 0,
  losses: parseInt(localStorage.getItem('arena_losses')) || 0,
  currentStreak: parseInt(localStorage.getItem('arena_streak')) || 0,
  bestStreak: parseInt(localStorage.getItem('arena_best_streak')) || 0,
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
  if (!impactSparks.length) return;
  ctx.save();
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
  ctx.restore();
}

function getRankInfo(elo) {
  let current = RANKS[0];
  for (let r of RANKS) {
    if (elo >= r.min) current = r;
  }
  return current;
}

function formatCreatedDate(rawDate) {
  if (!rawDate) return 'No disponible';
  const dateObj = rawDate.toDate ? rawDate.toDate() : new Date(rawDate);
  if (isNaN(dateObj.getTime())) return 'No disponible';
  return dateObj.toLocaleDateString('es-CL', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
}

function getDisplayNickname() {
  if (playerProfile.customNicknameSet && playerProfile.nickname) {
    return playerProfile.nickname;
  }
  return currentUser ? 'Sin nickname' : 'Invitado';
}

function updateProfileUI() {
  const rank = getRankInfo(playerProfile.elo);
  const displayName = getDisplayNickname();

  const badge = document.getElementById('player-rank');
  badge.textContent = `${rank.name} • ${playerProfile.elo} ELO`;
  badge.style.background = rank.color;

  document.getElementById('hud-rank').textContent = `[${rank.name}]`;
  document.getElementById('player-name').textContent = currentUser
    ? `${displayName} • ${currentUser.email}`
    : `${displayName} • Crea tu nickname en Perfil`;
  document.getElementById('p1-label').textContent = displayName.toUpperCase();
}
updateProfileUI();

// --- PERFIL Y NICKNAME ---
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
  nickInput.placeholder = currentUser
    ? 'Escribe tu nickname (3-16 caracteres)'
    : 'Elige tu nickname local';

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

  if (currentUser) {
    try {
      await db.collection('players').doc(currentUser.uid).set({
        name: raw,
        nickname: raw,
        customNicknameSet: true,
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
      }, { merge: true });
      statusEl.style.color = '#3fb950';
      statusEl.textContent = '✓ Nickname guardado en tu perfil y ranking.';
    } catch (err) {
      statusEl.style.color = '#eab308';
      statusEl.textContent = `Guardado local; error en nube: ${err.message}`;
    }
  } else {
    statusEl.style.color = '#3fb950';
    statusEl.textContent = '✓ Nickname actualizado en este dispositivo.';
  }
}

// --- AUTENTICACIÓN CON GMAIL Y FIRESTORE ---
function loginWithGoogle() {
  ensureAudio();
  const provider = new firebase.auth.GoogleAuthProvider();
  auth.signInWithPopup(provider).catch((err) => {
    alert('Error al iniciar sesión con Gmail: ' + err.message);
  });
}

function logoutGoogle() {
  auth.signOut();
}

auth.onAuthStateChanged(async (user) => {
  currentUser = user;
  if (user) {
    document.getElementById('btn-login').classList.add('hidden');
    document.getElementById('btn-logout').classList.remove('hidden');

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

      if (!data.createdAt) {
        await userRef.set({ createdAt: firebase.firestore.FieldValue.serverTimestamp() }, { merge: true });
      }
    } else {
      const savedLocalNick = localStorage.getItem('arena_nickname');
      const useLocalNick = Boolean(savedLocalNick && savedLocalNick.trim().length >= 3);
      playerProfile.customNicknameSet = useLocalNick;
      playerProfile.nickname = useLocalNick ? savedLocalNick.trim() : '';
      playerProfile.elo = 850;
      playerProfile.wins = 0;
      playerProfile.losses = 0;
      playerProfile.currentStreak = 0;
      playerProfile.bestStreak = 0;
      playerProfile.createdAt = new Date().toISOString();

      await userRef.set({
        name: useLocalNick ? playerProfile.nickname : 'Sin nickname',
        nickname: playerProfile.nickname,
        customNicknameSet: useLocalNick,
        email: user.email,
        elo: playerProfile.elo,
        rank: getRankInfo(playerProfile.elo).name,
        wins: 0,
        losses: 0,
        currentStreak: 0,
        bestStreak: 0,
        createdAt: firebase.firestore.FieldValue.serverTimestamp(),
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
      });
    }
  } else {
    document.getElementById('btn-login').classList.remove('hidden');
    document.getElementById('btn-logout').classList.add('hidden');
    const localNick = localStorage.getItem('arena_nickname');
    playerProfile = {
      nickname: localNick || 'Invitado',
      customNicknameSet: Boolean(localNick),
      elo: parseInt(localStorage.getItem('arena_elo')) || 850,
      wins: parseInt(localStorage.getItem('arena_wins')) || 0,
      losses: parseInt(localStorage.getItem('arena_losses')) || 0,
      currentStreak: parseInt(localStorage.getItem('arena_streak')) || 0,
      bestStreak: parseInt(localStorage.getItem('arena_best_streak')) || 0,
      createdAt: localStorage.getItem('arena_created_at') || new Date().toISOString()
    };
  }
  updateProfileUI();
});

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

  if (!currentUser) return;

  const userRef = db.collection('players').doc(currentUser.uid);
  const labelName = getDisplayNickname();

  await userRef.set({
    name: labelName,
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
}

// --- TABLA DE RANKING GLOBAL ---
async function openLeaderboard() {
  document.getElementById('leaderboard-modal').classList.remove('hidden');
  const listEl = document.getElementById('leaderboard-list');
  listEl.innerHTML = 'Cargando clasificación...';

  try {
    const snap = await db.collection('players').orderBy('elo', 'desc').limit(10).get();
    if (snap.empty) {
      listEl.innerHTML = '<p>Aún no hay jugadores registrados en el ranking.</p>';
      return;
    }
    let html = '';
    let pos = 1;
    snap.forEach((doc) => {
      const p = doc.data();
      const r = getRankInfo(p.elo);
      const shownName = (p.customNicknameSet && p.nickname) ? p.nickname : (p.name || 'Luchador');
      html += `
        <div class="lb-row">
          <span><strong>#${pos}</strong> ${shownName}</span>
          <span style="color:${r.color}; font-weight:bold;">${r.name} (${p.elo})</span>
        </div>`;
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

// --- MAQUETA DE SPRITE REUTILIZABLE (CON CAÍDA DERROTA Y POSE VICTORIA) ---
function drawCharacterMaqueta(targetCtx, charKey, x, y, w, h, facing, options = {}) {
  const gfx = getGfx();
  const char = CHARACTERS[charKey] || CHARACTERS.chronos;
  const {
    hitstun = 0,
    isBlocking = false,
    isCrouching = false,
    isDashing = false,
    isKnockedDown = false,
    isVictoryPose = false,
    animTick = 0
  } = options;

  targetCtx.save();

  if (options.groundY && gfx.drawCharacterDetails) {
    targetCtx.fillStyle = 'rgba(0, 0, 0, 0.42)';
    targetCtx.beginPath();
    targetCtx.ellipse(x + w / 2, options.groundY + 2, w * 0.56, 7, 0, 0, Math.PI * 2);
    targetCtx.fill();
  }

  if (isKnockedDown) {
    const groundY = options.groundY || (y + h);
    targetCtx.translate(x + w / 2, groundY - 12);
    targetCtx.rotate(facing === 1 ? -Math.PI / 2.15 : Math.PI / 2.15);
    targetCtx.fillStyle = '#374151';
    targetCtx.fillRect(-w / 2, -h + 12, w, h);
    targetCtx.fillStyle = char.color;
    targetCtx.fillRect(-w / 2 + 4, -h + 36, w - 8, h - 56);
    targetCtx.fillRect(-w / 2 + 9, -h + 12, w - 18, 24);
    targetCtx.restore();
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

  targetCtx.restore();
}

// --- PANTALLA DE SELECCIÓN (PERSONAJES + MOVELIST + 4 ESCENARIOS) ---
function openSelectScreen(mode) {
  ensureAudio();
  requestAutoFullscreen();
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
  selectedP2Char = keys[Math.floor(Math.random() * keys.length)];

  renderRoster();
  renderStages();
  updateDetailPanel();
  startPreviewLoop();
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
}

function renderRoster() {
  const grid = document.getElementById('roster-grid');
  grid.innerHTML = '';

  Object.values(CHARACTERS).forEach((char) => {
    const btn = document.createElement('button');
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
  let html = `
    <div class="move-item special-row">
      <span class="move-title">🔮 ${char.sp1Name}</span>
      <span class="move-input">${char.sp1Input}</span>
    </div>
    <div class="move-item special-row">
      <span class="move-title">🌪️ ${char.sp2Name}</span>
      <span class="move-input">${char.sp2Input}</span>
    </div>
    <div class="move-item mega-row">
      <span class="move-title">🌟 ${char.megaName}</span>
      <span class="move-input">${char.megaInput}</span>
    </div>
  `;

  char.combos.forEach((c, idx) => {
    const seqText = c.seq.map((step) => MOVE_LABELS[step] || step).join(' → ');
    html += `
      <div class="move-item">
        <span class="move-title">C${idx + 1}: ${c.name} (+${c.bonusDmg})</span>
        <span class="move-input">${seqText}</span>
      </div>
    `;
  });

  container.innerHTML = html;
}

function renderStages() {
  const stageGrid = document.getElementById('stage-grid');
  stageGrid.innerHTML = '';

  STAGES.forEach((st) => {
    const btn = document.createElement('button');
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
  const char = CHARACTERS[selectedP1Char];
  document.getElementById('preview-name').textContent = char.name;
  document.getElementById('preview-name').style.color = char.accent;
  document.getElementById('preview-role').textContent = `${char.role} • HP ${char.maxHp}`;
  document.getElementById('preview-bio').textContent = char.bio;

  document.getElementById('stat-spd').style.width = `${char.stats.spd}%`;
  document.getElementById('stat-atk').style.width = `${char.stats.atk}%`;
  document.getElementById('stat-def').style.width = `${char.stats.def}%`;

  renderMovelist(char);
}

let previewTick = 0;
function startPreviewLoop() {
  stopPreviewLoop();
  function drawPreview() {
    previewTick++;
    previewCtx.clearRect(0, 0, previewCanvas.width, previewCanvas.height);
    previewCtx.fillStyle = '#1f2937';
    previewCtx.fillRect(15, 148, 140, 4);

    drawCharacterMaqueta(previewCtx, selectedP1Char, 58, 36, 54, 112, 1, {
      animTick: previewTick
    });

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
  requestAutoFullscreen();
  document.getElementById('select-screen').classList.add('hidden');

  if (pendingMode === 'online' && onlineRoomRef) {
    const myKey = onlineRole === 'host' ? 'host' : 'guest';
    onlineRoomRef.child(myKey).update({
      char: selectedP1Char,
      ready: true
    });
    if (onlineRole === 'host') {
      onlineRoomRef.update({ stage: selectedStage });
    }
    showBanner('ESPERANDO RIVAL...', 2500);
    document.getElementById('game-container').classList.remove('hidden');
    return;
  }

  startGame(pendingMode);
}

// --- 4 ESCENARIOS ESTILO ANIME DE PELEA + DETECCIÓN AUTOMÁTICA DE EXTENSIÓN ---
const stageBgImages = {
  core: null,
  neon: null,
  solar: null,
  abyss: null
};

const STAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'jfif'];

function loadStageSprite(stageId, extIndex = 0) {
  if (extIndex >= STAGE_EXTENSIONS.length) return;
  const ext = STAGE_EXTENSIONS[extIndex];
  const candidatePath = `imagenes/stages/${stageId}.${ext}`;
  const img = new Image();

  img.onload = () => {
    if (img.naturalWidth > 0) {
      stageBgImages[stageId] = img;
    }
  };

  img.onerror = () => {
    loadStageSprite(stageId, extIndex + 1);
  };

  img.src = candidatePath;
}

['core', 'neon', 'solar', 'abyss'].forEach((id) => loadStageSprite(id, 0));

let stageTick = 0;

function drawStageBackground(stageId, dtScale = 1) {
  const gfx = getGfx();
  stageTick += dtScale;
  const w = BASE_WIDTH;
  const h = BASE_HEIGHT;

  const customImg = stageBgImages[stageId];
  if (customImg && customImg.complete && customImg.naturalWidth > 0) {
    ctx.drawImage(customImg, 0, 0, w, h);
    return;
  }

  if (stageId === 'neon') {
    const sky = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
    sky.addColorStop(0, '#060514');
    sky.addColorStop(0.55, '#190c38');
    sky.addColorStop(1, '#311052');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, GROUND_Y);

    if (gfx.drawStageDetails) {
      const pulse = 0.65 + 0.35 * Math.sin(stageTick * 0.06);
      ctx.strokeStyle = `rgba(236, 72, 153, ${0.22 * pulse})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(w * 0.5, 215, 105, 0, Math.PI * 2);
      ctx.stroke();

      const towers = [
        { x: 25, w: 68, h: 155, accent: '#00f2fe' },
        { x: 112, w: 84, h: 195, accent: '#ec4899' },
        { x: 215, w: 62, h: 130, accent: '#38bdf8' },
        { x: 565, w: 72, h: 145, accent: '#ec4899' },
        { x: 655, w: 92, h: 205, accent: '#00f2fe' },
        { x: 762, w: 66, h: 160, accent: '#f472b6' }
      ];
      towers.forEach((t) => {
        ctx.fillStyle = '#0b081d';
        ctx.fillRect(t.x, GROUND_Y - t.h, t.w, t.h);
        ctx.fillStyle = t.accent;
        ctx.globalAlpha = 0.45;
        ctx.fillRect(t.x + 6, GROUND_Y - t.h + 14, 3, t.h - 24);
        ctx.globalAlpha = 1;
      });
    }

    ctx.fillStyle = '#120d26';
    ctx.fillRect(0, GROUND_Y, w, h - GROUND_Y);
    ctx.fillStyle = '#ec4899';
    ctx.fillRect(0, GROUND_Y, w, 3);
    return;
  }

  if (stageId === 'solar') {
    const sky = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
    sky.addColorStop(0, '#140c08');
    sky.addColorStop(0.55, '#3d1b0c');
    sky.addColorStop(1, '#7c2d12');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, GROUND_Y);

    if (gfx.drawStageDetails) {
      const aura = 0.7 + 0.3 * Math.cos(stageTick * 0.05);
      const sunGrad = ctx.createRadialGradient(w * 0.5, 200, 10, w * 0.5, 200, 130);
      sunGrad.addColorStop(0, `rgba(250, 204, 21, ${0.34 * aura})`);
      sunGrad.addColorStop(1, 'rgba(250, 204, 21, 0)');
      ctx.fillStyle = sunGrad;
      ctx.fillRect(0, 60, w, 280);

      [70, 185, 620, 735].forEach((px, idx) => {
        const ph = idx % 2 === 0 ? 185 : 140;
        ctx.fillStyle = '#241108';
        ctx.fillRect(px, GROUND_Y - ph, 38, ph);
        ctx.fillStyle = 'rgba(250, 204, 21, 0.35)';
        ctx.fillRect(px + 17, GROUND_Y - ph + 16, 4, ph - 28);
      });
    }

    ctx.fillStyle = '#2a1308';
    ctx.fillRect(0, GROUND_Y, w, h - GROUND_Y);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(0, GROUND_Y, w, 3);
    return;
  }

  if (stageId === 'abyss') {
    const sky = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
    sky.addColorStop(0, '#0b0509');
    sky.addColorStop(0.55, '#2b0b14');
    sky.addColorStop(1, '#58111a');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, GROUND_Y);

    if (gfx.drawStageDetails) {
      ctx.strokeStyle = 'rgba(251, 146, 60, 0.35)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(120, 110);
      ctx.lineTo(240, 215);
      ctx.lineTo(195, 290);
      ctx.moveTo(730, 105);
      ctx.lineTo(610, 205);
      ctx.lineTo(655, 285);
      ctx.stroke();

      ctx.fillStyle = '#18070b';
      ctx.beginPath();
      ctx.moveTo(0, GROUND_Y);
      ctx.lineTo(0, 250);
      ctx.lineTo(110, 210);
      ctx.lineTo(210, GROUND_Y);
      ctx.lineTo(640, GROUND_Y);
      ctx.lineTo(745, 205);
      ctx.lineTo(w, 245);
      ctx.lineTo(w, GROUND_Y);
      ctx.closePath();
      ctx.fill();
    }

    ctx.fillStyle = '#1f080c';
    ctx.fillRect(0, GROUND_Y, w, h - GROUND_Y);
    ctx.fillStyle = '#fb923c';
    ctx.fillRect(0, GROUND_Y, w, 3);
    return;
  }

  const sky = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
  sky.addColorStop(0, '#07101f');
  sky.addColorStop(0.6, '#0d223b');
  sky.addColorStop(1, '#143659');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, GROUND_Y);

  if (gfx.drawStageDetails) {
    const ringPulse = 1 + 0.04 * Math.sin(stageTick * 0.07);
    ctx.strokeStyle = 'rgba(0, 242, 254, 0.32)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(w * 0.5, 235, 78 * ringPulse, 0, Math.PI * 2);
    ctx.stroke();

    [45, 145, 665, 765].forEach((bx, i) => {
      const bh = i % 2 === 0 ? 170 : 125;
      ctx.fillStyle = '#091526';
      ctx.fillRect(bx, GROUND_Y - bh, 44, bh);
      ctx.fillStyle = 'rgba(0, 242, 254, 0.35)';
      ctx.fillRect(bx + 10, GROUND_Y - bh + 18, 4, bh - 30);
    });
  }

  ctx.fillStyle = '#0e1726';
  ctx.fillRect(0, GROUND_Y, w, h - GROUND_Y);
  ctx.fillStyle = '#00f2fe';
  ctx.fillRect(0, GROUND_Y, w, 3);
}

// --- MODO 1 VS 1 ONLINE (REALTIME DATABASE) ---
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

    onlineRoomRef.on('value', (roomSnap) => {
      const d = roomSnap.val();
      if (!d) return;
      if (d.host?.ready && d.guest?.ready && !gameRunning) {
        selectedStage = d.stage || 'core';
        selectedP1Char = d.guest.char || 'chronos';
        selectedP2Char = d.host.char || 'valkiria';
        document.getElementById('select-screen').classList.add('hidden');
        startGame('online');
      }
    });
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
    p2.isBlocking = enemy.blocking;
    p2.isCrouching = enemy.crouching || false;
    p2.energy = enemy.energy || 0;
    p2.isDashing = enemy.dashing || false;
    if (enemy.attacking && !p2.attackBox.active) {
      p2.attack(enemy.attackType || 'light', true);
    }
  });
}

function pushMyOnlineState() {
  if (!onlineRoomRef || !p1) return;
  const now = performance.now();
  if (now - lastSyncTime < 65) return;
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

// --- VARIABLES DEL MOTOR Y RONDAS ---
const GRAVITY = 0.75;
const GROUND_Y = 410;
const MEGA_MIN_ENERGY = 70;
const FRAME_MS = 1000 / 60;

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

const hudCache = {
  p1HpPct: -1,
  p2HpPct: -1,
  p1Low: null,
  p2Low: null,
  p1En: -1,
  p2En: -1,
  p1Mega: null,
  p2Mega: null
};

function resetHudCache() {
  hudCache.p1HpPct = -1;
  hudCache.p2HpPct = -1;
  hudCache.p1Low = null;
  hudCache.p2Low = null;
  hudCache.p1En = -1;
  hudCache.p2En = -1;
  hudCache.p1Mega = null;
  hudCache.p2Mega = null;
}

// --- DIRECCIONES DE 8 VÍAS + HISTORIAL DIRECCIONAL PARA PODERES/MEGA ---
const dirState = {
  up: false,
  down: false,
  left: false,
  right: false
};

let dirHistory = [];
let dirHistoryDecay = 0;
let bufferedAttack = null;
let bufferTimer = 0;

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

  if (!active) return;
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
  if (!p1 || !roundActive) return;

  const forwardToken = p1.facing === 1 ? 'right' : 'left';
  const backToken = p1.facing === 1 ? 'left' : 'right';

  if (
    (baseAttackType === 'heavy' || baseAttackType === 'kick') &&
    p1.energy >= MEGA_MIN_ENERGY &&
    endsWithPattern(['down', forwardToken, 'down', forwardToken])
  ) {
    dirHistory = [];
    p1.attack('mega');
    return;
  }

  if (
    (baseAttackType === 'light' || baseAttackType === 'kick') &&
    p1.energy >= 25 &&
    endsWithPattern(['down', forwardToken])
  ) {
    dirHistory = [];
    p1.attack('sp1');
    return;
  }

  if (
    (baseAttackType === 'heavy' || baseAttackType === 'kick') &&
    p1.energy >= 40 &&
    endsWithPattern(['down', backToken])
  ) {
    dirHistory = [];
    p1.attack('sp2');
    return;
  }

  p1.attack(baseAttackType);
}

// --- CLASE LUCHADOR (DURACIÓN DE GOLPES Y DASH BASADA EN FRAMES/DT) ---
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
        const matched = seq.every((step, i) => tail[i] === step);
        if (matched) {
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
    if (!roundActive || this.dashCooldown > 0 || this.hitstun > 0 || this.isBlocking) return;
    this.isDashing = true;
    this.dashTimer = 9;
    this.dashCooldown = 40;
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
    if (!roundActive && !forceRemote) return;
    if (!forceRemote && (this.attackCooldown > 0 || this.hitstun > 0 || this.isBlocking)) {
      if (!forceRemote && this.attackCooldown > 0 && this.attackCooldown <= 8) {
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
      this.attackCooldown = 48;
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
      this.attackActiveTimer = 13;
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
      this.attackActiveTimer = 14;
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
      this.attackActiveTimer = 10;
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
      this.attackActiveTimer = 8;
      playSfx('light');
    } else {
      this.recordMove('heavy');
      this.attackBox.type = 'heavy';
      this.attackBox.width = 84;
      this.attackBox.height = 45;
      this.attackBox.damage = this.profile.heavyDmg;
      this.attackCooldown = 28;
      this.attackActiveTimer = 12;
      playSfx('heavy');
    }
  }

  jump() {
    if (!roundActive) return;
    if (this.isGrounded && this.hitstun <= 0 && !this.isBlocking) {
      this.vy = -16;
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
    this.hitstun = isSuperOrMega ? 20 : 12;
    this.vx = knockbackDir * (isSuperOrMega ? 13 : 7.5);
    this.vy = isSuperOrMega ? -6.5 : -3.5;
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

    if (matchEndedVisual) {
      this.vy += GRAVITY * dt;
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      this.vx *= Math.pow(0.8, dt);
      if (this.x < 20) this.x = 20;
      if (this.x + this.width > BASE_WIDTH - 20) this.x = BASE_WIDTH - 20 - this.width;
      if (this.y + this.height >= GROUND_Y) {
        this.y = GROUND_Y - this.height;
        this.vy = 0;
        this.isGrounded = true;
      }
      return;
    }

    if (isRemote) return;

    if (this.isGrounded && !this.attackBox.active && this.hitstun <= 0) {
      this.facing = opponent.x >= this.x ? 1 : -1;
    }

    this.vy += GRAVITY * dt;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.vx *= Math.pow(this.isDashing ? 0.92 : 0.82, dt);

    if (this.x < 20) this.x = 20;
    if (this.x + this.width > BASE_WIDTH - 20) this.x = BASE_WIDTH - 20 - this.width;

    if (this.y + this.height >= GROUND_Y) {
      this.y = GROUND_Y - this.height;
      this.vy = 0;
      this.isGrounded = true;
    }
  }

  draw() {
    drawCharacterMaqueta(ctx, this.charKey, this.x, this.y, this.width, this.height, this.facing, {
      hitstun: this.hitstun,
      isBlocking: this.isBlocking,
      isCrouching: this.isCrouching,
      isDashing: this.isDashing,
      isKnockedDown: this.isKnockedDown,
      isVictoryPose: this.isVictoryPose,
      animTick: this.animTick,
      groundY: GROUND_Y
    });

    if (this.attackBox.active) {
      const box = this.getAttackCoords();
      if (this.attackBox.type === 'mega') {
        ctx.fillStyle = 'rgba(245, 158, 11, 0.88)';
        ctx.fillRect(box.x, box.y, box.width, box.height);
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 3;
        ctx.strokeRect(box.x, box.y, box.width, box.height);
      } else if (this.attackBox.type === 'sp1' || this.attackBox.type === 'sp2') {
        ctx.fillStyle = this.attackBox.type === 'sp1'
          ? 'rgba(168, 85, 247, 0.82)'
          : 'rgba(6, 182, 212, 0.82)';
        ctx.fillRect(box.x, box.y, box.width, box.height);
      } else {
        ctx.fillStyle = showHitboxes
          ? 'rgba(248, 81, 73, 0.72)'
          : `${this.profile.accent}88`;
        ctx.fillRect(box.x, box.y, box.width, box.height);
      }
    }
  }
}

let p1, p2;

// --- CONTROLES TÁCTILES (8 DIRECCIONES + CLUSTER DE ATAQUES) Y TECLADO ---
function bindTouch(id, onStart, onEnd) {
  const btn = document.getElementById(id);
  btn.addEventListener('touchstart', (e) => {
    e.preventDefault();
    btn.classList.add('active');
    onStart();
  }, { passive: false });
  btn.addEventListener('touchend', (e) => {
    e.preventDefault();
    btn.classList.remove('active');
    if (onEnd) onEnd();
  }, { passive: false });
  btn.addEventListener('touchcancel', () => {
    btn.classList.remove('active');
    if (onEnd) onEnd();
  }, { passive: true });
  btn.addEventListener('mousedown', () => {
    btn.classList.add('active');
    onStart();
  });
  btn.addEventListener('mouseup', () => {
    btn.classList.remove('active');
    if (onEnd) onEnd();
  });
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
bindTouch('btn-block', () => { if (p1) p1.isBlocking = true; }, () => { if (p1) p1.isBlocking = false; });

window.addEventListener('keydown', (e) => {
  if (!p1 || !gameRunning) return;
  const k = e.key.toLowerCase();

  if (k === 'a' || e.key === 'ArrowLeft') {
    dirState.left = true;
    recordDirToken('left');
  }
  if (k === 'd' || e.key === 'ArrowRight') {
    dirState.right = true;
    recordDirToken('right');
  }
  if (k === 's' || e.key === 'ArrowDown') {
    dirState.down = true;
    recordDirToken('down');
  }
  if (k === 'w' || e.key === 'ArrowUp') {
    dirState.up = true;
    p1.jump();
  }

  if (k === 'l') p1.isBlocking = true;
  if (k === 'q' || k === 'e' || e.key === 'Control') p1.dash();

  if (k === 'j' || k === 'z' || e.key === 'Enter') {
    e.preventDefault();
    resolveDirectionalSpecialOrAttack('light');
  }
  if (k === 'i' || k === 'v') {
    e.preventDefault();
    resolveDirectionalSpecialOrAttack('kick');
  }
  if (k === 'k' || k === 'x' || e.key === 'Shift') {
    e.preventDefault();
    resolveDirectionalSpecialOrAttack('heavy');
  }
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

// --- INTELIGENCIA ARTIFICIAL ---
function updateAI(dt = 1) {
  if (gameMode === 'online' || !roundActive) return;

  if (gameMode === 'training') {
    p2.isBlocking = dummyBehavior === 'block';
    if (dummyBehavior === 'jump' && p2.isGrounded) p2.jump();
    if (p2.hp < 50) p2.hp = p2.maxHp;
    return;
  }

  const dist = Math.abs(p1.x - p2.x);
  if (p2.hitstun > 0) return;

  const probScale = Math.min(dt, 1.5);

  if (p2.energy >= MEGA_MIN_ENERGY && dist < 170 && Math.random() < 0.06 * probScale) {
    p2.attack('mega');
    return;
  }

  if (p2.energy >= 40 && dist < 140 && Math.random() < 0.045 * probScale) {
    p2.attack('sp2');
    return;
  }

  if (p2.energy >= 25 && dist > 120 && Math.random() < 0.045 * probScale) {
    p2.attack('sp1');
    return;
  }

  if (p1.attackBox.active && dist < 115 && Math.random() < 0.38 * probScale) {
    p2.isBlocking = true;
    return;
  } else {
    p2.isBlocking = false;
  }

  if (dist > 220 && Math.random() < 0.03 * probScale) {
    p2.dash();
  } else if (dist > 85) {
    p2.vx = p1.x > p2.x ? p2.profile.moveSpeed * 0.78 : -p2.profile.moveSpeed * 0.78;
  } else if (Math.random() < 0.065 * probScale) {
    const roll = Math.random();
    if (roll < 0.45) p2.attack('light');
    else if (roll < 0.78) p2.attack('kick');
    else p2.attack('heavy');
  }
}

// --- DETECCIÓN DE COLISIONES Y COMBOS ---
function checkCombatCollisions() {
  if (!roundActive) return;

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
        const totalDamage = attacker.attackBox.damage + comboBonus;

        defender.takeDamage(totalDamage, attacker.facing, isMegaOrSp);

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

// --- GESTIÓN DE RONDAS (MEJOR DE 3) ---
function updateRoundDotsUI() {
  const p1Dots = document.querySelectorAll('#p1-rounds .dot');
  const p2Dots = document.querySelectorAll('#p2-rounds .dot');
  p1Dots.forEach((d, idx) => d.classList.toggle('won', idx < p1RoundWins));
  p2Dots.forEach((d, idx) => d.classList.toggle('won', idx < p2RoundWins));
}

function showBanner(text, duration = 1200) {
  const banner = document.getElementById('round-banner');
  banner.textContent = text;
  banner.classList.remove('hidden');
  setTimeout(() => banner.classList.add('hidden'), duration);
}

function initRound(roundNum) {
  currentRound = roundNum;
  roundActive = false;
  matchEndedVisual = false;
  impactSparks = [];
  hideFightImage();
  dirHistory = [];
  bufferedAttack = null;
  bufferTimer = 0;
  timer = 60;
  document.getElementById('timer').textContent = timer;

  const isGuest = gameMode === 'online' && onlineRole === 'guest';
  const prevP1Energy = p1 ? p1.energy : 0;
  const prevP2Energy = p2 ? p2.energy : 0;

  p1 = new Fighter({
    id: 'p1',
    x: isGuest ? 620 : 180,
    y: 200,
    charKey: selectedP1Char,
    facing: isGuest ? -1 : 1
  });

  p2 = new Fighter({
    id: 'p2',
    x: isGuest ? 180 : 620,
    y: 200,
    charKey: selectedP2Char,
    facing: isGuest ? 1 : -1
  });

  p1.energy = prevP1Energy;
  p2.energy = prevP2Energy;
  p1.updateComboUI();
  p2.updateComboUI();
  resetHudCache();

  if (gameMode === 'training') {
    showFightImage(650, () => {
      roundActive = true;
    });
    return;
  }

  const cfg = ROUND_AUDIO[roundNum] || { durationMs: 1100 };
  const label = roundNum === 3 ? 'FINAL ROUND' : `ROUND ${roundNum}`;
  showBanner(label, cfg.durationMs);
  playRoundAudio(roundNum);

  setTimeout(() => {
    if (!gameRunning) return;
    showFightImage(700, () => {
      roundActive = true;
    });
  }, cfg.durationMs + 50);
}

function handleRoundEnd() {
  if (!roundActive) return;
  roundActive = false;
  hideFightImage();
  stopRoundAudio();
  playSfx('ko');

  const p1Ratio = p1.hp / p1.maxHp;
  const p2Ratio = p2.hp / p2.maxHp;

  if (p1Ratio >= p2Ratio) {
    p1RoundWins++;
    p2.isKnockedDown = true;
    showBanner('K.O. - RONDA GANADA', 1400);
  } else {
    p2RoundWins++;
    p1.isKnockedDown = true;
    showBanner('K.O. - RONDA PERDIDA', 1400);
  }
  updateRoundDotsUI();

  setTimeout(() => {
    if (!gameRunning) return;
    if (p1RoundWins >= 2 || p2RoundWins >= 2) {
      endMatch();
    } else {
      initRound(currentRound + 1);
    }
  }, 1650);
}

// --- FLUJO DEL JUEGO ---
function startGame(mode) {
  ensureAudio();
  requestAutoFullscreen();
  applyCanvasRenderScale();
  gameMode = mode;
  p1RoundWins = 0;
  p2RoundWins = 0;
  updateRoundDotsUI();
  resetHudCache();

  document.getElementById('menu-screen').classList.add('hidden');
  document.getElementById('select-screen').classList.add('hidden');
  document.getElementById('result-screen').classList.add('hidden');
  document.getElementById('game-container').classList.remove('hidden');

  document.getElementById('training-controls').classList.toggle('hidden', mode !== 'training');
  const p2Profile = CHARACTERS[selectedP2Char] || CHARACTERS.chronos;
  document.getElementById('p2-name').textContent =
    mode === 'training' ? `DUMMY (${p2Profile.name})` :
    mode === 'online' ? `${onlineOpponentName.toUpperCase()} (${p2Profile.name})` :
    `${p2Profile.name} (${mode === 'ranked' ? 'RANKED' : 'CPU'})`;

  p1 = null;
  p2 = null;
  gameRunning = true;
  lastFrameTime = performance.now();
  playStageMusic(selectedStage);
  initRound(1);

  if (mode === 'online') setupOnlineSync();

  clearInterval(timerInterval);
  timerInterval = setInterval(() => {
    if (!gameRunning || !roundActive || gameMode === 'training') return;
    timer--;
    document.getElementById('timer').textContent = timer;
    if (timer <= 0) handleRoundEnd();
  }, 1000);

  cancelAnimationFrame(animationId);
  animationId = requestAnimationFrame(loop);
}

function setDummyMode(mode) { dummyBehavior = mode; }
function fillTrainingEnergy() { if (p1) p1.energy = 100; }
function toggleHitboxes() {
  showHitboxes = !showHitboxes;
  document.getElementById('btn-hitbox').textContent = `👁️ Hitboxes: ${showHitboxes ? 'ON' : 'OFF'}`;
}

async function endMatch() {
  roundActive = false;
  matchEndedVisual = true;
  hideFightImage();
  stopRoundAudio();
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

  loserFighter.isKnockedDown = true;
  loserFighter.isVictoryPose = false;
  winnerFighter.isKnockedDown = false;
  winnerFighter.isVictoryPose = true;

  playSfx('win');
  showBanner(`GANADOR ${winnerChar.name}`, 1800);

  const winnerBannerEl = document.getElementById('result-winner');
  const resultTitle = document.getElementById('result-title');
  const resultElo = document.getElementById('result-elo');

  winnerBannerEl.textContent = `GANADOR ${winnerChar.name}`;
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
  }, 1900);
}

function returnToMenu() {
  stopPreviewLoop();
  hideFightImage();
  stopStageMusic();
  stopRoundAudio();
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
  document.getElementById('game-container').classList.add('hidden');
  document.getElementById('select-screen').classList.add('hidden');
  document.getElementById('menu-screen').classList.remove('hidden');
  resizeMenuBgCanvas();
}

function syncHudIfChanged() {
  const p1HpPct = Math.round(Math.max(0, (p1.hp / p1.maxHp) * 100));
  const p2HpPct = Math.round(Math.max(0, (p2.hp / p2.maxHp) * 100));
  const p1Low = p1HpPct <= 30;
  const p2Low = p2HpPct <= 30;

  if (p1HpPct !== hudCache.p1HpPct || p1Low !== hudCache.p1Low) {
    const p1HealthEl = document.getElementById('p1-health');
    p1HealthEl.style.width = `${p1HpPct}%`;
    p1HealthEl.style.filter = p1Low ? 'hue-rotate(-38deg) saturate(1.35)' : 'none';
    hudCache.p1HpPct = p1HpPct;
    hudCache.p1Low = p1Low;
  }

  if (p2HpPct !== hudCache.p2HpPct || p2Low !== hudCache.p2Low) {
    const p2HealthEl = document.getElementById('p2-health');
    p2HealthEl.style.width = `${p2HpPct}%`;
    p2HealthEl.style.filter = p2Low ? 'brightness(1.18) saturate(1.3)' : 'none';
    hudCache.p2HpPct = p2HpPct;
    hudCache.p2Low = p2Low;
  }

  const p1En = Math.round(p1.energy);
  const p2En = Math.round(p2.energy);
  const p1Mega = p1.energy >= MEGA_MIN_ENERGY;
  const p2Mega = p2.energy >= MEGA_MIN_ENERGY;

  if (p1En !== hudCache.p1En || p1Mega !== hudCache.p1Mega) {
    const p1EnergyEl = document.getElementById('p1-energy');
    p1EnergyEl.style.width = `${p1En}%`;
    p1EnergyEl.classList.toggle('mega-ready', p1Mega);
    hudCache.p1En = p1En;
    hudCache.p1Mega = p1Mega;
  }

  if (p2En !== hudCache.p2En || p2Mega !== hudCache.p2Mega) {
    const p2EnergyEl = document.getElementById('p2-energy');
    p2EnergyEl.style.width = `${p2En}%`;
    p2EnergyEl.classList.toggle('mega-ready', p2Mega);
    hudCache.p2En = p2En;
    hudCache.p2Mega = p2Mega;
  }
}

function loop(now = performance.now()) {
  if (!gameRunning) return;

  const rawElapsed = now - lastFrameTime;
  lastFrameTime = now;
  const dt = Math.min(Math.max(rawElapsed / FRAME_MS, 0.5), 1.35);

  ctx.clearRect(0, 0, BASE_WIDTH, BASE_HEIGHT);
  drawStageBackground(selectedStage, dt);

  if (dirHistoryDecay > 0) {
    dirHistoryDecay = Math.max(0, dirHistoryDecay - dt);
    if (dirHistoryDecay === 0) dirHistory = [];
  }

  if (roundActive && p1.hitstun <= 0 && !p1.isBlocking && !p1.isDashing) {
    p1.isCrouching = p1.isGrounded && dirState.down;
    if (!p1.isCrouching) {
      if (dirState.left) p1.vx = -p1.profile.moveSpeed;
      if (dirState.right) p1.vx = p1.profile.moveSpeed;
    }
  } else if (p1) {
    p1.isCrouching = false;
  }

  updateAI(dt);
  p1.update(p2, false, dt);
  p2.update(p1, gameMode === 'online', dt);
  checkCombatCollisions();

  if (gameMode === 'online') pushMyOnlineState();

  syncHudIfChanged();

  p1.draw();
  p2.draw();
  updateAndDrawSparks(dt);

  if (roundActive && (p1.hp <= 0 || p2.hp <= 0)) {
    handleRoundEnd();
  }

  animationId = requestAnimationFrame(loop);
}