// Verseny-emlékeztető (2026-12-11, a felhasználó kérése): csak telefonos értesítés, a verseny előtti estén 18:00-kor
// (app/api/cron/emlekezteto, óránként fut; 18 és 21 óra között küld, ha még nem ment ki). Megkapja:
//  - akinek a jelentkezése a játékosfiókjához tartozik, a fiókhoz kötött készülékekre (public_push.accountId),
//  - aki fiók nélkül a jelentkezés után az „Emlékeztess a verseny előtt” gombot nyomta (registrations.remindPush, legfeljebb 3
//    készülék; a jelentkezéssel együtt törlődik).
// A mentett események (lib/savedEvents.js, 2026-12-12) is: bármilyen holnapi eseményre, a fiókhoz kötött készülékekre, ha a fiók
// nem jelentkezett rá (akkor a jelentkezés emlékeztetője megy). Ha még lehet jelentkezni, a szöveg ezt mondja.
// A várólistások is, a helyükkel. Koppintásra (Androidon a „Nem tudok jönni” gombbal is) a leiratkozó oldal nyílik: a hely csak
// az ottani gombra szabadul fel. Előlépéskor „Bejutottál” értesítés megy (notifyPromoted). A prerelease-nek saját rendje van.
import { deliver, validSubscription } from './push.js';
import { testBlocksPush } from './testEnv.js';
import { PUBLIC_SUBS } from './broadcast.js';
import { ObjectId } from 'mongodb';
import { canRegisterFor, todayOf } from './savedEvents.js';
import { logNotifications } from './playerNotifications.js';

const logged = (db, accountIds, payload) => logNotifications(db, accountIds, payload).catch((err) => console.error('értesítési előzmény:', err?.message || err));

export const REMINDER_HOUR = 18;
const LAST_HOUR = 21; // a boltok zárása után már nem küldünk
export const MAX_DEVICES = 3;
const REGS = 'registrations';

