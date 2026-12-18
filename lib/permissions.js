import { GAME_CONFIG } from '@/lib/gameConfig';
import { isPokemonPrerelease } from '@/lib/eventTypes';

// Szervezői (admin) jogosultság játékonként.
// allowedCategories: null / hiányzik => minden játékot kezelhet (a meglévő adminok így nem veszítenek jogot);
// tömb => csak ezeknek a játékoknak az eseményeit szerkesztheti és csak ezek jelentkezőit látja.
// A tulajdonos (owner) mindig mindent kezelhet.

export const eventCategory = (evt) => evt?.category || 'Egyéb';

export function canManageCategory(user, category) {
  if (!user) return false;
  if (user.role === 'owner') return true;
  if (user.role !== 'admin') return false;
  if (!Array.isArray(user.allowedCategories)) return true;
  return user.allowedCategories.includes(category || 'Egyéb');
}

// Szervezői jogosultság boltonként. allowedStores: null / hiányzik => minden bolt (a meglévő szervezők így nem veszítenek jogot);
// tömb => csak ezeknek a boltoknak az eseményeit hozhatja létre és szerkesztheti, és csak ezek jelentkezőit látja.
// A többi bolt eseményei a naptárban továbbra is látszanak neki, csak nem szerkesztheti őket.
export const STORE_NAMES = { debrecen: 'Tavern Debrecen', miskolc: 'Tavern Miskolc', jatekceh: 'JátékCéh' };
export const eventStore = (evt) => evt?.store || 'debrecen'; // a bolt nélküli (régi) események Debrecenhez tartoznak

export function canManageStore(user, store) {
  if (!user) return false;
  if (user.role === 'owner') return true;
  if (user.role !== 'admin') return false;
  if (!Array.isArray(user.allowedStores)) return true;
  return user.allowedStores.includes(store || 'debrecen');
}

// Pokémon prerelease: a „Pokémon prerelease” jog és a Pokémon játék joga együtt; hogy melyik boltét, azt a bolt joga dönti el
export const canPrerelease = (user) => hasFeature(user, 'prerelease') && canManageCategory(user, 'Pokémon TCG');

// Eseményt az kezelhet, aki a játékát és a boltját is kezelheti. A Pokémon prerelease-hez (létrehozás, szerkesztés, lezárás,
// törlés, jelentkezők) ezen felül a „Pokémon prerelease” jog is kell (a felhasználó kérése, 2026-12-02).
export const canManageEvent = (user, evt) => canManageCategory(user, eventCategory(evt)) && canManageStore(user, eventStore(evt))
  && (!isPokemonPrerelease(evt) || canPrerelease(user));

// Tulajdonos által beküldött bolt-lista ellenőrzése: csak ismert boltok. null = minden bolt.
export function sanitizeStores(value) {
  if (value === null || value === undefined) return null;
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter(s => typeof s === 'string' && Object.hasOwn(STORE_NAMES, s)))];
}

// Külön engedélyhez kötött modulok. A tulajdonos mindig hozzáfér; a szervezők csak akkor,
// ha a tulajdonos megadta nekik (users.features). Alapból senki nem kapja meg.
export const FEATURES = {
  preorders: 'Előrendelések',
  leagues: 'Ligák',
  leagueLog: 'Liga napló', // a ligák pontváltozásainak és műveleteinek naplója (a Ligák joggal együtt használható)
  users: 'Felhasználók és csoportok',
  tableBookings: 'Asztalfoglalás', // a nyilvános asztalfoglalási kérések elfogadása a saját boltokban
  prerelease: 'Pokémon prerelease', // a prerelease időpontok és a jelentkezési szabály szerkesztése a saját boltokban (a Pokémon játék jogával együtt; a bolt joga dönti el, melyik városét)
  broadcast: 'Értesítés küldése', // telefonos értesítés a látogatóknak, a kezelt boltokban és játékokban (/admin/ertesitesek, lib/broadcast.js)
  closures: 'Nyitvatartás', // a kezelt boltok zárva napjai a naptárban és a weboldalon (/admin/nyitvatartas, lib/storeClosures.js; 2026-12-10)
  website: 'Weblap mester', // a Tavern weboldal szerkesztőfelülete (hírek, galéria, főoldali fotók) és a kirakás, ugyanezzel a fiókkal
  // 1. szint: a jelentkezők / előrendelők felhasználóneve és teljes neve, és üzenet nekik a rendszeren keresztül (lib/messages.js).
  // Minden szervező megkapja (a meglévők egyszer, az újak létrehozáskor: lib/userAccess.js); elvenni csak a tulajdonos tudja.
  personalBasic: 'Személyes adatok: 1. szint',
  // 2. szint: minden megadott adat (név, e-mail, telefon). Csak a tulajdonos osztja ki.
  personalData: 'Személyes adatok: 2. szint',
  // A rendszer postafiókjába érkezett összes levél olvasása (/admin/levelek, lib/mailboxSync.js). Csak a tulajdonos osztja ki.
  mailbox: 'Beérkezett levelek',
  orders: 'Rendelések és számlák',
};

// Látja-e a szervező a jelentkezők / előrendelők személyes adatait (e-mail, telefon): 2. szint
export const seesPersonalData = (user) => hasFeature(user, 'personalData');
// Írhat-e nekik a rendszeren keresztül: 1. vagy 2. szint
export const canMessage = (user) => hasFeature(user, 'personalBasic') || hasFeature(user, 'personalData');

// Felhasználók és csoportok kezelése: a tulajdonos, illetve akinek a csoportja ezt megengedi
export const canManageUsers = (user) => hasFeature(user, 'users');

export function hasFeature(user, feature) {
  if (!user) return false;
  if (user.role === 'owner') return true;
  if (user.role !== 'admin') return false;
  return Array.isArray(user.features) && user.features.includes(feature);
}

export function sanitizeFeatures(value) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter(f => typeof f === 'string' && Object.hasOwn(FEATURES, f)))];
}

// Tulajdonos által beküldött lista ellenőrzése: csak ismert játékok, duplikáció nélkül. null = minden játék.
export function sanitizeCategories(value) {
  if (value === null || value === undefined) return null;
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter(c => typeof c === 'string' && GAME_CONFIG[c]))];
}
