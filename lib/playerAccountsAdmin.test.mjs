import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { existsSync, statSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
import { MongoClient, ObjectId } from 'mongodb';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith('@/')) {
      const base = ROOT + spec.slice(2);
      const file = ['', '.js', '.jsx'].map(e => base + e).find(f => existsSync(f) && statSync(f).isFile()) || `${base}.js`;
      return next(pathToFileURL(file).href, ctx);
    }
    return next(spec, ctx);
  },
});

const m = await import('./playerAccountsAdmin.js');
let mongod; let client; let db;

const A = new ObjectId();
const B = new ObjectId();
const C = new ObjectId();
const accounts = [
  { _id: A, email: 'elek@gmail.com', name: 'Teszt Elek', nick: 'Elek', google: { id: 'g-1', email: 'elek@gmail.com', name: 'Teszt Elek' }, mailToken: 'titkos-token', sessionVersion: 3, prefs: { stores: ['debrecen'], games: [], topics: ['hir'], email: true, push: false }, createdAt: new Date('2026-12-01'), lastLoginAt: new Date('2026-12-07') },
  { _id: B, email: null, name: '', nick: 'Árvíztűrő', discord: { id: 'd-2', username: 'arviz_tukor', nick: 'Árvíztűrő', email: null }, sessionVersion: 0, createdAt: new Date('2026-12-03'), lastLoginAt: new Date('2026-12-03') },
  { _id: C, email: 'anna@pelda.hu', name: 'Közös Anna', nick: '', google: { id: 'g-3', email: 'anna@pelda.hu', name: 'Közös Anna' }, discord: { id: 'd-3', username: 'anna_d', nick: 'Anna', email: 'anna@pelda.hu' }, createdAt: new Date('2026-12-05') },
];

before(async () => {
  mongod = await MongoMemoryServer.create();
  client = await MongoClient.connect(mongod.getUri());
  db = client.db('teszt');
  await db.collection('player_accounts').insertMany(accounts);
  await db.collection('registrations').insertMany([
    { tournamentId: 't1', email: 'elek@gmail.com', accountId: String(A) },
    { tournamentId: 't2', email: 'elek@gmail.com' },
    { tournamentId: 't3', email: 'mas@pelda.hu', accountId: String(A) },
    { tournamentId: 't1', email: 'idegen@pelda.hu' },
    { tournamentId: 't4', accountId: String(B) },
  ]);
  await db.collection('preorders').insertMany([
    { productId: 'p1', email: 'anna@pelda.hu' },
    { productId: 'p2', email: 'anna@pelda.hu', accountId: String(C) },
  ]);
});
after(async () => {
  await client?.close();
  await mongod?.stop();
});

test('jogosultság: csak a 2. szintű személyes adat joggal látható, törölni csak a tulajdonos tud', () => {
  assert.deepEqual(m.playerAccountAccess(null), { session: null, canView: false, canDelete: false, canEdit: false });
  assert.equal(m.playerAccountAccess({ role: 'admin', features: ['personalBasic', 'users'] }).canView, false);
  assert.equal(m.playerAccountAccess({ role: 'customer', features: ['personalData'] }).canView, false);
  const l2 = m.playerAccountAccess({ role: 'admin', features: ['personalData'] });
  assert.equal(l2.canView, true);
  assert.equal(l2.canDelete, false);
  assert.equal(l2.canEdit, false);
  const owner = m.playerAccountAccess({ role: 'owner', features: [] });
  assert.equal(owner.canView, true);
  assert.equal(owner.canDelete, true);
  assert.equal(owner.canEdit, true);
});

test('a lista sora nem tartalmaz belső mezőt (mailToken, sessionVersion, szolgáltatói azonosító)', () => {
  const row = m.accountRow(accounts[0], { registrations: 2 });
  const text = JSON.stringify(row);
  for (const bad of ['mailToken', 'titkos-token', 'sessionVersion', 'g-1', '"_id"']) assert.ok(!text.includes(bad), bad);
  assert.deepEqual(row.google, { name: 'Teszt Elek', email: 'elek@gmail.com' });
  assert.equal(row.discord, null);
  assert.equal(row.registrations, 2);
  assert.equal(row.preorders, 0);
  assert.deepEqual(row.prefs.stores, ['debrecen']);
  assert.equal(m.accountRow(accounts[1]).prefs, null);
});

