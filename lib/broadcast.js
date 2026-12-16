// Értesítés a látogatóknak (a felhasználó kérése, 2026-12-04): aki az oldalon vagy az alkalmazásban bekapcsolta, megkapja, amit
// az „Értesítés küldése” jogú szervező kiküld (/admin/ertesitesek). A feliratkozás névtelen: { _id: az eszköz értesítési címe,
// keys, stores, games, createdAt, updatedAt }; games üres: minden játék. Tiszta modul (nincs „@/” import).
import { GAME_CONFIG } from './gameConfig.js';
import { deliver } from './push.js';
import { testBlocksPush } from './testEnv.js';
import { TOPIC_IDS, topicOfUrl } from './playerPrefs.js';
import { logNotifications } from './playerNotifications.js';

export const PUBLIC_SUBS = 'public_push';
export const BROADCASTS = 'push_broadcasts';
export const STORE_IDS = ['debrecen', 'jatekceh', 'miskolc'];
export const GAMES = Object.keys(GAME_CONFIG).filter(g => g !== 'Egyéb');
export const TITLE_MAX = 50;
export const BODY_MAX = 160;
export const DAILY_LIMIT = 10; // ennyi értesítést küldhet egy szervező 24 óra alatt
const BATCH = 100;
const KEEP_DAYS = 365;

const pick = (list, known) => [...new Set((Array.isArray(list) ? list : []).filter(x => known.includes(x)))];

// A látogató választása: legalább egy bolt; üres játéklista = minden játék
export function cleanTopics({ stores, games } = {}) {
  const s = pick(stores, STORE_IDS);
  const g = pick(games, GAMES);
  return { stores: s.length ? s : [...STORE_IDS], games: g.length === GAMES.length ? [] : g };
}

// Csak a saját nyilvános oldalakra mutathat
export function cleanLink(url) {
  const v = String(url || '').trim();
  if (!/^\/(?!\/)[^\s\\]{0,300}$/.test(v) || /^\/(admin|api|weblapteszt|teszt-posta|leiratkozas)(\/|\?|#|$)/i.test(v)) return null;
  return v;
}

// A kiküldendő értesítés ellenőrzése. canStore(id), canGame(név): a küldő jogai (a saját boltjainak és játékainak írhat)
export function checkBroadcast(input, { canStore, canGame }) {
  const title = String(input?.title || '').replace(/\s+/g, ' ').trim();
  const body = String(input?.body || '').replace(/[ \t]+/g, ' ').trim();
  const url = cleanLink(input?.url || '/');
  const stores = pick(input?.stores, STORE_IDS);
  const game = input?.game || null;
  // miről szól (a játékosfiókok témái, lib/playerPrefs.js); ha nincs megadva, a linkjéből
  const topic = TOPIC_IDS.includes(input?.topic) ? input.topic : topicOfUrl(url);
  if (!title) return { error: 'Írj címet az értesítésnek.' };
  if (title.length > TITLE_MAX) return { error: `A cím legfeljebb ${TITLE_MAX} karakter lehet.` };
  if (!body) return { error: 'Írd meg az értesítés szövegét.' };
  if (body.length > BODY_MAX) return { error: `A szöveg legfeljebb ${BODY_MAX} karakter lehet.` };
  if (!url) return { error: 'Az értesítés csak a Tavern nyilvános oldalaira vihet.' };
  if (!stores.length) return { error: 'Válassz legalább egy boltot.' };
  if (!stores.every(canStore)) return { error: 'Csak a saját boltjaidnak küldhetsz értesítést.' };
  if (game && (!GAMES.includes(game) || !canGame(game))) return { error: 'Ennek a játéknak nem küldhetsz értesítést.' };
  return { value: { title, body, url, stores, game, topic } };
}

// Akik megkapják: a bolt érdekli őket, és (ha játékról szól) az a játék vagy minden játék. A játékosfiókhoz kötött
// készülékeken (accountId, topics) a témának is egyeznie kell; a névtelen feliratkozók minden témát megkapnak.
export const audience = ({ stores, game, topic }) => {
  const and = [];
  if (game) and.push({ $or: [{ games: { $size: 0 } }, { games: game }] });
  if (topic) and.push({ $or: [{ topics: { $exists: false } }, { topics: topic }] });
  return { stores: { $in: stores }, ...(and.length ? { $and: and } : {}) };
};

// Kiküldés százasával. Az azonosítót a böngésző adja, így egy dupla koppintás nem megy ki kétszer. A megszűnt eszközök
// kikerülnek. A tesztkörnyezetben csak rögzíti, valódi eszközre nem megy. send: a teszthez cserélhető.
export async function sendBroadcast(db, id, { subject, send } = {}) {
  const log = db.collection(BROADCASTS);
  const claimed = await log.findOneAndUpdate({ _id: id, status: 'new' }, { $set: { status: 'sending', startedAt: new Date() } }, { returnDocument: 'after' });
  const item = claimed?.value === undefined ? claimed : claimed.value;
  if (!item) return null;
  let sent = 0, removed = 0, failed = 0;
  if (!testBlocksPush()) {
    const payload = { title: item.title, body: item.body, url: item.url, tag: `tavern-${id}` };
    let batch = [];
    const accounts = new Set(); // a fiókhoz kötött készülékek fiókjai: az értesítési előzményekbe (lib/playerNotifications.js)
    const flush = async () => {
      const r = await deliver(db, PUBLIC_SUBS, batch, payload, { subject, send });
      sent += r.sent; removed += r.removed; failed += r.failed; batch = [];
      await log.updateOne({ _id: id }, { $set: { sent, removed, failed } });
    };
    for await (const sub of db.collection(PUBLIC_SUBS).find(audience(item)).sort({ _id: 1 })) {
      batch.push(sub);
      if (sub.accountId) accounts.add(String(sub.accountId));
      if (batch.length === BATCH) await flush();
    }
    if (batch.length) await flush();
    await logNotifications(db, [...accounts], payload).catch((err) => console.error('értesítési előzmény:', err?.message || err));
  }
  await log.updateOne({ _id: id }, { $set: { status: testBlocksPush() ? 'test' : 'done', sent, removed, failed, doneAt: new Date() } });
  await log.deleteMany({ at: { $lt: new Date(Date.now() - KEEP_DAYS * 24 * 3600 * 1000) } });
  return { sent, removed, failed };
}
