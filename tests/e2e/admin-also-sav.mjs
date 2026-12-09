// Az admin alsó sávja telefonon az aloldalakon is (components/AdminPhoneTabs.jsx; 2026-12-09, a felhasználó kérése: a
// Check-in gomb után eltűntek a lenti gombok): a Check-in és a Beérkezett levelek oldalon ott a sáv, a megnyitott fül
// kiemelve, a fülek visszavisznek az adminba; nem takarja el az oldal alját; gépen nem látszik.
import { openDb, token, browser, page, ok, summary, wait, SHOTS, BASE } from './lib.mjs';

const { client, db } = await openDb();
const ids = (await db.collection('users').insertMany([
  { username: 'Tulaj', email: 'o@x.hu', password: 'x', role: 'owner', lastSeenChangelog: '9999' },
  { username: 'Szervezo', email: 's@x.hu', password: 'x', role: 'admin', features: [], allowedCategories: ['Pokémon TCG'], allowedStores: ['debrecen'], lastSeenChangelog: '9999' },
])).insertedIds;
const owner = await token(ids[0], 'Tulaj', 'owner');
const organizer = await token(ids[1], 'Szervezo', 'admin');
const bar = (p) => p.evaluate(() => {
  const n = document.querySelector('[data-also-sav]');
  if (!n || !n.offsetParent && getComputedStyle(n).position !== 'fixed' || getComputedStyle(n).display === 'none') return null;
  const r = n.getBoundingClientRect();
  return { tabs: [...n.querySelectorAll('[data-ful]')].map(a => a.dataset.ful), current: n.querySelector('[aria-current="page"]')?.dataset.ful, bottom: Math.round(r.bottom), h: Math.round(r.height), inner: innerHeight };
});
const b = await browser();
try {
  const p = await page(b, owner, 402, 874);
  await p.goto(`${BASE}/admin`, { waitUntil: 'networkidle2', timeout: 240000 });
  await p.waitForSelector('a[data-ful="checkin"]', { timeout: 60000 });
  await wait(500);
  await Promise.all([p.waitForNavigation({ waitUntil: 'networkidle2', timeout: 120000 }), p.click('a[data-ful="checkin"]')]);
  await p.waitForSelector('[data-also-sav]', { timeout: 60000 }).catch(() => {});
  await wait(500);
  const c = await bar(p);
  ok(new URL(p.url()).pathname === '/admin/checkin' && c && c.current === 'checkin' && c.bottom === c.inner && c.h >= 56, `a Check-in után is ott az alsó sáv, a Check-in kiemelve (${JSON.stringify(c)})`);
  ok(c && ['esemenyek', 'foglalasok', 'levelek', 'checkin', 'tovabbiak'].every(k => c.tabs.includes(k)), `tulajdonosnak mind az öt fül (${c?.tabs.join(', ')})`);
  // az oldal alja nem kerül a sáv alá
  const end = await p.evaluate(() => { scrollTo(0, document.body.scrollHeight); const m = document.querySelector('main'); return { mainBottom: Math.round(m.getBoundingClientRect().bottom), barTop: Math.round(document.querySelector('[data-also-sav]').getBoundingClientRect().top) }; });
  ok(end.mainBottom <= end.barTop, `a sáv nem takarja el az oldal alját (${JSON.stringify(end)})`);
  await p.screenshot({ path: `${SHOTS}also-sav-checkin.jpg`, quality: 75 });
  // a Levelek fül a levelek oldalára, onnan a Továbbiak vissza az adminba, a Továbbiak fülre
  await Promise.all([p.waitForNavigation({ waitUntil: 'networkidle2', timeout: 120000 }), p.click('[data-also-sav] [data-ful="levelek"]')]);
  await p.waitForSelector('[data-also-sav]', { timeout: 60000 }).catch(() => {});
  const l = await bar(p);
  ok(new URL(p.url()).pathname === '/admin/levelek' && l?.current === 'levelek', `a Levelek oldalon is ott a sáv (${l?.current})`);
  await Promise.all([p.waitForNavigation({ waitUntil: 'networkidle2', timeout: 120000 }), p.click('[data-also-sav] [data-ful="tovabbiak"]')]);
  await p.waitForSelector('nav[aria-label="Admin"] [data-ful="tovabbiak"][aria-current="page"]', { timeout: 60000 }).catch(() => {});
  ok(!!(await p.$('nav[aria-label="Admin"] [data-ful="tovabbiak"][aria-current="page"]')), 'a Továbbiak fül az admin Továbbiak lapját nyitja');
  // a Továbbiak után az Események fül is az eseményekre visz (nem az utoljára nézett fülre)
  await p.goto(`${BASE}/admin/checkin`, { waitUntil: 'networkidle2', timeout: 240000 });
  await p.waitForSelector('[data-also-sav]', { timeout: 60000 });
  await wait(500);
  // a bal alsó sarokban a Next fejlesztői jelzése (csak next dev) a fül fölött van: közvetlenül nyomjuk meg
  await p.$eval('[data-also-sav] [data-ful="esemenyek"]', a => a.click());
  await p.waitForSelector('nav[aria-label="Admin"] [data-ful="esemenyek"][aria-current="page"]', { timeout: 60000 }).catch(() => {});
  ok(!!(await p.$('nav[aria-label="Admin"] [data-ful="esemenyek"][aria-current="page"]')), `az Események fül az eseményeket nyitja (${p.url()})`);
  console.log('  böngészőhibák:', p.errs.join(' | ') || 'nincs');
  await p.close();

  // szervező jog nélkül: nincs Foglalások és Levelek
  const q = await page(b, organizer, 402, 874);
  await q.goto(`${BASE}/admin/checkin`, { waitUntil: 'networkidle2', timeout: 240000 });
  await q.waitForSelector('[data-also-sav]', { timeout: 60000 });
  const o = await bar(q);
  ok(o && o.tabs.join(',') === 'esemenyek,checkin,tovabbiak', `szervezőnek csak a neki való fülek (${o?.tabs.join(', ')})`);
  await q.close();

  // gépen nincs alsó sáv
  const d = await page(b, owner);
  await d.goto(`${BASE}/admin/checkin`, { waitUntil: 'networkidle2', timeout: 240000 });
  await d.waitForSelector('main', { timeout: 60000 });
  await wait(500);
  ok(!(await bar(d)), 'gépen nincs alsó sáv');
  await d.close();
} finally {
  await b.close(); await client.close(); summary();
}
