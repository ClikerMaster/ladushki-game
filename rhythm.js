// Экран мини-игр. Очередь и результат определяет сервер.
let cur = null, shownAt = 0, typed = '', holdAt = 0, dTimers = [], dRaf = 0;
const d = (id) => $(id);
const NAMES = { zone: 'Зелёная зона', ring: 'Круг', power: 'Заряд силы', pattern: 'Паттерн', catch: 'Поймай ладонь' };

function dReset() {
  dTimers.forEach(clearTimeout);
  dTimers = [];
  cancelAnimationFrame(dRaf);
  holdAt = 0;
  ['dBtn', 'dSpot', 'dRing', 'dTrack', 'dKeys'].forEach((id) => { d(id).hidden = true; });
}
function dShow(data, text) {
  dReset();
  show('duel');
  d('dScore').textContent = `${data.score[0]} : ${data.score[1]}`;
  d('dInfo').textContent = text;
  d(data.you === 0 ? 'hand0' : 'hand1').classList.add('mine');
  d(data.you === 0 ? 'hand1' : 'hand0').classList.remove('mine');
}
function button(label) { d('dBtn').textContent = label; d('dBtn').hidden = false; }
function answer(value) {
  play('sound-clap', 0.6);
  sock.emit('game:answer', { seq: cur.seq, t: performance.now() - shownAt, value });
  dReset();
  d('dInfo').textContent = 'Принято…';
}
// Дорожка: зелёная зона и бегущая метка
function track(g, position) {
  d('dTrack').hidden = false;
  d('dZone').style.left = `${(g.center - g.width / 2) * 100}%`;
  d('dZone').style.width = `${g.width * 100}%`;
  const move = () => {
    d('dMark').style.left = `${position(performance.now()) * 100}%`;
    dRaf = requestAnimationFrame(move);
  };
  move();
}
const charge = (now) => (holdAt ? Math.min(1, (now - holdAt) / 1100) : 0);

function start(g) {
  shownAt = performance.now();
  if (g.type === 'zone') {
    button('👏 ХЛОП');
    track(g, (now) => 1 - Math.abs(((g.offset + ((now - shownAt) / 1000) * g.speed * 2) % 2) - 1));
  }
  if (g.type === 'ring') {
    button('👏 ХЛОП');
    d('dRing').hidden = false;
    d('dRing').animate([{ transform: 'scale(3)' }, { transform: 'scale(1)' }], { duration: g.target, fill: 'forwards' });
  }
  if (g.type === 'power') { button('✊ Держи и отпусти'); track(g, charge); }
  if (g.type === 'catch') {
    const spot = d('dSpot');
    d('dInfo').textContent = 'Приготовьтесь ловить…';
    dTimers.push(setTimeout(() => {
      spot.style.left = `${10 + g.x * 60}%`;
      spot.style.top = `${10 + g.y * 60}%`;
      spot.hidden = false;
      shownAt = performance.now();
      dTimers.push(setTimeout(() => { spot.hidden = true; }, g.windowMs));
    }, 700 + g.x * 1800));
  }
  if (g.type === 'pattern') {
    typed = '';
    d('dInfo').textContent = `Запомните: ${g.pattern.split('').join(' - ')}`;
    dTimers.push(setTimeout(() => {
      d('dInfo').textContent = 'Повторите!';
      d('dKeys').hidden = false;
    }, 2000));
  }
}

function bindDuel(socket) {
  socket.on('game:minigame-start', (g) => {
    cur = g;
    const mine = g.actor === 'both' || g.actor === g.you;
    const who = g.actor === 'both' ? 'ВМЕСТЕ' : mine ? 'Ваш ход' : 'Ход соперника';
    dShow(g, `${who}: ${NAMES[g.type]}`);
    d('dDots').textContent = ['1', '2', '1', '2', 'ВМЕСТЕ'].map((s, i) => (i === g.step ? `[${s}]` : s)).join(' → ');
    if (mine) start(g);
  });
  socket.on('game:minigame-end', (e) => {
    dShow(e, e.win === null ? 'Очко никому.' : e.win ? 'Очко ваше!' : 'Очко сопернику.');
    // Успешный хлопок: ладонь «бьёт» и светится
    e.ok.forEach((i) => {
      const x = e.actor === 'both' ? (i ? -60 : 60) : 0;
      d(`hand${i}`).animate([{}, { transform: `translateX(${x}px) scale(1.6)`, filter: 'drop-shadow(0 0 20px #fbbf24)' }, {}], 350);
    });
    if (e.ok.length) play('sound-clap', 0.6);
    if (e.win !== null) effect(e.win, e.win ? 'ОЧКО!' : 'Мимо!');
  });
}

d('dBtn').addEventListener('pointerdown', (e) => {
  if (cur.type !== 'power') return answer();
  e.target.setPointerCapture(e.pointerId);
  holdAt = performance.now();
});
['pointerup', 'pointercancel'].forEach((name) => d('dBtn').addEventListener(name, () => {
  if (cur?.type === 'power' && holdAt) answer(charge(performance.now()));
}));
d('dSpot').addEventListener('pointerdown', () => answer());
document.querySelectorAll('#dKeys button').forEach((b) => b.addEventListener('pointerdown', () => {
  typed += b.dataset.k;
  d('dInfo').textContent = typed.split('').join(' - ');
  if (typed.length === cur.pattern.length) answer(typed);
}));
