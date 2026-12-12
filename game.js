// ЛАДУШКИ: игра против бота, всё хранится в localStorage.
const $ = (id) => document.getElementById(id);
const BOTS = [['Черепаха', 900], ['Ёжик', 1000], ['Барсук', 1100], ['Пингвин', 1200], ['Енот', 1300], ['Лиса', 1400], ['Рысь', 1500], ['Сокол', 1650], ['Молния', 1800]]
  .map(([n, elo]) => ({ nickname: `🤖 ${n}`, elo }));
const NICK_RE = /^[A-Za-zА-Яа-яЁё0-9_]{2,16}$/;
// Пароль админа не хранится: только его PBKDF2-хеш
const ADMIN = 'k1llya', SALT = 'ladushki-v1', HASH = '7e22c992e334a14345590254d0636e1cd9adfac102bd345f25acffe231653cd7';

const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* приватный режим */ } };
let me = { nickname: '', elo: 1200, wins: 0, losses: 0, matches: 0, ...read('ladushkiBot', {}) };
let rivals = read('ladushkiRivals', []);
let admin = false, easy = false, match = null, game = null, timers = [], raf = 0;

const rand = (a, b) => a + Math.random() * (b - a);
const later = (ms, fn) => timers.push(setTimeout(fn, ms));
const show = (s) => document.querySelectorAll('section').forEach((el) => { el.hidden = el.id !== s; });
const isAdminName = (n) => n.toLowerCase() === ADMIN;

function refresh() {
  write('ladushkiBot', me);
  $('nick').textContent = me.nickname || 'Ваш ник';
  $('elo').textContent = `⭐ ${me.elo}`;
  $('stats').textContent = `Побед: ${me.wins}, поражений: ${me.losses}`;
  $('adminBtn').hidden = !admin;
}

// ---------- Звуки и эффекты ----------
function play(id, volume) {
  const a = $(id);
  a.volume = volume;
  a.currentTime = 0;
  a.play().catch(() => {});
}
function effect(good, text) {
  const fx = $('fx');
  fx.className = '';
  fx.replaceChildren();
  void fx.offsetWidth; // перезапуск CSS-анимации
  fx.className = good ? 'good' : 'bad';
  const big = document.createElement('b');
  big.textContent = text;
  fx.append(big);
  for (let n = 0; n < 14; n++) {
    const p = document.createElement('i');
    p.textContent = good ? ['👏', '✨', '⭐'][n % 3] : ['💨', '❌'][n % 2];
    p.style.setProperty('--x', `${rand(-180, 180)}px`);
    p.style.setProperty('--y', `${rand(-260, 260)}px`);
    fx.append(p);
  }
  document.body.classList.toggle('shake', !good);
  later(900, () => { fx.replaceChildren(); document.body.classList.remove('shake'); });
}

// ---------- Матч: нечётные раунды атака (мини-игра), чётные защита ----------
function clearRound() {
  timers.forEach(clearTimeout);
  timers = [];
  cancelAnimationFrame(raf);
  game = null;
  $('fx').replaceChildren();
  document.body.classList.remove('shake');
  ['track', 'rings', 'act', 'defend'].forEach((id) => { $(id).hidden = true; });
}
const score = () => { $('score').textContent = `${match.you} : ${match.bot}`; };

function startMatch() {
  const near = [...BOTS].sort((a, b) => Math.abs(a.elo - me.elo) - Math.abs(b.elo - me.elo)).slice(0, 3);
  const opp = near[Math.floor(Math.random() * 3)];
  const skill = easy ? 0 : Math.max(0, Math.min(1, (opp.elo - 900) / 900));
  match = { opp, skill, you: 0, bot: 0, round: 0 };
  clearRound();
  score();
  show('game');
  $('info').textContent = `Соперник: ${opp.nickname} (${opp.elo}). Приготовьтесь!`;
  later(1800, nextRound);
}

