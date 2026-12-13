// Очередь мини-игр: 1 → 2 → 1 → 2 → ВМЕСТЕ. Провалил — очко сопернику.
const WINS = 3; // до скольких очков матч (1 — до первой ошибки)
const rnd = (a, b) => a + Math.random() * (b - a);
const TYPES = ['zone', 'ring', 'power', 'pattern', 'catch'];

module.exports = function createDuel(players, score, done) {
  let seq = 0, turn = 0, last = '', game = null, timer = null, stopped = false;
  const wait = (ms, fn) => { clearTimeout(timer); timer = setTimeout(() => { if (!stopped) fn(); }, ms); };

  // Проверка результата делается на сервере
  function passed(p, { t, value }) {
    if (p.type === 'pattern') return value === p.pattern;
    if (p.type === 'power') return Math.abs(value - p.center) <= p.width / 2;
    if (typeof t !== 'number') return false;
    if (p.type === 'catch') return t >= 80 && t <= p.windowMs;
    if (p.type === 'ring') return Math.abs(t - p.target) <= 150;
    const x = 1 - Math.abs(((p.offset + (t / 1000) * p.speed * 2) % 2) - 1);
    return Math.abs(x - p.center) <= p.width / 2;
  }

  function next() {
    const step = turn % 5;
    const actor = step === 4 ? 'both' : step % 2;
    const types = TYPES.filter((t) => t !== last);
    last = types[Math.floor(Math.random() * types.length)];
    seq += 1;
    game = {
      seq, step, actor, type: last, result: [null, null],
      pattern: Array.from({ length: 3 + Math.floor(rnd(0, 3)) }, () => '12В'[Math.floor(rnd(0, 3))]).join(''),
      center: rnd(0.3, 0.75), width: 0.22, speed: rnd(0.5, 0.8), offset: rnd(0, 2),
      target: Math.round(rnd(1200, 2400)), windowMs: 900, x: rnd(0, 1), y: rnd(0, 1),
    };
    const { result, ...info } = game;
    players.forEach((p, i) => p.emit('game:minigame-start', { ...info, you: i, score: [score[i], score[1 - i]] }));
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
    const winner = failed.length === 1 ? 1 - failed[0] : null; // оба справились или оба провалили — никому
    if (winner !== null) score[winner] += 1;
    turn += 1;
    players.forEach((p, i) => p.emit('game:minigame-end', {
      actor, you: i, ok: active.filter((n) => result[n] === true),
      win: winner === null ? null : winner === i, score: [score[i], score[1 - i]],
    }));
    wait(1800, () => (Math.max(...score) >= WINS || turn >= 40 ? done() : next()));
  }

  wait(100, next);
  return {
    input(i, data) { if (game && data?.seq === game.seq) record(i, passed(game, data)); },
    botInput(i, gameSeq, ok) { if (game?.seq === gameSeq) record(i, ok); }, // только для бота
    stop() { stopped = true; clearTimeout(timer); },
  };
};
