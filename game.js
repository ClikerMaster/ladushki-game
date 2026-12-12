// ЛАДУШКИ — игра против бота. Без сервера: всё хранится в localStorage этого браузера.
const $ = (id) => document.getElementById(id);
const KEY = 'ladushkiBot';
const BOTS = [['Черепаха', 900], ['Ёжик', 1000], ['Барсук', 1100], ['Пингвин', 1200], ['Енот', 1300],
  ['Лиса', 1400], ['Рысь', 1500], ['Сокол', 1650], ['Молния', 1800]]
  .map(([name, elo]) => ({ nickname: `🤖 ${name}`, elo }));

let me = { nickname: '', elo: 1200, wins: 0, losses: 0, matches: 0 };
try { me = { ...me, ...JSON.parse(localStorage.getItem(KEY)) }; } catch { /* нет сохранения */ }
const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(me)); } catch { /* приватный режим */ } };

let match = null, timers = [], raf = 0, turn = null, defendStart = 0, strip = null;
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v) => Math.max(0, Math.min(1, v));
const later = (ms, fn) => timers.push(setTimeout(fn, ms));
const show = (screen) => document.querySelectorAll('section').forEach((s) => { s.hidden = s.id !== screen; });
const header = () => { $('nick').textContent = me.nickname; $('elo').textContent = `Эло ${me.elo}`; };
const setScore = () => { $('score').textContent = `${match.you} : ${match.bot}`; };

function clearRound() {
  timers.forEach(clearTimeout);
  timers = [];
  cancelAnimationFrame(raf);
  turn = strip = null;
  ['track', 'clap', 'stop', 'defend'].forEach((id) => { $(id).hidden = true; });
}

// ---------- Звуки ----------
function play(id, volume) {
  const a = $(id);
  a.volume = volume;
  a.currentTime = 0;
  a.play().catch(() => {});
}
const click = () => play('sound-click', 0.5);
// iPhone разрешает звук только после касания: «прогреваем» звуки результата
document.addEventListener('pointerdown', () => {
  ['sound-win', 'sound-lose'].forEach((id) => {
    const a = $(id);
    a.muted = true;
    a.play().then(() => { a.pause(); a.muted = false; }).catch(() => { a.muted = false; });
  });
}, { once: true });

// ---------- Матч ----------
function startMatch() {
  clearRound();
  // Случайный из трёх ботов, ближайших по Эло
  const near = [...BOTS].sort((a, b) => Math.abs(a.elo - me.elo) - Math.abs(b.elo - me.elo)).slice(0, 3);
  const bot = near[Math.floor(Math.random() * 3)];
  match = {
    opp: bot, skill: clamp((bot.elo - 900) / 900), you: 0, bot: 0, round: 0,
    mode: Math.random() < 0.5 ? 'clap' : 'strip', youFirst: Math.random() < 0.5,
  };
  const isClap = match.mode === 'clap';
  $('mode').textContent = isClap ? 'Режим «Хлопок»' : 'Режим «Стоп-полоса»';
  $('rules').textContent = isClap
    ? (match.youFirst ? 'Вы атакуете первым.' : 'Вы защищаетесь первым.')
    : 'Остановите маркер ближе к центру зелёной зоны.';
  $('vs').textContent = `Соперник: ${bot.nickname} (${bot.elo})`;
  setScore();
  show('intro');
  later(2000, nextRound);
}

function nextRound() {
  clearRound();
  if (match.round >= 5) return finish();
  match.round += 1;
  show('game');
  if (match.mode === 'clap') clapRound(); else stripRound();
}

// ---------- Режим «Хлопок» ----------
function clapRound() {
  const attacking = (match.round % 2 === 1) === match.youFirst;
  turn = { attacking, window: 900 - (match.round - 1) * 50 };
  $('info').textContent = `Обмен ${match.round} из 5. ` + (attacking
    ? 'Хлопайте, когда захотите (до 8 с).' : `Ждите круг, на реакцию ${turn.window} мс.`);
  if (attacking) {
    $('clap').hidden = false;
    later(8000, () => point(false, 'Время вышло.'));
  } else {
    later(rand(1000, 4500), showCircle);
  }
}

function showCircle() {
  const arena = $('arena'), btn = $('defend'), size = rand(70, 90);
  const m = Math.max(40, arena.clientWidth * 0.1);
  btn.style.width = btn.style.height = `${size}px`;
  btn.style.left = `${m + Math.random() * Math.max(0, arena.clientWidth - size - 2 * m)}px`;
  btn.style.top = `${40 + Math.random() * Math.max(0, arena.clientHeight - size - 80)}px`;
  btn.hidden = false;
  defendStart = performance.now();
  later(turn.window, () => point(false, 'Не успели.'));
}

function point(youWon, text) {
  clearRound();
  if (youWon) match.you += 1; else match.bot += 1;
  setScore();
  $('info').textContent = `${text} ${youWon ? 'Очко ваше.' : 'Очко боту.'}`;
  later(1500, nextRound);
}

