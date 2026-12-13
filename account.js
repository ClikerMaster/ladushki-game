// Вход и регистрация. После входа в браузере хранится только токен, не пароль.
const session = read('ladushkiSession', null);
let sitekey = null, widget = null;
// Убираем лишний / в конце адреса, иначе запросы уходят не туда
const API = SERVER_URL.trim().replace(/\/+$/, "");
me.nickname = session?.nickname || '';

function loadCaptcha() {
  if (!sitekey || widget !== null || !window.turnstile) return;
  widget = turnstile.render('#captcha', { sitekey, theme: 'dark', size: 'flexible' });
}
// Окно входа (его же вызывают кнопки игры, если вы не вошли)
function modal() {
  $('modal').hidden = false;
  if (sitekey !== null) return loadCaptcha();
  $('mError').textContent = 'Соединяемся с сервером (до минуты)…';
  fetch(`${API}/config`).then((r) => r.json()).then((c) => {
    sitekey = c.sitekey || '';
    $('mError').textContent = '';
    if (!sitekey) return;
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.onload = loadCaptcha;
    document.body.append(script);
  }).catch(() => { $('mError').textContent = 'Сервер недоступен. Обновите страницу.'; });
}
async function send(mode) {
  $('mError').textContent = 'Проверяем…';
  try {
    const res = await fetch(`${API}/${mode}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nickname: $('mInput').value, password: $('mPass').value,
        captcha: widget === null ? '' : turnstile.getResponse(widget), playerId: read('ladushkiId', null),
      }),
    });
    const data = await res.json().catch(() => { throw new Error(`Неверный ответ сервера (${res.status}). Проверьте адрес в config.js`); });
    if (!res.ok) throw new Error(data.error);
    write('ladushkiSession', data);
    write('ladushkiId', data.id);
    location.reload();
  } catch (e) {
    $('mError').textContent = e.message;
    if (widget !== null) turnstile.reset(widget);
  }
}
function logout() { write('ladushkiSession', null); location.reload(); }

$('mLogin').onclick = () => send('login');
$('mRegister').onclick = () => send('register');
// Нажатие на ник — выход (с подтверждением вторым нажатием)
let armed = false;
$('nick').onclick = () => {
  if ($('lobby').hidden) return;
  if (!me.nickname) return modal();
  if (armed) return logout();
  armed = true;
  $('nick').textContent = 'Выйти?';
  setTimeout(() => { armed = false; refresh(); }, 3000);
};
refresh();

// Без входа сразу показываем окно аккаунта
if (!me.nickname) modal();
