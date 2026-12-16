// Értesítési előzmények a játékosfiókban (2026-12-16, a felhasználó kérése: a telefonos értesítés koppintás után eltűnik,
// a Fiókom › Értesítések alatt vissza lehessen nézni). Minden telefonos értesítés, ami a fiókhoz kötött készülékre megy
// (public_push.accountId), ide is bekerül: { accountId, tag, kind, title, body, url, at }. Fiókonként egy értesítés egyszer
// (accountId + tag), 30 napig marad (KEEP_DAYS): utána az adatbázis magától törli (TTL index az at mezőn, lib/playerIndexes.js),
// és a lista sem mutatja. Nem kerül ide a fiók nélkül, a jelentkezéshez kötött készülék (registrations.remindPush).
// Az „Új” jelölés: a fiók notifSeenAt mezője (amikor utoljára megnézte az Értesítések nézetet). Tiszta modul (nincs „@/” import).
import { ObjectId } from 'mongodb';

export const NOTIFS = 'player_notifications';
export const KEEP_DAYS = 30; // a felhasználó kérése (2026-12-16): egy értesítés legfeljebb 30 napig látszik, utána törlődik
export const LIST_MAX = 30;

// a fajtája az értesítés tag-jéből (lib/broadcast.js, lib/eventReminder.js, lib/eventBulk.js)
const KIND_BY_PREFIX = [['emlekezteto-', 'emlekezteto'], ['mentett-', 'mentett'], ['bejutott-', 'bejutott'], ['uzenet-', 'uzenet'], ['tavern-', 'hir']];
export function kindOfTag(tag) {
  const t = String(tag || '');
  return KIND_BY_PREFIX.find(([p]) => t.startsWith(p))?.[1] || 'hir';
}

const cut = (v, n) => String(v || '').slice(0, n);
// csak a saját oldalainkra mutató link marad (a push is csak ilyet küld)
const safeUrl = (url) => (/^\/(?!\/)/.test(String(url || '')) ? cut(url, 400) : '/');

// Az értesítés rögzítése a megadott fiókoknál. payload: ugyanaz, ami a készülékre megy ({ title, body, url, tag }).
// A hiba nem akaszthatja meg a küldést: a hívó elkapja.
export async function logNotifications(db, accountIds, payload, { now = new Date() } = {}) {
  const ids = [...new Set((accountIds || []).filter(Boolean).map(String))];
  if (!ids.length) return 0;
  const tag = cut(payload.tag || `ertesites-${now.getTime()}`, 80);
  const doc = { tag, kind: kindOfTag(tag), title: cut(payload.title || 'Tavern', 120), body: cut(payload.body, 300), url: safeUrl(payload.url), at: now };
  const col = db.collection(NOTIFS);
  await col.bulkWrite(ids.map(accountId => ({ updateOne: { filter: { accountId, tag }, update: { $setOnInsert: { accountId, ...doc } }, upsert: true } })), { ordered: false });
  return ids.length;
}

// A fiókhoz kötött készülékek fiókjai (a küldés listájából: [{ accountId }])
export const accountsOf = (subs) => [...new Set((subs || []).map(s => s?.accountId).filter(Boolean).map(String))];

// A Fiókom oldalnak: a legutóbbiak, újjal kezdve. seenAt: a fiók notifSeenAt mezője
export const KEEP_SECONDS = KEEP_DAYS * 24 * 3600;
export async function listNotifications(db, accountId, { seenAt = null, limit = LIST_MAX, now = new Date() } = {}) {
  const rows = await db.collection(NOTIFS).find({ accountId: String(accountId), at: { $gte: new Date(now.getTime() - KEEP_SECONDS * 1000) } }).sort({ at: -1 }).limit(limit).toArray();
  const seen = seenAt ? new Date(seenAt).getTime() : 0;
  return rows.map(r => ({ id: String(r._id), kind: r.kind || kindOfTag(r.tag), title: r.title || '', body: r.body || '', url: safeUrl(r.url), at: new Date(r.at).toISOString(), isNew: new Date(r.at).getTime() > seen }));
}

// Megnézte: az eddigiek már nem újak
export async function markNotificationsSeen(db, accountId, now = new Date()) {
  let _id;
  try { _id = new ObjectId(String(accountId)); } catch { return; }
  await db.collection('player_accounts').updateOne({ _id }, { $set: { notifSeenAt: now } });
}

export const deleteNotificationsOf = (db, accountIds) => db.collection(NOTIFS).deleteMany({ accountId: { $in: accountIds.map(String) } });
