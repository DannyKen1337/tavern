// Tömeges üzenet (lib/eventBulk.js, lib/eventBulkText.js): sablonok, ellenőrzés, címzettek (csoportok, egy ember egyszer),
// csatornánkénti szám, napi korlát, kiküldés (hamis levél- és push-küldővel), és a válaszból nyíló szál. Memóriabeli MongoDB.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
import { MongoClient, ObjectId } from 'mongodb';
import { fillTemplate, checkBulk, whenText, TEMPLATE_IDS, PUSH_TITLE_MAX, PUSH_BODY_MAX } from './eventBulkText.js';
import { BULK, buildAudience, countAudience, runBulk, sentToday, threadForToken, recipientEmail, bulkMail } from './eventBulk.js';

let mongod; let client; let db;
const keys = { p256dh: `B${'A'.repeat(86)}`, auth: 'a'.repeat(22) };
before(async () => {
  mongod = await MongoMemoryServer.create(); client = await MongoClient.connect(mongod.getUri()); db = client.db('teszt');
  await db.collection('message_threads').createIndex({ token: 1 }, { unique: true });
});
after(async () => { await client?.close(); await mongod?.stop(); });

const evtBase = { name: 'Pokémon liga', date: '2026-12-19T10:30', store: 'miskolc' };

test('whenText: hosszú és rövid alak', () => {
  assert.deepEqual(whenText('2026-12-19T10:30'), { long: 'december 19., szombat 10:30', short: 'dec. 19. 10:30' });
  assert.deepEqual(whenText('rossz'), { long: '', short: '' });
});

test('sablonok: minden mező kitöltve, a push a korláton belül; a „Felszabadult egy hely” a várólistának és a mentőknek', () => {
  for (const id of TEMPLATE_IDS) {
    const t = fillTemplate(id, { ...evtBase, name: 'Nagyon hosszú nevű, egész estés Commander és draft bajnokság' }, { url: 'https://www.tavern.hu/esemeny/1' });
    assert.ok(t.subject && t.pushTitle, id);
    assert.ok(t.pushTitle.length <= PUSH_TITLE_MAX && t.pushBody.length <= PUSH_BODY_MAX, id);
  }
  const e = fillTemplate('elmarad', evtBase);
  assert.equal(e.subject, 'Elmarad: Pokémon liga');
  assert.match(e.text, /december 19\., szombat 10:30, Tavern Miskolc/);
  assert.deepEqual(fillTemplate('hely', evtBase, { url: 'https://x/e' }).groups, ['queue', 'saved']);
  assert.match(fillTemplate('hely', evtBase, { url: 'https://x/e' }).text, /https:\/\/x\/e$/);
  assert.equal(fillTemplate('sajat', evtBase).text, '', 'a saját szöveg üres');
  assert.deepEqual(fillTemplate('sajat', evtBase).groups, ['registered', 'queue', 'saved']);
});

test('checkBulk: csoport és csatorna kell; csak a választott csatorna mezői kötelezők; a push hossza korlátos, a levélé nem', () => {
  const good = { groups: ['registered'], channels: ['email'], subject: 'Tárgy', text: 'Szia!', pushTitle: '', pushBody: '' };
  assert.ok(checkBulk(good).value);
  assert.ok(checkBulk({ ...good, text: 'x'.repeat(5000) }).value, 'hosszú levél mehet');
  assert.match(checkBulk({ ...good, groups: [] }).error, /kiknek/);
  assert.match(checkBulk({ ...good, channels: [] }).error, /hogyan/);
  assert.equal(checkBulk({ ...good, subject: ' ' }).field, 'subject');
  assert.equal(checkBulk({ ...good, channels: ['push'] }).field, 'pushTitle');
  assert.ok(checkBulk({ ...good, channels: ['push'], subject: '', text: '', pushTitle: 'Cím', pushBody: 'Szöveg' }).value, 'csak push: a levél mezői nem kellenek');
  assert.equal(checkBulk({ ...good, channels: ['push'], pushTitle: 'x'.repeat(PUSH_TITLE_MAX + 1), pushBody: 'b' }).field, 'pushTitle');
  assert.equal(checkBulk({ ...good, channels: ['push'], pushTitle: 'c', pushBody: 'x'.repeat(PUSH_BODY_MAX + 1) }).field, 'pushBody');
  assert.deepEqual(checkBulk({ ...good, groups: ['saved', 'nincs', 'registered'], channels: ['push', 'email', 'fax'], pushTitle: 'a', pushBody: 'b' }).value.groups, ['registered', 'saved']);
});

