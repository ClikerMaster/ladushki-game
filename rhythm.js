// Экран ладушек для онлайн-боя. Все решения принимает сервер.
let cur = null, shownAt = 0, typed = '', dTimers = [], dRaf = 0;
const d = (id) => $(id);

function dReset() {
  dTimers.forEach(clearTimeout);
  dTimers = [];
  cancelAnimationFrame(dRaf);
  ['dBtn', 'dSpot', 'dRing', 'dTrack', 'dKeys'].forEach((id) => { d(id).hidden = true; });
}
function dShow(data, text) {
  cur = data;
  dReset();
  show('duel');
  d('dScore').textContent = `${data.score[0]} : ${data.score[1]}`;
  d('dInfo').textContent = text;
  d(data.you === 0 ? 'hand0' : 'hand1').classList.add('mine');
  d(data.you === 0 ? 'hand1' : 'hand0').classList.remove('mine');
  shownAt = performance.now();
}
function dButton(label) { d('dBtn').textContent = label; d('dBtn').hidden = false; }
function dRing(ms) {
  d('dRing').hidden = false;
  d('dRing').animate([{ transform: 'scale(3)' }, { transform: 'scale(1)' }], { duration: ms, fill: 'forwards' });
}
function answer(value) {
  const t = performance.now() - shownAt;
  play('sound-clap', 0.6);
  sock.emit(cur.type ? 'game:answer' : 'game:tap', { seq: cur.seq, t, value });
  dReset();
}

function bindDuel(socket) {
  socket.on('game:cycle-step', (s) => {
    const mine = s.actor === 'both' || s.actor === s.you;
    dShow(s, s.actor === 'both' ? 'ВМЕСТЕ! Жмите, когда круг сожмётся.' : mine ? 'Ваш хлопок!' : 'Хлопает соперник…');
    d('dDots').textContent = [0, 1, 2, 3, 4].map((i) => (i <= s.step ? '●' : '○')).join(' ');
    if (mine) dButton(s.actor === 'both' ? '👏 ВМЕСТЕ' : '👏 ХЛОП');
    if (s.actor === 'both') dRing(s.target);
  });
  socket.on('game:clap', (c) => {
    play('sound-clap', 0.6);
    const hands = c.actor === 'both' ? [0, 1] : [c.actor];
    hands.forEach((i) => {
      const x = c.actor === 'both' ? (i ? -60 : 60) : 0;
      d(`hand${i}`).animate([{}, { transform: `translateX(${x}px) scale(1.6)`, filter: 'drop-shadow(0 0 20px #fbbf24)' }, {}], 350);
    });
  });
  socket.on('game:minigame-start', (g) => {
    const names = { reaction: 'Хлопок на реакцию', sync: 'Синхронный хлопок', pattern: 'Паттерн', strip: 'Стоп-полоса' };
    dShow(g, `Мини-игра: ${names[g.type]}`);
    d('dDots').textContent = '';
    if (g.type === 'reaction') {
      if (g.role === 'attack') dButton('👏 Атаковать');
      if (g.role === 'defend') {
        const spot = d('dSpot');
        spot.style.left = `${10 + g.x * 60}%`;
        spot.style.top = `${10 + g.y * 60}%`;
        spot.hidden = false;
        dTimers.push(setTimeout(() => { spot.hidden = true; }, g.windowMs));
      }
    }
    if (g.type === 'sync') { dButton('👏 ХЛОП'); dRing(g.target); }
    if (g.type === 'pattern') {
      typed = '';
      d('dInfo').textContent = `Запомните: ${g.pattern.split('').join(' - ')}`;
      dTimers.push(setTimeout(() => {
        d('dInfo').textContent = 'Повторите!';
        d('dKeys').hidden = false;
        shownAt = performance.now();
      }, 2000));
    }
    if (g.type === 'strip') {
      d('dTrack').hidden = false;
      d('dZone').style.left = `${(g.center - g.width / 2) * 100}%`;
      d('dZone').style.width = `${g.width * 100}%`;
      dButton('Стоп');
      const move = () => {
        const ms = performance.now() - shownAt;
        d('dMark').style.left = `${(1 - Math.abs(((g.offset + (ms / 1000) * g.speed * 2) % 2) - 1)) * 100}%`;
        dRaf = requestAnimationFrame(move);
      };
      move();
    }
  });
  socket.on('game:minigame-end', (e) => {
    dShow(e, e.win === null ? 'Очко никому.' : e.win ? 'Очко ваше!' : 'Очко сопернику.');
    if (e.win !== null) effect(e.win, e.win ? 'ОЧКО!' : 'Мимо!');
  });
}

d('dBtn').addEventListener('pointerdown', () => answer());
d('dSpot').addEventListener('pointerdown', () => answer());
document.querySelectorAll('#dKeys button').forEach((b) => b.addEventListener('pointerdown', () => {
  play('sound-clap', 0.6);
  typed += b.dataset.k;
  d('dInfo').textContent = typed.split('').join(' - ');
  const need = cur.pattern.length;
  if (typed.length === need) answer(typed);
}));
