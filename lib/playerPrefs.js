// A játékosfiók érdeklődése és értesítési beállításai (a felhasználó kérése, 2026-12-06): melyik bolt, melyik játék,
// miről szóljunk (versenyek, előrendelések, hírek), és hogyan (e-mail, push). Az első belépés után a /fiok oldal
// rákérdez, utána a „Fiókom” alatt szerkeszthető. Tiszta modul (nincs „@/” import), unit teszt: lib/playerPrefs.test.mjs.
//
// prefs: { stores: [...], games: [] (üres: minden játék), topics: [...], email: bool, push: bool }
// A szervező kiküldött értesítése (/admin/ertesitesek, lib/broadcast.js) a téma, a bolt és a játék szerint jut el:
// pushként a fiókhoz kötött készülékekre (public_push.accountId), e-mailben azoknak, akik ezt kérték (lib/playerMail.js).
import { GAME_CONFIG } from './gameConfig.js';

export const STORE_IDS = ['debrecen', 'jatekceh', 'miskolc'];
export const GAMES = Object.keys(GAME_CONFIG).filter(g => g !== 'Egyéb');
export const TOPICS = [
  ['esemeny', 'Versenyek és események'],
  ['elorendeles', 'Előrendelések és új termékek'],
  ['hir', 'Hírek és akciók'],
];
export const TOPIC_IDS = TOPICS.map(t => t[0]);
export const topicLabel = (id) => (TOPICS.find(t => t[0] === id) || [])[1] || '';

const pick = (list, known) => [...new Set((Array.isArray(list) ? list : []).filter(x => known.includes(x)))];

// A beállítás ellenőrzése: legalább egy bolt (különben mind); a teljes játéklista = üres (minden játék, az újak is);
// az e-mail és a push csak kifejezett igennel (a hozzájárulás nem lehet előre bepipálva)
export function cleanPrefs(input = {}) {
  const stores = pick(input.stores, STORE_IDS);
  const games = pick(input.games, GAMES);
  return {
    stores: stores.length ? stores : [...STORE_IDS],
    games: games.length === GAMES.length ? [] : games,
    topics: pick(input.topics, TOPIC_IDS),
    email: input.email === true,
    push: input.push === true,
  };
}

// Az új fiók alapértelmezése (az első kérdésnél ez látszik): minden bolt, minden játék, minden téma, de értesítés nélkül
export const defaultPrefs = () => ({ stores: [...STORE_IDS], games: [], topics: [...TOPIC_IDS], email: false, push: false });

// A szervező értesítésének témája a linkjéből (ha nem adta meg): esemény / naptár / liga → verseny, előrendelés → előrendelés, más → hír
export function topicOfUrl(url) {
  const v = String(url || '');
  if (/^\/(esemeny|naptar|jelentkezes|liga|pokemon)(\/|\?|#|$)/.test(v)) return 'esemeny';
  if (/^\/elorendeles(\/|\?|#|$)/.test(v)) return 'elorendeles';
  return 'hir';
}

// Kik kapják meg e-mailben (player_accounts): kérték az e-mailt, van megerősített címük, és illik rájuk a bolt, a játék, a téma
export function mailAudience({ stores, game = null, topic }) {
  return {
    'prefs.email': true,
    email: { $type: 'string' },
    'prefs.stores': { $in: stores },
    'prefs.topics': topic,
    ...(game ? { $or: [{ 'prefs.games': { $size: 0 } }, { 'prefs.games': game }] } : {}),
  };
}
