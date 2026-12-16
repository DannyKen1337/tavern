import { getGameConfig, DEFAULT_GAME_LOGO } from './gameConfig.js';
import { isPokemonPrerelease } from './eventTypes.js';
import { entryFee } from './entryFee.js';

// A boltok neve és címe a Google-jelöléshez (schema.org Event az eseményoldalon). A címek a weboldal eredeti
// tartalmából valók (weblap/lib/content.js, Boltok fül); ha egy bolt költözik, itt is át kell írni.
export const STORE_INFO = {
  debrecen: { name: 'Tavern Debrecen', streetAddress: 'Gambrinus köz', addressLocality: 'Debrecen', postalCode: '' },
  jatekceh: { name: 'JátékCéh', streetAddress: 'Batthyány u. 1', addressLocality: 'Debrecen', postalCode: '4024' },
  miskolc: { name: 'Tavern Miskolc', streetAddress: 'Nagy Imre u. 17', addressLocality: 'Miskolc', postalCode: '3525' },
};

// az oldal címe (a megosztási linkekhez, a Google-nek szóló eseményadatokhoz); beállítás nélkül az éles cím
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.tavern.hu';

// A magyar időzóna eltolása órában egy adott pillanatban (+1 télen, +2 nyáron)
function offsetAt(utcMs) {
  const name = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Budapest', timeZoneName: 'shortOffset' })
    .formatToParts(new Date(utcMs)).find(p => p.type === 'timeZoneName')?.value || 'GMT+1';
  return Number((name.match(/GMT([+-]\d+)/) || [])[1] || 1);
}
const two = (n) => String(n).padStart(2, '0');
const isoAt = (utcMs) => {
  const off = offsetAt(utcMs);
  const d = new Date(utcMs + off * 3600000);
  return `${d.getUTCFullYear()}-${two(d.getUTCMonth() + 1)}-${two(d.getUTCDate())}T${two(d.getUTCHours())}:${two(d.getUTCMinutes())}:00${off < 0 ? '-' : '+'}${two(Math.abs(off))}:00`;
};

// "2026-11-11T17:30" (magyar helyi idő) → "2026-11-11T17:30:00+01:00" (nyári időszámításban +02:00).
// A régi, időzónás dátumokat (pl. "…Z") a pontos pillanatuk szerint váltja át. Hibás dátumra null.
export function budapestIso(local) {
  const str = String(local || '');
  const m = str.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/);
  if (!m) {
    if (!/(Z|[+-]\d{2}:?\d{2})$/.test(str)) return null;
    const t = new Date(str).getTime();
    return Number.isNaN(t) ? null : isoAt(t);
  }
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  const naive = Date.UTC(y, mo - 1, d, h, mi);
  const check = new Date(naive);
  if (check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d || check.getUTCHours() !== h || check.getUTCMinutes() !== mi) return null;
  // A helyi időhöz tartozó pillanat: az eltolást kétszer igazítjuk (az időzóna-váltás napjának hajnalán is pontos)
  let utc = naive - offsetAt(naive) * 3600000;
  utc = naive - offsetAt(utc) * 3600000;
  return isoAt(utc);
}

// Egy helyi idő („2026-11-11T17:30”) néhány órával később, ugyanilyen formában (a befejezés becsléséhez)
function addHoursLocal(local, hours) {
  const m = String(local || '').match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) + hours * 3600000);
  return `${d.getUTCFullYear()}-${two(d.getUTCMonth() + 1)}-${two(d.getUTCDate())}T${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`;
}
// egy esemény a megadott befejezés nélkül ennyi órás (a versenyek jellemző hossza; a Google a befejezést is kéri),
// de legkésőbb a boltok zárásáig tart (21:00, a felhasználó szerint: éjfélen átnyúló esemény nincs)
export const EVENT_DEFAULT_HOURS = 4;
export const STORES_CLOSE_AT = '21:00';
function estimatedEnd(local) {
  const byHours = addHoursLocal(local, EVENT_DEFAULT_HOURS);
  if (!byHours) return null;
  const close = `${String(local).slice(0, 10)}T${STORES_CLOSE_AT}`;
  if (byHours <= close) return byHours;
  return close > String(local).slice(0, 16) ? close : addHoursLocal(local, 1);
}

