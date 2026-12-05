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

// --- CONFIGURACIÓN DE RANGOS (6 NIVELES) ---
const RANKS = [
  { name: 'BRONCE', min: 0, color: '#cd7f32' },
  { name: 'PLATA', min: 1000, color: '#a8b2bd' },
  { name: 'ORO', min: 1400, color: '#eab308' },
  { name: 'PLATINO', min: 1800, color: '#06b6d4' },
  { name: 'DIAMANTE', min: 2200, color: '#3b82f6' },
  { name: 'GRAN MASTER', min: 2600, color: '#ef4444' }
];

let currentUser = null;
let playerProfile = {
  name: 'Invitado',
  elo: parseInt(localStorage.getItem('arena_elo')) || 850
};

function getRankInfo(elo) {
  let current = RANKS[0];
  for (let r of RANKS) {
    if (elo >= r.min) current = r;
  }
  return current;
}

function updateProfileUI() {
  const rank = getRankInfo(playerProfile.elo);
  const badge = document.getElementById('player-rank');
  badge.textContent = `${rank.name} • ${playerProfile.elo} ELO`;
  badge.style.background = rank.color;
  document.getElementById('hud-rank').textContent = `[${rank.name}]`;
  document.getElementById('player-name').textContent = currentUser
    ? `${playerProfile.name} (${currentUser.email})`
    : 'Modo Invitado (Inicia sesión para guardar en la nube)';
  document.getElementById('p1-label').textContent = playerProfile.name.toUpperCase();
}
updateProfileUI();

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
      playerProfile.name = data.name || user.displayName || 'Luchador';
      playerProfile.elo = data.elo ?? 850;
    } else {
      playerProfile.name = user.displayName || user.email.split('@')[0];
      playerProfile.elo = 850;
      await userRef.set({
        name: playerProfile.name,
        email: user.email,
        elo: playerProfile.elo,
        rank: getRankInfo(playerProfile.elo).name,
        wins: 0,
        losses: 0,
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
      });
    }
  } else {
    document.getElementById('btn-login').classList.remove('hidden');
    document.getElementById('btn-logout').classList.add('hidden');
    playerProfile.name = 'Invitado';
    playerProfile.elo = parseInt(localStorage.getItem('arena_elo')) || 850;
  }
  updateProfileUI();
});

