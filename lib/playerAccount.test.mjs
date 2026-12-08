import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { existsSync, statSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
import { MongoClient } from 'mongodb';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith('@/')) {
      const base = ROOT + spec.slice(2);
      const file = ['', '.js', '.jsx'].map(e => base + e).find(f => existsSync(f) && statSync(f).isFile()) || `${base}.js`;
      return next(pathToFileURL(file).href, ctx);
    }
    if (spec === 'next/headers') return next('next/headers.js', ctx);
    return next(spec, ctx);
  },
});

let mongod; let client; let db; let col; let loginWithProfile; let suggestNick; let cleanProfile;

const google = (over = {}) => ({ provider: 'google', id: '1001', email: 'elek@gmail.com', name: 'Teszt Elek', nick: '', ...over });
const discord = (over = {}) => ({ provider: 'discord', id: '2002', email: 'elek@gmail.com', name: '', nick: 'Elek', username: 'elek_t', ...over });

before(async () => {
  mongod = await MongoMemoryServer.create();
  Object.assign(process.env, { MONGODB_URI: mongod.getUri() });
  client = await MongoClient.connect(mongod.getUri());
  db = client.db('teszt');
  col = db.collection('player_accounts');
  ({ loginWithProfile } = await import('./playerAccount.js'));
  ({ suggestNick, cleanProfile } = await import('./playerOAuth.js'));
});
beforeEach(async () => {
  await col.drop().catch(() => {});
  await col.createIndex({ 'google.id': 1 }, { unique: true, partialFilterExpression: { 'google.id': { $type: 'string' } } });
  await col.createIndex({ 'discord.id': 1 }, { unique: true, partialFilterExpression: { 'discord.id': { $type: 'string' } } });
  await col.createIndex({ email: 1 }, { unique: true, partialFilterExpression: { email: { $type: 'string' } } });
});
after(async () => {
  await client?.close();
  await (await (await import('./mongodb.js')).default).close();
  await mongod?.stop();
});

test('ugyanazzal az e-mail-címmel előbb Google, majd külön Discord-belépés: nem köti össze, a Fiókom oldalon lehet', async () => {
  const a = await loginWithProfile(db, google(), { suggestNick });
  assert.equal(a.created, true);
  assert.deepEqual(await loginWithProfile(db, discord(), { suggestNick }), { error: 'letezik_google' });
  assert.equal(await col.countDocuments(), 1);
  assert.equal((await col.findOne({})).discord, undefined);
  const b = await loginWithProfile(db, discord(), { linkTo: a.account._id, suggestNick });
  assert.equal(String(b.account._id), String(a.account._id));
  const again = await loginWithProfile(db, discord(), { suggestNick });
  assert.equal(String(again.account._id), String(a.account._id));
  assert.equal(await col.countDocuments(), 1);
  const acc = await col.findOne({});
  assert.equal(acc.google.id, '1001');
  assert.equal(acc.discord.id, '2002');
  assert.equal(acc.name, 'Teszt Elek');
  assert.equal(acc.nick, 'Elek');
});

test('nem ellenőrzött e-mail-cím (null) nem köt össze: külön fiók, e-mail nélkül', async () => {
  await loginWithProfile(db, google(), { suggestNick });
  const b = await loginWithProfile(db, discord({ email: null }), { suggestNick });
  assert.equal(b.created, true);
  assert.equal(b.account.email, null);
  assert.equal(await col.countDocuments(), 2);
});

test('egyszerre érkező első Google- és Discord-belépés ugyanazzal az e-mail-címmel: egy fiók, a másik kérés üzenetet kap', async () => {
  for (let i = 0; i < 5; i++) {
    await col.deleteMany({});
    const res = await Promise.all([loginWithProfile(db, google(), { suggestNick }), loginWithProfile(db, discord(), { suggestNick })]);
    assert.equal(res.filter(r => r.account).length, 1, `${i}. kör`);
    assert.ok(/^letezik_(google|discord)$/.test(res.find(r => r.error)?.error || ''), JSON.stringify(res.map(r => r.error)));
    assert.equal(await col.countDocuments(), 1, `${i}. kör`);
  }
});

