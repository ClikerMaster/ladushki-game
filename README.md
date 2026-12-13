# 👏 ЛАДУШКИ ОНЛАЙН

Игра на реакцию: бои 1 на 1 и режим против бота, общий рейтинг Эло.

*(место для скриншота)*

Пошаговая установка — в файле [ИНСТРУКЦИЯ.md](ИНСТРУКЦИЯ.md).

## Стек
HTML/CSS/JS на GitHub Pages, Node.js + Socket.IO на Render, Upstash Redis.

## Структура
- корень: сайт (`index.html`, `style.css`, `config.js`, `game.js`, `rhythm.js`, `online.js`, `extra.js`, звуки `.ogg`)
- `server/`: `server.js`, `rhythm.js`, `bot.js`, `firebase.js` (работает с Upstash), `elo.js`, `auth.js`, `package.json`

## Быстрый старт
На Render: Root Directory `server`, `npm install`, `node server.js`.
Переменные: `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `CLIENT_ORIGIN`, `ADMIN_IDS`.

## Socket-события
| Событие | Направление | Данные |
|---|---|---|
| `find`, `cancel` | клиент → сервер | ник / — |
| `found` | сервер → клиент | `{nickname, elo, prefix}` |
| `game:minigame-start` | сервер → клиент | `{seq, step, actor, type, you, level, center, width, speed, offset, target, tolerance, windowMs, x, y, cells, limit}` |
| `game:answer` | клиент → сервер | `{seq, t, value}` |
| `game:minigame-end` | сервер → клиент | `{actor, you, ok, win}` |
| `bot` | клиент → сервер | лёгкий режим (true/false) |
| `result` | сервер → клиент | `{s, rounds, oldElo, newElo}` |
| `profile` | сервер → клиент | `{elo, wins, losses, matches, prefix, isAdmin}` |
| `top` | клиент → сервер | ответ: список лидеров |
| `admin:elo-edit` | клиент → сервер | `{nickname, delta, reason}` |
| `admin:prefix-set` | клиент → сервер | `{nickname, prefix}` |
| `notifications:list` | сервер → клиент | массив уведомлений |
| `notification:read` | клиент → сервер | id |

## Лимиты бесплатных тарифов
Render Free засыпает без игроков, первое подключение занимает около минуты. У Upstash Free есть месячный лимит команд.

## Что будет, если проект вырастет
Для сотен одновременных игроков бесплатных тарифов не хватит. Матчи хранятся в памяти одного сервера и пропадают при его перезапуске.

## Честность
Время реакции и ответы мини-игр присылает телефон, поэтому их можно подделать.

## Лицензия
MIT