test('keresés és szűrés', () => {
  const rows = accounts.map(a => m.accountRow(a));
  const names = (list) => list.map(r => r.nick || r.name);
  assert.deepEqual(names(m.filterAccounts(rows, { q: 'ELEK' })), ['Elek']);
  assert.deepEqual(names(m.filterAccounts(rows, { q: 'árvíz' })), ['Árvíztűrő']);
  assert.deepEqual(names(m.filterAccounts(rows, { q: 'anna_d' })), ['Közös Anna']);
  assert.deepEqual(names(m.filterAccounts(rows, { q: 'pelda.hu' })), ['Közös Anna']);
  assert.deepEqual(names(m.filterAccounts(rows, { filter: 'google' })), ['Elek', 'Közös Anna']);
  assert.deepEqual(names(m.filterAccounts(rows, { filter: 'discord' })), ['Árvíztűrő', 'Közös Anna']);
  assert.deepEqual(names(m.filterAccounts(rows, { filter: 'nincs-email' })), ['Árvíztűrő']);
  assert.deepEqual(names(m.filterAccounts(rows, { filter: 'discord', q: 'elek' })), []);
});

test('a jelentkezések és előrendelések száma accountId és e-mail alapján, kettős számolás nélkül', async () => {
  const list = await m.listAccounts(db);
  const by = Object.fromEntries(list.map(r => [r.id, r]));
  assert.deepEqual(list.map(r => r.id), [String(C), String(B), String(A)]);
  assert.equal(by[String(A)].registrations, 3);
  assert.equal(by[String(B)].registrations, 1);
  assert.equal(by[String(C)].registrations, 0);
  assert.equal(by[String(C)].preorders, 2);
  assert.ok(!JSON.stringify(list).includes('titkos-token'));
});

test('a részletekből kimaradnak a lemondó linkek', () => {
  const safe = m.safeOwnData({ registrations: [{ name: 'Liga', cancelUrl: '/leiratkozas?token=x' }], preorders: [{ name: 'ETB', cancelUrl: '/elorendeles/lemondas?token=y' }] });
  assert.deepEqual(safe, { registrations: [{ name: 'Liga' }], preorders: [{ name: 'ETB' }] });
});

test('azonosító és napló címke', () => {
  assert.equal(m.toAccountId('nem-azonosito'), null);
  assert.equal(m.toAccountId({ $ne: null }), null);
  assert.equal(String(m.toAccountId(String(A))), String(A));
  assert.equal(m.accountLabel(accounts[0]), `Elek (#${String(A).slice(-6)})`);
  assert.ok(!m.accountLabel(accounts[0]).includes('@'));
});

test('szerkesztés: csak a megváltozott, ellenőrzött mezők kerülnek mentésre', () => {
  const cur = { nick: 'Elek', name: 'Teszt Elek', email: 'elek@gmail.com' };
  assert.deepEqual(m.cleanAccountChanges({ nick: 'Elek', name: '  Teszt   Elek ', email: 'ELEK@gmail.com ' }, cur), { set: {}, changed: [] });
  assert.deepEqual(m.cleanAccountChanges({ nick: ' Új  Elek ', name: 'Teszt Elek', email: '' }, cur), { set: { nick: 'Új Elek', email: null }, changed: ['nick', 'email'] });
  assert.deepEqual(m.cleanAccountChanges({ nick: '' }, cur), { set: { nick: '' }, changed: ['nick'] });
  assert.equal(m.cleanAccountChanges({ nick: 'x' }, cur).field, 'nick');
  assert.equal(m.cleanAccountChanges({ nick: '<script>' }, cur).field, 'nick');
  assert.equal(m.cleanAccountChanges({ name: 'a'.repeat(121) }, cur).field, 'name');
  assert.equal(m.cleanAccountChanges({ email: 'nem-email' }, cur).field, 'email');
  assert.deepEqual(m.cleanAccountChanges({ role: 'owner', sessionVersion: 0, mailToken: 'x' }, cur), { set: {}, changed: [] });
  assert.deepEqual(m.cleanAccountChanges(['nick'], cur), { set: {}, changed: [] });
});

test('szerkesztés: e-mail-csere után kikapcsol az e-mailes értesítés és törlődik a leiratkozó kulcs', () => {
  const now = new Date('2026-12-08T10:00:00Z');
  const withPrefs = m.accountUpdate(accounts[0], { email: 'uj@pelda.hu' }, { by: 'Gazda', now });
  assert.deepEqual(withPrefs, { $set: { email: 'uj@pelda.hu', updatedAt: now, updatedBy: 'Gazda', 'prefs.email': false }, $unset: { mailToken: '', emailConsentAt: '' } });
  const noPrefs = m.accountUpdate(accounts[1], { email: 'uj@pelda.hu' }, { now });
  assert.equal(Object.hasOwn(noPrefs.$set, 'prefs.email'), false);
  assert.equal(noPrefs.$set.updatedBy, 'Tulajdonos');
  assert.deepEqual(m.accountUpdate(accounts[0], { nick: 'Új' }, { by: 'Gazda', now }), { $set: { nick: 'Új', updatedAt: now, updatedBy: 'Gazda' } });
});
