// Экран мини-игр. Очередь и результат определяет сервер.
let cur = null, shownAt = 0, typed = '', pops = [], dTimers = [], dRaf = 0;
const d = (id) => $(id);
const NAMES = { zone: 'Зелёная зона', ring: 'Круг', buttons: 'Все кнопки', catch: 'Поймай ладонь' };

function dReset() {
  dTimers.forEach(clearTimeout);
  dTimers = [];
  cancelAnimationFrame(dRaf);
  pops.forEach((b) => b.remove());
  pops = [];
  ['dBtn', 'dSpot', 'dRing', 'dTrack'].forEach((id) => { d(id).hidden = true; });
}
function dShow(data, text) {
  dReset();
  show('duel');
  if (data.level !== undefined) d('dScore').textContent = `Раунд ${data.level + 1}`;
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
  // Несколько кнопок выскакивают одна за другой: надо нажать все
  if (g.type === 'buttons') {
    d('dInfo').textContent = `Нажмите все кнопки: ${g.cells.length} шт.`;
    let hit = 0;
    g.cells.forEach((cell, i) => dTimers.push(setTimeout(() => {
      const b = document.createElement('button');
      b.className = 'pop';
      b.textContent = '👏';
      b.style.left = `${8 + (cell % 3) * 33}%`;
      b.style.top = `${2 + Math.floor(cell / 3) * 24}%`;
      b.addEventListener('pointerdown', () => {
        b.remove();
        play('sound-clap', 0.6);
        hit += 1;
        if (hit === g.cells.length) answer(hit);
      });
      d('dArena').append(b);
      pops.push(b);
    }, i * 120)));
    dTimers.push(setTimeout(() => answer(hit), g.limit));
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

d('dBtn').addEventListener('pointerdown', () => answer());
d('dSpot').addEventListener('pointerdown', () => answer());