const pad = (n) => String(n).padStart(2, '0');
// Budapesti dátum és óra
export function budapestParts(now = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Budapest', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(now).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) };
}
// A holnapi nap (budapesti dátum), ha most van az ideje (18–21 óra); különben null
export function reminderDay(now = new Date()) {
  const { date, hour } = budapestParts(now);
  if (hour < REMINDER_HOUR || hour > LAST_HOUR) return null;
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

const STORE = { debrecen: 'Tavern Debrecen', jatekceh: 'JátékCéh', miskolc: 'Tavern Miskolc' };
const timeOf = (evt) => String(evt.date || '').slice(11, 16);
const cut = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

// Az emlékeztető szövege. queuePos: a várólistás helye (null: bejutott)
export function reminderPayload(evt, reg, queuePos = null) {
  const store = STORE[evt.store] || evt.store || '';
  return {
    title: cut(`Holnap ${timeOf(evt)}: ${evt.name}`, 80),
    body: queuePos
      ? `Még a várólistán vagy (${queuePos}. hely). Ha előlépsz, szólunk. Ha mégsem jönnél, koppints ide.`
      : `${store ? `${store}. ` : ''}Ha mégsem tudsz jönni, koppints ide a leiratkozáshoz.`,
    url: `/leiratkozas?token=${encodeURIComponent(reg.cancelToken)}`,
    tag: `emlekezteto-${reg._id}`,
    actions: [{ action: 'leiratkozas', title: 'Nem tudok jönni' }],
  };
}

// A mentett esemény emlékeztetője. canRegister: még lehet jelentkezni (a naptárban)
export function savedReminderPayload(evt, canRegister, savedId = '') {
  const store = STORE[evt.store] || evt.store || '';
  const lead = store ? `${store}. ` : '';
  const body = canRegister ? `${lead}Még jelentkezhetsz, koppints ide.`
    : evt.isOpenAttendance ? `${lead}Nincs jelentkezés, gyere el nyugodtan.`
      : evt.external_url ? `${lead}Elmentetted. A jelentkezés a szervező oldalán van.`
        : `${lead}Elmentetted ezt az eseményt. Várunk!`;
  return {
    title: cut(`Holnap ${timeOf(evt)}: ${evt.name}`, 80),
    body,
    url: `/esemeny/${encodeURIComponent(String(evt._id || evt.id))}`,
    tag: `mentett-${savedId || evt._id}`,
  };
}

export function promotedPayload(evt, reg) {
  const store = STORE[evt.store] || evt.store || '';
  const day = String(evt.date || '').slice(0, 10);
  const when = new Date(`${day}T12:00:00Z`).toLocaleDateString('hu-HU', { timeZone: 'UTC', month: 'long', day: 'numeric', weekday: 'long' });
  return {
    title: cut(`Bejutottál: ${evt.name}`, 80),
    body: `Felszabadult egy hely, a tiéd. ${when} ${timeOf(evt)}${store ? `, ${store}` : ''}.`,
    url: reg.cancelToken ? `/leiratkozas?token=${encodeURIComponent(reg.cancelToken)}` : `/esemeny/${encodeURIComponent(String(evt._id || evt.id))}`,
    tag: `bejutott-${reg._id}`,
  };
}

// A jelentkező készülékei: a fiókjához kötöttek és a jelentkezéskor megadottak (egy készülék egyszer)
export async function devicesOf(db, reg) {
  const own = (reg.remindPush || []).map(d => ({ _id: d.endpoint, keys: d.keys }));
  const linked = reg.accountId ? await db.collection(PUBLIC_SUBS).find({ accountId: String(reg.accountId) }, { projection: { keys: 1 } }).toArray() : [];
  const seen = new Set(linked.map(d => d._id));
  return { linked, own: own.filter(d => !seen.has(d._id)) };
}

async function pushTo(db, reg, payload, opts) {
  const { linked, own } = await devicesOf(db, reg);
  const a = await deliver(db, PUBLIC_SUBS, linked, payload, opts);
  if (linked.length) await logged(db, [reg.accountId], payload); // a Fiókom értesítési előzményei
  // a jelentkezéshez kötött, megszűnt készülék a jelentkezésből törlődik (a deliver a public_push-ból törölné)
  const b = await deliver(db, REGS, own, payload, { ...opts, onGone: (endpoint) => db.collection(REGS).updateOne({ _id: reg._id }, { $pull: { remindPush: { endpoint } } }) });
  return a.sent + b.sent;
}

// Az esti kör. send: a teszthez cserélhető (web-push). Visszaad: { day, events, regs, sent }
export async function sendReminders(db, { now = new Date(), send, subject, queuePosition } = {}) {
  const day = reminderDay(now);
  if (!day || testBlocksPush()) return { day, events: 0, regs: 0, sent: 0 };
  const events = await db.collection('tournaments').find({
    date: { $gte: `${day}T00:00`, $lte: `${day}T23:59` }, isOpenAttendance: { $ne: true }, isExternalEvent: { $ne: true }, eventType: { $ne: 'prerelease' },
  }).toArray();
  let regs = 0; let sent = 0;
  for (const evt of events) {
    const list = await db.collection(REGS).find({ tournamentId: String(evt._id), remindedAt: { $exists: false }, pending: { $ne: true }, cancelToken: { $exists: true } }).sort({ date: 1 }).toArray();
    for (const reg of list) {
      // előbb megjelöljük, így két egyszerre futó kör sem küldi kétszer
      const mark = await db.collection(REGS).updateOne({ _id: reg._id, remindedAt: { $exists: false } }, { $set: { remindedAt: new Date() } });
      if (!mark.modifiedCount) continue;
      regs += 1;
      const active = reg.status === 'Aktív' || reg.status === 'Active';
      const pos = active || !queuePosition ? null : await queuePosition(db, reg);
      sent += await pushTo(db, reg, reminderPayload(evt, reg, pos), { subject, send });
    }
  }
  const saved = await remindSaved(db, day, now, { subject, send });
  return { day, events: events.length, regs, sent: sent + saved.sent, saved: saved.count };
}

// A mentett események emlékeztetője (bármilyen típusú holnapi esemény). Mentésenként egyszer (remindedAt).
async function remindSaved(db, day, now, opts) {
  const events = await db.collection('tournaments').find({ date: { $gte: `${day}T00:00`, $lte: `${day}T23:59` } }).toArray();
  const today = todayOf(now);
  let count = 0; let sent = 0;
  for (const evt of events) {
    const eventId = String(evt._id);
    const rows = await db.collection('saved_events').find({ eventId, remindedAt: { $exists: false } }).toArray();
    for (const row of rows) {
      const mark = await db.collection('saved_events').updateOne({ _id: row._id, remindedAt: { $exists: false } }, { $set: { remindedAt: new Date() } });
      if (!mark.modifiedCount) continue;
      let accId;
      try { accId = new ObjectId(row.accountId); } catch { continue; }
      const acc = await db.collection('player_accounts').findOne({ _id: accId }, { projection: { email: 1 } });
      if (!acc) continue;
      // ha jelentkezett is, a jelentkezés emlékeztetője megy (egy értesítés eseményenként)
      const or = [{ accountId: row.accountId }, ...(acc.email ? [{ email: acc.email }] : [])];
      if (await db.collection(REGS).findOne({ tournamentId: eventId, $or: or }, { projection: { _id: 1 } })) continue;
      const devices = await db.collection(PUBLIC_SUBS).find({ accountId: row.accountId }, { projection: { keys: 1 } }).toArray();
      if (!devices.length) continue;
      count += 1;
      const payload = savedReminderPayload(evt, canRegisterFor(evt, today), String(row._id));
      sent += (await deliver(db, PUBLIC_SUBS, devices, payload, opts)).sent;
      await logged(db, [row.accountId], payload);
    }
  }
  return { count, sent };
}

// „Bejutottál” értesítés az előlépőnek (lib: promoteFromQueue). A hiba nem akaszthatja meg az előléptetést.
export async function notifyPromoted(db, reg, evt, opts = {}) {
  if (testBlocksPush() || evt?.eventType === 'prerelease') return 0;
  return pushTo(db, reg, promotedPayload(evt, reg), opts);
}

// Feliratkozás az emlékeztetőre fiók nélkül: a készülék a jelentkezéshez kötődik (a leiratkozó token azonosítja)
export async function addReminderDevice(db, token, subscription) {
  const sub = validSubscription(subscription);
  if (!sub || typeof token !== 'string' || token.length < 20 || token.length > 100) return { error: 'Érvénytelen kérés.' };
  const reg = await db.collection(REGS).findOne({ cancelToken: token }, { projection: { remindPush: 1 } });
  if (!reg) return { error: 'A jelentkezés nem található.', status: 404 };
  const rest = (reg.remindPush || []).filter(d => d.endpoint !== sub.endpoint);
  await db.collection(REGS).updateOne({ _id: reg._id }, { $set: { remindPush: [...rest, { endpoint: sub.endpoint, keys: sub.keys }].slice(-MAX_DEVICES) } });
  return { ok: true };
}
