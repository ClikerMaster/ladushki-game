// Онлайн-режим поверх game.js: оба игрока проходят по 5 раундов, сервер сравнивает счёт.
let sock = null, searching = false;
const net = (text) => { $('net').textContent = text; };

function setSearching(on) {
  searching = on;
  $('play').disabled = on;
  $('onlineBtn').textContent = on ? 'Отменить поиск' : '🌐 Онлайн-бой';
}
// Шапка: Эло против ботов и отдельно онлайн-Эло из базы
let onlineElo = null;
const baseRefresh = refresh;
refresh = () => {
  baseRefresh();
  if (onlineElo !== null) $('elo').textContent = `🤖 ${me.elo} · 🌐 ${onlineElo}`;
};

// Таблица всегда запрашивается у сервера заново
function loadTop() {
  $('rows').replaceChildren();
  $('codeMsg').textContent = 'Загружаем общую таблицу…';
  connect().emit('top', (list) => {
    $('rows').replaceChildren(...list.map((p, i) => {
      const tr = document.createElement('tr');
      if (p.me) tr.className = 'me';
      [i + 1, p.nickname, p.elo].forEach((v) => { tr.insertCell().textContent = v; });
      return tr;
    }));
    $('codeMsg').textContent = 'Общий онлайн-рейтинг';
  });
}
const onlineScore = () => { $('score').textContent = `${match.you} : ${match.oppScore}`; };

function connect() {
  if (sock) return sock;
  let id = read('ladushkiId', null);
  if (!id) {
    id = 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));
    write('ladushkiId', id);
  }
  sock = io(SERVER_URL, { auth: (cb) => cb({ playerId: id, nickname: me.nickname }) });
  sock.on('connect', () => {
    net(searching ? 'Ищем соперника…' : '');
    if (searching) sock.emit('find', me.nickname);
  });
  sock.on('connect_error', () => {
    net('Сервер просыпается, подождите ~1 минуту…');
    if (!sock.active) setTimeout(() => sock.connect(), 5000);
  });
  sock.on('disconnect', () => {
    if (match?.online && !match.ended) { match.ended = true; clearRound(); show('lobby'); net('Связь потеряна.'); }
  });
  sock.on('found', (opp) => {
    setSearching(false);
    net('');
    easy = false; // лёгкий режим админа в онлайне не действует
    match = { online: true, skill: 0.4, you: 0, bot: 0, round: 0, oppScore: 0 };
    clearRound();
    $('modal').hidden = true;
    onlineScore();
    show('game');
    $('info').textContent = `Соперник: ${opp.nickname} (${opp.elo}). Приготовьтесь!`;
    later(2000, nextRound);
  });
  sock.on('opp', (value) => { if (match?.online) { match.oppScore = value; onlineScore(); } });
  sock.on('profile', (p) => { onlineElo = p.elo; refresh(); });
  sock.on('save-error', () => {
    match.ended = true;
    clearRound();
    show('lobby');
    net('Не удалось сохранить результат. Эло не изменилось.');
  });
  sock.on('result', (r) => {
    match.ended = true;
    clearRound();
    const win = r.s === 1, lose = r.s === 0;
    $('outcome').textContent = win ? '🏆 Победа!' : lose ? '💔 Поражение' : '🤝 Ничья';
    $('outcome').className = win ? 'win' : lose ? 'lose' : '';
    $('final').textContent = `Счёт ${r.you} : ${r.opp}`;
    const delta = r.newElo - r.oldElo;
    $('delta').textContent = `Эло: было ${r.oldElo} → стало ${r.newElo} (Δ${delta >= 0 ? '+' : ''}${delta})`;
    onlineElo = r.newElo;
    refresh();
    loadTop();
    show('result');
    if (win || lose) { effect(win, win ? '🎉' : '😵'); play(win ? 'sound-win' : 'sound-lose', 0.7); }
  });
  return sock;
}

// Подключаемся к функциям game.js
const basePoint = point, baseFinish = finish;
point = (ok, text) => {
  basePoint(ok, text);
  if (!match.online) return;
  sock.emit('progress', ok);
  onlineScore();
  $('info').textContent = ok ? 'Успех!' : 'Промах.';
};
finish = () => {
  if (!match.online) return baseFinish();
  $('info').textContent = 'Ждём, пока соперник закончит…';
};

$('onlineBtn').onclick = () => {
  if (searching) { setSearching(false); sock.emit('cancel'); net(''); return; }
  if (!me.nickname) return modal(false);
  setSearching(true);
  net('Ищем соперника…');
  connect();
  if (sock.connected) sock.emit('find', me.nickname);
};
$('leadersBtn').onclick = () => {
  if (!me.nickname) return modal(false);
  show('leaders');
  loadTop();
};