function nextRound() {
  clearRound();
  if (match.round >= 5) return finish();
  match.round += 1;
  if (match.round % 2 === 0) return defence();
  const type = ['zone', 'ring', 'power'][Math.floor(Math.random() * 3)];
  const width = (easy ? 0.34 : 0.24) - match.skill * 0.1;
  game = { type, width, start: performance.now(), center: rand(0.25, 0.75), value: 0, held: false };
  if (type === 'power') game.center = rand(0.6, 0.85);
  $('act').hidden = false;
  $('act').textContent = { zone: '👏 Хлоп!', ring: '👏 Хлоп!', power: '✊ Держи' }[type];
  $('rings').hidden = type !== 'ring';
  $('track').hidden = type === 'ring';
  $('zone').style.left = `${(game.center - width / 2) * 100}%`;
  $('zone').style.width = `${width * 100}%`;
  $('info').textContent = `Раунд ${match.round} из 5. ` + {
    zone: 'Хлопните, когда черта в зелёной зоне.',
    ring: 'Хлопните, когда белый круг совпадёт с зелёным.',
    power: 'Зажмите и отпустите в зелёной зоне.',
  }[type];
  frame();
  later(7000, () => point(false, 'Время вышло'));
}

function frame() {
  if (!game) return;
  const t = (performance.now() - game.start) / 1000;
  if (game.type === 'zone') game.value = 1 - Math.abs(((t * (1.1 + match.skill * 0.5)) % 2) - 1);
  if (game.type === 'ring') {
    game.value = 220 - ((t * (110 + match.skill * 60)) % 190); // диаметр круга
    $('ring').style.width = $('ring').style.height = `${game.value}px`;
  }
  if (game.type === 'power') game.value = game.held ? Math.min(1, (performance.now() - game.held) / 1100) : 0;
  $('marker').style.left = `${game.value * 100}%`;
  raf = requestAnimationFrame(frame);
}

function judge() {
  const ok = game.type === 'ring'
    ? Math.abs(game.value - 76) <= (easy ? 30 : 22 - match.skill * 8)
    : Math.abs(game.value - game.center) <= game.width / 2;
  point(ok, ok ? 'ХЛОП!' : 'Мимо!');
}

function defence() {
  const limit = (easy ? 1200 : 950) - match.skill * 300;
  $('info').textContent = `Раунд ${match.round} из 5. Защита: поймайте ладонь, когда появится!`;
  later(rand(1000, 3500), () => {
    const a = $('arena'), b = $('defend');
    b.style.left = `${rand(40, a.clientWidth - 120)}px`;
    b.style.top = `${rand(40, a.clientHeight - 120)}px`;
    b.hidden = false;
    later(limit, () => point(false, 'Не успел!'));
  });
}

function point(ok, text) {
  clearRound();
  if (ok) match.you += 1; else match.bot += 1;
  score();
  $('info').textContent = ok ? 'Очко ваше.' : 'Очко боту.';
  effect(ok, text);
  later(1500, nextRound);
}

$('act').addEventListener('pointerdown', (e) => {
  if (!game) return;
  play('sound-click', 0.5);
  if (game.type !== 'power') return judge();
  e.target.setPointerCapture(e.pointerId);
  game.held = performance.now();
});
['pointerup', 'pointercancel'].forEach((name) => $('act').addEventListener(name, () => {
  if (game?.type === 'power' && game.held) judge();
}));
$('defend').addEventListener('pointerdown', () => { play('sound-click', 0.5); point(true, 'БЛОК!'); });

// Эло понижается только при поражении (ничьих здесь нет: 5 раундов)
function finish() {
  const win = match.you > match.bot;
  const k = me.matches < 20 ? 32 : 16;
  const expected = 1 / (1 + 10 ** ((match.opp.elo - me.elo) / 400));
  let delta = Math.round(k * ((win ? 1 : 0) - expected));
  delta = win ? Math.max(1, delta) : Math.min(-1, delta);
  const old = me.elo;
  me.elo += delta;
  me.matches += 1;
  if (win) me.wins += 1; else me.losses += 1;
  refresh();
  $('outcome').textContent = win ? '🏆 Победа!' : '💔 Поражение';
  $('outcome').className = win ? 'win' : 'lose';
  $('final').textContent = `Счёт ${match.you} : ${match.bot}`;
  $('delta').textContent = `Эло ${old} → ${me.elo} (${delta > 0 ? '+' : ''}${delta})`;
  show('result');
  effect(win, win ? '🎉' : '😵');
  play(win ? 'sound-win' : 'sound-lose', 0.7);
}

