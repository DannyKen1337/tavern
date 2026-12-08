// A játékok képei a public/jatekok mappában vannak: a korábban külső címről betöltött logók arányosan kicsinyített
// (legfeljebb 320x320-as) helyi másolatai. A naptár, a jelentkezési oldal és a weboldal is ezeket használja.
// Kivétel: a Lorcana- és a One Piece-logó a Wikipédia logófájlja, a Magic a hivatalos 2017-es logó (közkincs);
// a Magic és a One Piece sötét feliratát világosra fordítottuk, hogy a naptár sötét hátterén olvasható legyen.
export const DEFAULT_GAME_LOGO = '/jatekok/egyeb.png';

// A játék színén olvasható betűszín (WCAG-kontraszt): sötét a világos színeken (sárga, türkiz, zöld, narancs), fehér a sötéteken
const lum = (n) => { const c = n / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
export function gameInk(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return '#ffffff';
  const n = parseInt(m[1], 16);
  const L = 0.2126 * lum((n >> 16) & 255) + 0.7152 * lum((n >> 8) & 255) + 0.0722 * lum(n & 255);
  const DARK = 0.0062; // a #160f0b relatív fényessége
  return (L + 0.05) / (DARK + 0.05) > 1.05 / (L + 0.05) ? '#160f0b' : '#ffffff';
}

export const GAME_CONFIG = {
  "Riftbound": { 
    color: '#1d4ed8',
    logo: '/jatekok/riftbound.png'
  },
  "Pokémon TCG": { 
    color: '#eab308',
    logo: '/jatekok/pokemon.png' 
  },
  "CyberPunk TCG": { 
    color: '#10b981',
    logo: '/jatekok/cyberpunk.png' 
  },
  "Magic: The Gathering": { 
    color: '#b91c1c',
    logo: '/jatekok/magic.png' 
  },
  "Yu-Gi-Oh!": { 
    color: '#14b8c4',
    logo: '/jatekok/yugioh.png' 
  },
  "One Piece Card Game": { 
    color: '#8b5cf6',
    logo: '/jatekok/one-piece.png' 
  },
  "Disney Lorcana": { 
    color: '#f97316',
    logo: '/jatekok/lorcana.png' 
  },
  "Flesh and Blood": { 
    color: '#ec4899',
    logo: '/jatekok/flesh-and-blood.png' 
  },
  "Warhammer": {
    color: '#166534',
    logo: '/jatekok/warhammer.png'
  },
  "Egyéb": { 
    color: '#6b7280',
    logo: '/jatekok/egyeb.png' 
  }
};

export function getGameConfig(category) {
  const fallback = GAME_CONFIG["Egyéb"] || { color: '#6b7280', logo: '' };
  if (!category) return fallback;
  if (GAME_CONFIG[category]) return GAME_CONFIG[category];
  const catStr = category.toLowerCase();
  for (const key of Object.keys(GAME_CONFIG)) {
    const kStr = key.toLowerCase();
    if ((kStr.includes(catStr) || catStr.includes(kStr)) && key !== "Egyéb") {
      return GAME_CONFIG[key];
    }
  }
  return fallback;
}

function colorFromLegacyKeywords(tournament) {
  const text = `${tournament.game || ''} ${tournament.category || ''} ${tournament.name || ''}`.toLowerCase();
  if (text.includes('riftbound')) return '#1D4ED8';
  if (text.includes('pokemon') || text.includes('pokémon')) return '#F59E0B';
  if (text.includes('cyberpunk')) return '#10B981';
  if (text.includes('lorcana')) return '#F97316';
  if (text.includes('magic') || text.includes('mtg')) return '#B91C1C';
  if (text.includes('flesh') || text.includes('blood') || text.includes('fab')) return '#EC4899';
  if (text.includes('yu-gi-oh') || text.includes('yugioh')) return '#14B8C4';
  if (text.includes('one piece')) return '#8B5CF6';
  if (text.includes('warhammer')) return '#166534';
  return '#E5B15D';
}

/** Event color: category (GAME_CONFIG) wins over stale stored colors. */
export function getGameColor(tournament) {
  const category = tournament?.category;
  const storedColor = tournament?.color;
  const defaultOther = GAME_CONFIG["Egyéb"]?.color || '#6b7280';

  if (category) {
    if (category === 'Egyéb') {
      if (storedColor && storedColor.toLowerCase() !== defaultOther.toLowerCase()) {
        return storedColor;
      }
      return defaultOther;
    }
    return getGameConfig(category).color;
  }

  if (storedColor && storedColor !== '#E5B15D') {
    return storedColor;
  }
  return colorFromLegacyKeywords(tournament);
}