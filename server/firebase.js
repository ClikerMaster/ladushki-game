// Хранилище профилей в Upstash Redis (имя файла оставлено, чтобы не менять остальной код).
// NODE_ENV=development — память, без базы.
const DEV = process.env.NODE_ENV === 'development';
const URL_ = process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN;

const freshProfile = (nickname) => ({
  nickname, elo: 1200, wins: 0, losses: 0, matches: 0,
  createdAt: Date.now(), lastPlayed: 0, nicknameChangedAt: 0,
});

async function call(path, body) {
  const res = await fetch(URL_ + path, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });
  const data = await res.json();
  if (!res.ok || data.error) throw new Error(`Upstash: ${data.error || res.status}`);
  return data;
}
const redis = async (...command) => (await call('', command)).result;

function redisStore() {
  if (!URL_ || !TOKEN) {
    throw new Error('Не заданы UPSTASH_REDIS_REST_URL и UPSTASH_REDIS_REST_TOKEN (.env или Environment на Render)');
  }
  // Записи выполняются по очереди, чтобы не затирать друг друга
  let chain = Promise.resolve();

  async function write(changes) {
    const patches = {};
    const commands = [];
    for (const [path, value] of Object.entries(changes)) {
      const [root, id, field] = path.split('/');
      if (root === 'history') {
        commands.push(['LPUSH', 'history', JSON.stringify(value)], ['LTRIM', 'history', 0, 999]);
      } else if (field) {
        patches[id] = { ...patches[id], [field]: value };
      } else {
        patches[id] = value;
      }
    }
    const ids = Object.keys(patches);
    if (ids.length) {
      const old = await redis('HMGET', 'players', ...ids);
      const pairs = ids.flatMap((id, i) => [id, JSON.stringify({ ...JSON.parse(old[i] || '{}'), ...patches[id] })]);
      commands.unshift(['HSET', 'players', ...pairs]);
    }
    // multi-exec: все команды применяются одной транзакцией
    const results = await call('/multi-exec', commands);
    const failed = results.find((r) => r.error);
    if (failed) throw new Error(`Upstash: ${failed.error}`);
  }

  return {
    async get(id) { return JSON.parse(await redis('HGET', 'players', id)); },
    update(changes) {
      const job = chain.then(() => write(changes));
      chain = job.catch(() => {});
      return job;
    },
    async all() {
      const flat = await redis('HGETALL', 'players');
      const list = [];
      for (let i = 0; i < flat.length; i += 2) list.push({ id: flat[i], ...JSON.parse(flat[i + 1]) });
      return list;
    },
    async top() {
      const flat = await redis('HGETALL', 'players'); // [id, json, id, json, ...]
      const list = [];
      for (let i = 0; i < flat.length; i += 2) list.push({ id: flat[i], ...JSON.parse(flat[i + 1]) });
      return list.sort((a, b) => b.elo - a.elo).slice(0, 100);
    },
    newKey: () => String(Date.now()),
  };
}

function memoryStore() {
  const players = new Map();
  return {
    async get(id) { return players.has(id) ? { ...players.get(id) } : null; },
    async update(changes) {
      for (const [path, value] of Object.entries(changes)) {
        const [root, id, field] = path.split('/');
        if (root !== 'players') continue;
        players.set(id, field ? { ...players.get(id), [field]: value } : value);
      }
    },
    async all() { return [...players].map(([id, p]) => ({ id, ...p })); },
    async top() {
      return [...players].map(([id, p]) => ({ id, ...p })).sort((a, b) => b.elo - a.elo).slice(0, 100);
    },
    newKey: () => String(Date.now()),
  };
}

const store = DEV ? memoryStore() : redisStore();

async function getOrCreate(id, nickname) {
  let profile = await store.get(id);
  if (!profile) {
    profile = freshProfile(nickname);
    await store.update({ [`players/${id}`]: profile });
  }
  return profile;
}

module.exports = { ...store, getOrCreate, DEV };
