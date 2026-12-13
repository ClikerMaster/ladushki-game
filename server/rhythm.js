// Ладушки: цикл 1 → 2 → 1 → 2 → ВМЕСТЕ, после ошибки мини-игра. Матч до 3 побед.
const rnd = (a, b) => a + Math.random() * (b - a);
const TOGETHER = 900; // когда надо хлопнуть «вместе», мс

module.exports = function createDuel(players, score, done) {
  let seq = 0, step = 0, cycle = 0, games = 0, last = '', timer = null, onInput = null, stopped = false;
  const wait = (ms, fn) => { clearTimeout(timer); timer = setTimeout(() => { if (!stopped) fn(); }, ms); };
  const send = (event, make) => players.forEach((p, i) => p.emit(event, { seq, you: i, score: [score[i], score[1 - i]], ...make(i) }));

  // Один шаг цикла
  function next() {
    seq += 1;
    const actor = step === 4 ? 'both' : step % 2;
    const windowMs = Math.max(600, 1200 - cycle * 100);
    const got = [null, null];
    send('game:cycle-step', () => ({ step, actor, windowMs, target: TOGETHER }));
    const ok = (t) => typeof t === 'number' && (actor === 'both' ? Math.abs(t - TOGETHER) <= 150 : t <= windowMs);
    const check = () => {
      const need = actor === 'both' ? [0, 1] : [actor];
      if (!need.every((i) => ok(got[i]))) return minigame();
      send('game:clap', () => ({ actor }));
      step = (step + 1) % 5;
      if (step === 0) cycle += 1;
      wait(500, next);
    };
    onInput = (i, data) => {
      if (got[i] !== null || (actor !== 'both' && i !== actor)) return;
      got[i] = data.t;
      if (actor !== 'both' || got.every((v) => v !== null)) { onInput = null; check(); }
    };
    wait((actor === 'both' ? TOGETHER + 150 : windowMs) + 1200, () => { onInput = null; check(); });
  }

  function end(winner) {
    onInput = null;
    games += 1;
    if (winner !== null) score[winner] += 1;
    seq += 1;
    send('game:minigame-end', (i) => ({ win: winner === null ? null : winner === i }));
    step = 0;
    cycle = 0;
    wait(2000, () => (score[0] >= 3 || score[1] >= 3 || games >= 15 ? done() : next()));
  }

  function minigame() {
    const types = ['reaction', 'sync', 'pattern', 'strip'].filter((t) => t !== last);
    const type = types[Math.floor(Math.random() * types.length)];
    last = type;
    seq += 1;
    if (type === 'reaction') return reaction();
    const p = {
      target: Math.round(rnd(1200, 2500)),
      pattern: Array.from({ length: 3 + Math.floor(rnd(0, 3)) }, () => '12В'[Math.floor(rnd(0, 3))]).join(''),
      center: rnd(0.25, 0.75), width: 0.2, speed: rnd(0.6, 0.9), offset: rnd(0, 2),
    };
    // Чем меньше результат, тем лучше; null — провал
    const measure = ({ t, value }) => {
      if (typeof t !== 'number') return null;
      if (type === 'sync') return Math.abs(t - p.target);
      if (type === 'pattern') return value === p.pattern ? t : null;
      const x = 1 - Math.abs(((p.offset + (t / 1000) * p.speed * 2) % 2) - 1);
      return Math.abs(x - p.center) <= p.width / 2 ? Math.abs(x - p.center) : null;
    };
    const res = [undefined, undefined];
    const finish = () => {
      const [a = null, b = null] = res;
      end(a === b ? null : b === null || (a !== null && a < b) ? 0 : 1);
    };
    send('game:minigame-start', () => ({ type, ...p }));
    onInput = (i, data) => {
      if (res[i] !== undefined) return;
      res[i] = measure(data);
      if (res.every((v) => v !== undefined)) finish();
    };
    wait(10000, finish);
  }

  // «Хлопок на реакцию»: атакующий хлопает, защитник ловит
  function reaction() {
    const att = Math.floor(rnd(0, 2));
    const windowMs = 900 - Math.min(200, games * 50);
    const info = { type: 'reaction', windowMs, x: rnd(0, 1), y: rnd(0, 1) };
    send('game:minigame-start', (i) => ({ ...info, role: i === att ? 'attack' : 'wait' }));
    const strike = () => {
      seq += 1;
      send('game:minigame-start', (i) => ({ ...info, role: i === att ? 'wait' : 'defend' }));
      onInput = (i, data) => { if (i !== att) end(typeof data.t === 'number' && data.t <= windowMs ? i : att); };
      wait(windowMs + 1200, () => end(att));
    };
    onInput = (i) => { if (i === att) strike(); };
    wait(8000, () => end(1 - att));
  }

  next();
  return {
    input(i, data) { if (!stopped && data?.seq === seq && onInput) onInput(i, data); },
    stop() { stopped = true; clearTimeout(timer); },
  };
};
