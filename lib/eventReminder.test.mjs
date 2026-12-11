// Verseny-emlékeztető (lib/eventReminder.js): mikor megy, kinek, milyen szöveggel, és hogy csak egyszer; memóriabeli MongoDB, hamis küldő
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
import { MongoClient, ObjectId } from 'mongodb';
import { reminderDay, reminderPayload, sendReminders, addReminderDevice, notifyPromoted } from './eventReminder.js';

let mongod; let client; let db;
const keys = { p256dh: `B${'A'.repeat(86)}`, auth: 'a'.repeat(22) };
const dev = (n) => ({ endpoint: `https://fcm.googleapis.com/fcm/send/${n}`, keys });
before(async () => { mongod = await MongoMemoryServer.create(); client = await MongoClient.connect(mongod.getUri()); db = client.db('teszt'); });
after(async () => { await client?.close(); await mongod?.stop(); });

test('csak a verseny előtti este 18 és 21 óra között, a holnapi napra', () => {
  assert.equal(reminderDay(new Date('2026-12-10T16:59:00Z')), null, '17:59 Budapesten (télen UTC+1)');
  assert.equal(reminderDay(new Date('2026-12-10T17:00:00Z')), '2026-12-11');
  assert.equal(reminderDay(new Date('2026-12-10T20:30:00Z')), '2026-12-11');
  assert.equal(reminderDay(new Date('2026-12-10T21:00:00Z')), null, '22:00 már nem');
  assert.equal(reminderDay(new Date('2026-07-10T16:00:00Z')), '2026-07-11', 'nyáron UTC+2');
  assert.equal(reminderDay(new Date('2026-12-31T17:30:00Z')), '2027-01-01', 'év végén');
});

test('a szöveg: bejutott és várólistás', () => {
  const evt = { name: 'Nexus Night BO3', date: '2026-12-11T17:00', store: 'debrecen' };
  const reg = { _id: 'r1', cancelToken: 'tok en' };
  const a = reminderPayload(evt, reg);
  assert.equal(a.title, 'Holnap 17:00: Nexus Night BO3');
  assert.match(a.body, /^Tavern Debrecen\. Ha mégsem tudsz jönni/);
  assert.equal(a.url, '/leiratkozas?token=tok%20en');
  assert.deepEqual(a.actions, [{ action: 'leiratkozas', title: 'Nem tudok jönni' }]);
  assert.match(reminderPayload(evt, reg, 2).body, /^Még a várólistán vagy \(2\. hely\)/);
});

test('az esti kör: fiókhoz kötött és jelentkezéskor megadott készülékre, egyszer; a megszűnt készülék törlődik', async () => {
  const ev = (await db.collection('tournaments').insertOne({ name: 'Holnapi kupa', date: '2026-12-11T17:00', store: 'miskolc', max_players: 1 })).insertedId;
  await db.collection('tournaments').insertMany([
    { name: 'Holnaputáni', date: '2026-12-12T17:00', store: 'miskolc' },
    { name: 'Kötetlen', date: '2026-12-11T15:00', store: 'miskolc', isOpenAttendance: true },
  ]);
  const accountId = String(new ObjectId());
  await db.collection('public_push').insertOne({ _id: dev('fiok').endpoint, keys, accountId, stores: [], games: [] });
  const regs = db.collection('registrations');
  await regs.insertMany([
    { tournamentId: String(ev), status: 'Aktív', date: new Date(1), cancelToken: 'a'.repeat(32), accountId },
    { tournamentId: String(ev), status: 'Várólista', date: new Date(2), cancelToken: 'b'.repeat(32), remindPush: [dev('sajat'), dev('eltunt')] },
    { tournamentId: String(ev), status: 'Aktív', date: new Date(3), cancelToken: 'c'.repeat(32) }, // nem kérte
  ]);
  const sent = [];
  const send = async (sub, body) => { if (sub.endpoint.endsWith('eltunt')) throw Object.assign(new Error('gone'), { statusCode: 410 }); sent.push([sub.endpoint.split('/').pop(), JSON.parse(body)]); };
  const now = new Date('2026-12-10T17:05:00Z');
  const res = await sendReminders(db, { now, send, queuePosition: async () => 1 });
  assert.deepEqual({ events: res.events, regs: res.regs, sent: res.sent }, { events: 1, regs: 3, sent: 2 });
  assert.deepEqual(sent.map(([d]) => d).sort(), ['fiok', 'sajat']);
  assert.match(sent.find(([d]) => d === 'sajat')[1].body, /várólistán vagy \(1\. hely\)/);
  assert.deepEqual((await regs.findOne({ cancelToken: 'b'.repeat(32) })).remindPush.map(d => d.endpoint.split('/').pop()), ['sajat'], 'a megszűnt készülék kikerült');
  sent.length = 0;
  assert.equal((await sendReminders(db, { now: new Date('2026-12-10T18:05:00Z'), send })).sent, 0, 'másodszor semmi');
  assert.equal(sent.length, 0);
});

test('feliratkozás a jelentkezés tokenjével: legfeljebb 3 készülék, idegen cím nem', async () => {
  await db.collection('registrations').insertOne({ tournamentId: 'x', status: 'Aktív', cancelToken: 'd'.repeat(32) });
  assert.equal((await addReminderDevice(db, 'd'.repeat(32), { endpoint: 'https://gonosz.example.com/x', keys })).error, 'Érvénytelen kérés.');
  assert.equal((await addReminderDevice(db, 'e'.repeat(32), dev(1))).status, 404);
  for (const n of [1, 2, 3, 4, 2]) assert.ok((await addReminderDevice(db, 'd'.repeat(32), dev(n))).ok);
  const list = (await db.collection('registrations').findOne({ cancelToken: 'd'.repeat(32) })).remindPush.map(d => d.endpoint.split('/').pop());
  assert.deepEqual(list, ['3', '4', '2']);
});

test('előlépés: „Bejutottál” értesítés', async () => {
  const sent = [];
  const n = await notifyPromoted(db, { _id: 'r9', cancelToken: 'f'.repeat(32), remindPush: [dev('elo')] }, { _id: 'e9', name: 'Kupa', date: '2026-12-11T17:00', store: 'jatekceh' }, { send: async (s, b) => sent.push(JSON.parse(b)) });
  assert.equal(n, 1);
  assert.equal(sent[0].title, 'Bejutottál: Kupa');
  assert.match(sent[0].body, /december 11\., péntek 17:00, JátékCéh|péntek, december 11\. 17:00, JátékCéh/);
});
