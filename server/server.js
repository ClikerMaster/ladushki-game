// Онлайн-бои 1 на 1 и общая таблица лидеров. База — Upstash (firebase.js).
require('dotenv').config();
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');
const db = require('./firebase');
const { newElo } = require('./elo');
const { validId, validNick } = require('./auth');

const app = express();
app.get('/', (req, res) => res.type('text/plain; charset=utf-8').send('ЛАДУШКИ ОНЛАЙН — Socket.IO server is running'));
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: (process.env.CLIENT_ORIGIN || '*').split(',') } });

let waiting = null;       // сокет игрока в очереди
const busy = new Set();   // playerId в матче
// Админы: playerId через запятую в переменной ADMIN_IDS
const ADMINS = new Set((process.env.ADMIN_IDS || '').split(',').map((v) => v.trim()).filter(Boolean));
const PREFIXES = ['developer', 'tester', 'media', 'rep'];
const botLimit = new Map();

async function sendProfile(socket) {
  const p = await db.get(socket.data.id);
  socket.emit('profile', {
    elo: p.elo, wins: p.wins, losses: p.losses, matches: p.matches,
    prefix: p.prefix || null, isAdmin: ADMINS.has(socket.data.id),
  });
  if (p.notes?.length) socket.emit('notifications:list', p.notes);
}
// Обновить профиль у игрока, если он сейчас в сети
async function pushTo(id) {
  for (const s of io.sockets.sockets.values()) if (s.data.id === id) await sendProfile(s);
}
async function findByNick(nickname) {
  const name = String(nickname || '').trim().toLowerCase();
  const found = (await db.all()).filter((p) => p.nickname?.toLowerCase() === name);
  if (!found.length) throw new Error('Игрок с таким ником не найден');
  if (found.length > 1) throw new Error('Несколько игроков с таким ником');
  return found[0];
}
const safe = (fn) => async (...args) => {
  try { await fn(...args); } catch (e) { console.error(e.message); }
};

io.use(async (socket, next) => {
  const { playerId, nickname } = socket.handshake.auth || {};
  if (!validId(playerId) || !validNick(nickname)) return next(new Error('bad_auth'));
  try {
    const p = await db.getOrCreate(playerId, nickname);
    if (p.nickname !== nickname) await db.update({ [`players/${playerId}/nickname`]: nickname });
    socket.data.id = playerId;
    next();
  } catch (e) { console.error(e.message); next(new Error('db_error')); }
});

async function start(a, b) {
  const room = { p: [a, b], score: [0, 0], rounds: [0, 0], last: [0, 0], over: false };
  room.p.forEach((s) => { s.data.room = room; busy.add(s.data.id); });
  const info = await Promise.all(room.p.map((s) => db.get(s.data.id)));
  if (room.over) return;
  room.p.forEach((s, i) => s.emit('found', { nickname: info[1 - i].nickname, elo: info[1 - i].elo, prefix: info[1 - i].prefix }));
  room.timer = setTimeout(safe(() => finish(room)), 90000);
}

// loser задан, если игрок вышел из матча
async function finish(room, loser) {
  if (room.over) return;
  room.over = true;
  clearTimeout(room.timer);
  const [x, y] = room.score;
  const first = loser !== undefined ? (loser === 0 ? 0 : 1) : x === y ? 0.5 : x > y ? 1 : 0;
  const s = [first, 1 - first];
  try {
    const old = await Promise.all(room.p.map((p) => db.get(p.data.id)));
    const changes = {};
    const elo = old.map((p, i) => {
      let value = newElo(p, old[1 - i].elo, s[i]);
      // Эло понижается только при поражении
      if (s[i] === 1) value = Math.max(value, p.elo + 1);
      if (s[i] === 0.5) value = Math.max(value, p.elo);
      const key = `players/${room.p[i].data.id}`;
      changes[`${key}/elo`] = value;
      changes[`${key}/matches`] = p.matches + 1;
      changes[`${key}/wins`] = p.wins + (s[i] === 1 ? 1 : 0);
      changes[`${key}/losses`] = p.losses + (s[i] === 0 ? 1 : 0);
      return value;
    });
    await db.update(changes); // оба игрока одной записью
    // Результат с новым Эло уходит только после успешного сохранения
    room.p.forEach((p, i) => p.emit('result', {
      s: s[i], you: room.score[i], opp: room.score[1 - i], oldElo: old[i].elo, newElo: elo[i],
    }));
    await Promise.all(room.p.map(sendProfile));
  } catch (e) {
    console.error(`elo update failed: ${e.message}`);
    room.p.forEach((p) => p.emit('save-error'));
  } finally {
    room.p.forEach((p) => { busy.delete(p.data.id); p.data.room = null; });
  }
}

