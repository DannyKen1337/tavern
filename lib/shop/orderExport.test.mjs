import { test } from 'node:test';
import assert from 'node:assert/strict';
import { safeCell, toCsv, parseDateRange, vatRateOf, exportRows, exportFilename } from './orderExport.js';

const order = {
  orderNumber: 'TV-2612-A1', createdAt: new Date('2026-12-21T10:00:00Z'), paidAt: new Date('2026-12-21T10:05:00Z'), status: 'paid', totalHuf: 12700,
  items: [{ productId: 'a'.repeat(24), name: '=HYPERLINK("x")', unitPriceHuf: 5000, quantity: 2 }, { productId: 'b'.repeat(24), name: 'Booster', unitPriceHuf: 1000, quantity: 1 }],
  shipping: { type: 'parcel_locker', store: 'debrecen', feeHuf: 1700, pointId: 'FOX123', address: null },
  customer: { name: '@Kovács Bence', email: 'vevo@pelda.hu', phone: '+36301234567', billingAddress: { postalCode: '4025', city: 'Debrecen', line1: 'Piac utca', line2: '', country: 'HU' } },
  stripeSessionId: 'cs_test_1', stripePaymentIntentId: 'pi_1', billingoInvoiceId: null,
};

test('a képlettel kezdődő cellák aposztrófot kapnak, a számok számok maradnak', () => {
  for (const bad of ['=1+1', '+36', '-5', '@x', '\tx', '\rx']) assert.equal(safeCell(bad), `'${bad}`);
  assert.equal(safeCell('Booster'), 'Booster');
  assert.equal(safeCell(-5), -5);
  assert.equal(safeCell(null), '');
});

test('a CSV UTF-8 BOM-mal, pontosvesszővel, idézőjelezve készül', () => {
  const csv = toCsv([['a;b', 'say "hi"', 3], ['=x', 'ő', '']]);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.equal(csv, '\uFEFF"a;b";"say ""hi""";3\r\n\'=x;ő;\r\n');
});

test('az időszak budapesti napokra szűr, a rossz dátumot elhagyja', () => {
  const r = parseDateRange(new URLSearchParams('from=2026-12-01&to=2026-12-31'));
  assert.equal(r.filter.$gte.toISOString(), '2026-11-30T23:00:00.000Z');
  assert.equal(r.filter.$lt.toISOString(), '2026-12-31T23:00:00.000Z');
  const summer = parseDateRange(new URLSearchParams('from=2026-07-01'));
  assert.equal(summer.filter.$gte.toISOString(), '2026-06-30T22:00:00.000Z');
  assert.equal(parseDateRange(new URLSearchParams('from=holnap')).filter, null);
});

test('könyvelési sor: nettó, áfa, bruttó, szállítás külön, védett nevek', () => {
  assert.equal(vatRateOf('27%'), 0.27);
  assert.equal(vatRateOf('AAM'), 0);
  const [head, row] = exportRows('accounting', [order], { vatRate: 0.27 });
  const get = (name) => row[head.indexOf(name)];
  assert.equal(get('Bruttó végösszeg (Ft)'), 12700);
  assert.equal(get('Nettó (Ft)'), 10000);
  assert.equal(get('Áfa (Ft)'), 2700);
  assert.equal(get('Ebből szállítási díj (Ft)'), 1700);
  assert.equal(get('Számla állapota'), 'Hiányzik');
  assert.equal(get('Számlázási cím'), '4025, Debrecen, Piac utca');
  assert.equal(get('Stripe fizetés azonosító'), 'pi_1');
  assert.equal(safeCell(get('Vevő neve')), "'@Kovács Bence");
  assert.match(String(safeCell(get('Tételek'))), /^2 × =HYPERLINK/);
});

test('futár sor: összsúly a termékekből, hiányzó súly jelölve', () => {
  const products = new Map([['a'.repeat(24), { weightGrams: 300, dimensions: { lengthCm: 20, widthCm: 10, heightCm: 5 } }], ['b'.repeat(24), { weightGrams: 50 }]]);
  const [head, row] = exportRows('courier', [order], { products });
  assert.equal(row[head.indexOf('Összsúly (g)')], 650);
  assert.equal(row[head.indexOf('Csomagautomata azonosító')], 'FOX123');
  assert.equal(row[head.indexOf('Csomagméret / megjegyzés')], 'Legnagyobb tétel: 20 × 10 × 5 cm');
  const partial = exportRows('courier', [order], { products: new Map([['a'.repeat(24), { weightGrams: 300 }]]) })[1];
  assert.equal(partial[head.indexOf('Összsúly (g)')], '600 (hiányos)');
});

test('fájlnév a preset és a budapesti dátum szerint', () => {
  assert.equal(exportFilename('accounting', 'csv', new Date('2026-12-21T23:30:00Z')), 'tavern-rendelesek-konyveles-2026-12-22.csv');
  assert.equal(exportFilename('courier', 'xlsx', new Date('2026-12-21T10:00:00Z')), 'tavern-rendelesek-futar-2026-12-21.xlsx');
});
