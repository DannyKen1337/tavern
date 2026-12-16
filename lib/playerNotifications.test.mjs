import test from 'node:test';
import assert from 'node:assert/strict';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
import { MongoClient, ObjectId } from 'mongodb';
import { kindOfTag, logNotifications, listNotifications, markNotificationsSeen, NOTIFS, KEEP_DAYS } from './playerNotifications.js';
import { ensurePlayerIndexes } from './playerIndexes.js';
import { PUBLIC_SUBS, BROADCASTS, sendBroadcast } from './broadcast.js';

test('kindOfTag: a fajta a tag elejéből', () => {
  assert.equal(kindOfTag('emlekezteto-1'), 'emlekezteto');
  assert.equal(kindOfTag('mentett-1'), 'mentett');
  assert.equal(kindOfTag('bejutott-1'), 'bejutott');
  assert.equal(kindOfTag('uzenet-1'), 'uzenet');
  assert.equal(kindOfTag('tavern-1'), 'hir');
  assert.equal(kindOfTag(''), 'hir');
});

test('előzmények: fiókonként egyszer, a legújabb elöl, „Új” a megnézésig, 30 nap után nem látszik és törlődik', async () => {
  const mongod = await MongoMemoryServer.create();
  const client = await new MongoClient(mongod.getUri()).connect();
  try {
    const db = client.db('t');
    const t0 = new Date('2026-12-10T17:00:00Z');
    await logNotifications(db, ['a', 'b', 'a', null], { title: 'Holnap 10:00: Pokémon', body: 'Szia', url: '/leiratkozas?token=x', tag: 'emlekezteto-r1' }, { now: t0 });
    // ugyanaz az értesítés még egyszer (pl. újrapróbálás): nem kerül be kétszer
    await logNotifications(db, ['a'], { title: 'Más cím', tag: 'emlekezteto-r1' }, { now: t0 });
    // külső link nem kerülhet be
    await logNotifications(db, ['a'], { title: 'Hír', url: 'https://gonosz.hu', tag: 'tavern-h1' }, { now: new Date('2026-12-12T10:00:00Z') });
    assert.equal(await db.collection(NOTIFS).countDocuments({ accountId: 'a' }), 2);
    assert.equal(await db.collection(NOTIFS).countDocuments({ accountId: 'b' }), 1);

    const at = { now: new Date('2026-12-14T00:00:00Z') };
    let list = await listNotifications(db, 'a', at);
    assert.deepEqual(list.map(n => [n.kind, n.title, n.url, n.isNew]), [['hir', 'Hír', '/', true], ['emlekezteto', 'Holnap 10:00: Pokémon', '/leiratkozas?token=x', true]]);
    list = await listNotifications(db, 'a', { ...at, seenAt: new Date('2026-12-11T00:00:00Z') });
    assert.deepEqual(list.map(n => n.isNew), [true, false]);

    const acc = await db.collection('player_accounts').insertOne({ name: 'X' });
    await markNotificationsSeen(db, String(acc.insertedId), new Date('2026-12-13T00:00:00Z'));
    assert.equal((await db.collection('player_accounts').findOne({ _id: acc.insertedId })).notifSeenAt.toISOString(), '2026-12-13T00:00:00.000Z');
    await markNotificationsSeen(db, 'nem-azonosito'); // nem dob hibát

    // KEEP_DAYS (30) nap után a lista már nem mutatja; a dec. 12-i még igen
    assert.equal(KEEP_DAYS, 30);
    list = await listNotifications(db, 'a', { now: new Date(t0.getTime() + (KEEP_DAYS + 1) * 86400000) });
    assert.deepEqual(list.map(n => n.title), ['Hír']);
    // a törlést a TTL index végzi: 30 nap (2 592 000 mp)
    await ensurePlayerIndexes(db);
    const ttl = (await db.collection(NOTIFS).indexes()).find(i => i.key.at === 1 && !i.key.accountId);
    assert.equal(ttl?.expireAfterSeconds, KEEP_DAYS * 24 * 3600);
  } finally {
    await client.close();
    await mongod.stop();
  }
});

test('sendBroadcast: a fiókhoz kötött készülékek fiókjai bekerülnek az előzményekbe', async () => {
  const mongod = await MongoMemoryServer.create();
  const client = await new MongoClient(mongod.getUri()).connect();
  try {
    const db = client.db('t');
    const keys = { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) };
    const acc = String(new ObjectId());
    await db.collection(PUBLIC_SUBS).insertMany([
      { _id: 'nevtelen', stores: ['debrecen'], games: [], keys },
      { _id: 'fiok-1', stores: ['debrecen'], games: [], keys, accountId: acc, topics: ['esemeny'] },
      { _id: 'fiok-2', stores: ['debrecen'], games: [], keys, accountId: acc, topics: ['esemeny'] },
      { _id: 'mas-tema', stores: ['debrecen'], games: [], keys, accountId: 'masik', topics: ['hir'] },
    ]);
    await db.collection(BROADCASTS).insertOne({ _id: 'b1', status: 'new', title: 'Kupa', body: 'Szombaton', url: '/naptar', stores: ['debrecen'], game: null, topic: 'esemeny', at: new Date() });
    await sendBroadcast(db, 'b1', { subject: 'https://x.hu', send: async () => {} });
    const rows = await db.collection(NOTIFS).find({}).toArray();
    assert.deepEqual(rows.map(r => [r.accountId, r.kind, r.title, r.url]), [[acc, 'hir', 'Kupa', '/naptar']]);
  } finally {
    await client.close();
    await mongod.stop();
  }
});
