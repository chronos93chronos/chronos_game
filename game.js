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
const ctx = canvas.getContext('2d');
const previewCanvas = document.getElementById('previewCanvas');
const previewCtx = previewCanvas.getContext('2d');

// --- ROSTER DE 4 PERSONAJES CON MAQUETA DE SPRITE ---
const CHARACTERS = {
  chronos: {
    id: 'chronos',
    name: 'CHRONOS',
    role: 'EQUILIBRADO',
    bio: 'Guardián del tiempo con control sólido, ritmo estable y gran versatilidad.',
    color: '#388bfd',
    accent: '#00f2fe',
    maxHp: 105,
    moveSpeed: 6.2,
    dashSpeed: 18,
    lightDmg: 8,
    heavyDmg: 16,
    superDmg: 32,
    defenseMult: 1.0,
    stats: { spd: 72, atk: 72, def: 72 }
  },
  valkiria: {
    id: 'valkiria',
    name: 'VALKIRIA',
    role: 'VELOZ / RUSH',
    bio: 'Ataques ágiles, dash relámpago y presión constante para dominar el espacio.',
    color: '#ec4899',
    accent: '#f472b6',
    maxHp: 92,
    moveSpeed: 7.6,
    dashSpeed: 21,
    lightDmg: 7,
    heavyDmg: 14,
    superDmg: 30,
    defenseMult: 1.1,
    stats: { spd: 96, atk: 66, def: 55 }
  },
  titan: {
    id: 'titan',
    name: 'TITÁN',
    role: 'PESADO / TANQUE',
    bio: 'Alta resistencia, golpes devastadores y Súper demoledor a costa de menor velocidad.',
    color: '#f97316',
    accent: '#facc15',
    maxHp: 125,
    moveSpeed: 5.0,
    dashSpeed: 15,
    lightDmg: 10,
    heavyDmg: 21,
    superDmg: 38,
    defenseMult: 0.82,
    stats: { spd: 48, atk: 95, def: 94 }
  },
  sombra: {
    id: 'sombra',
    name: 'SOMBRA',
    role: 'TÉCNICO / CRÍTICO',
    bio: 'Precisión quirúrgica, excelente movilidad y castigo alto en golpes fuertes y Súper.',
    color: '#a855f7',
    accent: '#c084fc',
    maxHp: 100,
    moveSpeed: 6.8,
    dashSpeed: 19.5,
    lightDmg: 9,
    heavyDmg: 18,
    superDmg: 35,
    defenseMult: 0.96,
    stats: { spd: 82, atk: 84, def: 65 }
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

// --- PANTALLA / MODAL DE PERFIL Y NICKNAME ---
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

// --- MAQUETA DE SPRITE REUTILIZABLE (PREVIEW Y COMBATE) ---
function drawCharacterMaqueta(targetCtx, charKey, x, y, w, h, facing, options = {}) {
  const char = CHARACTERS[charKey] || CHARACTERS.chronos;
  const {
    hitstun = 0,
    isBlocking = false,
    isDashing = false,
    animTick = 0
  } = options;

  const breathOffset = Math.sin(animTick * 0.12) * 3;
  const bodyY = y + breathOffset;

  if (isDashing) {
    targetCtx.fillStyle = `${char.accent}55`;
    targetCtx.fillRect(x - facing * 16, bodyY + 6, w, h - 10);
  }

  if (options.groundY) {
    targetCtx.fillStyle = 'rgba(0, 0, 0, 0.42)';
    targetCtx.beginPath();
    targetCtx.ellipse(x + w / 2, options.groundY + 2, w * 0.52, 7, 0, 0, Math.PI * 2);
    targetCtx.fill();
  }

  const legSwing = Math.sin(animTick * 0.14) * 3;
  targetCtx.fillStyle = hitstun > 0 ? '#ffffff' : '#1f2937';
  targetCtx.fillRect(x + 8, bodyY + h - 26 + legSwing * 0.4, 12, 26 - legSwing * 0.4);
  targetCtx.fillRect(x + w - 20, bodyY + h - 26 - legSwing * 0.4, 12, 26 + legSwing * 0.4);

  targetCtx.fillStyle = hitstun > 0 ? '#ffffff' : char.color;
  targetCtx.fillRect(x + 4, bodyY + 24, w - 8, h - 46);

  targetCtx.fillStyle = char.accent;
  targetCtx.fillRect(x + 12, bodyY + 34, w - 24, 6);

  targetCtx.fillStyle = hitstun > 0 ? '#ffffff' : char.color;
  targetCtx.fillRect(x + 9, bodyY, w - 18, 24);

  targetCtx.fillStyle = '#070a0f';
  const visorX = facing === 1 ? x + w - 23 : x + 9;
  targetCtx.fillRect(visorX, bodyY + 7, 14, 7);
  targetCtx.fillStyle = char.accent;
  const glowX = facing === 1 ? x + w - 15 : x + 11;
  targetCtx.fillRect(glowX, bodyY + 9, 5, 3);

  if (isBlocking) {
    targetCtx.strokeStyle = '#eab308';
    targetCtx.lineWidth = 3.5;
    targetCtx.strokeRect(x - 5, bodyY - 5, w + 10, h + 10);
  }
}

// --- PANTALLA DE SELECCIÓN (PERSONAJES + 4 ESCENARIOS) ---
function openSelectScreen(mode) {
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
        <span class="char-swatch" style="background:${char.color}; box-shadow:0 0 8px ${char.color};"></span>
      </div>
      <span class="char-card-role">${char.role}</span>
    `;
    grid.appendChild(btn);
  });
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
  document.getElementById('preview-role').textContent = char.role;
  document.getElementById('preview-bio').textContent = char.bio;

  document.getElementById('stat-spd').style.width = `${char.stats.spd}%`;
  document.getElementById('stat-atk').style.width = `${char.stats.atk}%`;
  document.getElementById('stat-def').style.width = `${char.stats.def}%`;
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

// --- 4 ESCENARIOS EN CANVAS ---
function drawStageBackground(stageId) {
  const w = canvas.width;
  const h = canvas.height;

  if (stageId === 'neon') {
    const grad = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
    grad.addColorStop(0, '#09071a');
    grad.addColorStop(0.6, '#1b1140');
    grad.addColorStop(1, '#2c124f');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, GROUND_Y);

    ctx.fillStyle = '#0e0b24';
    [40, 140, 260, 420, 560, 700].forEach((bx, i) => {
      const bw = 75 + (i % 2) * 25;
      const bh = 130 + (i % 3) * 45;
      ctx.fillRect(bx, GROUND_Y - bh, bw, bh);
    });
    ctx.fillStyle = 'rgba(236, 72, 153, 0.25)';
    ctx.fillRect(90, 170, 110, 5);
    ctx.fillStyle = 'rgba(0, 242, 254, 0.25)';
    ctx.fillRect(580, 145, 140, 5);

    ctx.fillStyle = '#15102b';
    ctx.fillRect(0, GROUND_Y, w, h - GROUND_Y);
    ctx.fillStyle = '#ec4899';
    ctx.fillRect(0, GROUND_Y, w, 3);
    return;
  }

  if (stageId === 'solar') {
    const grad = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
    grad.addColorStop(0, '#1e1b18');
    grad.addColorStop(0.65, '#452713');
    grad.addColorStop(1, '#78350f');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, GROUND_Y);

    ctx.fillStyle = 'rgba(250, 204, 21, 0.22)';
    ctx.beginPath();
    ctx.arc(w / 2, 180, 95, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#29170b';
    [90, 250, 540, 700].forEach((px) => ctx.fillRect(px, 140, 34, GROUND_Y - 140));

    ctx.fillStyle = '#3b200e';
    ctx.fillRect(0, GROUND_Y, w, h - GROUND_Y);
    ctx.fillStyle = '#eab308';
    ctx.fillRect(0, GROUND_Y, w, 3);
    return;
  }

  if (stageId === 'abyss') {
    const grad = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
    grad.addColorStop(0, '#120707');
    grad.addColorStop(0.65, '#360d0d');
    grad.addColorStop(1, '#5c1414');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, GROUND_Y);

    ctx.strokeStyle = 'rgba(249, 115, 22, 0.22)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, 90);
    ctx.lineTo(w, 160);
    ctx.moveTo(w, 80);
    ctx.lineTo(0, 155);
    ctx.stroke();

    ctx.fillStyle = '#1f0909';
    ctx.fillRect(0, GROUND_Y, w, h - GROUND_Y);
    ctx.fillStyle = '#f97316';
    ctx.fillRect(0, GROUND_Y, w, 3);
    return;
  }

  const grad = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
  grad.addColorStop(0, '#0b1220');
  grad.addColorStop(0.7, '#132238');
  grad.addColorStop(1, '#1b3352');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, GROUND_Y);

  ctx.strokeStyle = 'rgba(0, 242, 254, 0.14)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(w / 2, 210, 110, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#161b22';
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
    host: { name: getDisplayNickname(), char: selectedP1Char, ready: false, x: 180, y: 300, hp: 100, energy: 0, facing: 1, attacking: false, blocking: false },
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
      guest: { name: getDisplayNickname(), char: selectedP1Char, ready: false, x: 620, y: 300, hp: 100, energy: 0, facing: -1, attacking: false, blocking: false }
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
    p2.energy = enemy.energy || 0;
    p2.isDashing = enemy.dashing || false;
    if (enemy.attacking && !p2.attackBox.active) {
      p2.attack(enemy.attackType || 'light', true);
    }
  });
}

function pushMyOnlineState() {
  if (!onlineRoomRef || !p1) return;
  const now = Date.now();
  if (now - lastSyncTime < 45) return;
  lastSyncTime = now;

  const myKey = onlineRole === 'host' ? 'host' : 'guest';
  onlineRoomRef.child(myKey).update({
    x: Math.round(p1.x),
    y: Math.round(p1.y),
    hp: p1.hp,
    energy: p1.energy,
    facing: p1.facing,
    blocking: p1.isBlocking,
    dashing: p1.isDashing,
    attacking: p1.attackBox.active,
    attackType: p1.attackBox.type
  });
}

// --- VARIABLES DEL MOTOR Y RONDAS ---
const GRAVITY = 0.75;
const GROUND_Y = 410;
let gameMode = 'cpu';
let dummyBehavior = 'idle';
let showHitboxes = true;
let gameRunning = false;
let roundActive = false;
let currentRound = 1;
let p1RoundWins = 0;
let p2RoundWins = 0;
let timer = 60;
let timerInterval = null;
let animationId = null;

// --- CLASE LUCHADOR ---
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
    this.isDashing = false;
    this.dashCooldown = 0;
    this.attackCooldown = 0;
    this.hitstun = 0;
    this.animTick = 0;

    this.comboCount = 0;
    this.comboTimer = 0;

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

  registerComboHit() {
    this.comboCount++;
    this.comboTimer = 95;
    this.updateComboUI();
  }

  updateComboUI() {
    const el = document.getElementById(this.id === 'p1' ? 'combo-p1' : 'combo-p2');
    if (this.comboCount >= 2) {
      el.textContent = `${this.comboCount} HIT COMBO!`;
      el.classList.remove('hidden');
    } else {
      el.classList.add('hidden');
    }
  }

  dash() {
    if (!roundActive || this.dashCooldown > 0 || this.hitstun > 0 || this.isBlocking) return;
    this.isDashing = true;
    this.dashCooldown = 46;
    this.vx = this.facing * this.profile.dashSpeed;
    if (navigator.vibrate) navigator.vibrate(20);
    setTimeout(() => { this.isDashing = false; }, 160);
  }

  getAttackCoords() {
    return {
      x: this.facing === 1 ? this.x + this.width : this.x - this.attackBox.width,
      y: this.attackBox.type === 'super' ? this.y + 10 : this.y + 25,
      width: this.attackBox.width,
      height: this.attackBox.height
    };
  }

  attack(type, forceRemote = false) {
    if (!roundActive && !forceRemote) return;
    if (!forceRemote && (this.attackCooldown > 0 || this.hitstun > 0 || this.isBlocking)) return;

    if (type === 'super') {
      if (!forceRemote && this.energy < this.maxEnergy) return;
      this.energy = 0;
      this.attackBox.type = 'super';
      this.attackBox.width = 148;
      this.attackBox.height = 75;
      this.attackBox.damage = this.profile.superDmg;
      this.attackCooldown = 55;
      this.vx = this.facing * 9;
      if (navigator.vibrate) navigator.vibrate([40, 30, 60]);
      this.attackBox.active = true;
      this.attackBox.hasHit = false;
      setTimeout(() => { this.attackBox.active = false; }, 280);
      return;
    }

    this.attackBox.active = true;
    this.attackBox.hasHit = false;

    if (type === 'light') {
      this.attackBox.type = 'light';
      this.attackBox.width = 62;
      this.attackBox.height = 40;
      this.attackBox.damage = this.profile.lightDmg;
      this.attackCooldown = 19;
      setTimeout(() => { this.attackBox.active = false; }, 135);
    } else {
      this.attackBox.type = 'heavy';
      this.attackBox.width = 84;
      this.attackBox.height = 45;
      this.attackBox.damage = this.profile.heavyDmg;
      this.attackCooldown = 36;
      setTimeout(() => { this.attackBox.active = false; }, 210);
    }
  }

  jump() {
    if (!roundActive) return;
    if (this.isGrounded && this.hitstun <= 0 && !this.isBlocking) {
      this.vy = -16;
      this.isGrounded = false;
    }
  }

  takeDamage(amount, knockbackDir, isSuper = false) {
    if (this.isDashing && !isSuper) return;

    const scaled = Math.max(1, Math.round(amount * this.profile.defenseMult));

    if (this.isBlocking && !isSuper) {
      this.hp = Math.max(0, this.hp - Math.ceil(scaled * 0.2));
      this.gainEnergy(6);
      this.vx = knockbackDir * 4;
      if (navigator.vibrate) navigator.vibrate(15);
      return;
    }

    this.hp = Math.max(0, this.hp - scaled);
    this.gainEnergy(Math.ceil(scaled * 0.9));
    this.hitstun = isSuper ? 22 : 14;
    this.vx = knockbackDir * (isSuper ? 14 : 8);
    this.vy = isSuper ? -7 : -4;
    if (navigator.vibrate) navigator.vibrate(isSuper ? 80 : 40);
  }

  update(opponent, isRemote = false) {
    this.animTick++;
    if (this.attackCooldown > 0) this.attackCooldown--;
    if (this.dashCooldown > 0) this.dashCooldown--;
    if (this.hitstun > 0) this.hitstun--;

    if (this.comboTimer > 0) {
      this.comboTimer--;
      if (this.comboTimer <= 0) {
        this.comboCount = 0;
        this.updateComboUI();
      }
    }

    if (isRemote) return;

    if (this.isGrounded && !this.attackBox.active && this.hitstun <= 0) {
      this.facing = opponent.x >= this.x ? 1 : -1;
    }

    this.vy += GRAVITY;
    this.x += this.vx;
    this.y += this.vy;
    this.vx *= this.isDashing ? 0.92 : 0.82;

    if (this.x < 20) this.x = 20;
    if (this.x + this.width > canvas.width - 20) this.x = canvas.width - 20 - this.width;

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
      isDashing: this.isDashing,
      animTick: this.animTick,
      groundY: GROUND_Y
    });

    if (this.attackBox.active) {
      const box = this.getAttackCoords();
      if (this.attackBox.type === 'super') {
        ctx.fillStyle = 'rgba(245, 158, 11, 0.85)';
        ctx.fillRect(box.x, box.y, box.width, box.height);
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 3;
        ctx.strokeRect(box.x, box.y, box.width, box.height);
      } else if (showHitboxes) {
        ctx.fillStyle = 'rgba(248, 81, 73, 0.7)';
        ctx.fillRect(box.x, box.y, box.width, box.height);
      }
    }
  }
}

let p1, p2;
const keys = { left: false, right: false };

// --- CONTROLES TÁCTILES Y TECLADO ---
function bindTouch(id, onStart, onEnd) {
  const btn = document.getElementById(id);
  btn.addEventListener('touchstart', (e) => { e.preventDefault(); btn.classList.add('active'); onStart(); });
  btn.addEventListener('touchend', (e) => { e.preventDefault(); btn.classList.remove('active'); if (onEnd) onEnd(); });
  btn.addEventListener('mousedown', () => { btn.classList.add('active'); onStart(); });
  btn.addEventListener('mouseup', () => { btn.classList.remove('active'); if (onEnd) onEnd(); });
}

bindTouch('btn-left', () => keys.left = true, () => keys.left = false);
bindTouch('btn-right', () => keys.right = true, () => keys.right = false);
bindTouch('btn-up', () => p1 && p1.jump());
bindTouch('btn-dash', () => p1 && p1.dash());
bindTouch('btn-light', () => p1 && p1.attack('light'));
bindTouch('btn-heavy', () => p1 && p1.attack('heavy'));
bindTouch('btn-super', () => p1 && p1.attack('super'));
bindTouch('btn-block', () => { if (p1) p1.isBlocking = true; }, () => { if (p1) p1.isBlocking = false; });

window.addEventListener('keydown', (e) => {
  if (!p1 || !gameRunning) return;
  const k = e.key.toLowerCase();

  if (k === 'a' || e.key === 'ArrowLeft') keys.left = true;
  if (k === 'd' || e.key === 'ArrowRight') keys.right = true;
  if (k === 'w' || e.key === 'ArrowUp') p1.jump();
  if (k === 's' || e.key === 'ArrowDown' || k === 'l') p1.isBlocking = true;
  if (k === 'q' || k === 'e' || e.key === 'Control') p1.dash();

  if (k === 'j' || k === 'z' || e.key === 'Enter') {
    e.preventDefault();
    p1.attack('light');
  }
  if (k === 'k' || k === 'x' || e.key === 'Shift') {
    e.preventDefault();
    p1.attack('heavy');
  }
  if (k === 'u' || k === 'c' || e.code === 'Space') {
    e.preventDefault();
    p1.attack('super');
  }
});

window.addEventListener('keyup', (e) => {
  if (!p1) return;
  const k = e.key.toLowerCase();
  if (k === 'a' || e.key === 'ArrowLeft') keys.left = false;
  if (k === 'd' || e.key === 'ArrowRight') keys.right = false;
  if (k === 's' || e.key === 'ArrowDown' || k === 'l') p1.isBlocking = false;
});

// --- INTELIGENCIA ARTIFICIAL ---
function updateAI() {
  if (gameMode === 'online' || !roundActive) return;

  if (gameMode === 'training') {
    p2.isBlocking = dummyBehavior === 'block';
    if (dummyBehavior === 'jump' && p2.isGrounded) p2.jump();
    if (p2.hp < 30) p2.hp = p2.maxHp;
    return;
  }

  const dist = Math.abs(p1.x - p2.x);
  if (p2.hitstun > 0) return;

  if (p2.energy >= p2.maxEnergy && dist < 150 && Math.random() < 0.08) {
    p2.attack('super');
    return;
  }

  if (p1.attackBox.active && dist < 115 && Math.random() < 0.38) {
    p2.isBlocking = true;
    return;
  } else {
    p2.isBlocking = false;
  }

  if (dist > 220 && Math.random() < 0.03) {
    p2.dash();
  } else if (dist > 85) {
    p2.vx = p1.x > p2.x ? p2.profile.moveSpeed * 0.78 : -p2.profile.moveSpeed * 0.78;
  } else if (Math.random() < 0.065) {
    p2.attack(Math.random() < 0.7 ? 'light' : 'heavy');
  }
}

// --- DETECCIÓN DE COLISIONES ---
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
        const isSuper = attacker.attackBox.type === 'super';
        defender.takeDamage(attacker.attackBox.damage, attacker.facing, isSuper);

        if (!defender.isDashing || isSuper) {
          attacker.registerComboHit();
          if (!isSuper) attacker.gainEnergy(attacker.attackBox.type === 'heavy' ? 22 : 14);
        }
      }
    }
  });
}

// --- PANTALLA COMPLETA ---
function toggleFullscreen() {
  const elem = document.documentElement;
  if (!document.fullscreenElement && !document.webkitFullscreenElement) {
    if (elem.requestFullscreen) elem.requestFullscreen().catch(() => {});
    else if (elem.webkitRequestFullscreen) elem.webkitRequestFullscreen();
  } else {
    if (document.exitFullscreen) document.exitFullscreen().catch(() => {});
    else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
  }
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

  if (gameMode === 'training') {
    roundActive = true;
    return;
  }

  const label = roundNum === 3 ? 'FINAL ROUND' : `ROUND ${roundNum}`;
  showBanner(label, 1100);
  setTimeout(() => {
    if (!gameRunning) return;
    showBanner('FIGHT!', 650);
    roundActive = true;
  }, 1150);
}

function handleRoundEnd() {
  if (!roundActive) return;
  roundActive = false;

  const p1Ratio = p1.hp / p1.maxHp;
  const p2Ratio = p2.hp / p2.maxHp;

  if (p1Ratio >= p2Ratio) {
    p1RoundWins++;
    showBanner('K.O. - RONDA GANADA', 1400);
  } else {
    p2RoundWins++;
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
  }, 1600);
}

// --- FLUJO DEL JUEGO ---
function startGame(mode) {
  gameMode = mode;
  p1RoundWins = 0;
  p2RoundWins = 0;
  updateRoundDotsUI();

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
  initRound(1);

  if (mode === 'online') setupOnlineSync();

  clearInterval(timerInterval);
  timerInterval = setInterval(() => {
    if (!gameRunning || !roundActive || gameMode === 'training') return;
    timer--;
    document.getElementById('timer').textContent = timer;
    if (timer <= 0) handleRoundEnd();
  }, 1000);

  loop();
}

function setDummyMode(mode) { dummyBehavior = mode; }
function fillTrainingEnergy() { if (p1) p1.energy = 100; }
function toggleHitboxes() {
  showHitboxes = !showHitboxes;
  document.getElementById('btn-hitbox').textContent = `👁️ Hitboxes: ${showHitboxes ? 'ON' : 'OFF'}`;
}

async function endMatch() {
  gameRunning = false;
  roundActive = false;
  clearInterval(timerInterval);
  cancelAnimationFrame(animationId);

  if (onlineRoomRef) {
    onlineRoomRef.off();
    if (onlineRole === 'host') onlineRoomRef.remove();
    onlineRoomRef = null;
  }

  if (gameMode === 'training') {
    returnToMenu();
    return;
  }

  const p1Won = p1RoundWins >= 2;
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

  document.getElementById('result-screen').classList.remove('hidden');
}

function returnToMenu() {
  stopPreviewLoop();
  gameRunning = false;
  roundActive = false;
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
}

function loop() {
  if (!gameRunning) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  drawStageBackground(selectedStage);

  if (roundActive && p1.hitstun <= 0 && !p1.isBlocking && !p1.isDashing) {
    if (keys.left) p1.vx = -p1.profile.moveSpeed;
    if (keys.right) p1.vx = p1.profile.moveSpeed;
  }

  updateAI();
  p1.update(p2, false);
  p2.update(p1, gameMode === 'online');
  checkCombatCollisions();

  if (gameMode === 'online') pushMyOnlineState();

  document.getElementById('p1-health').style.width = `${(p1.hp / p1.maxHp) * 100}%`;
  document.getElementById('p2-health').style.width = `${(p2.hp / p2.maxHp) * 100}%`;

  const p1EnergyEl = document.getElementById('p1-energy');
  const p2EnergyEl = document.getElementById('p2-energy');
  p1EnergyEl.style.width = `${p1.energy}%`;
  p2EnergyEl.style.width = `${p2.energy}%`;
  p1EnergyEl.classList.toggle('full', p1.energy >= p1.maxEnergy);
  p2EnergyEl.classList.toggle('full', p2.energy >= p2.maxEnergy);

  document.getElementById('btn-super').classList.toggle('disabled', p1.energy < p1.maxEnergy);

  p1.draw();
  p2.draw();

  if (roundActive && (p1.hp <= 0 || p2.hp <= 0)) {
    handleRoundEnd();
  }

  animationId = requestAnimationFrame(loop);
}