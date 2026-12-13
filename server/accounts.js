// Аккаунты (ник + пароль) и капча Cloudflare Turnstile
const crypto = require('crypto');
const express = require('express');
const db = require('./firebase');
const { validId, validNick } = require('./auth');

const KEY = process.env.UPSTASH_REDIS_REST_TOKEN || 'dev';
const sign = (text) => crypto.createHmac('sha256', KEY).update(`session:${text}`).digest('hex');
const makeToken = (id) => { const body = `${id}.${Date.now() + 30 * 864e5}`; return `${body}.${sign(body)}`; };

// Возвращает playerId или null
function readToken(token) {
  const [id, expires, sig] = String(token || '').split('.');
  if (!sig || sig !== sign(`${id}.${expires}`) || Date.now() > Number(expires)) return null;
  return id;
}

const scrypt = (password, salt) => crypto.scryptSync(password, salt, 32).toString('hex');
const tries = new Map(); // защита от перебора: 10 попыток в минуту с одного IP

async function human(captcha, ip) {
  if (!process.env.TURNSTILE_SECRET) return true; // капча не настроена
  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    body: new URLSearchParams({ secret: process.env.TURNSTILE_SECRET, response: captcha || '', remoteip: ip }),
  });
  return (await res.json()).success === true;
}

const busyNicks = new Set(); // чтобы двое не заняли один ник одновременно

async function enter(mode, body, ip) {
  const now = Date.now();
  const recent = (tries.get(ip) || []).filter((t) => now - t < 60000);
  if (recent.length >= 10) throw new Error('Слишком много попыток, подождите минуту');
  tries.set(ip, [...recent, now]);
  const nickname = String(body.nickname || '');
  const password = String(body.password || '');
  if (!validNick(nickname)) throw new Error('Ник: 2–16 букв, цифр или _');
  if (password.length < 6 || password.length > 64) throw new Error('Пароль: от 6 до 64 символов');
  if (!(await human(body.captcha, ip))) throw new Error('Пройдите капчу');

  const name = nickname.toLowerCase();
  const account = (await db.all()).find((p) => p.pass && p.nickname.toLowerCase() === name);
  if (mode === 'login') {
    const [salt, hash] = account ? account.pass.split(':') : [];
    if (!hash || scrypt(password, salt) !== hash) throw new Error('Неверный ник или пароль');
    return { token: makeToken(account.id), id: account.id, nickname: account.nickname };
  }
  if (account || busyNicks.has(name)) throw new Error('Этот ник уже занят');
  busyNicks.add(name);
  try {
    // Старый гостевой профиль без пароля становится аккаунтом: рейтинг сохраняется
    const old = validId(body.playerId) ? await db.get(body.playerId) : null;
    const claim = old && !old.pass;
    const id = claim ? body.playerId : crypto.randomUUID();
    if (!claim) await db.getOrCreate(id, nickname);
    const salt = crypto.randomBytes(16).toString('hex');
    await db.update({ [`players/${id}/nickname`]: nickname, [`players/${id}/pass`]: `${salt}:${scrypt(password, salt)}` });
    return { token: makeToken(id), id, nickname };
  } finally { busyNicks.delete(name); }
}

function mount(app, origins) {
  app.set('trust proxy', 1);
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origins.includes('*') || origins.includes(origin)) res.set('Access-Control-Allow-Origin', origin || '*');
    res.set('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });
  app.get('/config', (req, res) => res.json({ sitekey: process.env.TURNSTILE_SECRET ? process.env.TURNSTILE_SITE_KEY : null }));
  ['register', 'login'].forEach((mode) => app.post(`/${mode}`, express.json({ limit: '10kb' }), async (req, res) => {
    try { res.json(await enter(mode, req.body || {}, req.ip)); } catch (e) { res.status(400).json({ error: e.message }); }
  }));
}

module.exports = { mount, readToken, enter };
