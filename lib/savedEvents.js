// Mentett események (a felhasználó kérése, 2026-12-12): a játékosfiókra bármelyik közelgő esemény elmenthető (főleg az,
// amire nem lehet jelentkezni: kötetlen létszám, külső jelentkezés, lezárt). A Fiókom › Eseményeim listában látszik,
// az este 18-kor induló emlékeztető erre is szól (lib/eventReminder.js), a szervezők a Jelentkezők ablakban látják,
// és tömeges üzenetet küldhetnek a mentőknek (lib/eventBulk.js).
// Egy sor: { accountId, eventId (az esemény _id-ja szövegként), at (mikor mentette), remindedAt? }.
import { ObjectId } from 'mongodb';
import { isPokemonPrerelease } from './eventTypes.js';
import { budapestDateTime } from './eventDates.js';

export const SAVED = 'saved_events';

const dayOf = (s) => String(s || '').slice(0, 10);
export const todayOf = (now = new Date()) => budapestDateTime(now.getTime()).slice(0, 10);

// az esemény keresése a régi (id) és az új (_id) azonosítóval is
export function eventQuery(eventId) {
  const id = String(eventId || '');
  const or = [{ id }];
  if (ObjectId.isValid(id)) or.push({ _id: new ObjectId(id) });
  return { $or: or };
}

// Lehet-e most a naptárban jelentkezni rá (a Fiókom lista „Jelentkezem” gombjához). A kötetlen létszámú, a külső oldalon
// jelentkezős, a lezárt és a prerelease (aminek a linkje nem nyilvános) esemény nem ilyen, és a lezajlott sem.
export function canRegisterFor(evt, today = todayOf()) {
  if (!evt) return false;
  if (evt.isOpenAttendance || evt.external_url || isPokemonPrerelease(evt)) return false;
  if (evt.is_open === false) return false;
  return dayOf(evt.date) >= today;
}

export const isUpcoming = (evt, today = todayOf()) => !!evt && dayOf(evt.date) >= today;

export async function savedIdsOf(db, acc) {
  if (!acc) return [];
  const rows = await db.collection(SAVED).find({ accountId: String(acc._id) }, { projection: { eventId: 1 } }).toArray();
  return rows.map(r => r.eventId);
}

// Mentés vagy a mentés törlése. Menteni csak közelgő eseményt lehet; törölni bármikor.
// Visszaad: { ok, saved, eventId } vagy { error, status }.
export async function setSaved(db, acc, rawEventId, saved, { now = new Date() } = {}) {
  const evt = await db.collection('tournaments').findOne(eventQuery(rawEventId), { projection: { date: 1 } });
  const col = db.collection(SAVED);
  const accountId = String(acc._id);
  if (!saved) {
    const eventId = evt ? String(evt._id) : String(rawEventId || '');
    await col.deleteOne({ accountId, eventId });
    return { ok: true, saved: false, eventId };
  }
  if (!evt) return { error: 'Az esemény nem található.', status: 404 };
  if (!isUpcoming(evt, todayOf(now))) return { error: 'Ez az esemény már lezajlott.', status: 400 };
  const eventId = String(evt._id);
  await col.updateOne({ accountId, eventId }, { $setOnInsert: { accountId, eventId, at: now } }, { upsert: true });
  return { ok: true, saved: true, eventId };
}

// Az eseményt mentő fiókok (a szervezőknek és a tömeges üzenethez): { savedId, accountId, at, nick, name, email }
export async function saversOf(db, eventId) {
  const rows = await db.collection(SAVED).find({ eventId: String(eventId) }).sort({ at: 1 }).toArray();
  if (!rows.length) return [];
  const ids = rows.map(r => { try { return new ObjectId(r.accountId); } catch { return null; } }).filter(Boolean);
  const accounts = await db.collection('player_accounts').find({ _id: { $in: ids } }, { projection: { nick: 1, name: 1, email: 1 } }).toArray();
  const byId = new Map(accounts.map(a => [String(a._id), a]));
  return rows.map(r => {
    const a = byId.get(r.accountId);
    if (!a) return null; // törölt fiók
    return { savedId: String(r._id), accountId: r.accountId, at: r.at, nick: a.nick || '', name: a.name || '', email: a.email || '' };
  }).filter(Boolean);
}

// Hányan mentették az egyes eseményeket (az admin listához)
export async function savedCounts(db, eventIds) {
  if (!eventIds.length) return new Map();
  const rows = await db.collection(SAVED).aggregate([
    { $match: { eventId: { $in: eventIds.map(String) } } },
    { $group: { _id: '$eventId', n: { $sum: 1 } } },
  ]).toArray();
  return new Map(rows.map(r => [r._id, r.n]));
}

// az esemény törlésekor (és a régi események takarításakor) a mentések is mennek
export async function deleteSavedFor(db, eventIds) {
  const ids = eventIds.map(String).filter(Boolean);
  if (!ids.length) return 0;
  const r = await db.collection(SAVED).deleteMany({ eventId: { $in: ids } });
  return r.deletedCount || 0;
}
