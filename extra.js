// Настройки звука, фоновая музыка и экран «Как играть»
const settings = {
  music: read('settings.music', 'on'),
  sfx: read('settings.sfx', 'on'),
};
const theme = $('sound-theme');
let touched = false;

function music() {
  theme.volume = 0.35;
  if (settings.music === 'on' && touched && !document.hidden) theme.play().catch(() => {});
  else theme.pause();
}
// Дублируем зацикливание на случай, если браузер не повторит сам
theme.addEventListener('ended', () => { theme.currentTime = 0; music(); });
document.addEventListener('visibilitychange', music);
// Телефоны разрешают звук только по завершённому касанию (не по pointerdown),
// поэтому пробуем на нескольких событиях, пока музыка не заиграет
let primed = false;
['pointerup', 'touchend', 'click', 'keydown'].forEach((name) => document.addEventListener(name, () => {
  touched = true;
  if (theme.paused) music();
  if (primed) return;
  primed = true;
  ['sound-win', 'sound-lose', 'sound-clap'].forEach((id) => {
    const a = $(id);
    a.muted = true;
    a.play().then(() => { a.pause(); a.currentTime = 0; a.muted = false; }).catch(() => { a.muted = false; primed = false; });
  });
}, { capture: true }));

// Все эффекты проходят через play(): учитываем выключатель
const basePlay = play;
play = (id, volume) => {
  if (settings.sfx !== 'on') return;
  // Игровые тапы озвучиваются хлопком, а не щелчком
  if (id === 'sound-click') return basePlay('sound-clap', 0.6);
  if (id === 'sound-win' || id === 'sound-lose') theme.volume = 0.1; // приглушаем музыку
  basePlay(id, volume);
};
['sound-win', 'sound-lose'].forEach((id) => $(id).addEventListener('ended', () => { theme.volume = 0.35; }));

// Щелчок на кнопках меню (не на игровых)
document.addEventListener('pointerdown', (e) => {
  const button = e.target.closest('button');
  if (button && !button.closest('#game, #duel') && settings.sfx === 'on') basePlay('sound-click', 0.5);
});

function drawToggles() {
  $('musicBtn').textContent = settings.music === 'on' ? '🎵' : '🔇';
  $('sfxBtn').textContent = settings.sfx === 'on' ? '🔊' : '🔈';
  $('musicBtn').setAttribute('aria-pressed', settings.music === 'on');
  $('sfxBtn').setAttribute('aria-pressed', settings.sfx === 'on');
}
[['musicBtn', 'music'], ['sfxBtn', 'sfx']].forEach(([id, key]) => {
  $(id).onclick = () => {
    settings[key] = settings[key] === 'on' ? 'off' : 'on';
    write(`settings.${key}`, settings[key]);
    drawToggles();
    music();
  };
});
drawToggles();

// «Как играть» доступно и до ввода ника
const openHelp = () => { $('modal').hidden = true; show('help'); };
$('helpBtn').onclick = openHelp;
const helpLink = document.createElement('button');
helpLink.textContent = '❓ Как играть';
helpLink.onclick = openHelp;
document.querySelector('#modal .box').append(helpLink);
$('helpBack').onclick = () => { show('lobby'); if (!me.nickname) modal(false); };
