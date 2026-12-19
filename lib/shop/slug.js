export const SHOP_BASE = '/webshop';

const GAME_SLUGS = {
  'Magic: The Gathering': 'mtg',
  'Pokémon TCG': 'pokemon',
  'One Piece Card Game': 'one-piece',
  'Disney Lorcana': 'lorcana',
  'Flesh and Blood': 'flesh-and-blood',
  'Riftbound': 'riftbound',
  'Yu-Gi-Oh!': 'yugioh',
  'CyberPunk TCG': 'cyberpunk',
  'Warhammer': 'warhammer',
  'Egyéb': 'egyeb',
};

export function slugify(text, max = 80) {
  const s = String(text || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return s.slice(0, max).replace(/-+$/, '') || 'termek';
}

export const gameSlug = (category) => GAME_SLUGS[category] || (category ? slugify(category, 40) : 'egyeb');

export const gameHref = (category) => (category ? `${SHOP_BASE}/${gameSlug(category)}` : SHOP_BASE);

const idTail = (id) => String(id).slice(-6).toLowerCase();

export function withSlugs(products) {
  const order = [...products].sort((a, b) => String(a.id).localeCompare(String(b.id)));
  const taken = new Set();
  const slugs = new Map();
  for (const p of order) {
    const game = gameSlug(p.category);
    const base = slugify(p.name);
    const key = `${game}/${base}`;
    const slug = taken.has(key) ? `${base}-${idTail(p.id)}` : base;
    taken.add(key);
    slugs.set(p.id, { gameSlug: game, slug, href: `${SHOP_BASE}/${game}/${slug}` });
  }
  return products.map(p => ({ ...p, ...slugs.get(p.id) }));
}

export function findBySlug(products, game, slug) {
  const g = String(game || '').toLowerCase(), s = String(slug || '').toLowerCase();
  const inGame = products.filter(p => gameSlug(p.category) === g);
  const exact = inGame.filter(p => slugify(p.name) === s).sort((a, b) => String(a.id).localeCompare(String(b.id)));
  if (exact.length) return exact[0];
  const m = s.match(/^(.*)-([0-9a-f]{6})$/);
  if (!m) return null;
  return inGame.find(p => slugify(p.name) === m[1] && idTail(p.id) === m[2]) || null;
}

export const productHref = (p) => p.href || withSlugs([p])[0].href;
