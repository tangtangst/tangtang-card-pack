(() => {
  'use strict';
  // Synthesis and musical cues follow tangtangst.github.io/tangtang-card-pack/.
  // All sounds are generated locally; no video clips or remote audio requests.
  const phone = document.getElementById('phone'), button = document.getElementById('sound');
  const clamp = (n, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, n));
  const scale = [0, 2, 4, 7, 9];
  const note = step => 440 * 2 ** ((72 + Math.floor(step / 5) * 12 + scale[((step % 5) + 5) % 5] - 69) / 12);
  const voices = new Set();
  let enabled = true, ctx, master, reverb, white, foil, ripSource, ripBand, ripGain, ripTimer;
  try { enabled = localStorage.getItem('tangtang.sound.enabled.v1') !== 'false'; } catch { /* Use default. */ }
  function updateButton() {
    phone.classList.toggle('sound-on', enabled); button.setAttribute('aria-pressed', String(enabled));
    button.setAttribute('aria-label', enabled ? '关闭声音' : '开启声音');
  }
  function buffer(seconds, channels, fill) {
    const result = ctx.createBuffer(channels, Math.ceil(ctx.sampleRate * seconds), ctx.sampleRate);
    for (let ch = 0; ch < channels; ch++) fill(result.getChannelData(ch));
    return result;
  }
  function prepareAudio() {
    if (!enabled) return false;
    try {
      if (!ctx) {
        const Audio = window.AudioContext || window.webkitAudioContext;
        if (!Audio) { phone.dataset.audioState = 'unavailable'; return false; }
        ctx = new Audio({ latencyHint: 'interactive' });
        master = ctx.createGain(); master.gain.value = .78;
        const compressor = ctx.createDynamicsCompressor();
        Object.assign(compressor.threshold, { value: -10 }); compressor.knee.value = 6; compressor.ratio.value = 8;
        compressor.attack.value = .002; compressor.release.value = .1; master.connect(compressor).connect(ctx.destination);
        reverb = ctx.createConvolver(); const wet = ctx.createGain(); wet.gain.value = .3; reverb.connect(wet).connect(master);
        white = buffer(2, 1, values => { for (let i = 0; i < values.length; i++) values[i] = Math.random() * 2 - 1; });
        foil = buffer(2, 1, values => {
          for (let i = 0; i < 880; i++) {
            const start = Math.floor(Math.random() * (values.length - 380)), length = 28 + Math.floor(Math.random() * 240);
            const level = Math.random() ** 2.9 * (Math.random() < .5 ? -1 : 1);
            for (let j = 0; j < length; j++) values[start + j] += level * (Math.random() * 2 - 1) * Math.exp(-j / length * 4.8);
          }
        });
        reverb.buffer = buffer(.85, 2, values => {
          let smooth = 0;
          for (let i = 0; i < values.length; i++) { const t = i / values.length; smooth += (Math.random() * 2 - 1 - smooth) * (.48 - .4 * t); values[i] = smooth * (1 - t) ** 3; }
        });
        ripSource = ctx.createBufferSource(); ripSource.buffer = foil; ripSource.loop = true;
        ripBand = ctx.createBiquadFilter(); ripBand.type = 'bandpass'; ripBand.Q.value = .65; ripBand.frequency.value = 1750;
        const lowpass = ctx.createBiquadFilter(); lowpass.type = 'lowpass'; lowpass.frequency.value = 6200;
        ripGain = ctx.createGain(); ripGain.gain.value = 0;
        ripSource.connect(ripBand).connect(lowpass).connect(ripGain).connect(master); ripSource.start();
        ctx.addEventListener('statechange', () => { phone.dataset.audioState = ctx.state; });
        phone.dataset.audioSource = 'web-audio';
      }
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      phone.dataset.audioState = ctx.state;
      return true;
    } catch { phone.dataset.audioState = 'unavailable'; return false; }
  }
  function spatialRoute(node, pan = 0, send = 0) {
    const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain();
    if (panner.pan) panner.pan.value = clamp(pan, -1, 1);
    node.connect(panner).connect(master);
    let room;
    if (send) { room = ctx.createGain(); room.gain.value = send; panner.connect(room).connect(reverb); }
    return () => { panner.disconnect(); room?.disconnect(); };
  }
  function voice(source, nodes, start, duration, offset, cleanup) {
    voices.add(source); source.onended = () => { voices.delete(source); source.disconnect(); for (const node of nodes) node.disconnect(); cleanup?.(); };
    if (offset === undefined) source.start(start); else source.start(start, offset);
    source.stop(start + duration + .02);
  }
  function envelope(param, at, peak, attack, duration) {
    param.setValueAtTime(.0001, at); param.exponentialRampToValueAtTime(Math.max(.0002, peak), at + attack); param.exponentialRampToValueAtTime(.0001, at + duration);
  }
  function noise({ at = ctx.currentTime, material = white, from = 1200, to = 2400, gain = .1, duration = .15, attack = .004, pan = 0, send = 0, filter = 'bandpass', q = .9 } = {}) {
    const source = ctx.createBufferSource(), band = ctx.createBiquadFilter(), amp = ctx.createGain();
    source.buffer = material; source.loop = true; band.type = filter; band.Q.value = q;
    band.frequency.setValueAtTime(from, at); band.frequency.exponentialRampToValueAtTime(to, at + duration);
    envelope(amp.gain, at, gain, attack, duration); source.connect(band).connect(amp);
    const cleanup = spatialRoute(amp, pan, send); voice(source, [band, amp], at, duration, Math.random() * 1.5, cleanup);
  }
  function tone(base, points, { at = ctx.currentTime, gain = .05, wave = 'triangle', send = .25, pan = 0 } = {}) {
    const source = ctx.createOscillator(), amp = ctx.createGain(), duration = points.at(-1)[0] + .05;
    source.type = wave;
    for (const [time, ratio] of points) {
      const frequency = clamp(base * ratio, 30, Math.min(16000, ctx.sampleRate * .45));
      if (!time) source.frequency.setValueAtTime(frequency, at); else source.frequency.exponentialRampToValueAtTime(frequency, at + time);
    }
    envelope(amp.gain, at, gain, .008, duration); source.connect(amp);
    const cleanup = spatialRoute(amp, pan, send); voice(source, [amp], at, duration, undefined, cleanup);
  }
  function bell(frequency, { at = ctx.currentTime, gain = .05, duration = .45, send = .6, pan = 0 } = {}) {
    for (const [ratio, level, decay] of [[1, 1, 1], [3.95, .17, .22], [9.1, .05, .08]]) {
      const source = ctx.createOscillator(), amp = ctx.createGain(), length = Math.max(.03, duration * decay);
      source.frequency.value = Math.min(frequency * ratio, 16000, ctx.sampleRate * .45);
      envelope(amp.gain, at, gain * level, .002, length); source.connect(amp);
      const cleanup = spatialRoute(amp, pan, send); voice(source, [amp], at, length, undefined, cleanup);
    }
  }
  function stopRip() {
    clearTimeout(ripTimer); phone.dataset.ripIntensity = '0';
    if (!ripGain || !ctx) return;
    ripGain.gain.cancelScheduledValues(ctx.currentTime); ripGain.gain.setTargetAtTime(0, ctx.currentTime, .025);
  }
  function setRip(intensity) {
    const value = clamp(Number.isFinite(intensity) ? intensity : 0);
    if (!value || !enabled) { stopRip(); return; }
    if (!prepareAudio()) return;
    const now = ctx.currentTime;
    phone.dataset.lastSound = 'tear'; phone.dataset.ripIntensity = value.toFixed(2);
    window.TangBgm?.duck('tear');
    ripGain.gain.setTargetAtTime(value ** .8 * .16, now, .008);
    ripBand.frequency.setTargetAtTime(1750 + 2100 * value, now, .02);
    ripSource.playbackRate.setTargetAtTime(.72 + .82 * value, now, .02);
    // Dragging can pause without pointerup; never leave a looping tear audible.
    clearTimeout(ripTimer); ripTimer = setTimeout(stopRip, 110);
  }
  function play(kind, variant = 0) {
    if (!prepareAudio()) return;
    phone.dataset.lastSound = kind;
    window.TangBgm?.duck(kind);
    const now = ctx.currentTime, pan = clamp((variant - 1) * .14, -.35, .35);
    if (kind === 'grab' || kind === 'snap') {
      if (kind === 'snap') stopRip();
      noise({ material: foil, from: 3100, to: 2100, q: .7, gain: kind === 'snap' ? .34 : .28, duration: .09, attack: .003 });
    } else if (kind === 'burst') {
      stopRip(); noise({ from: 4800, to: 1750, gain: .15, duration: .1, attack: .002 });
      tone(310, [[0, .8], [.05, 3.3]], { gain: .28, send: .15 });
      noise({ at: now + .01, from: 520, to: 3300, gain: .09, attack: .2, duration: .68, send: .6 });
      for (let i = 0; i < 4; i++) bell(note(7 + Math.floor(Math.random() * 6)), { at: now + .08 + i * .055, gain: .032, duration: .42, send: .85, pan: Math.random() * 1.4 - .7 });
    } else if (kind === 'reveal' || kind === 'special') {
      noise({ from: 900, to: 2900, q: .75, gain: .11, attack: .008, duration: .14, pan });
      const special = kind === 'special';
      if (special) {
        tone(164.8, [[0, 1], [.32, 2.5]], { gain: .11, send: .6 });
        noise({ at: now + .02, from: 600, to: 4200, gain: .09, attack: .08, duration: .55, send: .8 });
      }
      (special ? [5, 7, 9, 11, 12, 14] : [5, 7]).forEach((step, i) => bell(note(step), {
        at: now + .04 + i * (special ? .05 : .06), gain: special ? .075 : .048, duration: special ? .85 : .43, send: special ? .92 : .62,
        pan: special ? (i - 2.5) * .12 : pan
      }));
    } else if (kind === 'switch') {
      noise({ filter: 'lowpass', from: 760, to: 480, q: .32, gain: .04, attack: .045, duration: .2, pan });
      tone(880, [[0, .9], [.045, 1.14]], { gain: .032, send: 0, pan });
      bell(note(5 + variant % 3), { at: now + .025, gain: .018, duration: .25, send: .35, pan });
    } else tone(880, [[0, .9], [.045, 1.14]], { gain: .04, send: 0 });
  }
  for (const event of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) phone.addEventListener(event, prepareAudio, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopRip(); });
  window.addEventListener('pagehide', stopRip);
  button.addEventListener('click', () => {
    enabled = !enabled; updateButton();
    try { localStorage.setItem('tangtang.sound.enabled.v1', String(enabled)); } catch { /* Browser storage is optional. */ }
    if (enabled) prepareAudio();
    if (ctx && master) {
      master.gain.cancelScheduledValues(ctx.currentTime); master.gain.setTargetAtTime(enabled ? .78 : 0, ctx.currentTime, .015);
      if (!enabled) { stopRip(); for (const source of voices) { try { source.stop(ctx.currentTime + .035); } catch { /* Already stopped. */ } } }
    }
    if (enabled) play('tap');
  });
  updateButton(); window.TangSound = { play, setRip, unlock: prepareAudio };
})();
