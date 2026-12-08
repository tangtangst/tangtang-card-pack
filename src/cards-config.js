/** 汤汤物语：五张原图整版卡面，包装与卡面均保留源文件。 */
export const CARD_ASPECT_RATIO = 1284 / 816;

export const PACK_BRAND = {
  logo: '汤汤物语',
  seriesCode: 'TANGTANG · S01',
  image: 'assets/tangtang/pack.png',
  cardBackImage: 'assets/tangtang/card-back.png',
  tearHint: '◀ TEAR SEAL ⟶',
  footerLeft: 'XIYOUJI TANGTANG',
  footerRight: '5 COLLECTIBLE CARDS',
  microSpec: '特别典藏卡 · 五款物语',
  backHeadline: '汤汤物语 · 特别典藏卡\n丛林 / 果铺 / 滑雪 / 骑行 / 夏日',
  backSpec: 'XIYOUJI TANGTANG · SERIES 01',
};

// 两组相近的袋侧暖色，与原包装衔接；印刷图案不随稀有度变色。
export const PACK_THEMES = [
  { name: '汤汤物语', code: 'S01', color: '#efd38c', highlight: '#fff4c8', shadow: '#9f7844' },
  { name: '特别典藏', code: 'S01', color: '#eedaa5', highlight: '#fff8dc', shadow: '#aa8555' },
];

export const RARITY_META = {
  common: { rank: 1, aura: 'rgba(180, 195, 220, 0.0)', shockColor: '#ffffff', autoFlip: true },
  rare: { rank: 2, aura: '#7c6bff', shockColor: '#9b8cff', autoFlip: false },
  holo: { rank: 3, aura: '#3ad8ff', shockColor: '#5ce6ff', autoFlip: false },
  ultra: { rank: 4, aura: '#ffbe2e', shockColor: '#ffd454', autoFlip: false },
  secret: { rank: 5, aura: '#ff5cd6', shockColor: '#ff7ae6', autoFlip: false },
};

// 包装角色已经印在完整包装图里，无需额外叠加旧角色。
export const MASCOT_CONFIG = { image: PACK_BRAND.image, rigged: false };

export const CARD_POOL = [
  { id: 'tangtang-jungle', name: '丛林物语', image: 'jungle', rarity: 'common', rarityMark: '◆', rarityLabel: 'COMMON', color: '#bacb75' },
  { id: 'tangtang-fruit', name: '果铺物语', image: 'fruit', rarity: 'rare', rarityMark: '◆◆', rarityLabel: 'RARE', color: '#ee6960' },
  { id: 'tangtang-snow', name: '滑雪物语', image: 'snow', rarity: 'holo', rarityMark: '◆◆◆', rarityLabel: 'HOLO RARE', color: '#9fcdf3' },
  { id: 'tangtang-cycling', name: '骑行物语', image: 'cycling', rarity: 'ultra', rarityMark: '★★★', rarityLabel: 'ULTRA RARE', color: '#37a784' },
  { id: 'tangtang-summer', name: '夏日物语', image: 'summer', rarity: 'secret', rarityMark: '✦✦✦', rarityLabel: 'SECRET RARE', color: '#edbb72' },
].map((card, index) => ({
  ...card,
  serial: `${String(index + 1).padStart(3, '0')}/005`,
  fullArtImage: `assets/tangtang/${card.image}.png`,
  character: { image: `assets/tangtang/${card.image}.png`, rigged: false },
  frameBg: card.color,
  plaqueBg: '#fff6e4',
  edgeColor: card.color,
  textColor: '#4e3928',
  windowBg: '#fff6e4',
}));
