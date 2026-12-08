(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const phone = $('phone'), pack = $('pack'), touch = $('tear-touch');
  const data = [
    { key: 'summer', title: '夏日物语' }, { key: 'fruit', title: '果铺物语' },
    { key: 'jungle', title: '丛林物语' }, { key: 'cycling', title: '骑行物语' }, { key: 'snow', title: '滑雪物语' }
  ];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const packX = 69.5, seamY = 52; let packY = 246;
  let state = 'loading', progress = 0, dragging = false, dragStart = 0, dragProgress = 0, lastTick = 0, token = 0;
  let soundEnabled = true, audio, masterGain, tearBuffer, oldFocus, selected = 0, blockClickUntil = 0;
  const referenceBuffers = {}, referenceVoices = new Set();
  // Only the reveal and switch cues are taken from the supplied recording.
  const referenceFiles = Object.entries({ open: 'reveal-reference.m4a', switch: 'switch-reference.m4a' }).map(([kind, file]) =>
    fetch('assets/' + file).then(response => { if (!response.ok) throw new Error('Audio unavailable'); return response.arrayBuffer(); }).then(bytes => ({ kind, bytes })).catch(() => null));
  let sceneHeight = 812;
  const cards = data.map((item, i) => {
    const card = document.createElement('button'); card.className = 'card'; card.tabIndex = -1;
    card.setAttribute('aria-label', item.title + '，点击查看大图'); card.setAttribute('aria-hidden', 'true');
    const img = new Image(); img.src = 'assets/' + item.key + '.webp'; img.alt = item.title; img.draggable = false; card.append(img);
    const laminate = document.createElement('span'); laminate.className = 'laminate'; laminate.setAttribute('aria-hidden', 'true'); card.append(laminate);
    card.style.setProperty('--facet-x', (i * 21) + '%'); card.style.setProperty('--facet-y', (i * 17) + '%');
    card.addEventListener('pointermove', event => { if (state === 'revealed' && i === selected) trackLaminate(card, event); });
    card.addEventListener('pointerleave', () => resetLaminate(card));
    card.addEventListener('click', () => { if (state !== 'revealed' || performance.now() < blockClickUntil) return; if (selected === i) showDetail(i); else selectCard(i); }); $('cards').append(card);
    const dot = document.createElement('button'); dot.className = 'dot'; dot.setAttribute('aria-label', '查看' + item.title); dot.innerHTML = '<span aria-hidden="true"></span>'; dot.addEventListener('click', () => selectCard(i)); $('dots').append(dot);
    return card;
  });
  function fit() {
    const width = window.visualViewport?.width || innerWidth, height = window.visualViewport?.height || innerHeight;
    const mobile = width < 650, scale = mobile ? width / 375 : Math.min(width / 375, height / 812, 1);
    sceneHeight = mobile ? height / scale : 812;
    document.documentElement.style.setProperty('--scale', scale);
    document.documentElement.style.setProperty('--scene-height', sceneHeight + 'px');
    document.documentElement.style.setProperty('--scene-shift', ((sceneHeight - 812) * .42) + 'px');
    const frontScale = Math.min(1.52, Math.max(1.1, (sceneHeight - 330) / 252));
    packY = Math.min(246 + (sceneHeight - 812) * .42, sceneHeight - 565);
    document.documentElement.style.setProperty('--pack-top', packY + 'px');
    document.documentElement.style.setProperty('--card-top', Math.min(262 + (sceneHeight - 812) * .42, sceneHeight - 228 - 126 * (1 + frontScale)) + 'px');
    if (state === 'revealed') renderStack(false);
  }
  fit(); addEventListener('resize', fit); window.visualViewport?.addEventListener('resize', fit);
  function setState(next) { state = next; phone.dataset.state = next; }
  function prepareAudio() {
    if (!soundEnabled) return false;
    try {
      if (!audio) {
        audio = new (window.AudioContext || window.webkitAudioContext)(); masterGain = audio.createGain(); masterGain.gain.value = .72; masterGain.connect(audio.destination);
        referenceFiles.forEach(file => file.then(async result => {
          if (!result) return;
          try { referenceBuffers[result.kind] = await audio.decodeAudioData(result.bytes); phone.dataset.audioSource = 'video-reference'; } catch { /* Keep synthesized fallback. */ }
        }));
        audio.addEventListener('statechange', () => { phone.dataset.audioState = audio.state; });
        tearBuffer = audio.createBuffer(1, Math.ceil(audio.sampleRate * .10), audio.sampleRate); const channel = tearBuffer.getChannelData(0);
        for (let i = 0; i < channel.length; i++) channel[i] = (Math.random() * 2 - 1) * (Math.random() > .68 ? 1 : .26);
      }
      if (audio.state === 'suspended') audio.resume().catch(() => {});
      phone.dataset.audioState = audio.state;
      return true;
    } catch { return false; }
  }
  // Unlock on a direct gesture before delayed opening and swipe sounds are scheduled.
  for (const event of ['pointerdown', 'pointerup', 'click', 'keydown']) phone.addEventListener(event, prepareAudio, { capture: true, passive: true });
  function tone(frequency, start, duration, volume, endFrequency = frequency, type = 'sine') {
    const oscillator = audio.createOscillator(), envelope = audio.createGain(); oscillator.type = type; oscillator.frequency.setValueAtTime(frequency, start); oscillator.frequency.exponentialRampToValueAtTime(endFrequency, start + Math.min(duration * .7, .10));
    envelope.gain.setValueAtTime(0, start); envelope.gain.linearRampToValueAtTime(volume, start + .003); envelope.gain.exponentialRampToValueAtTime(.0001, start + duration);
    oscillator.connect(envelope).connect(masterGain); oscillator.start(start); oscillator.stop(start + duration + .015); oscillator.onended = () => { oscillator.disconnect(); envelope.disconnect(); };
  }
  function sound(kind, variant = 0) {
    if (!prepareAudio()) return;
    phone.dataset.lastSound = kind;
    const now = audio.currentTime;
    if (referenceBuffers[kind]) {
      // Fade an earlier swipe cue when swiping quickly; retain the reveal tail.
      for (const voice of referenceVoices) if (voice.kind === kind) {
        voice.gain.gain.cancelScheduledValues(now); voice.gain.gain.setTargetAtTime(0, now, .012); voice.source.stop(now + .06);
      }
      const source = audio.createBufferSource(), gain = audio.createGain();
      const voice = { source, gain, kind }; source.buffer = referenceBuffers[kind]; gain.gain.value = .95;
      source.connect(gain).connect(masterGain); referenceVoices.add(voice);
      source.onended = () => { referenceVoices.delete(voice); source.disconnect(); gain.disconnect(); };
      source.start(now); return;
    }
    if (kind === 'tear' || kind === 'snap') {
      const source = audio.createBufferSource(), highpass = audio.createBiquadFilter(), lowpass = audio.createBiquadFilter(), envelope = audio.createGain();
      source.buffer = tearBuffer; source.playbackRate.value = .94 + Math.random() * .2; highpass.type = 'highpass'; highpass.frequency.value = 2100; highpass.Q.value = .65; lowpass.type = 'lowpass'; lowpass.frequency.value = 8500;
      const duration = kind === 'snap' ? .085 : .052; envelope.gain.setValueAtTime(0, now); envelope.gain.linearRampToValueAtTime(kind === 'snap' ? .25 : .17, now + .001); envelope.gain.exponentialRampToValueAtTime(.0001, now + duration);
      source.connect(highpass).connect(lowpass).connect(envelope).connect(masterGain); source.start(now); source.stop(now + duration + .003); source.onended = () => { source.disconnect(); highpass.disconnect(); lowpass.disconnect(); envelope.disconnect(); };
      tone(kind === 'snap' ? 3300 : 2600, now + .001, .018, .018, 1700, 'triangle');
    } else if (kind === 'switch') {
      const pitch = [880, 988, 1175, 1318, 1568][variant % 5];
      tone(pitch * 1.12, now, .075, .105, pitch * .48);
      tone(pitch * 1.5, now + .043, .19, .038, pitch * 1.5);
      tone(pitch * 3, now + .053, .08, .006, pitch * 3);
    } else if (kind === 'open') {
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((frequency, i) => tone(frequency, now + i * .053, .42, .042));
    } else {
      tone(1046.5, now, .095, .035, 1174.7); tone(1568, now + .035, .13, .015);
    }
  }
  $('sound').addEventListener('click', () => {
    soundEnabled = !soundEnabled; phone.classList.toggle('sound-on', soundEnabled); $('sound').setAttribute('aria-pressed', String(soundEnabled)); $('sound').setAttribute('aria-label', soundEnabled ? '关闭声音' : '开启声音');
    if (soundEnabled) prepareAudio();
    if (!soundEnabled) for (const voice of referenceVoices) { try { voice.source.stop(); } catch {} }
    if (audio && masterGain) { masterGain.gain.cancelScheduledValues(audio.currentTime); masterGain.gain.setTargetAtTime(soundEnabled ? .72 : 0, audio.currentTime, .012); }
    if (soundEnabled) sound('tap');
  });
  function trackLaminate(element, event) {
    const rect = element.getBoundingClientRect(), x = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)), y = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
    element.style.setProperty('--foil-x', (x * 100) + '%'); element.style.setProperty('--foil-y', (y * 100) + '%'); element.style.setProperty('--angle', (115 + x * 55 - y * 18) + 'deg');
  }
  function resetLaminate(element) { element.style.setProperty('--foil-x', '48%'); element.style.setProperty('--foil-y', '36%'); element.style.setProperty('--angle', '135deg'); }
  const dpr = Math.min(devicePixelRatio || 1, 2);
  function makeCanvas(id) { const canvas = $(id); canvas.width = 375 * dpr; canvas.height = 812 * dpr; const context = canvas.getContext('2d'); context.scale(dpr, dpr); return context; }
  const ribbonsContext = makeCanvas('ribbons'), particlesContext = makeCanvas('particles');
  const confettiColors = ['#e8ad6d', '#b7c6a2', '#df9aab', '#9dbfc8', '#c5b1d9', '#f3d67b'];
  const particles = [], ribbons = []; let animationFrame = 0, lastFrame = 0;
  function ensureFrame() { if (!animationFrame) animationFrame = requestAnimationFrame(drawEffects); }
  function sparkAt(x, y, count) {
    if (reduced) return;
    for (let i = 0; i < count; i++) particles.push({ x, y, vx: (Math.random() - .5) * 2, vy: -Math.random() * 2.5 - .7, life: 1, decay: .035, size: Math.random() * 2 + .7, angle: Math.random() * 6, spin: .03, color: '#fff6cf', star: true });
    ensureFrame();
  }
  function burst() {
    if (reduced) return;
    for (let i = 0; i < 75; i++) particles.push({ x: 187 + (Math.random() - .5) * 105, y: packY + 52 + Math.random() * 28, vx: (Math.random() - .5) * 6.5, vy: -Math.random() * 6.5 - 1.8, life: 1, decay: .006 + Math.random() * .006, size: 1 + Math.random() * 2.3, angle: Math.random() * 6, spin: (Math.random() - .5) * .25, color: confettiColors[i % confettiColors.length], star: i % 9 === 0 });
    for (let i = 0; i < 20; i++) ribbons.push({ x: 187 + (Math.random() - .5) * 115, y: packY + 59, vx: (Math.random() - .5) * 4.8, vy: -4.5 - Math.random() * 4.2, length: 34 + Math.random() * 45, width: 3 + Math.random() * 3, angle: Math.random() * Math.PI, spin: (Math.random() - .5) * .075, phase: Math.random() * 6, life: 1, color: confettiColors[i % confettiColors.length] });
    ensureFrame();
  }
  function drawEffects(now) {
    const dt = Math.min(2, (now - (lastFrame || now - 16.67)) / 16.67); lastFrame = now;
    ribbonsContext.clearRect(0, 0, 375, 812); particlesContext.clearRect(0, 0, 375, 812);
    for (let i = ribbons.length - 1; i >= 0; i--) {
      const r = ribbons[i]; r.x += r.vx * dt; r.y += r.vy * dt; r.vy += .075 * dt; r.vx *= Math.pow(.987, dt); r.angle += r.spin * dt; r.phase += .045 * dt; r.life -= .0045 * dt;
      if (r.life <= 0 || r.y > 740) { ribbons.splice(i, 1); continue; }
      ribbonsContext.save(); ribbonsContext.translate(r.x, r.y); ribbonsContext.rotate(r.angle); ribbonsContext.globalAlpha = Math.min(.95, r.life * 3); ribbonsContext.lineCap = 'butt';
      const shine = ribbonsContext.createLinearGradient(-r.length / 2, -8, r.length / 2, 8); shine.addColorStop(0, r.color); shine.addColorStop(.46, r.color); shine.addColorStop(.53, '#fff3d9'); shine.addColorStop(.62, r.color); shine.addColorStop(1, r.color);
      ribbonsContext.strokeStyle = shine; ribbonsContext.lineWidth = Math.max(.8, r.width * Math.abs(Math.cos(r.phase)));
      ribbonsContext.beginPath(); for (let k = 0; k <= 22; k++) { const u = k / 22, x = (u - .5) * r.length, y = Math.sin(u * Math.PI * 2.5 + r.phase) * 9; if (!k) ribbonsContext.moveTo(x, y); else ribbonsContext.lineTo(x, y); } ribbonsContext.stroke(); ribbonsContext.restore();
    }
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i]; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += .065 * dt; p.vx *= Math.pow(.991, dt); p.life -= p.decay * dt; p.angle += p.spin * dt;
      if (p.life <= 0 || p.y > 700) { particles.splice(i, 1); continue; }
      particlesContext.save(); particlesContext.translate(p.x, p.y); particlesContext.rotate(p.angle); particlesContext.globalAlpha = Math.min(1, p.life * 2); particlesContext.fillStyle = p.color;
      if (p.star) { particlesContext.beginPath(); for (let j = 0; j < 8; j++) { const a = j * Math.PI / 4, radius = j % 2 ? p.size * .35 : p.size; particlesContext.lineTo(Math.cos(a) * radius, Math.sin(a) * radius); } particlesContext.closePath(); particlesContext.fill(); }
      else particlesContext.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * .6);
      particlesContext.restore();
    }
    animationFrame = ribbons.length || particles.length ? requestAnimationFrame(drawEffects) : 0;
    if (!animationFrame) { ribbonsContext.clearRect(0, 0, 375, 812); lastFrame = 0; }
  }
  function tearY(x) { return seamY + Math.sin(x * .44) * 1.4 + Math.sin(x * 1.61) * .9; }
  function updateProgress(value) {
    const previous = progress; progress = Math.max(0, Math.min(1, value)); const x = progress * 236, points = [];
    if (state === 'opening' && progress > previous && performance.now() - lastTick > 67) { sound('tear'); lastTick = performance.now(); }
    for (let i = 0; i <= x; i += 3) points.push([i, tearY(i)]); points.push([x, tearY(x)]);
    if (progress === 0) { $('pack-body').style.clipPath = 'none'; $('pack-strip').style.clipPath = 'polygon(0 0,0 0,0 0)'; }
    else {
      $('pack-body').style.clipPath = 'polygon(' + points.map(p => p[0] + 'px ' + p[1] + 'px').join(',') + ',' + x + 'px 0,100% 0,100% 100%,0 100%)';
      $('pack-strip').style.clipPath = 'polygon(0 0,' + x + 'px 0,' + [...points].reverse().map(p => p[0] + 'px ' + p[1] + 'px').join(',') + ')';
    }
    $('pack-strip').style.transformOrigin = x + 'px 52px'; $('pack-strip').style.transform = 'translateY(' + (-progress * 27) + 'px) rotate(' + (-progress * 17) + 'deg) rotateX(' + (progress * 32) + 'deg)';
    $('edge-path').setAttribute('d', progress > 0 ? 'M' + points.map(p => p.join(',')).join(' L') : '');
    pack.style.setProperty('--progress', progress); $('tear-spark').style.left = (x - 12) + 'px'; $('tear-spark').style.opacity = progress > 0 && progress < 1 ? '1' : '0';
    touch.setAttribute('aria-valuenow', String(Math.round(progress * 100)));
  }
  function localPoint(event) { const r = phone.getBoundingClientRect(); return { x: (event.clientX - r.left) * 375 / r.width, y: (event.clientY - r.top) * sceneHeight / r.height }; }
  touch.addEventListener('pointerdown', event => {
    if (!['ready', 'dragging'].includes(state)) return;
    event.preventDefault(); dragging = true; dragStart = localPoint(event).x; dragProgress = progress; touch.setPointerCapture(event.pointerId); setState('dragging'); pack.style.transform = 'rotate(0deg)'; sound('tear'); lastTick = performance.now();
  });
  touch.addEventListener('pointermove', event => {
    if (!dragging) return; event.preventDefault(); updateProgress(Math.max(progress, dragProgress + (localPoint(event).x - dragStart) / 205));
    const now = performance.now(); if (now - lastTick > 85 && progress > 0) { sound('tear'); lastTick = now; sparkAt(progress * 236 + packX, packY + seamY, 2); }
    if (progress >= .97) { dragging = false; if (touch.hasPointerCapture(event.pointerId)) touch.releasePointerCapture(event.pointerId); openPack(); }
  });
  function endDrag(event) { if (!dragging) return; dragging = false; if (touch.hasPointerCapture(event.pointerId)) touch.releasePointerCapture(event.pointerId); if (progress > .88) openPack(); else if (progress > 0) $('guide').textContent = '继续向右，撕开封口'; else { setState('ready'); $('guide').textContent = '沿封口，从左向右撕开'; } }
  touch.addEventListener('pointerup', endDrag); touch.addEventListener('pointercancel', endDrag);
  touch.addEventListener('keydown', event => { if (!['ready', 'dragging'].includes(state)) return; if (event.key === 'ArrowRight') { event.preventDefault(); setState('dragging'); updateProgress(progress + .1); if (progress >= .95) openPack(); } if (['Enter', ' '].includes(event.key)) { event.preventDefault(); openPack(); } });
  $('open-button').addEventListener('click', openPack);
  function animate(element, frames, duration, delay = 0, easing = 'cubic-bezier(.2,.7,.25,1)') { return element.animate(frames, { duration: reduced ? 80 : duration, delay: reduced ? 0 : delay, easing, fill: 'forwards' }); }
  const wait = ms => new Promise(resolve => setTimeout(resolve, reduced ? 80 : ms));
  const pose = (x, y, rotate, scale) => 'translate(' + x + 'px,' + y + 'px) rotate(' + rotate + 'deg) scale(' + scale + ')';
  const clamp = value => Math.max(0, Math.min(1, value));
  const smooth = value => value * value * (3 - 2 * value);
  const lerp = (a, b, t) => a + (b - a) * t;
  function turntablePosition(index, turn) {
    const angle = turn - index * Math.PI * 2 / cards.length, front = Math.cos(angle), side = Math.sin(angle);
    return { x: side * 98, y: -62 + front * 28, rotation: -side * 5, yaw: -side * 21, scale: .75 + front * .10, depth: Math.round(30 + front * 18) };
  }
  function depthPose(p) { return 'translate(' + p.x + 'px,' + p.y + 'px) perspective(850px) rotateY(' + p.yaw + 'deg) rotateZ(' + p.rotation + 'deg) scale(' + p.scale + ')'; }
  function offsetFromSelected(index) { let offset = (index - selected + cards.length) % cards.length; if (offset > 2) offset -= cards.length; return offset; }
  function stackPosition(index, drag = 0) {
    const offset = offsetFromSelected(index), distance = Math.abs(offset);
    const frontScale = Math.min(1.52, Math.max(1.1, (sceneHeight - 330) / 252)), sizeRatio = frontScale / 1.52;
    return { x: (distance === 1 ? Math.sign(offset) * 66 : distance === 2 ? Math.sign(offset) * 94 : 0) * sizeRatio + drag * (distance ? .28 : .82), y: distance * 13, rotation: offset * 6 + (distance ? 0 : drag * .023), scale: (distance === 0 ? frontScale : distance === 1 ? 1.17 * sizeRatio : .92 * sizeRatio) - (distance ? 0 : Math.min(.09, Math.abs(drag) / 1400)), depth: 50 - distance * 10, opacity: distance === 2 ? .65 : distance === 1 ? .9 : 1 };
  }
  function renderStack(smooth = true, drag = 0) {
    cards.forEach((card, i) => { const p = stackPosition(i, drag); card.style.transition = smooth && !reduced ? 'transform .52s cubic-bezier(.2,.75,.2,1),opacity .35s' : 'none'; card.style.transform = pose(p.x, p.y, p.rotation, p.scale); card.style.zIndex = String(p.depth); card.style.opacity = String(p.opacity); card.style.pointerEvents = 'auto'; card.tabIndex = i === selected ? 0 : -1; card.classList.toggle('is-front', i === selected); card.setAttribute('aria-hidden', 'false'); $('dots').children[i].setAttribute('aria-current', String(i === selected)); });
    $('card-title').textContent = data[selected].title; $('card-count').textContent = (selected + 1) + ' / ' + cards.length;
  }
  function selectCard(index, playSound = true) { if (state !== 'revealed') return; const next = (index + cards.length) % cards.length, changed = next !== selected; selected = next; resetLaminate(cards[selected]); renderStack(); $('live-status').textContent = data[selected].title + '，第' + (selected + 1) + '张，共五张。'; if (playSound && changed) sound('switch', selected); }
  async function revealTurntable(mine) {
    const began = performance.now(), duration = reduced ? 160 : 1520;
    const liftY = -Math.min(190, Math.max(75, sceneHeight - 620));
    cards.forEach(card => { card.style.transition = 'none'; card.style.opacity = '0'; card.style.transform = pose(0, 70, 0, .9); card.style.zIndex = '4'; });
    await new Promise(resolve => {
      function frame(now) {
        if (mine !== token) return resolve();
        const elapsed = reduced ? (now - began) / duration * 1520 : now - began;
        const turn = smooth(clamp((elapsed - 140) / 1240)) * Math.PI * 1.6;
        const packetDrop = 590 * Math.pow(clamp((elapsed - 300) / 720), 2);
        pack.style.transform = 'translateY(' + packetDrop + 'px) rotate(' + (packetDrop / 590 * 12) + 'deg)';
        pack.style.opacity = String(1 - clamp((packetDrop - 330) / 260));
        phone.dataset.phase = elapsed < 550 ? 'extracting' : 'turning';
        cards.forEach((card, i) => {
          const amount = clamp((elapsed - i * 80) / 480), target = turntablePosition(i, turn);
          card.style.opacity = amount > 0 ? '1' : '0';
          if (amount < .6) {
            const lift = 1 - Math.pow(1 - amount / .6, 3);
            card.style.transform = pose(lerp(0, (i - 2) * 3, lift), lerp(70 + packetDrop, liftY, lift), lerp(0, (i - 2) * 2, lift), lerp(.9, .74, lift));
            card.style.zIndex = '4';
          } else {
            const blend = smooth(clamp((amount - .6) / .4));
            card.style.transform = depthPose({ x: lerp((i - 2) * 3, target.x, blend), y: lerp(liftY, target.y, blend), rotation: lerp((i - 2) * 2, target.rotation, blend), yaw: target.yaw * blend, scale: lerp(.74, target.scale, blend) });
            card.style.zIndex = String(target.depth);
          }
        });
        if (elapsed < 1520) requestAnimationFrame(frame); else resolve();
      }
      requestAnimationFrame(frame);
    });
  }
  async function openPack() {
    if (!['ready', 'dragging'].includes(state)) return;
    const mine = ++token; setState('opening'); phone.dataset.phase = 'tearing'; dragging = false; $('open-button').disabled = true; touch.tabIndex = -1; $('stage').setAttribute('aria-busy', 'true');
    if (performance.now() - lastTick > 45) { sound('tear'); lastTick = performance.now(); }
    const start = progress, began = performance.now(), duration = reduced ? 80 : 720 * (1 - start) + 100;
    await new Promise(resolve => { function frame(now) { if (mine !== token) return resolve(); const t = Math.min(1, (now - began) / duration); updateProgress(start + (1 - start) * (1 - Math.pow(1 - t, 2))); if (t < 1) requestAnimationFrame(frame); else resolve(); } requestAnimationFrame(frame); });
    if (mine !== token) return;
    sound('snap');
    animate($('pack-strip'), [{ transform: $('pack-strip').style.transform, opacity: 1 }, { transform: 'translate(110px,-90px) rotate(-110deg) rotateX(60deg)', opacity: .9, offset: .65 }, { transform: 'translate(210px,45px) rotate(-180deg)', opacity: 0 }], 950);
    await wait(180); if (mine !== token) return;
    sound('open'); burst(); navigator.vibrate?.([12, 15, 25]); phone.dataset.phase = 'extracting';
    $('pack-shadow').style.opacity = '0';
    $('live-status').textContent = '卡牌正在依次出袋，前后交错旋转展示。';
    await revealTurntable(mine); if (mine !== token) return;
    pack.style.visibility = 'hidden';
    phone.dataset.phase = 'stacking'; selected = 0;
    const gather = cards.map((card, i) => { const p = stackPosition(i); card.style.zIndex = String(p.depth); return animate(card, [{ transform: card.style.transform, opacity: 1 }, { transform: pose(p.x, p.y, p.rotation, p.scale), opacity: p.opacity }], 680, i * 25); });
    await Promise.all(gather.map(a => a.finished.catch(() => {}))); if (mine !== token) return;
    cards.forEach(card => card.getAnimations().forEach(a => a.cancel()));
    setState('revealed'); phone.dataset.phase = 'ready'; renderStack(false); $('stage').setAttribute('aria-busy', 'false'); $('live-status').textContent = '卡牌已准备好，左右滑动切换，轻点前方卡牌查看大图。';
  }
  let swipeStart = null, swipeDelta = 0, swipeHorizontal = false, swipeStartedAt = 0;
  const deck = $('cards');
  deck.addEventListener('pointerdown', event => { if (state !== 'revealed' || !event.isPrimary) return; swipeStart = localPoint(event); swipeDelta = 0; swipeHorizontal = false; swipeStartedAt = performance.now(); });
  deck.addEventListener('pointermove', event => {
    if (!swipeStart || state !== 'revealed') return; const point = localPoint(event), dx = point.x - swipeStart.x, dy = point.y - swipeStart.y;
    if (!swipeHorizontal && Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) { swipeHorizontal = true; deck.setPointerCapture(event.pointerId); }
    if (!swipeHorizontal) return; event.preventDefault(); swipeDelta = Math.max(-190, Math.min(190, dx)); renderStack(false, swipeDelta);
  });
  function finishSwipe(event) {
    if (!swipeStart) return;
    const wasHorizontal = swipeHorizontal, delta = swipeDelta, elapsed = performance.now() - swipeStartedAt; swipeStart = null; swipeHorizontal = false; swipeDelta = 0;
    if (deck.hasPointerCapture(event.pointerId)) deck.releasePointerCapture(event.pointerId);
    if (wasHorizontal) { blockClickUntil = performance.now() + 450; if (event.type !== 'pointercancel' && (Math.abs(delta) > 48 || (Math.abs(delta) > 22 && elapsed < 220))) selectCard(selected + (delta < 0 ? 1 : -1)); else renderStack(); }
  }
  deck.addEventListener('pointerup', finishSwipe); deck.addEventListener('pointercancel', finishSwipe);
  phone.addEventListener('keydown', event => { if (state !== 'revealed' || $('detail').open) return; if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); selectCard(selected + (event.key === 'ArrowRight' ? 1 : -1)); } });
  function showDetail(index) {
    oldFocus = document.activeElement; $('detail-image').src = 'assets/' + data[index].key + '.webp'; $('detail-image').alt = data[index].title; $('detail-title').textContent = data[index].title; resetLaminate($('detail-card')); $('detail').showModal(); sound('tap');
  }
  function closeDetail() { $('detail').close(); $('detail-card').style.transform = ''; oldFocus?.focus({ preventScroll: true }); }
  $('close-detail').addEventListener('click', closeDetail); $('detail-return').addEventListener('click', closeDetail);
  $('detail').addEventListener('cancel', () => { $('detail-card').style.transform = ''; });
  $('detail-card').addEventListener('pointermove', event => {
    trackLaminate($('detail-card'), event);
    if (reduced) return;
    const r = $('detail-card').getBoundingClientRect(), x = (event.clientX - r.left) / r.width - .5, y = (event.clientY - r.top) / r.height - .5;
    $('detail-card').style.transform = 'perspective(800px) rotateX(' + (-y * 16) + 'deg) rotateY(' + (x * 20) + 'deg)'; $('detail-card').style.setProperty('--foil-x', (50 + x * 70) + '%'); $('detail-card').style.setProperty('--foil-y', (50 + y * 70) + '%'); $('detail-card').style.setProperty('--angle', (135 + x * 50) + 'deg');
  });
  for (const name of ['pointerleave', 'pointerup', 'pointercancel']) $('detail-card').addEventListener(name, () => { $('detail-card').style.transform = ''; });
  function reset() {
    ++token; dragging = false; swipeStart = null; swipeHorizontal = false; selected = 0; blockClickUntil = 0; particles.length = 0; ribbons.length = 0; ribbonsContext.clearRect(0, 0, 375, 812); particlesContext.clearRect(0, 0, 375, 812); phone.dataset.phase = 'ready'; $('stage').setAttribute('aria-busy', 'false');
    [pack, $('pack-strip'), ...cards].forEach(element => element.getAnimations().forEach(a => a.cancel()));
    pack.style.visibility = ''; pack.style.transform = ''; pack.style.opacity = ''; $('pack-shadow').style.opacity = '';
    cards.forEach(card => { card.style.transition = 'none'; card.style.opacity = '0'; card.style.transform = pose(0, 70, 0, .9); card.style.pointerEvents = 'none'; card.classList.remove('is-front'); resetLaminate(card); card.tabIndex = -1; card.setAttribute('aria-hidden', 'true'); });
    updateProgress(0); ready(); $('live-status').textContent = '新卡包已准备好。'; touch.focus({ preventScroll: true });
  }
  $('again').addEventListener('click', reset);
  function ready() { setState('ready'); touch.tabIndex = 0; $('open-button').disabled = false; $('guide').textContent = '沿封口，从左向右撕开'; }
  Promise.all([...document.images].filter(img => img.getAttribute('src')).map(img => img.decode ? img.decode() : Promise.resolve())).then(ready).catch(() => { $('guide').textContent = '素材加载失败，请刷新再试'; $('open-button').textContent = '重新加载'; $('open-button').disabled = false; $('open-button').onclick = () => location.reload(); });
})();