async function saveMatchResultToCloud(won, eloChange) {
  localStorage.setItem('arena_elo', playerProfile.elo);
  if (!currentUser) return;

  const userRef = db.collection('players').doc(currentUser.uid);
  await userRef.set({
    name: playerProfile.name,
    email: currentUser.email,
    elo: playerProfile.elo,
    rank: getRankInfo(playerProfile.elo).name,
    wins: firebase.firestore.FieldValue.increment(won ? 1 : 0),
    losses: firebase.firestore.FieldValue.increment(won ? 0 : 1),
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
      html += `
        <div class="lb-row">
          <span><strong>#${pos}</strong> ${p.name}</span>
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

// --- MODO 1 VS 1 ONLINE (REALTIME DATABASE) ---
let onlineRoomRef = null;
let onlineRole = null; // 'host' o 'guest'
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
    host: { name: playerProfile.name, x: 180, y: 300, hp: 100, facing: 1, attacking: false, blocking: false },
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
    onlineRoomRef.update({
      status: 'playing',
      guest: { name: playerProfile.name, x: 620, y: 300, hp: 100, facing: -1, attacking: false, blocking: false }
    });
    document.getElementById('online-modal').classList.add('hidden');
    startGame('online');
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
    if (enemy.attacking && !p2.attackBox.active) {
      p2.attack(enemy.attackType || 'light');
    }
  });
}

function pushMyOnlineState() {
  if (!onlineRoomRef || !p1) return;
  const now = Date.now();
  if (now - lastSyncTime < 45) return; // ~22 actualizaciones/seg para ahorro en 4G/5G
  lastSyncTime = now;

  const myKey = onlineRole === 'host' ? 'host' : 'guest';
  onlineRoomRef.child(myKey).update({
    x: Math.round(p1.x),
    y: Math.round(p1.y),
    hp: p1.hp,
    facing: p1.facing,
    blocking: p1.isBlocking,
    attacking: p1.attackBox.active,
    attackType: p1.attackBox.width > 65 ? 'heavy' : 'light'
  });
}

// --- VARIABLES DEL MOTOR ---
const GRAVITY = 0.75;
const GROUND_Y = 410;
let gameMode = 'cpu';
let dummyBehavior = 'idle';
let showHitboxes = true;
let gameRunning = false;
let timer = 60;
let timerInterval = null;
let animationId = null;

// --- CLASE LUCHADOR ---
class Fighter {
  constructor({ x, y, color, facing }) {
    this.x = x;
    this.y = y;
    this.width = 52;
    this.height = 110;
    this.vx = 0;
    this.vy = 0;
    this.color = color;
    this.facing = facing;
    this.hp = 100;
    this.maxHp = 100;
    this.isGrounded = false;
    this.isBlocking = false;
    this.attackCooldown = 0;
    this.hitstun = 0;

    this.attackBox = {
      active: false,
      width: 65,
      height: 40,
      damage: 10,
      hasHit: false
    };
  }

  getAttackCoords() {
    return {
      x: this.facing === 1 ? this.x + this.width : this.x - this.attackBox.width,
      y: this.y + 25,
      width: this.attackBox.width,
      height: this.attackBox.height
    };
  }

  attack(type) {
    if (this.attackCooldown > 0 || this.hitstun > 0 || this.isBlocking) return;
    this.attackBox.active = true;
    this.attackBox.hasHit = false;

    if (type === 'light') {
      this.attackBox.width = 60;
      this.attackBox.damage = 8;
      this.attackCooldown = 22;
      setTimeout(() => { this.attackBox.active = false; }, 140);
    } else {
      this.attackBox.width = 80;
      this.attackBox.damage = 16;
      this.attackCooldown = 42;
      setTimeout(() => { this.attackBox.active = false; }, 220);
    }
  }

  jump() {
    if (this.isGrounded && this.hitstun <= 0 && !this.isBlocking) {
      this.vy = -16;
      this.isGrounded = false;
    }
  }

  takeDamage(amount, knockbackDir) {
    if (this.isBlocking) {
      this.hp = Math.max(0, this.hp - Math.ceil(amount * 0.2));
      this.vx = knockbackDir * 4;
      if (navigator.vibrate) navigator.vibrate(15);
      return;
    }
    this.hp = Math.max(0, this.hp - amount);
    this.hitstun = 14;
    this.vx = knockbackDir * 8;
    this.vy = -4;
    if (navigator.vibrate) navigator.vibrate(40);
  }

  update(opponent, isRemote = false) {
    if (this.attackCooldown > 0) this.attackCooldown--;
    if (this.hitstun > 0) this.hitstun--;

    if (isRemote) return; // La posición del rival online viene desde Firebase

    if (this.isGrounded && !this.attackBox.active && this.hitstun <= 0) {
      this.facing = opponent.x >= this.x ? 1 : -1;
    }

    this.vy += GRAVITY;
    this.x += this.vx;
    this.y += this.vy;
    this.vx *= 0.82;

    if (this.x < 20) this.x = 20;
    if (this.x + this.width > canvas.width - 20) this.x = canvas.width - 20 - this.width;

    if (this.y + this.height >= GROUND_Y) {
      this.y = GROUND_Y - this.height;
      this.vy = 0;
      this.isGrounded = true;
    }
  }

  draw() {
    ctx.fillStyle = this.hitstun > 0 ? '#ffffff' : this.color;
    ctx.fillRect(this.x, this.y, this.width, this.height);

    ctx.fillStyle = '#0d1117';
    const eyeX = this.facing === 1 ? this.x + this.width - 16 : this.x + 6;
    ctx.fillRect(eyeX, this.y + 18, 10, 8);

    if (this.isBlocking) {
      ctx.strokeStyle = '#eab308';
      ctx.lineWidth = 4;
      ctx.strokeRect(this.x - 6, this.y - 6, this.width + 12, this.height + 12);
    }

    if (this.attackBox.active && showHitboxes) {
      const box = this.getAttackCoords();
      ctx.fillStyle = 'rgba(248, 81, 73, 0.7)';
      ctx.fillRect(box.x, box.y, box.width, box.height);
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
bindTouch('btn-light', () => p1 && p1.attack('light'));
bindTouch('btn-heavy', () => p1 && p1.attack('heavy'));
bindTouch('btn-block', () => { if (p1) p1.isBlocking = true; }, () => { if (p1) p1.isBlocking = false; });

window.addEventListener('keydown', (e) => {
  if (!p1 || !gameRunning) return;
  const k = e.key.toLowerCase();

  if (k === 'a' || e.key === 'ArrowLeft') keys.left = true;
  if (k === 'd' || e.key === 'ArrowRight') keys.right = true;
  if (k === 'w' || e.key === 'ArrowUp') p1.jump();
  if (k === 's' || e.key === 'ArrowDown' || k === 'l' || k === 'c') p1.isBlocking = true;

  if (k === 'j' || k === 'z' || e.key === 'Enter') {
    e.preventDefault();
    p1.attack('light');
  }
  if (k === 'k' || k === 'x' || e.key === 'Shift') {
    e.preventDefault();
    p1.attack('heavy');
  }
});

window.addEventListener('keyup', (e) => {
  if (!p1) return;
  const k = e.key.toLowerCase();
  if (k === 'a' || e.key === 'ArrowLeft') keys.left = false;
  if (k === 'd' || e.key === 'ArrowRight') keys.right = false;
  if (k === 's' || e.key === 'ArrowDown' || k === 'l' || k === 'c') p1.isBlocking = false;
});

// --- INTELIGENCIA ARTIFICIAL ---
function updateAI() {
  if (gameMode === 'online') return;

  if (gameMode === 'training') {
    p2.isBlocking = dummyBehavior === 'block';
    if (dummyBehavior === 'jump' && p2.isGrounded) p2.jump();
    if (p2.hp < 30) p2.hp = 100;
    return;
  }

  const dist = Math.abs(p1.x - p2.x);
  if (p2.hitstun > 0) return;

  if (p1.attackBox.active && dist < 110 && Math.random() < 0.35) {
    p2.isBlocking = true;
    return;
  } else {
    p2.isBlocking = false;
  }

  if (dist > 85) {
    p2.vx = p1.x > p2.x ? 4.5 : -4.5;
  } else if (Math.random() < 0.06) {
    p2.attack(Math.random() < 0.7 ? 'light' : 'heavy');
  }
}

// --- DETECCIÓN DE COLISIONES ---
function checkCombatCollisions() {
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
        defender.takeDamage(attacker.attackBox.damage, attacker.facing);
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

// --- FLUJO DEL JUEGO ---
function startGame(mode) {
  gameMode = mode;
  document.getElementById('menu-screen').classList.add('hidden');
  document.getElementById('result-screen').classList.add('hidden');
  document.getElementById('game-container').classList.remove('hidden');

  document.getElementById('training-controls').classList.toggle('hidden', mode !== 'training');
  document.getElementById('p2-name').textContent =
    mode === 'training' ? 'DUMMY' :
    mode === 'online' ? onlineOpponentName.toUpperCase() :
    mode === 'ranked' ? 'RIVAL RANKED' : 'CPU';

  const isGuest = mode === 'online' && onlineRole === 'guest';
  p1 = new Fighter({ x: isGuest ? 620 : 180, y: 200, color: '#388bfd', facing: isGuest ? -1 : 1 });
  p2 = new Fighter({ x: isGuest ? 180 : 620, y: 200, color: '#f85149', facing: isGuest ? 1 : -1 });

  if (mode === 'online') setupOnlineSync();

  timer = 60;
  document.getElementById('timer').textContent = timer;
  gameRunning = true;

  clearInterval(timerInterval);
  timerInterval = setInterval(() => {
    if (!gameRunning) return;
    timer--;
    document.getElementById('timer').textContent = timer;
    if (timer <= 0) endMatch();
  }, 1000);

  loop();
}

function setDummyMode(mode) { dummyBehavior = mode; }
function toggleHitboxes() {
  showHitboxes = !showHitboxes;
  document.getElementById('btn-hitbox').textContent = `👁️ Hitboxes: ${showHitboxes ? 'ON' : 'OFF'}`;
}

async function endMatch() {
  gameRunning = false;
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

  const p1Won = p1.hp >= p2.hp;
  const resultTitle = document.getElementById('result-title');
  const resultElo = document.getElementById('result-elo');

  resultTitle.textContent = p1Won ? '¡VICTORIA!' : 'DERROTA';
  resultTitle.style.color = p1Won ? '#3fb950' : '#f85149';

  if (gameMode === 'ranked') {
    const change = p1Won ? +25 : -20;
    playerProfile.elo = Math.max(0, playerProfile.elo + change);
    updateProfileUI();
    await saveMatchResultToCloud(p1Won, change);
    resultElo.textContent = `${change > 0 ? '+' : ''}${change} ELO (${getRankInfo(playerProfile.elo).name})`;
  } else if (gameMode === 'online') {
    resultElo.textContent = `Duelo 1 VS 1 contra ${onlineOpponentName}`;
  } else {
    resultElo.textContent = 'Partida amistosa VS CPU';
  }

  document.getElementById('result-screen').classList.remove('hidden');
}

function returnToMenu() {
  gameRunning = false;
  clearInterval(timerInterval);
  cancelAnimationFrame(animationId);
  if (onlineRoomRef) {
    onlineRoomRef.off();
    if (onlineRole === 'host') onlineRoomRef.remove();
    onlineRoomRef = null;
  }
  document.getElementById('game-container').classList.add('hidden');
  document.getElementById('menu-screen').classList.remove('hidden');
}

function loop() {
  if (!gameRunning) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Suelo del escenario
  ctx.fillStyle = '#21262d';
  ctx.fillRect(0, GROUND_Y, canvas.width, canvas.height - GROUND_Y);
  ctx.fillStyle = '#388bfd';
  ctx.fillRect(0, GROUND_Y, canvas.width, 3);

  if (p1.hitstun <= 0 && !p1.isBlocking) {
    if (keys.left) p1.vx = -6;
    if (keys.right) p1.vx = 6;
  }

  updateAI();
  p1.update(p2, false);
  p2.update(p1, gameMode === 'online');
  checkCombatCollisions();

  if (gameMode === 'online') pushMyOnlineState();

  document.getElementById('p1-health').style.width = `${(p1.hp / p1.maxHp) * 100}%`;
  document.getElementById('p2-health').style.width = `${(p2.hp / p2.maxHp) * 100}%`;

  p1.draw();
  p2.draw();

  if (p1.hp <= 0 || p2.hp <= 0) {
    endMatch();
    return;
  }

  animationId = requestAnimationFrame(loop);
}