const absolute = (url) => (!url ? null : /^https?:\/\//i.test(url) ? url : `${SITE_URL}${url.startsWith('/') ? '' : '/'}${url}`);

// Az eseményoldal Google-jelölése (https://schema.org/Event). 2026-12-01: a Search Console kérésére a befejezés
// (a kezdés + EVENT_DEFAULT_HOURS, de legkésőbb 21:00, ha nincs megadva), a kép (az esemény képe, különben a játék logója), a leírás
// (különben egy rövid, összerakott szöveg), a fellépő (a bolt) és a jelentkezés (offers: link és hely van-e még).
// Az ár a nevezési díj (lib/entryFee.js), ha meg van adva; különben (és a Riftbound eseményeknél) az offers ár nélkül megy
// (a Google ezt nem tekinti hibának).
export function eventJsonLd(event, id) {
  const store = STORE_INFO[event.store || 'debrecen'] || STORE_INFO.debrecen;
  const start = budapestIso(event.date);
  if (!start) return null;
  const end = budapestIso(event.endDate || estimatedEnd(event.date)) || start;
  const url = `${SITE_URL}/esemeny/${encodeURIComponent(id)}`;
  const image = absolute(event.imageUrl) || absolute(getGameConfig(event.category).logo || DEFAULT_GAME_LOGO);
  const description = event.description
    ? String(event.description).replace(/\s+/g, ' ').trim().slice(0, 500)
    : `${event.name} – ${event.category ? `${event.category} esemény` : 'esemény'} a ${store.name} boltban. Jelentkezés és részletek a Tavern naptárában.`;
  const full = !event.isOpenAttendance && Number(event.max_players) > 0 && Number(event.current_players) >= Number(event.max_players);
  const open = event.is_open !== false && !event.isExternalEvent;
  return {
    '@context': 'https://schema.org',
    '@type': 'Event',
    name: event.name,
    startDate: start,
    endDate: end,
    eventStatus: 'https://schema.org/EventScheduled',
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    location: {
      '@type': 'Place',
      name: store.name,
      address: { '@type': 'PostalAddress', streetAddress: store.streetAddress, addressLocality: store.addressLocality, ...(store.postalCode ? { postalCode: store.postalCode } : {}), addressCountry: 'HU' },
    },
    image: [image],
    description,
    performer: { '@type': 'Organization', name: store.name },
    organizer: { '@type': 'Organization', name: 'Tavern', url: SITE_URL },
    offers: {
      '@type': 'Offer',
      ...(entryFee(event) ? { price: entryFee(event), priceCurrency: 'HUF' } : {}),
      url: !open || isPokemonPrerelease(event) ? url : `${SITE_URL}/jelentkezes/${encodeURIComponent(id)}`,
      availability: !open || full ? 'https://schema.org/SoldOut' : 'https://schema.org/InStock',
      validFrom: budapestIso(event.createdAt ? new Date(event.createdAt).toISOString() : '') || undefined,
    },
    url,
    ...(event.category ? { about: event.category } : {}),
  };
}

// Egy előrendelhető termék Google-jelölése (https://schema.org/Product, 2026-12-16, a felhasználó kérése): a termék
// saját linkje (/elorendeles?termek=<id>), az ára forintban és hogy előrendelhető-e még. Ár nélkül nincs jelölés (a Google
// a termékhez árat kér). product: a lib/preorderData.js publicProduct formája.
export const preorderUrl = (product) => `${SITE_URL}/elorendeles?termek=${encodeURIComponent(product.id)}`;
export function preorderJsonLd(product) {
  if (!product || !Number.isInteger(product.price) || product.price < 0) return null;
  const soldOut = product.remaining === 0;
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    image: [absolute(getGameConfig(product.category).logo || DEFAULT_GAME_LOGO)],
    description: product.description
      ? String(product.description).replace(/\s+/g, ' ').trim().slice(0, 500)
      : `${product.name} előrendelése a Tavernnél${product.releaseDate ? ` (megjelenés: ${product.releaseDate})` : ''}.`,
    ...(product.category ? { category: product.category } : {}),
    offers: {
      '@type': 'Offer',
      url: preorderUrl(product),
      price: product.price,
      priceCurrency: 'HUF',
      availability: soldOut ? 'https://schema.org/SoldOut' : 'https://schema.org/PreOrder',
      seller: { '@type': 'Organization', name: 'Tavern', url: SITE_URL },
    },
  };
}
