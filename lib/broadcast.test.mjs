import test from 'node:test';
import assert from 'node:assert/strict';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
import { MongoClient } from 'mongodb';
import { audience, BODY_MAX, BROADCASTS, checkBroadcast, cleanLink, cleanTopics, GAMES, PUBLIC_SUBS, sendBroadcast, STORE_IDS, TITLE_MAX } from './broadcast.js';

const all = { canStore: () => true, canGame: () => true };
const good = { title: 'Pokémon kupa', body: 'Szombaton 10:30-kor!', url: '/naptar', stores: ['debrecen'], game: null };

test('cleanTopics: ismeretlen érték kimarad, üres bolt = mind, minden játék = üres lista', () => {
  assert.deepEqual(cleanTopics({ stores: ['debrecen', 'x', 'debrecen'], games: ['Pokémon TCG', 'nincs'] }), { stores: ['debrecen'], games: ['Pokémon TCG'] });
  assert.deepEqual(cleanTopics({ stores: [], games: GAMES }), { stores: STORE_IDS, games: [] });
  assert.deepEqual(cleanTopics(undefined), { stores: STORE_IDS, games: [] });
});

test('cleanLink: csak saját nyilvános oldal', () => {
  for (const v of ['/', '/naptar', '/esemeny/abc', '/elorendeles?termek=1']) assert.equal(cleanLink(v), v);
  for (const v of ['https://gonosz.hu', '//gonosz.hu', '/\\gonosz.hu', '/admin', '/admin/x', '/api/auth', '/weblapteszt/admin', 'javascript:alert(1)', '/a b', '']) assert.equal(cleanLink(v), null, v);
});

test('checkBroadcast: hossz, cél és jogok', () => {
  assert.deepEqual(checkBroadcast(good, all).value, { ...good, topic: 'esemeny' });
  // a téma: megadva, vagy a linkből (lib/playerPrefs.js topicOfUrl)
  assert.equal(checkBroadcast({ ...good, url: '/elorendeles?termek=1' }, all).value.topic, 'elorendeles');
  assert.equal(checkBroadcast({ ...good, url: '/galeria' }, all).value.topic, 'hir');
  assert.equal(checkBroadcast({ ...good, topic: 'hir' }, all).value.topic, 'hir');
  assert.equal(checkBroadcast({ ...good, topic: 'nincs' }, all).value.topic, 'esemeny');
  for (const bad of [{ title: ' ' }, { title: 'x'.repeat(TITLE_MAX + 1) }, { body: '' }, { body: 'x'.repeat(BODY_MAX + 1) }, { url: '/admin' }, { stores: [] }, { game: 'Nincs ilyen' }]) assert.ok(checkBroadcast({ ...good, ...bad }, all).error, JSON.stringify(bad).slice(0, 40));
  const debrecen = { canStore: (s) => s === 'debrecen', canGame: (g) => g === 'Pokémon TCG' };
  assert.ok(checkBroadcast(good, debrecen).value);
  assert.ok(checkBroadcast({ ...good, stores: ['debrecen', 'miskolc'] }, debrecen).error);
  assert.ok(checkBroadcast({ ...good, game: 'Riftbound' }, debrecen).error);
});

test('sendBroadcast: csak az érintetteknek, egyszer; a megszűnt eszköz kikerül', async () => {
  const mongod = await MongoMemoryServer.create();
  const client = await new MongoClient(mongod.getUri()).connect();
  try {
    const db = client.db('t');
    const keys = { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) };
    await db.collection(PUBLIC_SUBS).insertMany([
      { _id: 'deb-mind', stores: ['debrecen'], games: [], keys },
      { _id: 'deb-poke', stores: ['debrecen', 'miskolc'], games: ['Pokémon TCG'], keys },
      { _id: 'deb-magic', stores: ['debrecen'], games: ['Magic: The Gathering'], keys },
      { _id: 'misk', stores: ['miskolc'], games: [], keys },
      { _id: 'deb-halott', stores: ['debrecen'], games: [], keys },
      // játékosfiókhoz kötött készülékek: csak a kért témáról (a névtelenek mindenről)
      { _id: 'deb-fiok-hir', stores: ['debrecen'], games: [], topics: ['hir'], accountId: 'a', keys },
      { _id: 'deb-fiok-verseny', stores: ['debrecen'], games: [], topics: ['esemeny'], accountId: 'b', keys },
    ]);
    assert.equal(await db.collection(PUBLIC_SUBS).countDocuments(audience({ stores: ['miskolc'], game: null })), 2);
    await db.collection(BROADCASTS).insertOne({ _id: 'a1', ...good, game: 'Pokémon TCG', topic: 'esemeny', status: 'new', at: new Date() });
    const got = [];
    const send = async (sub, body) => { if (sub.endpoint === 'deb-halott') throw Object.assign(new Error('gone'), { statusCode: 410 }); got.push([sub.endpoint, JSON.parse(body)]); };
    const [first, second] = await Promise.all([sendBroadcast(db, 'a1', { subject: 'https://x.hu', send }), sendBroadcast(db, 'a1', { subject: 'https://x.hu', send })]);
    assert.deepEqual(first || second, { sent: 3, removed: 1, failed: 0 });
    assert.equal([first, second].filter(Boolean).length, 1, 'dupla küldés nem megy ki kétszer');
    assert.deepEqual(got.map(g => g[0]).sort(), ['deb-fiok-verseny', 'deb-mind', 'deb-poke']);
    assert.equal(got[0][1].url, '/naptar');
    assert.equal(await db.collection(PUBLIC_SUBS).findOne({ _id: 'deb-halott' }), null);
    assert.equal((await db.collection(BROADCASTS).findOne({ _id: 'a1' })).status, 'done');
  } finally { await client.close(); await mongod.stop(); }
});
