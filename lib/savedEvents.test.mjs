// Mentett események (lib/savedEvents.js): mentés és kivétel, lezajlott esemény nem menthető, a jelentkezés lehetősége, a mentők
// listája és száma, törlés; az esti emlékeztető a mentett eseményekre (lib/eventReminder.js). Memóriabeli MongoDB, hamis küldő.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
import { MongoClient, ObjectId } from 'mongodb';
import { canRegisterFor, setSaved, savedIdsOf, saversOf, savedCounts, deleteSavedFor, todayOf } from './savedEvents.js';
import { sendReminders, savedReminderPayload } from './eventReminder.js';

let mongod; let client; let db;
const keys = { p256dh: `B${'A'.repeat(86)}`, auth: 'a'.repeat(22) };
before(async () => {
  mongod = await MongoMemoryServer.create(); client = await MongoClient.connect(mongod.getUri()); db = client.db('teszt');
  await db.collection('saved_events').createIndex({ accountId: 1, eventId: 1 }, { unique: true });
});
after(async () => { await client?.close(); await mongod?.stop(); });

test('canRegisterFor: csak a naptárban jelentkezhető, közelgő esemény', () => {
  const today = '2026-12-12';
  const base = { date: '2026-12-13T17:00', is_open: true };
  assert.equal(canRegisterFor(base, today), true);
  assert.equal(canRegisterFor({ ...base, date: '2026-12-12T10:00' }, today), true, 'a mai is');
  assert.equal(canRegisterFor({ ...base, date: '2026-12-11T17:00' }, today), false, 'a tegnapi nem');
  assert.equal(canRegisterFor({ ...base, isOpenAttendance: true }, today), false);
  assert.equal(canRegisterFor({ ...base, external_url: 'https://x.hu' }, today), false);
  assert.equal(canRegisterFor({ ...base, is_open: false }, today), false);
  assert.equal(canRegisterFor({ ...base, eventType: 'prerelease', category: 'Pokémon TCG' }, today), false);
  assert.equal(canRegisterFor(null, today), false);
});

test('todayOf: budapesti nap (éjfél után már a következő)', () => {
  assert.equal(todayOf(new Date('2026-12-12T22:59:00Z')), '2026-12-12');
  assert.equal(todayOf(new Date('2026-12-12T23:01:00Z')), '2026-12-13');
});

test('mentés, újramentés, kivétel; lezajlott és ismeretlen esemény', async () => {
  const now = new Date('2026-12-12T10:00:00Z');
  const acc = { _id: new ObjectId() };
  const ev = (await db.collection('tournaments').insertOne({ name: 'Kötetlen est', date: '2026-12-14T17:00', isOpenAttendance: true })).insertedId;
  const old = (await db.collection('tournaments').insertOne({ name: 'Régi', date: '2026-12-01T17:00' })).insertedId;
  const legacy = await db.collection('tournaments').insertOne({ id: 'regi-azonosito', name: 'Régi azonosítós', date: '2026-12-20T10:00' });

  assert.deepEqual(await setSaved(db, acc, String(ev), true, { now }), { ok: true, saved: true, eventId: String(ev) });
  await setSaved(db, acc, String(ev), true, { now });
  assert.equal(await db.collection('saved_events').countDocuments({ accountId: String(acc._id) }), 1, 'kétszer mentve is egy sor');
  assert.equal((await setSaved(db, acc, String(old), true, { now })).status, 400, 'lezajlott nem menthető');
  assert.equal((await setSaved(db, acc, String(new ObjectId()), true, { now })).status, 404);
  assert.equal((await setSaved(db, acc, 'regi-azonosito', true, { now })).eventId, String(legacy.insertedId), 'a régi azonosítóval is, de az _id-val tárolva');
  assert.deepEqual((await savedIdsOf(db, acc)).sort(), [String(ev), String(legacy.insertedId)].sort());

  assert.equal((await setSaved(db, acc, String(ev), false, { now })).saved, false);
  assert.deepEqual(await savedIdsOf(db, acc), [String(legacy.insertedId)]);
  assert.equal((await setSaved(db, acc, String(new ObjectId()), false, { now })).ok, true, 'a nem létező kivétele sem hiba');
});

