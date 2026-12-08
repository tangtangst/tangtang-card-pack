(() => {
  'use strict';
  const cards = [
    { key: 'summer', title: '夏日物语', accent: [255, 211, 132], special: true },
    { key: 'fruit', title: '果铺物语', accent: [255, 181, 180] },
    { key: 'jungle', title: '丛林物语', accent: [204, 227, 153] },
    { key: 'cycling', title: '骑行物语', accent: [160, 229, 208] },
    { key: 'snow', title: '滑雪物语', accent: [179, 210, 255] }
  ];
  const storageKey = 'tangtang.collection.v1', validKeys = new Set(cards.map(card => card.key));
  function drawPack(random = Math.random) {
    const count = random() < .5 ? 2 : 3, pool = cards.map((_, i) => i);
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool.slice(0, count);
  }
  function loadCollection(storage) {
    try {
      const saved = JSON.parse(storage.getItem(storageKey) || '[]');
      return new Set(Array.isArray(saved) ? saved.filter(key => validKeys.has(key)) : []);
    } catch { return new Set(); }
  }
  function saveCollection(collection, storage) {
    try { storage.setItem(storageKey, JSON.stringify([...collection].filter(key => validKeys.has(key)))); return true; }
    catch { return false; }
  }
  globalThis.TangDeck = { cards, drawPack, loadCollection, saveCollection };
})();
