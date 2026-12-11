import test from 'node:test';
import assert from 'node:assert/strict';
import { isBannerPage, isBarPage, isDismissed, phoneKind } from './installApp.js';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';
const ANDROID = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';

test('telepítés: milyen eszköz', () => {
  assert.equal(phoneKind(IPHONE, 5), 'ios');
  assert.equal(phoneKind(MAC, 5), 'ios');
  assert.equal(phoneKind(MAC, 0), '');
  assert.equal(phoneKind(ANDROID, 5), 'android');
  assert.equal(phoneKind(`${IPHONE} [FBAN/FBIOS;FBAV/500.0]`, 5), 'masik-app');
  assert.equal(phoneKind(`${ANDROID} Instagram 300.0`, 5), 'masik-app');
  assert.equal(phoneKind('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140.0.0.0', 10), '');
});

test('telepítő banner: bezárás után 30 napig nem jelenik meg', () => {
  const now = Date.now(), day = 24 * 60 * 60 * 1000;
  assert.equal(isDismissed(null, now), false);
  assert.equal(isDismissed('rossz', now), false);
  assert.equal(isDismissed(String(now - 29 * day), now), true);
  assert.equal(isDismissed(String(now - 31 * day), now), false);
});

test('alsó menüsáv: minden nyilvános oldalon, a szerkesztőben és az adminban nem', () => {
  for (const p of ['/', '/naptar', '/esemeny/1', '/elorendeles', '/aszf', '/pokemon/prerelease-miskolc']) assert.ok(isBarPage(p), p);
  for (const p of ['/admin', '/admin/prerelease', '/weblapteszt/admin', '/weblapteszt/elonezet', '/embed', '/teszt-posta']) assert.ok(!isBarPage(p), p);
});

test('telepítő banner: űrlapos oldalakon nincs', () => {
  for (const p of ['/', '/naptar', '/hirek', '/hirek/x', '/galeria/y', '/liga']) assert.ok(isBannerPage(p), p);
  for (const p of ['/esemeny/1', '/jelentkezes/1', '/elorendeles', '/asztalfoglalas', '/pokemon/prerelease-debrecen', '/leiratkozas', '/admin', '/ligak']) assert.ok(!isBannerPage(p), p);
});

// Az admin app hatóköre az egész oldal (2026-12-11, a felhasználó jelezte): a weboldal szerkesztője (/weblapteszt/admin) és
// előnézete is az appon belül nyílik, nem felugró böngészőlapon. Az azonosítója marad /admin (a telepített app ugyanaz).
test('az admin app: a szerkesztő is a hatókörén belül', async () => {
  const { readFileSync } = await import('node:fs');
  const m = JSON.parse(readFileSync(new URL('../public/admin.webmanifest', import.meta.url), 'utf8'));
  const inScope = (path) => path.startsWith(m.scope);
  assert.equal(m.id, '/admin');
  assert.equal(m.start_url, '/admin');
  for (const p of ['/admin', '/admin/levelek', '/weblapteszt/admin', '/weblapteszt/elonezet']) assert.ok(inScope(p), p);
});