let ev; let acc; let accSaver; let accDouble;
test('címzettek: csoportok, egy ember egyszer, a megerősítetlen kimarad; csatornánkénti szám', async () => {
  ev = (await db.collection('tournaments').insertOne({ ...evtBase, max_players: 2 })).insertedId;
  acc = String((await db.collection('player_accounts').insertOne({ nick: 'Fiókos', email: 'fiokos@x.hu' })).insertedId);
  accSaver = String((await db.collection('player_accounts').insertOne({ nick: 'Mentő', email: 'mento@x.hu' })).insertedId);
  accDouble = String((await db.collection('player_accounts').insertOne({ nick: 'Dupla', email: 'aktiv@x.hu' })).insertedId);
  const tid = String(ev);
  await db.collection('registrations').insertMany([
    { tournamentId: tid, username: 'Aktív', email: 'aktiv@x.hu', status: 'Aktív', cancelToken: 'c'.repeat(30), date: new Date('2026-12-01') },
    { tournamentId: tid, username: 'Fiókos', email: 'fiokos@x.hu', status: 'Aktív', accountId: acc, cancelToken: 'd'.repeat(30), date: new Date('2026-12-02') },
    { tournamentId: tid, username: 'Váró', email: 'varo@x.hu', status: 'Várólista', cancelToken: 'e'.repeat(30), date: new Date('2026-12-03'), remindPush: [{ endpoint: 'https://fcm.googleapis.com/fcm/send/varo', keys }] },
    { tournamentId: tid, username: 'Függő', email: 'fuggo@x.hu', status: 'Aktív', pending: true, date: new Date('2026-12-04') },
  ]);
  await db.collection('saved_events').insertMany([
    { accountId: accSaver, eventId: tid, at: new Date() },
    { accountId: acc, eventId: tid, at: new Date() }, // jelentkezett is: a Jelentkezők között marad
    { accountId: accDouble, eventId: tid, at: new Date() }, // a fiók e-mail-címe egy jelentkezőé: kimarad
  ]);
  await db.collection('public_push').insertMany([
    { _id: 'https://fcm.googleapis.com/fcm/send/fiokos', keys, accountId: acc },
    { _id: 'https://fcm.googleapis.com/fcm/send/mento', keys, accountId: accSaver },
  ]);
  const evt = await db.collection('tournaments').findOne({ _id: ev });
  const all = await buildAudience(db, evt, ['registered', 'queue', 'saved']);
  assert.deepEqual(all.map(p => `${p.group}:${p.name}`), ['registered:Aktív', 'registered:Fiókos', 'queue:Váró', 'saved:Mentő']);
  assert.deepEqual((await buildAudience(db, evt, ['saved'])).map(p => p.name), ['Mentő'], 'a jelentkezett mentő akkor sem kerül a mentők közé, ha csak őket választja');
  const c = await countAudience(db, evt, ['registered', 'queue', 'saved'], ['push']);
  assert.deepEqual({ people: c.people, email: c.email, push: c.push, total: c.total }, { people: 4, email: 4, push: 3, total: 3 });
  assert.equal((await countAudience(db, evt, ['queue'], ['email', 'push'])).total, 1);
  assert.equal((await countAudience(db, evt, ['registered'], ['email'], { mail: false })).total, 0, 'levelezés nélkül e-mailben senki');
});