// ---------- Ник и пароль ----------
async function hash(text) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(text), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: enc.encode(SALT), iterations: 200000, hash: 'SHA-256' }, key, 256);
  return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
let pending = '';
function modal(password) {
  $('mTitle').textContent = password ? 'Пароль админа' : 'Ваш никнейм';
  $('mInput').type = password ? 'password' : 'text';
  $('mInput').value = password ? '' : me.nickname;
  $('mError').textContent = '';
  $('mCancel').hidden = !password && !me.nickname;
  $('modal').hidden = false;
  if (!password) pending = '';
}
$('mOk').onclick = async () => {
  const value = $('mInput').value;
  if (pending) {
    if (await hash(value) !== HASH) { $('mError').textContent = 'Неверный пароль'; return; }
    admin = true;
    me.nickname = pending;
  } else {
    if (!NICK_RE.test(value)) { $('mError').textContent = '2–16 букв, цифр или _'; return; }
    if (isAdminName(value)) { pending = value; modal(true); return; }
    admin = false;
    me.nickname = value;
  }
  pending = '';
  $('modal').hidden = true;
  refresh();
};
$('mCancel').onclick = () => {
  pending = '';
  if (isAdminName(me.nickname) && !admin) me.nickname = '';
  if (!me.nickname) return modal(false);
  $('modal').hidden = true;
};

// ---------- Лидеры и коды друзей ----------
function leaders() {
  const list = [...BOTS, ...rivals.map((r) => ({ ...r, nickname: `👤 ${r.nickname}` })), { ...me, mine: true }]
    .sort((a, b) => b.elo - a.elo);
  $('rows').replaceChildren(...list.map((p, i) => {
    const tr = document.createElement('tr');
    if (p.mine) tr.className = 'me';
    [i + 1, p.nickname, p.elo].forEach((v) => { tr.insertCell().textContent = v; });
    return tr;
  }));
  show('leaders');
}
$('myCode').onclick = () => {
  $('code').value = btoa(encodeURIComponent(JSON.stringify([me.nickname, me.elo])));
  $('code').select();
  $('codeMsg').textContent = 'Скопируйте код и отправьте другу.';
};
$('addCode').onclick = () => {
  try {
    const [nickname, elo] = JSON.parse(decodeURIComponent(atob($('code').value.trim())));
    if (!NICK_RE.test(nickname) || !Number.isInteger(elo) || nickname === me.nickname) throw new Error();
    rivals = [...rivals.filter((r) => r.nickname !== nickname), { nickname, elo }];
    write('ladushkiRivals', rivals);
    $('code').value = '';
    $('codeMsg').textContent = `${nickname} добавлен.`;
    leaders();
  } catch { $('codeMsg').textContent = 'Это не код друга.'; }
};

// ---------- Админ-панель ----------
$('adminBtn').onclick = () => {
  if (!admin) return;
  $('aElo').value = me.elo;
  $('aWins').value = me.wins;
  $('aLosses').value = me.losses;
  $('aEasy').checked = easy;
  $('aMsg').textContent = '';
  show('admin');
};
$('aSave').onclick = () => {
  const num = (id) => Math.max(0, Math.round(Number($(id).value) || 0));
  Object.assign(me, { elo: num('aElo'), wins: num('aWins'), losses: num('aLosses') });
  easy = $('aEasy').checked;
  refresh();
  $('aMsg').textContent = 'Сохранено.';
};
$('aClear').onclick = () => { rivals = []; write('ladushkiRivals', rivals); $('aMsg').textContent = 'Друзья удалены.'; };
$('aReset').onclick = () => {
  Object.assign(me, { elo: 1200, wins: 0, losses: 0, matches: 0 });
  refresh();
  $('adminBtn').onclick();
};

$('nick').onclick = () => { if (!$('lobby').hidden) modal(false); };
$('play').onclick = startMatch;
$('leadersBtn').onclick = leaders;
$('back').onclick = () => show('lobby');
document.querySelectorAll('.home').forEach((b) => { b.onclick = () => show('lobby'); });

refresh();
if (!me.nickname) modal(false);
else if (isAdminName(me.nickname)) { pending = me.nickname; modal(true); }
