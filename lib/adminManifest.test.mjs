import test from 'node:test';
import assert from 'node:assert/strict';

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
