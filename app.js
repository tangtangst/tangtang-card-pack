(() => {
  'use strict';
  const $ = id => document.getElementById(id), phone = $('phone'), pack = $('pack'), shell = $('hero-shell'), rotator = $('card-rotator'), hero = $('hero-card'), touch = $('tear-touch');
  const data = window.TangDeck.cards;
  let packCards = window.TangDeck.drawPack();
  const currentCard = () => data[packCards[index]];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches, clamp = n => Math.max(0, Math.min(1, n));
  const sound = (kind, variant = 0) => window.TangSound?.play(kind, variant);
  let state = 'loading', index = 0, progress = 0, sequence = 0, tearDrag = null, lastTearSound = 0, lastRipUpdate = 0, blockedClickUntil = 0, gesture = null;
  const seen = new Set(), animations = new Set(), dots = [];
  const preloads = data.map(item => { const img = new Image(); img.src = 'assets/' + item.key + '.webp'; return img; });
  let layout, canvas, context;
  function preparePack() {
    $('dots').replaceChildren(); dots.length = 0;
    packCards.forEach((item, i) => {
    const dot = document.createElement('button'); dot.className = 'dot'; dot.innerHTML = '<span aria-hidden="true"></span>'; dot.setAttribute('aria-label', '第' + (i + 1) + '张卡牌'); dot.addEventListener('click', () => changeCard(i, i > index ? 1 : -1)); $('dots').append(dot); dots.push(dot);
    });
    phone.dataset.packSize = String(packCards.length);
  }
  preparePack();
  for (let i = 0; i < 12; i++) { const star = document.createElement('i'); star.style.setProperty('--i', i); $('special-stars').append(star); }
  for (let i = 0; i < 10; i++) { const star = document.createElement('i'); star.style.setProperty('--x', ((17 + i * 37) % 91 + 3) + '%'); star.style.setProperty('--y', ((8 + i * 23) % 92 + 2) + '%'); star.style.setProperty('--size', (6 + i % 3 * 3) + 'px'); star.style.setProperty('--delay', (-i * .43) + 's'); $('card-sparkles').append(star); }
  function fit() {
    const viewport = window.visualViewport, width = document.documentElement.clientWidth || innerWidth;
    const height = viewport && viewport.scale === 1 ? viewport.height : innerHeight;
    const styles = getComputedStyle(phone);
    layout = window.TangLayout.measure(width, height, parseFloat(styles.getPropertyValue('--safe-top')) || 0, parseFloat(styles.getPropertyValue('--safe-bottom')) || 0);
    document.body.style.setProperty('--view-height', height + 'px'); phone.style.height = layout.height + 'px';
    phone.style.setProperty('--scale', layout.scale);
    for (const [key, value] of Object.entries({ 'header-top': layout.top, 'footer-bottom': layout.bottom, 'info-top': layout.infoY,
      'card-x': layout.cardX, 'card-y': layout.cardY, 'card-width': layout.cardWidth, 'card-height': layout.cardHeight,
      'pack-x': layout.packX, 'pack-y': layout.packY, 'pack-width': layout.packWidth, 'pack-height': layout.packHeight, 'mouth-y': layout.mouthY })) phone.style.setProperty('--' + key, value + 'px');
    phone.style.setProperty('--pack-scale', layout.packScale);
    phone.dataset.viewportSize = Math.round(width) + 'x' + Math.round(height);
    if (context) sizeCanvas();
  }
  fit(); addEventListener('resize', fit); window.visualViewport?.addEventListener('resize', fit);
  // The phone is a fixed stage; focus must never scroll its animated contents.
  phone.addEventListener('scroll', () => { if (phone.scrollTop || phone.scrollLeft) { phone.scrollTop = 0; phone.scrollLeft = 0; } });
  function setState(next) { state = next; phone.dataset.state = next; updateControls(); }
  function updateControls() {
    const back = state === 'back', front = state === 'front', interactive = back || front, done = seen.size === packCards.length;
    $('collection-button').disabled = !['sealed', 'error', 'back', 'front'].includes(state);
    $('restart').hidden = !['back', 'front', 'flipping', 'switching'].includes(state);
    phone.dataset.rarity = front && currentCard().special ? 'special' : 'normal';
    hero.disabled = !interactive; $('primary').disabled = !interactive; $('previous').disabled = !interactive; $('restart').disabled = !interactive; dots.forEach((dot, i) => { dot.disabled = !interactive; dot.setAttribute('aria-current', String(i === index)); dot.dataset.seen = String(seen.has(i)); });
    $('card-count').textContent = String(index + 1).padStart(2, '0') + ' / ' + String(packCards.length).padStart(2, '0'); $('card-title').textContent = front ? currentCard().title : back ? '下一份奇遇，藏在背面' : '奇遇正在闪闪发光';
    $('card-hint').textContent = back ? '轻点卡背，翻开这一张' : front ? '轻点正面看下一张 · 也可左右滑动' : '稍等一下，美好马上揭晓';
    $('primary').textContent = back ? '翻开卡牌' : done ? '再拆一包' : front ? '下一张' : '正在揭晓…';
    hero.setAttribute('aria-label', back ? '第' + (index + 1) + '张卡背，轻点揭晓' : front ? currentCard().title + '，轻点查看下一张卡牌' : '卡牌正在展示');
    $('back-face').setAttribute('aria-hidden', String(!back)); $('front-face').setAttribute('aria-hidden', String(!front)); $('stage').setAttribute('aria-busy', String(['opening', 'flipping', 'switching'].includes(state)));
  }
  function announce(text) { $('live-status').textContent = text; }
  function runAnimation(element, frames, duration, easing = 'cubic-bezier(.2,.75,.25,1)') {
    element.getAnimations().forEach(animation => animation.cancel());
    const animation = element.animate(frames, { duration: reduced ? Math.min(duration, 100) : duration, easing, fill: 'forwards' }); animations.add(animation); animation.finished.catch(() => {}).finally(() => animations.delete(animation)); return animation;
  }
  const wait = ms => new Promise(resolve => setTimeout(resolve, reduced ? Math.min(ms, 50) : ms));
  function point(event) { const r = phone.getBoundingClientRect(); return { x: (event.clientX - r.left) * 375 / r.width, y: (event.clientY - r.top) * layout.height / r.height }; }
  function resetLight() { $('hero-tilt').style.transform = ''; shell.style.setProperty('--foil-x', '46%'); shell.style.setProperty('--foil-y', '31%'); shell.style.setProperty('--angle', '135deg'); }
  function trackLight(event) {
    if (!['front', 'back'].includes(state)) return; const r = hero.getBoundingClientRect(), x = clamp((event.clientX - r.left) / r.width), y = clamp((event.clientY - r.top) / r.height);
    shell.style.setProperty('--foil-x', x * 100 + '%'); shell.style.setProperty('--foil-y', y * 100 + '%'); shell.style.setProperty('--angle', (115 + x * 55 - y * 18) + 'deg');
    shell.style.setProperty('--facet-x', (20 + x * 48) + '%'); shell.style.setProperty('--facet-y', (18 + y * 42) + '%');
    if (!reduced && !gesture?.horizontal) $('hero-tilt').style.transform = 'perspective(850px) rotateX(' + ((.5 - y) * 11) + 'deg) rotateY(' + ((x - .5) * 15) + 'deg)';
  }
  function setCard(next, front) {
    index = next; phone.classList.remove('special-revealing'); $('front-image').src = preloads[packCards[index]].src; $('front-image').alt = currentCard().title; phone.style.setProperty('--accent', currentCard().accent.join(','));
    phone.dataset.rarity = front && currentCard().special ? 'special' : 'normal';
    shell.style.setProperty('--facet-x', (index * 21) + '%'); shell.style.setProperty('--facet-y', (index * 17) + '%'); rotator.style.transform = front ? 'rotateY(180deg)' : 'rotateY(0deg)'; resetLight();
    [...$('deck-ghosts').children].forEach((image, i) => image.style.visibility = i < packCards.length - index - 1 ? 'visible' : 'hidden');
  }
  canvas = $('effects'); context = canvas.getContext('2d');
  function sizeCanvas() { const dpr = Math.min(devicePixelRatio || 1, 2); canvas.width = Math.round(375 * dpr); canvas.height = Math.round(layout.height * dpr); context.setTransform(dpr, 0, 0, dpr, 0, 0); }
  sizeCanvas();
  const motes = [], ribbonColors = ['#f0b950', '#ee8f9c', '#85cbb5', '#83b9df', '#baa0db'], stars = Array.from({ length: 44 }, () => ({ x: Math.random() * 375, y: Math.random(), size: .35 + Math.random() * .75, phase: Math.random() * 6 }));
  let effectFrame = 0, lastFrame = 0, pulse = 0, openingBurstAt = -10000;
  function emit(x, y, strength = 1, reveal = false) {
    pulse = 1; if (!reveal) openingBurstAt = performance.now(); if (reduced) { drawEffects(performance.now()); return; }
    for (let i = 0; i < Math.round((reveal ? 34 : 48) * strength); i++) {
      const angle = reveal ? Math.random() * Math.PI * 2 : -Math.PI / 2 + (Math.random() - .5) * 1.8, speed = (reveal ? 1.3 : 2.8) + Math.random() * (reveal ? 3.5 : 6.5);
      motes.push({ x: x + (Math.random() - .5) * (reveal ? 120 : 94), y: y + (Math.random() - .5) * 26, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, length: 21 + Math.random() * 25, width: 3 + Math.random() * 2.5, curl: 3 + Math.random() * 5, phase: Math.random() * Math.PI * 2, flutter: .06 + Math.random() * .055, angle: Math.random() * 6, spin: (Math.random() - .5) * .085, life: 1, decay: .0038 + Math.random() * .0025, ribbon: true, color: ribbonColors[i % ribbonColors.length] });
    }
    startEffects();
  }
  function tearSpark(x) { if (reduced) return; for (let i = 0; i < 3; i++) motes.push({ x, y: layout.mouthY, vx: (Math.random() - .5) * 2, vy: -1 - Math.random() * 3, size: .8 + Math.random(), angle: 0, spin: 0, life: 1, decay: .045, ribbon: false, color: '#f0c975' }); startEffects(); }
  function drawRibbon(p) {
    // Curved paper strips tumble with a changing fold; no pointed glass facets.
    const edge = side => {
      for (let j = 0; j <= 12; j++) {
        const t = side < 0 ? j / 12 : 1 - j / 12;
        const center = Math.sin(t * Math.PI * 1.8 + p.phase) * p.curl;
        const width = p.width * (.5 + .5 * Math.abs(Math.cos(p.phase + t * 2.6)));
        const x = center + side * width / 2, y = (t - .5) * p.length;
        if (side < 0 && j === 0) context.moveTo(x, y); else context.lineTo(x, y);
      }
    };
    context.scale(.42 + .58 * Math.abs(Math.cos(p.phase * .65)), 1);
    context.beginPath(); edge(-1); edge(1); context.closePath();
    context.fillStyle = p.color; context.fill();
    context.strokeStyle = '#ffffff70'; context.lineWidth = .6; context.stroke();
    context.globalAlpha *= .24 + .16 * Math.sin(p.phase);
    context.fillStyle = '#fff'; context.fill();
  }
  function drawEffects(now) {
    const dt = Math.min(2, (now - (lastFrame || now - 16.67)) / 16.67); lastFrame = now; context.clearRect(0, 0, 375, layout.height);
    for (const star of stars) { context.globalAlpha = .1 + (Math.sin(now * .0007 + star.phase) + 1) * .13; context.fillStyle = '#dfddff'; context.beginPath(); context.arc(star.x, 60 + star.y * (layout.height - 120), star.size, 0, Math.PI * 2); context.fill(); }
    context.globalAlpha = 1;
    const openingAge = (now - openingBurstAt) / 1250;
    if (!reduced && openingAge >= 0 && openingAge < 1) {
      const power = Math.sin(openingAge * Math.PI);
      context.save(); context.globalCompositeOperation = 'screen';
      for (let i = 0; i < 13; i++) { const x = 187 + (i - 6) * 22 + Math.sin(now * .004 + i) * 6, y = 40 + Math.abs(i - 6) * 13, beam = context.createLinearGradient(187, layout.mouthY, x, y); beam.addColorStop(0, 'rgba(255,252,221,' + (power * .78) + ')'); beam.addColorStop(.75, 'rgba(225,232,255,' + (power * .14) + ')'); beam.addColorStop(1, 'rgba(225,232,255,0)'); context.strokeStyle = beam; context.lineWidth = i % 3 === 0 ? 3.2 : .9; context.beginPath(); context.moveTo(187 + (i - 6) * 6, layout.mouthY); context.lineTo(x, y); context.stroke(); }
      context.restore();
    }
    const open = !['loading', 'sealed', 'tearing', 'error'].includes(state), rgb = currentCard().accent;
    if (open) {
      const glow = context.createRadialGradient(187.5, layout.height - 25, 0, 187.5, layout.height - 25, 155); glow.addColorStop(0, 'rgba(' + rgb.join(',') + ',' + (.32 + pulse * .4) + ')'); glow.addColorStop(1, 'rgba(' + rgb.join(',') + ',0)'); context.fillStyle = glow; context.fillRect(25, layout.height - 162, 325, 162);
      context.save(); context.globalCompositeOperation = 'screen'; for (let i = 0; i < 11; i++) { const targetX = 94 + i * 18 + Math.sin(now * .00035 + i) * 12, targetY = layout.cardY + layout.cardHeight * .74 - Math.abs(i - 5) * 17, ray = context.createLinearGradient(187, layout.height - 23, targetX, targetY); ray.addColorStop(0, 'rgba(' + rgb.join(',') + ',' + (.18 + pulse * .28) + ')'); ray.addColorStop(1, 'rgba(' + rgb.join(',') + ',0)'); context.strokeStyle = ray; context.lineWidth = i % 3 === 0 ? 2.1 : .7; context.beginPath(); context.moveTo(187.5, layout.height - 23); context.lineTo(targetX, targetY); context.stroke(); } context.restore();
    }
    for (let i = motes.length - 1; i >= 0; i--) {
      const p = motes[i]; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += (p.ribbon ? .085 : .065) * dt; p.vx *= Math.pow(.99, dt); p.angle += p.spin * dt; p.life -= p.decay * dt;
      if (p.ribbon) { p.phase += p.flutter * dt; p.x += Math.sin(p.phase) * .38 * dt; }
      if (p.life <= 0 || p.y > layout.height + 20) { motes.splice(i, 1); continue; }
      context.save(); context.translate(p.x, p.y); context.rotate(p.angle); context.globalAlpha = Math.min(1, p.life * 2.5);
      if (p.ribbon) drawRibbon(p);
      else { context.fillStyle = p.color; context.fillRect(-p.size / 2, -p.size / 2, p.size, p.size); }
      context.restore();
    }
    pulse *= Math.pow(.96, dt);
    effectFrame = !document.hidden && !reduced ? requestAnimationFrame(drawEffects) : 0;
  }
  function startEffects() { if (!effectFrame) effectFrame = requestAnimationFrame(drawEffects); }
  document.addEventListener('visibilitychange', () => { if (document.hidden) { cancelAnimationFrame(effectFrame); effectFrame = 0; } else { lastFrame = 0; startEffects(); } }); startEffects();
  function tearY(x) { return 52 + Math.sin(x * .44) * 1.5 + Math.sin(x * 1.61) * .9; }
  function updateTear(value) {
    const previous = progress; progress = clamp(value); const x = progress * 236, points = [];
    for (let i = 0; i <= x; i += 3) points.push([i, tearY(i)]); points.push([x, tearY(x)]);
    if (!progress) { $('pack-body').style.clipPath = ''; $('pack-strip').style.clipPath = 'polygon(0 0,0 0,0 0)'; }
    else { $('pack-body').style.clipPath = 'polygon(' + points.map(p => p[0] + 'px ' + p[1] + 'px').join(',') + ',' + x + 'px 0,100% 0,100% 100%,0 100%)'; $('pack-strip').style.clipPath = 'polygon(0 0,' + x + 'px 0,' + [...points].reverse().map(p => p[0] + 'px ' + p[1] + 'px').join(',') + ')'; }
    $('pack-strip').style.transformOrigin = x + 'px 52px'; $('pack-strip').style.transform = 'translateY(' + (-progress * 25) + 'px) rotate(' + (-progress * 16) + 'deg) rotateX(' + (progress * 30) + 'deg)'; $('edge-path').setAttribute('d', progress ? 'M' + points.map(p => p.join(',')).join(' L') : ''); pack.style.setProperty('--progress', progress); touch.setAttribute('aria-valuenow', String(Math.round(progress * 100)));
    const now = performance.now(), elapsed = Math.max(.008, (now - (lastRipUpdate || now - 16)) / 1000); lastRipUpdate = now;
    window.TangSound?.setRip(clamp((Math.max(0, progress - previous) / elapsed / 4) ** .6));
    if (progress > previous && now - lastTearSound > 72) { lastTearSound = now; tearSpark(layout.packX + x * layout.packScale); }
  }
  touch.addEventListener('pointerdown', event => { if (!['sealed', 'tearing'].includes(state)) return; event.preventDefault(); tearDrag = { x: point(event).x, progress }; touch.setPointerCapture(event.pointerId); setState('tearing'); pack.style.transform = 'rotate(0deg)'; sound('grab'); lastTearSound = lastRipUpdate = performance.now(); });
  touch.addEventListener('pointermove', event => { if (!tearDrag) return; event.preventDefault(); updateTear(Math.max(progress, tearDrag.progress + (point(event).x - tearDrag.x) / (205 * layout.packScale))); if (progress >= .97) { tearDrag = null; if (touch.hasPointerCapture(event.pointerId)) touch.releasePointerCapture(event.pointerId); openPack(); } });
  function endTear(event) { window.TangSound?.setRip(0); if (!tearDrag) return; tearDrag = null; if (touch.hasPointerCapture(event.pointerId)) touch.releasePointerCapture(event.pointerId); if (progress >= .88) openPack(); else $('guide').textContent = progress ? '继续向右，撕开封口' : '滑动撕开封口'; }
  touch.addEventListener('pointerup', endTear); touch.addEventListener('pointercancel', endTear); touch.addEventListener('keydown', event => { if (!['sealed', 'tearing'].includes(state)) return; if (event.key === 'ArrowRight') { event.preventDefault(); setState('tearing'); updateTear(progress + .1); if (progress >= .95) openPack(); } if (['Enter', ' '].includes(event.key)) { event.preventDefault(); openPack(); } });
  async function openPack() {
    if (!['sealed', 'tearing'].includes(state)) return;
    const mine = ++sequence; setState('opening'); phone.dataset.phase = 'tearing'; tearDrag = null; touch.tabIndex = -1; $('open-button').disabled = true;
    const start = progress, began = performance.now(), duration = reduced ? 80 : 680 * (1 - start) + 110;
    await new Promise(resolve => { function frame(now) { if (mine !== sequence) return resolve(); const t = clamp((now - began) / duration); updateTear(start + (1 - start) * (1 - Math.pow(1 - t, 2))); if (t < 1) requestAnimationFrame(frame); else resolve(); } requestAnimationFrame(frame); });
    if (mine !== sequence) return; sound('snap'); phone.dataset.phase = 'burst';
    runAnimation($('pack-strip'), [{ transform: $('pack-strip').style.transform, opacity: 1 }, { transform: 'translate(100px,-100px) rotate(-95deg)', opacity: .7, offset: .65 }, { transform: 'translate(210px,90px) rotate(-160deg)', opacity: 0 }], 950);
    const mouth = runAnimation($('mouth-flash'), [{ opacity: 0, transform: 'scale(.8)' }, { opacity: .9, transform: 'scale(1.6,3)', offset: .2 }, { opacity: 0, transform: 'scale(2.4,5)' }], 850);
    runAnimation($('screen-flash'), [{ opacity: 0 }, { opacity: .45, offset: .15 }, { opacity: 0 }], 600); emit(187.5, layout.mouthY, 1.1); sound('burst'); $('pack-shadow').style.opacity = '0';
    setCard(0, false); shell.style.opacity = '1'; shell.style.zIndex = '5';
    const closedCrop = 'inset(0 0 ' + (layout.height - layout.mouthY) + 'px 0)';
    const middleCrop = 'inset(0 0 ' + Math.max(0, layout.height - layout.mouthY - 170 * layout.packScale) + 'px 0)';
    $('hero-crop').style.clipPath = closedCrop;
    const crop = runAnimation($('hero-crop'), [{ clipPath: closedCrop }, { clipPath: middleCrop, offset: .5 }, { clipPath: 'inset(0 0 0 0)' }], 1300);
    const rise = runAnimation(shell, [{ opacity: 0, transform: 'translate(0,' + (layout.mouthY + 30 - layout.cardY) + 'px) rotate(-7deg) scale(.84)' }, { opacity: 1, transform: 'translate(0,24px) rotate(3deg) scale(1.03)', offset: .75 }, { opacity: 1, transform: 'translate(0,0) rotate(0deg) scale(1)' }], 1250);
    const drop = runAnimation(pack, [{ transform: 'translateY(0) rotate(0deg) scale(1)', opacity: 1 }, { transform: 'translate(-9px,145px) rotate(-7deg) scale(1.13)', opacity: 1, offset: .5 }, { transform: 'translate(-15px,' + ((layout.height - layout.packY + 100) / layout.packScale) + 'px) rotate(8deg) scale(1.08)', opacity: 0 }], 1300);
    phone.dataset.phase = 'back-rising'; await Promise.all([rise.finished.catch(() => {}), drop.finished.catch(() => {}), mouth.finished.catch(() => {})]); if (mine !== sequence) return;
    shell.style.transform = ''; shell.style.opacity = '1'; shell.style.zIndex = '6'; rise.cancel(); $('hero-crop').style.clipPath = ''; crop.cancel(); pack.style.visibility = 'hidden'; setState('back'); phone.dataset.phase = 'ready'; announce('卡背已升起。轻点卡片，揭晓第一张物语。');
  }
  async function flipFront() {
    if (state !== 'back') return;
    const mine = sequence, special = !!currentCard().special; resetLight(); setState('flipping'); phone.dataset.phase = 'flipping-front'; sound('tap');
    const flip = runAnimation(rotator, [{ transform: 'rotateY(0deg)' }, { transform: 'rotateY(90deg)', offset: .46 }, { transform: 'rotateY(180deg)' }], special ? 1120 : 760, 'cubic-bezier(.3,.05,.2,1)');
    const lift = runAnimation(shell, [{ transform: 'scale(1)' }, { transform: 'scale(.92)', offset: .38 }, { transform: 'scale(' + (special ? 1.09 : 1.045) + ')', offset: .73 }, { transform: 'scale(1)' }], special ? 1400 : 820);
    await wait(special ? 490 : 310); if (mine !== sequence) return;
    if (special) { phone.dataset.rarity = 'special'; phone.classList.add('special-revealing'); }
    emit(187, layout.cardY + layout.cardHeight * .46, special ? 1.8 : .6, true); sound(special ? 'special' : 'reveal');
    runAnimation($('reveal-ring'), [{ opacity: 0, transform: 'perspective(700px) rotateY(65deg) rotate(-24deg) scale(.5)' }, { opacity: .95, transform: 'perspective(700px) rotateY(0deg) rotate(4deg) scale(1.07)', offset: .55 }, { opacity: 0, transform: 'perspective(700px) rotateY(-25deg) rotate(15deg) scale(1.22)' }], 850);
    runAnimation($('screen-flash'), [{ opacity: 0 }, { opacity: special ? .65 : .19, offset: .3 }, { opacity: 0 }], special ? 950 : 460);
    await Promise.all([flip.finished.catch(() => {}), lift.finished.catch(() => {})]); if (mine !== sequence) return;
    rotator.style.transform = 'rotateY(180deg)'; shell.style.transform = ''; flip.cancel(); lift.cancel(); seen.add(index); window.TangCollection.add(currentCard().key); setState('front'); phone.dataset.phase = 'ready'; announce((special ? '特别典藏！' : '') + currentCard().title + '，本包第' + (index + 1) + '张，共' + packCards.length + '张。已收入图鉴。');
  }
  async function changeCard(requested, direction = 1) {
    if (!['front', 'back'].includes(state)) return; const next = (requested + packCards.length) % packCards.length; if (next === index) return;
    const mine = sequence; setState('switching'); resetLight(); sound('switch', next); blockedClickUntil = performance.now() + 600;
    const exit = runAnimation(shell, [{ opacity: 1, transform: getComputedStyle(shell).transform }, { opacity: 0, transform: 'translate(' + (-direction * 390) + 'px,15px) rotate(' + (-direction * 17) + 'deg) scale(.9)' }], 280);
    await exit.finished.catch(() => {}); if (mine !== sequence) return;
    const front = seen.has(next); setCard(next, front); shell.style.opacity = '0'; shell.style.transform = 'translateX(' + (direction * 180) + 'px) scale(.92)'; exit.cancel();
    const entry = runAnimation(shell, [{ opacity: 0, transform: shell.style.transform }, { opacity: 1, transform: 'translateX(0) scale(1)' }], 420);
    await entry.finished.catch(() => {}); if (mine !== sequence) return; shell.style.opacity = '1'; shell.style.transform = ''; entry.cancel(); setState(front ? 'front' : 'back'); announce('第' + (index + 1) + '张，' + (front ? currentCard().title : '轻点卡背揭晓。'));
  }
  hero.addEventListener('click', () => { if (performance.now() < blockedClickUntil) return; if (state === 'back') flipFront(); else if (state === 'front') changeCard(index + 1, 1); });
  shell.addEventListener('pointerdown', event => { if (!['front', 'back'].includes(state) || !event.isPrimary) return; gesture = { ...point(event), at: performance.now(), dx: 0, horizontal: false }; });
  shell.addEventListener('pointermove', event => {
    if (!gesture) { trackLight(event); return; } const p = point(event), dx = p.x - gesture.x, dy = p.y - gesture.y;
    if (!gesture.horizontal && Math.abs(dx) > 9 && Math.abs(dx) > Math.abs(dy)) { gesture.horizontal = true; shell.setPointerCapture(event.pointerId); resetLight(); }
    if (gesture.horizontal) { event.preventDefault(); gesture.dx = Math.max(-220, Math.min(220, dx)); shell.style.transform = 'translateX(' + (gesture.dx * .7) + 'px) rotate(' + (gesture.dx * .025) + 'deg)'; shell.style.setProperty('--foil-x', (50 + gesture.dx * .2) + '%'); }
    else trackLight(event);
  });
  function finishSwipe(event) {
    if (!gesture) return; const current = gesture; gesture = null; if (shell.hasPointerCapture(event.pointerId)) shell.releasePointerCapture(event.pointerId);
    if (!current.horizontal) return; blockedClickUntil = performance.now() + 450;
    if (event.type !== 'pointercancel' && (Math.abs(current.dx) > 50 || (Math.abs(current.dx) > 25 && performance.now() - current.at < 220))) changeCard(index + (current.dx < 0 ? 1 : -1), current.dx < 0 ? 1 : -1);
    else { const snap = runAnimation(shell, [{ transform: getComputedStyle(shell).transform }, { transform: 'translateX(0) rotate(0deg)' }], 240); snap.finished.catch(() => {}).then(() => { shell.style.transform = ''; snap.cancel(); }); }
  }
  shell.addEventListener('pointerup', finishSwipe); shell.addEventListener('pointercancel', finishSwipe); shell.addEventListener('pointerleave', () => { if (!gesture?.horizontal) resetLight(); });
  $('open-button').addEventListener('click', () => state === 'error' ? location.reload() : openPack());
  $('primary').addEventListener('click', () => { if (state === 'back') flipFront(); else if (state === 'front') { if (seen.size === packCards.length) resetPack(); else changeCard(index + 1, 1); } });
  $('previous').addEventListener('click', () => changeCard(index - 1, -1)); $('restart').addEventListener('click', resetPack);
  phone.addEventListener('keydown', event => { if (phone.dataset.collectionOpen === 'true') return; if (['front', 'back'].includes(state) && ['ArrowLeft', 'ArrowRight'].includes(event.key)) { event.preventDefault(); changeCard(index + (event.key === 'ArrowRight' ? 1 : -1), event.key === 'ArrowRight' ? 1 : -1); } });
  function resetPack() {
    if (!['front', 'back'].includes(state)) return; ++sequence; for (const animation of animations) animation.cancel(); animations.clear(); seen.clear(); packCards = window.TangDeck.drawPack(); preparePack(); index = 0; progress = 0; gesture = null; tearDrag = null; blockedClickUntil = 0; motes.length = 0; pulse = 0; openingBurstAt = -10000;
    [pack, $('pack-strip'), $('mouth-flash'), $('screen-flash'), $('reveal-ring'), $('hero-crop'), shell, rotator].forEach(element => element.getAnimations().forEach(animation => animation.cancel()));
    pack.style.visibility = ''; pack.style.transform = ''; pack.style.opacity = ''; $('pack-shadow').style.opacity = ''; $('hero-crop').style.clipPath = ''; shell.style.opacity = '0'; shell.style.transform = ''; shell.style.zIndex = '5'; setCard(0, false); updateTear(0); touch.tabIndex = 0; $('open-button').disabled = false; $('guide').textContent = '滑动撕开封口'; setState('sealed'); phone.dataset.phase = 'ready'; announce('新卡包已准备好，可以再次撕开。');
  }
  Promise.all([...document.images, ...preloads].filter(image => image.getAttribute('src')).map(image => image.decode ? image.decode() : Promise.resolve())).then(() => { setCard(0, false); setState('sealed'); $('guide').textContent = '滑动撕开封口'; $('open-button').disabled = false; }).catch(() => { setState('error'); $('guide').textContent = '素材暂未加载好，请重试'; $('open-button').textContent = '重新加载'; $('open-button').disabled = false; });
})();