test('ugyanazzal az e-mail-címmel egy másik Discord-fiók: „letezik_mas”, nem jön létre második fiók', async () => {
  await loginWithProfile(db, discord(), { suggestNick });
  assert.deepEqual(await loginWithProfile(db, discord({ id: '7007' }), { suggestNick }), { error: 'letezik_mas' });
  assert.equal(await col.countDocuments(), 1);
});

test('az egyedi indexek a belépés előtt létrejönnek (üres adatbázisban is)', async () => {
  const fresh = client.db('teszt_indexek');
  await loginWithProfile(fresh, google(), { suggestNick });
  const ix = await fresh.collection('player_accounts').indexes();
  for (const field of ['google.id', 'discord.id', 'email', 'mailToken']) assert.ok(ix.some(i => i.key[field] === 1 && i.unique), field);
  await fresh.dropDatabase();
});

test('egyszerre kétszer ugyanaz az első belépés: egy fiók', async () => {
  const [a, b] = await Promise.all([loginWithProfile(db, google(), { suggestNick }), loginWithProfile(db, google(), { suggestNick })]);
  assert.equal(String(a.account._id), String(b.account._id));
  assert.equal(await col.countDocuments(), 1);
});

test('összekötés: másik fiókhoz tartozó szolgáltató „foglalt”, már bekötött szolgáltató nem íródik felül', async () => {
  const a = await loginWithProfile(db, google(), { suggestNick });
  await loginWithProfile(db, discord({ id: '3003', email: 'mas@example.com' }), { suggestNick });
  assert.deepEqual(await loginWithProfile(db, discord({ id: '3003', email: 'mas@example.com' }), { linkTo: a.account._id, suggestNick }), { error: 'foglalt' });
  const ok = await loginWithProfile(db, discord({ id: '4004', email: null }), { linkTo: a.account._id, suggestNick });
  assert.equal(ok.error, undefined);
  assert.deepEqual(await loginWithProfile(db, discord({ id: '5005', email: null }), { linkTo: a.account._id, suggestNick }), { error: 'kotve' });
  assert.equal((await col.findOne({ _id: a.account._id })).discord.id, '4004');
});

test('a belépés nem írja felül a játékos által megadott nevet, és nem visz be idegen mezőt', async () => {
  const a = await loginWithProfile(db, google(), { suggestNick });
  await col.updateOne({ _id: a.account._id }, { $set: { name: 'Saját Név', nick: 'Sajat' } });
  await loginWithProfile(db, { ...google({ name: 'Google Név' }), role: 'owner', sessionVersion: 99, prefs: { email: true } }, { suggestNick });
  const acc = await col.findOne({ _id: a.account._id });
  assert.equal(acc.name, 'Saját Név');
  assert.equal(acc.nick, 'Sajat');
  assert.equal(acc.google.name, 'Google Név');
  assert.equal(acc.role, undefined);
  assert.equal(acc.sessionVersion, 0);
  assert.equal(acc.prefs, undefined);
});

test('hiányzó és szennyezett profiladatok: biztonságos alapértékek', async () => {
  const r = await loginWithProfile(db, { provider: 'discord', id: '6006', email: ' Rossz Cim ', nick: '‮Név\u0000' + 'x'.repeat(80), username: undefined }, { suggestNick });
  assert.equal(r.account.email, null);
  assert.equal(r.account.name, '');
  assert.equal(r.account.discord.username, '');
  assert.equal(r.account.discord.nick.length, 32);
  assert.ok(!/[\u0000‮]/.test(r.account.discord.nick));
  assert.equal(r.account.nick, '');
  assert.throws(() => cleanProfile({ provider: 'github', id: '1' }));
  assert.throws(() => cleanProfile({ provider: 'google', id: '' }));
  assert.throws(() => cleanProfile({ provider: 'google', id: { $ne: null } }));
  assert.equal(cleanProfile(google({ email: 'ELEK@Gmail.com ' })).email, 'elek@gmail.com');
});