$('clap').addEventListener('pointerdown', () => {
  click();
  clearRound();
  $('info').textContent = 'Хлопок! Бот реагирует…';
  // Чем сильнее бот, тем быстрее реакция
  const reaction = 950 - 300 * match.skill + rand(-200, 200);
  const window_ = 900 - (match.round - 1) * 50;
  later(Math.min(reaction, window_), () => point(reaction > window_,
    reaction > window_ ? 'Бот не успел.' : `Бот успел за ${Math.round(reaction)} мс.`));
});
$('defend').addEventListener('pointerdown', () => {
  if (!turn) return;
  const reaction = performance.now() - defendStart;
  click();
  point(reaction <= turn.window, `Реакция ${Math.round(reaction)} мс.`);
});

// ---------- Режим «Стоп-полоса» ----------
const markerAt = (s, ms) => 1 - Math.abs(((s.offset + (ms / 1000) * s.speed * 2) % 2) - 1);

function stripRound() {
  const width = 0.25 - (match.round - 1) * 0.0375;
  strip = {
    width, center: rand(0.1 + width / 2, 0.9 - width / 2), offset: rand(0, 2),
    speed: 0.5 + (match.round - 1) * 0.15, start: performance.now() + 1500,
  };
  $('track').hidden = $('stop').hidden = false;
  $('zone').style.left = `${(strip.center - width / 2) * 100}%`;
  $('zone').style.width = `${width * 100}%`;
  frame();
  later(7500, () => stopStrip(null));
}

function frame() {
  const ms = performance.now() - strip.start;
  $('marker').style.left = `${markerAt(strip, Math.max(0, ms)) * 100}%`;
  $('info').textContent = `Раунд ${match.round} из 5. ${ms < 0 ? 'Приготовьтесь…' : 'Жмите «Стоп»!'}`;
  raf = requestAnimationFrame(frame);
}

function stopStrip(x) {
  const s = strip;
  clearRound();
  const you = x === null ? 0 : Math.round(clamp(1 - Math.abs(x - s.center) / (s.width / 2)) * 100);
  const bot = Math.round(clamp(0.25 + 0.55 * match.skill + rand(-0.3, 0.3)) * 100);
  match.you += you;
  match.bot += bot;
  setScore();
  $('track').hidden = false;
  if (x !== null) $('marker').style.left = `${x * 100}%`;
  $('info').textContent = `Вы: +${you}. Бот: +${bot}`;
  later(2000, nextRound);
}

$('stop').addEventListener('pointerdown', () => {
  if (!strip) return;
  const ms = performance.now() - strip.start;
  if (ms < 0) return;
  click();
  stopStrip(markerAt(strip, ms));
});

// ---------- Эло: понижается только при поражении ----------
function finish() {
  const s = match.you > match.bot ? 1 : match.you < match.bot ? 0 : 0.5;
  const k = me.matches < 20 ? 32 : 16;
  const expected = 1 / (1 + 10 ** ((match.opp.elo - me.elo) / 400));
  let delta = Math.round(k * (s - expected));
  if (s === 1) delta = Math.max(1, delta);
  if (s === 0.5) delta = Math.max(0, delta);
  if (s === 0) delta = Math.min(-1, delta);
  const old = me.elo;
  me.elo += delta;
  me.matches += 1;
  if (s === 1) me.wins += 1;
  if (s === 0) me.losses += 1;
  persist();
  header();
  $('outcome').textContent = s === 1 ? 'Победа!' : s === 0 ? 'Поражение' : 'Ничья';
  $('outcome').className = s === 1 ? 'win' : s === 0 ? 'lose' : '';
  $('final').textContent = `Счёт ${match.you} : ${match.bot}`;
  $('delta').textContent = `Эло ${old} → ${me.elo} (${delta >= 0 ? '+' : ''}${delta})`;
  show('result');
  if (s === 1) play('sound-win', 0.7);
  if (s === 0) play('sound-lose', 0.7);
}

// ---------- Меню, ник, лидеры ----------
function openModal() {
  $('nickInput').value = me.nickname;
  $('nickError').textContent = '';
  $('modal').hidden = false;
}
$('nickSave').onclick = () => {
  const value = $('nickInput').value;
  if (!/^[A-Za-zА-Яа-яЁё0-9_]{2,16}$/.test(value)) {
    $('nickError').textContent = 'Нужно 2–16 букв, цифр или _ без пробелов';
    return;
  }
  me.nickname = value;
  persist();
  header();
  $('modal').hidden = true;
};
$('nick').onclick = () => { if (!$('lobby').hidden) openModal(); };
$('play').onclick = () => { click(); startMatch(); };
$('back').onclick = () => show('lobby');
$('leadersBack').onclick = () => show('lobby');
$('leadersBtn').onclick = () => {
  const list = [...BOTS, { ...me, me: true }].sort((a, b) => b.elo - a.elo);
  $('rows').replaceChildren(...list.map((p, i) => {
    const tr = document.createElement('tr');
    if (p.me) tr.className = 'me';
    [i + 1, p.nickname, p.elo, p.me ? `${p.wins}/${p.losses}` : ''].forEach((v) => {
      tr.insertCell().textContent = v;
    });
    return tr;
  }));
  show('leaders');
};

header();
show('lobby');
if (!me.nickname) openModal();
