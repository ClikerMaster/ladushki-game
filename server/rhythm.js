// Очередь: 1 → 2 → 1 → 2 → ВМЕСТЕ. Первый, кто провалил мини-игру, проиграл матч.
const rnd = (a, b) => a + Math.random() * (b - a);
const TYPES = ['catch', 'ring', 'zone', 'buttons'];
const MAX_ROUNDS = 60;

module.exports = function createDuel(players, score, done) {
  let seq = 0, turn = 0, last = '', game = null, timer = null, stopped = false;
  const wait = (ms, fn) => { clearTimeout(timer); timer = setTimeout(() => { if (!stopped) fn(); }, ms); };

  // Параметры мини-игры: чем больше раунд (level), тем сложнее
  function params(level) {
    const count = Math.min(7, 3 + Math.floor(level / 3));
    const cells = [...Array(12).keys()].sort(() => Math.random() - 0.5).slice(0, count);
    return {
      level,
      windowMs: Math.max(450, 900 - level * 35),             // поймай ладонь
      tolerance: Math.max(70, 170 - level * 8),              // круг
      target: Math.round(Math.max(800, rnd(1400, 2200) - level * 60)),
      width: Math.max(0.08, 0.26 - level * 0.014),           // зелёная зона
      speed: 0.45 + level * 0.06,
      center: rnd(0.3, 0.75), offset: rnd(0, 2), x: rnd(0, 1), y: rnd(0, 1),
      cells, limit: count * Math.max(420, 850 - level * 35), // кнопки
    };
  }

  // Проверка результата делается на сервере
  function passed(p, { t, value }) {
    if (typeof t !== 'number' || t < 0) return false;
    if (p.type === 'catch') return t >= 80 && t <= p.windowMs;
    if (p.type === 'ring') return Math.abs(t - p.target) <= p.tolerance;
    if (p.type === 'buttons') return value === p.cells.length && t <= p.limit;
    const x = 1 - Math.abs(((p.offset + (t / 1000) * p.speed * 2) % 2) - 1);
    return Math.abs(x - p.center) <= p.width / 2;
  }

  function next() {
    const step = turn % 5;
    const types = TYPES.filter((t) => t !== last);
    last = types[Math.floor(Math.random() * types.length)];
    seq += 1;
    game = { seq, step, actor: step === 4 ? 'both' : step % 2, type: last, result: [null, null], ...params(turn) };
    const { result, ...info } = game;
    players.forEach((p, i) => p.emit('game:minigame-start', { ...info, you: i }));
    wait(12000, resolve);
  }

  function record(i, ok) {
    if (!game || (game.actor !== 'both' && game.actor !== i) || game.result[i] !== null) return;
    game.result[i] = ok;
    const active = game.actor === 'both' ? [0, 1] : [game.actor];
    if (active.every((n) => game.result[n] !== null)) resolve();
  }

  function resolve() {
    const { actor, result } = game;
    game = null;
    const active = actor === 'both' ? [0, 1] : [actor];
    const failed = active.filter((i) => result[i] !== true);
    const winner = failed.length === 1 ? 1 - failed[0] : null; // на ВМЕСТЕ оба провалили — играем дальше
    if (winner !== null) score[winner] = 1;
    turn += 1;
    score.rounds = turn;
    players.forEach((p, i) => p.emit('game:minigame-end', {
      actor, you: i, ok: active.filter((n) => result[n] === true), win: winner === null ? null : winner === i,
    }));
    wait(1500, () => (winner !== null || turn >= MAX_ROUNDS ? done() : next()));
  }

  wait(100, next);
  return {
    input(i, data) { if (game && data?.seq === game.seq) record(i, passed(game, data)); },
    botInput(i, gameSeq, ok) { if (game?.seq === gameSeq) record(i, ok); }, // только для бота
    stop() { stopped = true; clearTimeout(timer); },
  };
};
