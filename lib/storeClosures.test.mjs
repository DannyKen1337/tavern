// Zárva napok (lib/storeClosures.js): ellenőrzés, melyik napra szól, a látogatóknak kiírt sor
import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanClosure, closureFor, closuresAhead, closureRangeText, closureLine, cleanMessage, isDay, CLOSURE_MESSAGE_MAX } from './storeClosures.js';

const opt = { stores: ['debrecen', 'jatekceh', 'miskolc'], today: '2026-12-10' };

test('csak érvényes, nem múltbeli, legfeljebb 31 napos, ismert boltra szóló bejegyzés', () => {
  assert.deepEqual(cleanClosure({ stores: ['debrecen'], from: '2026-12-10', message: '  Leltár  ' }, opt).value, { stores: ['debrecen'], from: '2026-12-10', to: '2026-12-10', message: 'Leltár' });
  assert.deepEqual(cleanClosure({ stores: ['debrecen', 'miskolc', 'debrecen'], from: '2026-12-24', to: '2026-12-26' }, opt).value.stores, ['debrecen', 'miskolc']);
  assert.ok(cleanClosure({ stores: [], from: '2026-12-10' }, opt).error);
  assert.ok(cleanClosure({ stores: ['budapest'], from: '2026-12-10' }, opt).error);
  assert.ok(cleanClosure({ stores: ['debrecen'], from: '2026-12-09' }, opt).error, 'múltbeli nap');
  assert.ok(cleanClosure({ stores: ['debrecen'], from: '2026-02-30' }, opt).error, 'nem létező nap');
  assert.ok(cleanClosure({ stores: ['debrecen'], from: '2026-12-20', to: '2026-12-19' }, opt).error);
  assert.ok(cleanClosure({ stores: ['debrecen'], from: '2026-12-10', to: '2027-01-10' }, opt).error, '31 napnál hosszabb (32 nap)');
  assert.ok(!cleanClosure({ stores: ['debrecen'], from: '2026-12-10', to: '2027-01-09' }, opt).error, 'pont 31 nap még jó');
  assert.ok(cleanClosure({ stores: ['debrecen'], from: '2028-01-01' }, opt).error, 'egy évnél előbbre nem');
});

test('az üzenet egy sor, vezérlőkarakter nélkül, legfeljebb 140 karakter', () => {
  assert.equal(cleanMessage('Leltár\n\nmiatt‮ zárva'), 'Leltár miatt zárva');
  assert.equal(cleanMessage('x'.repeat(300)).length, CLOSURE_MESSAGE_MAX);
  assert.equal(cleanMessage(undefined), '');
  assert.equal(isDay('2026-12-31'), true);
  assert.equal(isDay('2026-13-01'), false);
});

test('melyik napra és melyik boltra szól', () => {
  const list = [{ store: 'debrecen', from: '2026-12-24', to: '2026-12-26', message: 'Karácsony' }, { store: 'miskolc', from: '2026-12-10', to: '2026-12-10', message: '' }];
  assert.equal(closureFor(list, 'debrecen', '2026-12-25').message, 'Karácsony');
  assert.equal(closureFor(list, 'debrecen', '2026-12-27'), null);
  assert.equal(closureFor(list, 'jatekceh', '2026-12-25'), null);
  assert.equal(closuresAhead(list, 'debrecen', '2026-12-20', 7).length, 1);
  assert.equal(closuresAhead(list, 'debrecen', '2026-12-10', 7).length, 0);
  assert.equal(closuresAhead(list, 'debrecen', '2026-12-26', 3).length, 1, 'belelógó bejegyzés');
});

test('a látogatóknak kiírt szöveg', () => {
  assert.equal(closureRangeText({ from: '2026-12-24', to: '2026-12-24' }), 'december 24.');
  assert.equal(closureRangeText({ from: '2026-12-24', to: '2026-12-26' }), 'december 24–26.');
  assert.equal(closureRangeText({ from: '2026-12-31', to: '2027-01-02' }), 'december 31. – január 2.');
  assert.equal(closureRangeText({ from: '2027-01-02', to: '2027-01-02' }, 2026), '2027. január 2.');
  assert.equal(closureLine({ from: '2026-12-10', to: '2026-12-10', message: 'Leltár miatt.' }, '2026-12-10'), 'Ma zárva: Leltár miatt.');
  assert.equal(closureLine({ from: '2026-12-10', to: '2026-12-10', message: '' }, '2026-12-10'), 'Ma zárva.');
  assert.equal(closureLine({ from: '2026-12-09', to: '2026-12-12', message: 'Felújítás' }, '2026-12-10'), 'Ma zárva, december 12-ig: Felújítás');
  assert.equal(closureLine({ from: '2026-12-24', to: '2026-12-26', message: 'Boldog ünnepeket!' }, '2026-12-10'), 'December 24–26. zárva: Boldog ünnepeket!');
});
