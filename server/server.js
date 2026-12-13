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
const safe = (fn) => async (...args) => {
  try { await fn(...args); } catch (e) { console.error(e.message); }
};

io.use(async (socket, next) => {
  const { playerId, nickname } = socket.handshake.auth || {};
  if (!validId(playerId) || !validNick(nickname)) return next(new Error('bad_auth'));
  try {
    await db.getOrCreate(playerId, nickname);
    socket.data.id = playerId;
    next();
  } catch (e) { console.error(e.message); next(new Error('db_error')); }
});

async function start(a, b) {
  const room = { p: [a, b], score: [0, 0], rounds: [0, 0], last: [0, 0], over: false };
  room.p.forEach((s) => { s.data.room = room; busy.add(s.data.id); });
  const info = await Promise.all(room.p.map((s) => db.get(s.data.id)));
  if (room.over) return;
  room.p.forEach((s, i) => s.emit('found', { nickname: info[1 - i].nickname, elo: info[1 - i].elo }));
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
  safe(async () => socket.emit('profile', { elo: (await db.get(id)).elo }))();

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
    ack(list.map((p) => ({ nickname: p.nickname, elo: p.elo, me: p.id === id })));
  }));

  socket.on('disconnect', safe(async () => {
    if (waiting === socket) waiting = null;
    const room = socket.data.room;
    if (room) await finish(room, room.p.indexOf(socket));
  }));
});

server.listen(process.env.PORT || 3000, () => console.log('Server running'));