test('a mentők listája, száma; törölt fiók kimarad; törlés eseményenként', async () => {
  const ev = String((await db.collection('tournaments').insertOne({ name: 'Mentős kupa', date: '2026-12-30T17:00' })).insertedId);
  const a = (await db.collection('player_accounts').insertOne({ nick: 'Kata', name: 'Kiss Katalin', email: 'kata@x.hu' })).insertedId;
  const b = (await db.collection('player_accounts').insertOne({ name: 'Nagy Béla', email: 'bela@x.hu' })).insertedId;
  const now = new Date('2026-12-12T10:00:00Z');
  await setSaved(db, { _id: a }, ev, true, { now });
  await setSaved(db, { _id: b }, ev, true, { now: new Date(now.getTime() + 1000) });
  await setSaved(db, { _id: new ObjectId() }, ev, true, { now }); // azóta törölt fiók
  const list = await saversOf(db, ev);
  assert.deepEqual(list.map(s => s.nick || s.name), ['Kata', 'Nagy Béla']);
  assert.equal(list[0].email, 'kata@x.hu');
  assert.equal((await savedCounts(db, [ev])).get(ev), 3);
  assert.equal(await deleteSavedFor(db, [ev]), 3);
  assert.equal((await saversOf(db, ev)).length, 0);
});

test('emlékeztető szövege: jelentkezhet / kötetlen / külső / sima', () => {
  const evt = { _id: 'e1', name: 'Commander est', date: '2026-12-13T18:00', store: 'jatekceh' };
  assert.equal(savedReminderPayload(evt, true).title, 'Holnap 18:00: Commander est');
  assert.match(savedReminderPayload(evt, true).body, /^JátékCéh\. Még jelentkezhetsz/);
  assert.match(savedReminderPayload({ ...evt, isOpenAttendance: true }, false).body, /Nincs jelentkezés/);
  assert.match(savedReminderPayload({ ...evt, external_url: 'https://x' }, false).body, /szervező oldalán/);
  assert.match(savedReminderPayload(evt, false).body, /Elmentetted ezt az eseményt/);
  assert.equal(savedReminderPayload(evt, false).url, '/esemeny/e1');
});

test('esti kör: a mentett eseményre egyszer, a fiók készülékeire; a jelentkezettnek nem kétszer', async () => {
  const now = new Date('2027-01-10T17:30:00Z'); // 18:30 Budapesten, holnap = 2027-01-11
  const open = String((await db.collection('tournaments').insertOne({ name: 'Kötetlen holnap', date: '2027-01-11T16:00', store: 'debrecen', isOpenAttendance: true })).insertedId);
  const cup = String((await db.collection('tournaments').insertOne({ name: 'Kupa holnap', date: '2027-01-11T17:00', store: 'miskolc', is_open: true, max_players: 8 })).insertedId);
  const acc1 = (await db.collection('player_accounts').insertOne({ nick: 'Egy', email: 'egy@x.hu' })).insertedId;
  const acc2 = (await db.collection('player_accounts').insertOne({ nick: 'Ketto', email: 'ketto@x.hu' })).insertedId;
  const acc3 = (await db.collection('player_accounts').insertOne({ nick: 'Harom' })).insertedId; // nincs készüléke
  for (const [acc, ev] of [[acc1, open], [acc1, cup], [acc2, cup], [acc3, open]]) await db.collection('saved_events').insertOne({ accountId: String(acc), eventId: ev, at: new Date('2027-01-01') });
  await db.collection('public_push').insertMany([
    { _id: 'https://fcm.googleapis.com/fcm/send/egy', keys, accountId: String(acc1) },
    { _id: 'https://fcm.googleapis.com/fcm/send/ketto', keys, accountId: String(acc2) },
  ]);
  // Ketto jelentkezett is a kupára (e-mail-címmel, fiók nélkül): neki a jelentkezés emlékeztetője megy, a mentésé nem
  await db.collection('registrations').insertOne({ tournamentId: cup, email: 'ketto@x.hu', status: 'Aktív', cancelToken: 'x'.repeat(30), date: new Date() });
  const sent = [];
  const send = async (sub, body) => { sent.push({ to: sub.endpoint, ...JSON.parse(body) }); };
  const r = await sendReminders(db, { now, send, subject: 'https://www.tavern.hu' });
  assert.equal(r.saved, 2, `két mentett emlékeztető (${JSON.stringify(r)})`);
  const mine = sent.filter(s => s.to.endsWith('/egy')).map(s => s.title).sort();
  assert.deepEqual(mine, ['Holnap 16:00: Kötetlen holnap', 'Holnap 17:00: Kupa holnap']);
  assert.match(sent.find(s => s.title.includes('Kupa') && s.to.endsWith('/egy')).body, /Még jelentkezhetsz/);
  assert.equal(sent.filter(s => s.to.endsWith('/ketto') && s.tag?.startsWith('mentett-')).length, 0, 'a jelentkezettnek nincs külön mentett emlékeztető');
  const again = await sendReminders(db, { now, send, subject: 'https://www.tavern.hu' });
  assert.equal(again.saved, 0, 'másodszor már nem megy');
});
