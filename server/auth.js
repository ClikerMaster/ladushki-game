const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Ник: 2–16 символов, латиница, кириллица, цифры, _ (без пробелов)
const NICK_RE = /^[A-Za-zА-Яа-яЁё0-9_]{2,16}$/;
const WEEK = 7 * 24 * 60 * 60 * 1000;

const validId = (id) => typeof id === 'string' && UUID_RE.test(id);
const validNick = (nick) => typeof nick === 'string' && NICK_RE.test(nick);

// Не чаще одного раза в ms на ключ
function rateLimiter(ms) {
  const last = new Map();
  return (key) => {
    const now = Date.now();
    if (now - (last.get(key) || 0) < ms) return false;
    last.set(key, now);
    return true;
  };
}

module.exports = { validId, validNick, rateLimiter, WEEK };
