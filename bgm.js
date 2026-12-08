(() => {
  'use strict';
  const phone = document.getElementById('phone'), button = document.getElementById('music'), track = document.getElementById('bgm');
  const NORMAL = .32, QUIET = .14, storageKey = 'tangtang.bgm.enabled.v1';
  let enabled = true, ctx, bus, pending, duckTimer, duckUntil = 0, ducking = false, revision = 0;
  try { enabled = localStorage.getItem(storageKey) !== 'false'; } catch { /* Default on. */ }
  track.loop = true;
  function update() {
    button.setAttribute('aria-pressed', String(enabled)); button.setAttribute('aria-label', enabled ? '关闭背景音乐' : '开启背景音乐');
    button.classList.toggle('music-on', enabled);
    button.title = phone.dataset.bgmState === 'waiting' ? '轻触页面播放背景音乐' : enabled ? '关闭背景音乐' : '开启背景音乐';
  }
  function state(value) { phone.dataset.bgmState = value; update(); }
  function level(value, fade = .12) {
    if (!ctx || !bus) return;
    bus.gain.cancelScheduledValues(ctx.currentTime); bus.gain.setTargetAtTime(value, ctx.currentTime, fade);
    phone.dataset.bgmGain = String(value);
  }
  function prepare() {
    if (!ctx) {
      const Audio = window.AudioContext || window.webkitAudioContext;
      // Route through GainNode: iOS does not reliably support media.volume.
      if (!Audio) { state('unavailable'); return false; }
      ctx = new Audio({ latencyHint: 'playback' }); bus = ctx.createGain(); bus.gain.value = NORMAL;
      const source = ctx.createMediaElementSource(track); source.connect(bus).connect(ctx.destination);
      phone.dataset.bgmGain = String(NORMAL);
      ctx.addEventListener('statechange', () => {
        if (enabled && !track.paused && ctx.state === 'running') state('playing');
      });
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return true;
  }
  function start() {
    if (!enabled || document.hidden || pending) return;
    const token = revision;
    try {
      if (!prepare()) return;
      if (!track.paused && ctx.state === 'running') { state('playing'); return; }
      const result = track.play();
      pending = Promise.resolve(result).then(() => {
        if (token !== revision || !enabled || document.hidden) { track.pause(); return; }
        state(ctx.state === 'running' ? 'playing' : 'waiting');
      }).catch(error => {
        if (token === revision && enabled) state(error.name === 'NotAllowedError' || error.name === 'AbortError' ? 'waiting' : 'error');
      }).finally(() => { pending = null; if (token !== revision && enabled && !document.hidden) start(); });
    } catch { state('error'); }
  }
  function stop(value = 'off') { ++revision; track.pause(); state(value); }
  function restore() {
    const remaining = duckUntil - performance.now();
    if (remaining > 1) { duckTimer = setTimeout(restore, remaining); return; }
    ducking = false; level(NORMAL, .22);
  }
  function duck(kind) {
    if (!enabled || !ctx || track.paused) return;
    const duration = { tear: 200, grab: 220, snap: 300, burst: 1100, reveal: 700, special: 1600, switch: 350, tap: 160 }[kind] || 250;
    duckUntil = Math.max(duckUntil, performance.now() + duration);
    if (!ducking) { ducking = true; level(QUIET, .025); }
    clearTimeout(duckTimer); duckTimer = setTimeout(restore, duckUntil - performance.now());
  }
  function gesture(event) {
    if (event.target?.closest?.('#music')) return;
    start();
  }
  for (const event of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) window.addEventListener(event, gesture, { capture: true, passive: true });
  button.addEventListener('click', () => {
    enabled = !enabled; ++revision;
    try { localStorage.setItem(storageKey, String(enabled)); } catch { /* Optional preference. */ }
    if (enabled) { update(); start(); } else stop();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop(enabled ? 'paused' : 'off');
    else if (enabled) start();
  });
  window.addEventListener('pagehide', () => stop(enabled ? 'paused' : 'off'));
  window.addEventListener('pageshow', () => { if (enabled) start(); });
  track.addEventListener('error', () => state('error'));
  window.TangBgm = { duck };
  state(enabled ? 'loading' : 'off');
  // Try on entry; if autoplay is blocked, the first normal gesture retries it.
  if (enabled) start();
})();
