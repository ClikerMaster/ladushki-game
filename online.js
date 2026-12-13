// Онлайн-режим поверх game.js: оба игрока проходят по 5 раундов, сервер сравнивает счёт.
let sock = null, searching = false;
const net = (text) => { $('net').textContent = text; };

function setSearching(on) {
  searching = on;
  $('play').disabled = on;
  $('onlineBtn').textContent = on ? 'Отменить поиск' : '🌐 Онлайн-бой';
}
let isAdmin = false, myPrefix = null, sentNick = '', foe = null, showing = false;
function badge(el, prefix) {
  if (!prefix) return;
  const span = document.createElement('span');
  span.className = `pref p-${prefix}`;
  span.textContent = { developer: 'РАЗРАБОТЧИК', tester: 'Тестировщик', media: 'Медия', rep: '+rep' }[prefix];
  el.append(span);
}
const baseRefresh = refresh;
refresh = () => {
  baseRefresh();
  if (!sock && me.nickname) setTimeout(connect);
  badge($('nick'), myPrefix);
  $('adminBtn').hidden = !isAdmin;
  // Сменили ник — переподключаемся, чтобы сервер его узнал
  if (sock && sentNick && sentNick !== me.nickname) { sentNick = me.nickname; sock.disconnect().connect(); }
};

// Таблица всегда запрашивается у сервера заново
function loadTop() {
  $('rows').replaceChildren();
  $('codeMsg').textContent = 'Загружаем общую таблицу…';
  connect().emit('top', (list) => {
    $('rows').replaceChildren(...list.map((p, i) => {
      const tr = document.createElement('tr');
      if (p.me) tr.className = 'me';
      [i + 1, p.nickname, p.elo, `${p.wins}/${p.losses}`].forEach((v) => { tr.insertCell().textContent = v; });
      badge(tr.cells[1], p.prefix);
      return tr;
    }));
    $('codeMsg').textContent = 'Победы/поражения — в правом столбце';
  });
}

// Уведомления показываются по одному
function showNote(list) {
  if (showing || !list.length) return;
  showing = true;
  const [n, ...rest] = list;
  const box = document.createElement('div');
  box.id = 'modal';
  const inner = document.createElement('div');
  inner.className = 'box';
  const text = document.createElement('p');
  text.textContent = `${n.delta > 0 ? `Вам выдал +${n.delta}` : `У вас забрал ${-n.delta}`} Эло игрок ${n.fromNickname}. Причина: ${n.reason}. Теперь у вас ${n.newElo} Эло.`;
  const ok = document.createElement('button');
  ok.textContent = 'Понятно';
  ok.onclick = () => { sock.emit('notification:read', n.id); box.remove(); showing = false; showNote(rest); };
  inner.append(text, ok);
  box.append(inner);
  document.body.append(box);
}
const onlineScore = () => { $('score').textContent = `${match.you} : ${match.oppScore}`; };

function connect() {
  if (sock) return sock;
  let id = read('ladushkiId', null);
  if (!id) {
    id = 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));
    write('ladushkiId', id);
  }
  $('myId').textContent = `Ваш ID: ${id}`;
  sentNick = me.nickname;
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
    foe = opp;
    setSearching(false);
    net('');
    easy = false; // лёгкий режим админа в онлайне не действует
    match = { online: true, skill: 0.4, you: 0, bot: 0, round: 0, oppScore: 0 };
    clearRound();
    $('modal').hidden = true;
    onlineScore();
    show('game');
    $('info').textContent = `Соперник: ${opp.nickname} (${opp.elo}). Приготовьтесь!`;
    badge($('info'), opp.prefix);
    show('game');
  });
  sock.on('opp', (value) => { if (match?.online) { match.oppScore = value; onlineScore(); } });
  sock.on('profile', (p) => {
    // Сервер — единственный источник Эло, побед и поражений
    Object.assign(me, { elo: p.elo, wins: p.wins, losses: p.losses, matches: p.matches });
    myPrefix = p.prefix;
    isAdmin = p.isAdmin;
    refresh();
  });
  sock.on('notifications:list', showNote);
  sock.on('bot-saved', (r) => {
    const d = r.newElo - r.oldElo;
    $('delta').textContent = `Эло: было ${r.oldElo} → стало ${r.newElo} (Δ${d >= 0 ? '+' : ''}${d})`;
  });
  sock.on('save-error', () => {
    match.ended = true;
    clearRound();
    show('lobby');
    net('Не удалось сохранить результат. Эло не изменилось.');
  });
  sock.on('result', (r) => {
    match.ended = true;
    clearRound();
    dReset();
    const win = r.s === 1, lose = r.s === 0;
    $('outcome').textContent = win ? '🏆 Победа!' : lose ? '💔 Поражение' : '🤝 Ничья';
    $('outcome').className = win ? 'win' : lose ? 'lose' : '';
    $('final').textContent = `Счёт ${r.you} : ${r.opp}, соперник ${foe?.nickname}`;
    const delta = r.newElo - r.oldElo;
    $('delta').textContent = `Эло: было ${r.oldElo} → стало ${r.newElo} (Δ${delta >= 0 ? '+' : ''}${delta})`;
    badge($('final'), foe?.prefix);
    loadTop();
    show('result');
    if (win || lose) { effect(win, win ? '🎉' : '😵'); play(win ? 'sound-win' : 'sound-lose', 0.7); }
  });
  bindDuel(sock);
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
  if (!match.online) {
    const botElo = match.opp.elo, win = match.you > match.bot;
    baseFinish();
    if (!easy && me.nickname) connect().emit('bot-result', { win, botElo });
    return;
  }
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

// ---------- Админ-панель (права проверяет сервер) ----------
$('adminBtn').onclick = () => { $('aEasy').checked = easy; $('aMsg').textContent = ''; show('admin'); };
$('aEasy').onchange = () => { easy = $('aEasy').checked; };
const adminSend = (event, data) => sock.emit(event, data, (r) => { $('aMsg').textContent = r.message; });
$('aElo').onclick = () => adminSend('admin:elo-edit', {
  nickname: $('aNick').value, delta: Number($('aDelta').value), reason: $('aReason').value,
});
$('aSetPrefix').onclick = () => adminSend('admin:prefix-set', { nickname: $('aNick').value, prefix: $('aPrefix').value || null });

if (me.nickname) connect();
