(() => {
  'use strict';
  const $ = id => document.getElementById(id), deck = window.TangDeck, phone = $('phone'), panel = $('collection-panel');
  let storage; try { storage = localStorage; } catch { /* Session-only collection. */ }
  const collected = deck.loadCollection(storage), inertBefore = new Map();
  let lastSelected, saved = true;
  function updateCount() { $('collection-count').textContent = collected.size + '/5'; }
  function render() {
    updateCount(); $('collection-progress').textContent = '已收集 ' + collected.size + ' / 5';
    $('collection-note').innerHTML = saved ? '每翻开一张，点亮一份小小奇遇。<br>收藏会保存在当前浏览器中。' : '当前浏览器暂时无法保存。<br>收藏会在本次试玩中保留。';
    $('collection-grid').replaceChildren();
    deck.cards.forEach(card => {
      const owned = collected.has(card.key), button = document.createElement('button');
      button.className = 'collection-slot'; button.dataset.owned = String(owned); button.dataset.key = card.key;
      button.disabled = !owned; button.setAttribute('aria-label', owned ? '查看' + card.title + (card.special ? '，特别典藏' : '') : '尚未收集的卡牌');
      const art = document.createElement('span'); art.className = 'collection-art';
      if (owned) {
        const image = document.createElement('img'); image.src = 'assets/' + card.key + '.webp'; image.alt = card.title; art.append(image);
        if (card.special) { const tag = document.createElement('span'); tag.className = 'collection-special'; tag.textContent = '特别典藏'; art.append(tag); }
      } else {
        const mark = document.createElement('span'); mark.className = 'locked-mark'; mark.textContent = '?'; art.append(mark);
      }
      const label = document.createElement('span'); label.className = 'collection-name'; label.textContent = owned ? card.title : '尚未收集';
      button.append(art, label); button.addEventListener('click', () => showDetail(card)); $('collection-grid').append(button);
    });
  }
  function showDetail(card) {
    if (!collected.has(card.key)) return;
    lastSelected = card.key; $('collection-overview').hidden = true; $('collection-detail').hidden = false;
    $('collection-detail').dataset.special = String(!!card.special);
    $('collected-image').src = 'assets/' + card.key + '.webp'; $('collected-image').alt = card.title;
    $('collected-title').textContent = card.title; $('collected-rarity').textContent = card.special ? '✧ 特别典藏 ✧' : '小小奇遇收藏';
    $('collection-back').focus({ preventScroll: true });
  }
  function overview() {
    $('collection-detail').hidden = true; $('collection-overview').hidden = false;
    if (lastSelected) panel.querySelector('[data-key="' + lastSelected + '"]')?.focus({ preventScroll: true });
  }
  function open() {
    render(); $('collection-detail').hidden = true; $('collection-overview').hidden = false;
    panel.hidden = false; phone.dataset.collectionOpen = 'true';
    for (const element of phone.children) if (element !== panel && element.id !== 'live-status') { inertBefore.set(element, element.inert); element.inert = true; }
    $('collection-close').focus({ preventScroll: true });
  }
  function close() {
    panel.hidden = true; delete phone.dataset.collectionOpen;
    for (const [element, wasInert] of inertBefore) element.inert = wasInert;
    inertBefore.clear(); $('collection-button').focus({ preventScroll: true });
  }
  $('collection-button').addEventListener('click', open); $('collection-close').addEventListener('click', close); $('collection-back').addEventListener('click', overview);
  panel.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); $('collection-detail').hidden ? close() : overview(); }
    if (event.key === 'Tab') {
      const focusable = [...panel.querySelectorAll('button:not(:disabled)')].filter(button => button.getClientRects().length), first = focusable[0], last = focusable.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }
  });
  window.addEventListener('storage', () => { for (const key of deck.loadCollection(storage)) collected.add(key); updateCount(); if (!panel.hidden) render(); });
  window.TangCollection = { add(key) {
    if (!deck.cards.some(card => card.key === key)) return;
    // Merge other tabs before saving, so a reveal never overwrites their progress.
    for (const savedKey of deck.loadCollection(storage)) collected.add(savedKey);
    collected.add(key); saved = deck.saveCollection(collected, storage); updateCount();
  } };
  updateCount();
})();