test('a levél: a jelentkező a lemondó linkjét, a mentő a Fiókom linkjét kapja; a szöveg kódolva', () => {
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const reg = bulkMail({ subject: 'T', text: '<b>Szia</b>', signature: 'Üdv:\nAnna\nTavern', fromName: 'Anna', context: 'Liga', person: { kind: 'registration', group: 'registered', reg: { cancelToken: 'tok' } }, appUrl: 'https://www.tavern.hu', escapeHtml: esc, canReply: true });
  assert.match(reg.html, /&lt;b&gt;Szia/);
  assert.match(reg.html, /leiratkozas\?token=tok/);
  assert.match(reg.text, /válaszod a szervezőhöz érkezik/);
  const saved = bulkMail({ subject: 'T', text: 'x', signature: 's', fromName: 'Anna', context: 'Liga', person: { kind: 'saved', group: 'saved' }, appUrl: 'https://www.tavern.hu', escapeHtml: esc, canReply: false });
  assert.match(saved.text, /elmentetted ezt az eseményt/);
  assert.match(saved.html, /\/fiok"/);
  assert.doesNotMatch(saved.html, /leiratkozas/);
});

test('kiküldés: levél válaszcímmel, push készülékenként egyszer; a napi számláló; a válaszból szál nyílik', async () => {
  const evt = await db.collection('tournaments').findOne({ _id: ev });
  const people = await buildAudience(db, evt, ['registered', 'queue', 'saved']);
  const writer = String(new ObjectId());
  const id = '11111111-1111-4111-8111-111111111111';
  await db.collection(BULK).insertOne({ _id: id, eventId: String(ev), eventName: evt.name, context: 'Pokémon liga (december 19.)', at: new Date(), by: 'anna', byId: writer, byName: 'Anna', groups: ['registered', 'queue', 'saved'], channels: ['email', 'push'], subject: 'Fontos', text: 'Hozz paklit!', pushTitle: 'Fontos', pushBody: 'Hozz paklit!', status: 'sending' });
  const mails = []; const pushes = [];
  const counts = await runBulk(db, id, evt, {
    people, appUrl: 'https://www.tavern.hu',
    mail: { configured: true, send: async (m) => { mails.push(m); }, layout: (t, b) => b, escapeHtml: (s) => s, replyTo: (t) => `op+valasz-${t}@tavern.hu`, signature: 'Üdv:\nAnna\nTavern' },
    push: { send: async (sub) => { pushes.push(sub.endpoint); } },
  });
  assert.deepEqual(mails.map(m => m.to).sort(), ['aktiv@x.hu', 'fiokos@x.hu', 'mento@x.hu', 'varo@x.hu']);
  assert.ok(mails.every(m => m.account === 'op' && /^op\+valasz-[0-9a-f]{24}@tavern\.hu$/.test(m.replyTo)), 'az organized.play@ címről, címzettenként saját válaszcímmel');
  assert.equal(new Set(mails.map(m => m.replyTo)).size, 4);
  assert.deepEqual(pushes.sort(), ['https://fcm.googleapis.com/fcm/send/fiokos', 'https://fcm.googleapis.com/fcm/send/mento', 'https://fcm.googleapis.com/fcm/send/varo']);
  assert.deepEqual({ email: counts.email, push: counts.push }, { email: 4, push: 3 });
  const doc = await db.collection(BULK).findOne({ _id: id });
  assert.equal(doc.status, 'done');
  assert.ok(doc.recipients.every(r => !('email' in r)), 'a tárolt címzettek között nincs e-mail-cím');
  assert.equal(await runBulk(db, id, evt, { people, appUrl: '', mail: { configured: false }, push: {} }), null, 'kétszer nem fut le');
  assert.equal(await sentToday(db, String(ev)), 1);

  // válasz a mentő levelére: új szál a küldőnek, az eredeti üzenettel, a fiók e-mail-címével
  const saverToken = doc.recipients.find(r => r.kind === 'saved').token;
  const t1 = await threadForToken(db, saverToken, { resolveEmail: recipientEmail });
  assert.equal(t1.kind, 'saved');
  assert.equal(t1.createdById, writer);
  assert.equal(t1.toEmail, 'mento@x.hu');
  assert.equal(t1.messages[0].text, 'Hozz paklit!');
  assert.equal(String((await threadForToken(db, saverToken, { resolveEmail: recipientEmail }))._id), String(t1._id), 'a második válasz ugyanabba a szálba');

  // a küldőnek már volt szála ezzel a jelentkezővel: abba kerül, a token aliasként
  const reg = await db.collection('registrations').findOne({ username: 'Aktív' });
  const old = (await db.collection('message_threads').insertOne({ kind: 'registration', refId: String(reg._id), createdById: writer, token: 'a'.repeat(24), messages: [{ id: 'x', dir: 'out', text: 'Régi', at: new Date('2026-11-01') }] })).insertedId;
  const regToken = doc.recipients.find(r => r.refId === String(reg._id)).token;
  const t2 = await threadForToken(db, regToken, { resolveEmail: recipientEmail });
  assert.equal(String(t2._id), String(old));
  assert.deepEqual(t2.messages.map(m => m.text), ['Régi', 'Hozz paklit!']);
  assert.equal(String((await threadForToken(db, regToken))._id), String(old), 'az alias szerint is megtalálja');
  assert.equal(await threadForToken(db, 'f'.repeat(24)), null, 'ismeretlen token');
});

test('napi korlát: a budapesti nap szerint számol', async () => {
  const eventId = String(new ObjectId());
  await db.collection(BULK).insertMany([
    { _id: 'a1', eventId, at: new Date('2026-12-12T22:30:00Z') }, // dec. 12. 23:30 Budapesten
    { _id: 'a2', eventId, at: new Date('2026-12-12T23:30:00Z') }, // dec. 13. 00:30
  ]);
  assert.equal(await sentToday(db, eventId, new Date('2026-12-13T10:00:00Z')), 1);
  assert.equal(await sentToday(db, eventId, new Date('2026-12-13T10:00:00Z'), { exceptId: 'a2' }), 0);
});
