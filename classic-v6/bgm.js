(() => {
  'use strict';
  const music = document.getElementById('background-music');
  const phone = document.getElementById('phone');
  const soundButton = document.getElementById('sound');
  let pending = null, pageActive = true;

  // The asset itself is quiet (-23 dB), including on iOS where media volume
  // can only be changed with the device buttons. Keep effects independent.
  music.loop = true;
  const shouldPlay = () => pageActive && !document.hidden && soundButton.getAttribute('aria-pressed') !== 'false';
  function pause() {
    music.pause();
    pending = null;
    phone.dataset.bgmState = 'paused';
  }
  function start() {
    if (!shouldPlay()) { pause(); return; }
    if (!music.paused || pending) return;
    // Call play synchronously inside gestures so Safari can grant playback.
    try {
      const attempt = music.play();
      const current = Promise.resolve(attempt).then(() => {
        if (!shouldPlay()) pause();
        else phone.dataset.bgmState = 'playing';
      }).catch(() => {
        if (shouldPlay() && music.paused) phone.dataset.bgmState = 'waiting-for-gesture';
      }).finally(() => { if (pending === current) pending = null; });
      pending = current;
    } catch {
      phone.dataset.bgmState = 'waiting-for-gesture';
    }
  }
  music.addEventListener('playing', () => {
    if (!shouldPlay()) pause();
    else phone.dataset.bgmState = 'playing';
  });
  music.addEventListener('error', () => { phone.dataset.bgmState = 'unavailable'; });
  // app.js registers its toggle first, so this sees the updated sound setting.
  soundButton.addEventListener('click', start);
  for (const event of ['pointerdown', 'touchend', 'click', 'keydown']) {
    document.addEventListener(event, start, { capture: true, passive: true });
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); else start(); });
  window.addEventListener('pagehide', () => { pageActive = false; pause(); });
  window.addEventListener('pageshow', () => { pageActive = true; start(); });
  start();
})();
