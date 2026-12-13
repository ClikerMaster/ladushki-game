// Бой с ботом: бот — виртуальный второй игрок на сервере
const createDuel = require('./rhythm');
const { matchElo } = require('./elo');
const db = require('./firebase');

const BOTS = [['Черепаха', 900], ['Ёжик', 1000], ['Барсук', 1100], ['Пингвин', 1200], ['Енот', 1300], ['Лиса', 1400], ['Рысь', 1500], ['Сокол', 1650], ['Молния', 1800]];

module.exports = async function botMatch(socket, easy, onSaved, release) {
  const id = socket.data.id;
  const me = await db.get(id);
  const near = [...BOTS].sort((a, b) => Math.abs(a[1] - me.elo) - Math.abs(b[1] - me.elo)).slice(0, 3);
  const [name, elo] = near[Math.floor(Math.random() * 3)];
  const chance = easy ? 0.35 : 0.55 + 0.35 * (elo - 900) / 900; // как часто бот справляется
  const score = [0, 0];
  const room = { over: false };

  room.end = async (forfeit) => {
    if (room.over) return;
    room.over = true;
    room.duel?.stop();
    try {
      const p = await db.get(id);
      const s = forfeit || score[0] < score[1] ? 0 : score[0] > score[1] ? 1 : 0.5;
      const rounds = score.rounds || 0;
      const value = easy ? p.elo : matchElo(p, elo, s, forfeit ? 0 : rounds);
      if (!easy) {
        await db.update({
          [`players/${id}/elo`]: value,
          [`players/${id}/matches`]: p.matches + 1,
          [`players/${id}/wins`]: p.wins + (s === 1 ? 1 : 0),
          [`players/${id}/losses`]: p.losses + (s === 0 ? 1 : 0),
        });
      }
      socket.emit('result', { s, rounds, oldElo: p.elo, newElo: value });
      await onSaved(socket);
    } catch (e) {
      console.error(`elo update failed: ${e.message}`);
      socket.emit('save-error');
    } finally {
      release();
    }
  };

  const bot = {
    emit(event, g) {
      if (event !== 'game:minigame-start' || (g.actor !== 1 && g.actor !== 'both')) return;
      setTimeout(() => room.duel.botInput(1, g.seq, Math.random() < Math.max(0.2, chance - g.level * 0.03)), 1500 + Math.random() * 1500);
    },
  };
  room.p = [socket, bot]; // без этого сервер не принимал ответы игрока
  socket.data.room = room;
  socket.emit('found', { nickname: `🤖 ${name}`, elo });
  setTimeout(() => {
    if (!room.over) room.duel = createDuel([socket, bot], score, () => room.end(false));
  }, 2000);
};
