// Telefonos (web push) értesítések a szervezőknek: most az új válaszról egy szervezői üzenetre (lib/messages.js notifyWriter).
// Eszközönként iratkoznak fel az adminban (Továbbiak › Fiók › Értesítések, components/PushToggle.jsx); a feliratkozás a
// push_subscriptions gyűjteményben van: { _id: endpoint, userId, keys: { p256dh, auth }, ua, createdAt }.
// iPhone-on csak a kezdőképernyőre tett admin webappban működik (iOS 16.4+), Androidon és gépen a böngészőben is.
// A VAPID kulcspárt a rendszer első használatkor maga hozza létre és az adatbázisban tartja (settings.push_vapid),
// így nem kell környezeti változó. Tiszta modul (nincs „@/” import): lib/push.test.mjs teszteli, cserélhető küldővel.
import { generateVAPIDKeys, sendNotification } from 'web-push';
import { testBlocksPush } from './testEnv.js';

export const SUBS = 'push_subscriptions';
const KEYS = 'push_vapid';

// Csak az ismert push-szolgáltatók címei (a szerver ezekre küld; más címet nem fogadunk el)
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)notify\.windows\.com$/, /^push\.services\.mozilla\.com$/];
export function validSubscription(sub) {
  if (!sub || typeof sub !== 'object') return null;
  let url;
  try { url = new URL(String(sub.endpoint || '')); } catch { return null; }
  if (url.protocol !== 'https:' || !PUSH_HOSTS.some(re => re.test(url.hostname)) || url.href.length > 1000) return null;
  const p256dh = String(sub.keys?.p256dh || ''); const auth = String(sub.keys?.auth || '');
  if (!/^[A-Za-z0-9_-]{40,200}$/.test(p256dh) || !/^[A-Za-z0-9_-]{10,100}$/.test(auth)) return null;
  return { endpoint: url.href, keys: { p256dh, auth } };
}

// A VAPID kulcspár (első használatkor létrehozva; párhuzamos létrehozásnál az elsőként mentett marad).
// Hibás kulcs (2026-12-09: a mentés a titkos kulcs helyére „(kihagyva)”-t ír, lib/dbDump.js; ami ebből került vissza,
// azzal semmilyen értesítés nem ment ki): új kulcspár, és a régi kulccsal tett feliratkozások törlődnek (azokra már
// nem lehet küldeni), így az eszközök a következő bekapcsoláskor tisztán újra feliratkoznak. Naplóbejegyzés is lesz.
const KEY_RE = /^[A-Za-z0-9_-]{40,}$/;
export const usableVapidKeys = (k) => !!k && KEY_RE.test(String(k.publicKey || '')) && KEY_RE.test(String(k.privateKey || ''));
export async function vapidKeys(db) {
  const settings = db.collection('settings');
  const found = await settings.findOne({ _id: KEYS });
  if (usableVapidKeys(found)) return found;
  const keys = generateVAPIDKeys();
  if (found) {
    const r = await settings.updateOne({ _id: KEYS, privateKey: found.privateKey ?? null }, { $set: { ...keys, createdAt: new Date() } });
    if (r.modifiedCount) {
      const [staff, visitors] = await Promise.all([db.collection(SUBS).deleteMany({}), db.collection('public_push').deleteMany({})]);
      await db.collection('audit_logs').insertOne({ adminName: 'Rendszer', action: 'ÉRTESÍTÉS KULCS', details: `A telefonos értesítések kulcsa hibás volt, új készült. A régi feliratkozások törölve (${staff.deletedCount} szervezői, ${visitors.deletedCount} látogatói eszköz): újra be kell kapcsolni.`, date: new Date() }).catch(() => {});
    }
  } else {
    try { await settings.insertOne({ _id: KEYS, ...keys, createdAt: new Date() }); } catch { /* közben létrejött */ }
  }
  return settings.findOne({ _id: KEYS });
}

export async function subscribe(db, userId, sub, ua = '') {
  const s = validSubscription(sub);
  if (!s) return { error: 'Érvénytelen feliratkozás.' };
  await db.collection(SUBS).updateOne({ _id: s.endpoint }, { $set: { userId: String(userId), keys: s.keys, ua: String(ua).slice(0, 200), updatedAt: new Date() }, $setOnInsert: { createdAt: new Date() } }, { upsert: true });
  return { ok: true, endpoint: s.endpoint };
}

export async function unsubscribe(db, userId, endpoint) {
  await db.collection(SUBS).deleteOne({ _id: String(endpoint || ''), userId: String(userId) });
}

// A VAPID kapcsolattartó: a push-szolgáltatók csak https: (nem localhost) vagy mailto: címet fogadnak el, a web-push más
// címre hibát dob. A helyi push próbán (scripts/teszt-push.ps1) a cím http://localhost: ott az éles oldal címe megy.
export function vapidSubject(subject) {
  for (const s of [subject, process.env.APP_URL]) {
    try { const u = new URL(String(s || '')); if (u.protocol === 'mailto:' || (u.protocol === 'https:' && u.hostname !== 'localhost')) return u.protocol === 'mailto:' ? String(s) : u.origin; } catch {}
  }
  return 'https://www.tavern.hu';
}

// Egy értesítés több eszközre (collection: ahonnan a megszűnt, 404 / 410 feliratkozás törlődik). subs: [{ _id: endpoint, keys }];
// payload: { title, body, url, tag, actions? }; send: a teszthez cserélhető (alapból web-push); subject: a VAPID kapcsolattartó (a naptár címe);
// onGone(endpoint): a megszűnt feliratkozás törlése, ha nem a collection-ben van (pl. a jelentkezéshez kötött készülék)
export async function deliver(db, collection, subs, payload, { subject, send = sendNotification, onGone = null } = {}) {
  const out = { sent: 0, removed: 0, failed: 0 };
  if (!subs.length) return out;
  const keys = await vapidKeys(db);
  const body = JSON.stringify({ title: String(payload.title || 'Tavern').slice(0, 120), body: String(payload.body || '').slice(0, 300), url: String(payload.url || '/'), tag: payload.tag ? String(payload.tag).slice(0, 80) : undefined, ...(Array.isArray(payload.actions) && { actions: payload.actions.slice(0, 2).map(a => ({ action: String(a.action).slice(0, 30), title: String(a.title).slice(0, 30) })) }) });
  await Promise.all(subs.map(async (s) => {
    try {
      await send({ endpoint: s._id, keys: s.keys }, body, { TTL: 24 * 3600, urgency: 'high', vapidDetails: { subject: vapidSubject(subject), publicKey: keys.publicKey, privateKey: keys.privateKey } });
      out.sent += 1;
    } catch (err) {
      if (err?.statusCode === 404 || err?.statusCode === 410) { await (onGone ? onGone(s._id) : db.collection(collection).deleteOne({ _id: s._id })); out.removed += 1; }
      else { out.failed += 1; console.error('push küldés:', err?.statusCode || err?.message || err); }
    }
  }));
  return out;
}

// Értesítés egy szervező minden feliratkozott eszközére. Visszaad: hány eszközre ment ki.
export async function pushToUser(db, userId, payload, opts = {}) {
  if (testBlocksPush()) return 0; // a tesztkörnyezetből nem megy értesítés a valódi eszközökre (kivéve a push próbát)
  const subs = await db.collection(SUBS).find({ userId: String(userId) }).toArray();
  return (await deliver(db, SUBS, subs, { ...payload, title: payload.title || 'Tavern Admin', url: payload.url || '/admin' }, opts)).sent;
}