io.on('connection', (socket) => {
  const id = socket.data.id;
  // Онлайн-Эло сразу после подключения
  safe(sendProfile)(socket);

  // Матч с ботом тоже идёт в общий рейтинг
  socket.on('bot-result', safe(async (data) => {
    if (Date.now() - (botLimit.get(id) || 0) < 10000 || busy.has(id)) return;
    botLimit.set(id, Date.now());
    const p = await db.get(id);
    const win = data?.win === true;
    const botElo = Math.min(1800, Math.max(900, Number(data?.botElo) || 1200));
    const value = win ? Math.max(p.elo + 1, newElo(p, botElo, 1)) : Math.max(0, Math.min(p.elo - 1, newElo(p, botElo, 0)));
    await db.update({
      [`players/${id}/elo`]: value,
      [`players/${id}/matches`]: p.matches + 1,
      [`players/${id}/wins`]: p.wins + (win ? 1 : 0),
      [`players/${id}/losses`]: p.losses + (win ? 0 : 1),
    });
    socket.emit('bot-saved', { oldElo: p.elo, newElo: value });
    await sendProfile(socket);
  }));

  // Общая проверка прав и ответ админу
  const adminOn = (event, fn) => socket.on(event, async (data, ack) => {
    if (typeof ack !== 'function') return;
    if (!ADMINS.has(id)) return ack({ ok: false, message: 'Нет прав' });
    try { ack({ ok: true, message: await fn(data || {}) }); } catch (e) { ack({ ok: false, message: e.message }); }
  });
  adminOn('admin:elo-edit', async ({ nickname, delta, reason }) => {
    const text = String(reason || '').trim();
    if (!Number.isInteger(delta) || delta === 0) throw new Error('Дельта: целое число, не ноль');
    if (text.length < 3 || text.length > 200) throw new Error('Причина: 3–200 символов');
    const target = await findByNick(nickname);
    const value = Math.max(0, target.elo + delta);
    const me = await db.get(id);
    const note = {
      id: `${Date.now()}`, type: 'elo_change', delta: value - target.elo, newElo: value,
      fromNickname: me.nickname, reason: text, createdAt: Date.now(),
    };
    await db.update({ [`players/${target.id}/elo`]: value, [`players/${target.id}/notes`]: [...(target.notes || []), note].slice(-10) });
    await pushTo(target.id);
    return `${target.nickname}: ${target.elo} → ${value}`;
  });
  adminOn('admin:prefix-set', async ({ nickname, prefix }) => {
    if (prefix !== null && !PREFIXES.includes(prefix)) throw new Error('Неизвестный префикс');
    const target = await findByNick(nickname);
    await db.update({ [`players/${target.id}/prefix`]: prefix });
    await pushTo(target.id);
    return `Префикс игрока ${target.nickname} обновлён`;
  });
  socket.on('notification:read', safe(async (noteId) => {
    const p = await db.get(id);
    await db.update({ [`players/${id}/notes`]: (p.notes || []).filter((n) => n.id !== noteId) });
  }));

  socket.on('find', safe(async (nickname) => {
    if (busy.has(id)) return;
    if (validNick(nickname)) await db.update({ [`players/${id}/nickname`]: nickname });
    if (busy.has(id) || !socket.connected) return;
    if (waiting && waiting.connected && waiting.data.id !== id) {
      const other = waiting;
      waiting = null;
      await start(other, socket);
    } else waiting = socket;
  }));
  socket.on('cancel', () => { if (waiting === socket) waiting = null; });

  socket.on('progress', safe(async (ok) => {
    const room = socket.data.room;
    if (!room || room.over) return;
    const i = room.p.indexOf(socket);
    // Не больше 5 раундов и не чаще раза в секунду
    if (room.rounds[i] >= 5 || Date.now() - room.last[i] < 1000) return;
    room.last[i] = Date.now();
    room.rounds[i] += 1;
    if (ok === true) room.score[i] += 1;
    room.p[1 - i].emit('opp', room.score[i]);
    if (room.rounds[0] === 5 && room.rounds[1] === 5) await finish(room);
  }));

  socket.on('top', safe(async (ack) => {
    if (typeof ack !== 'function') return;
    const list = await db.top();
    ack(list.map((p) => ({ nickname: p.nickname, elo: p.elo, wins: p.wins, losses: p.losses, prefix: p.prefix, me: p.id === id })));
  }));

  socket.on('disconnect', safe(async () => {
    if (waiting === socket) waiting = null;
    const room = socket.data.room;
    if (room) await finish(room, room.p.indexOf(socket));
  }));
});

server.listen(process.env.PORT || 3000, () => console.log('Server running'));
