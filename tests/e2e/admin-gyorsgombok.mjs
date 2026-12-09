// Az admin gyorsgombjai telefonon: keretes gombok, oldalra görgetés nélkül mind egyszerre látszik, teli sorokban, a legkeskenyebb
// telefonon is; gépen az oldalsávban (components/QuickActions.jsx).
import { openDb, token, browser, page, ok, summary, wait, SHOTS, BASE } from './lib.mjs';

const { client, db } = await openDb();
const ids = (await db.collection('users').insertMany([
  { username: 'Tulaj', email: 'o@x.hu', password: 'x', role: 'owner', lastSeenChangelog: '9999' },
  { username: 'Szervezo', email: 's@x.hu', password: 'x', role: 'admin', features: [], allowedCategories: ['Pokémon TCG'], allowedStores: ['debrecen'], lastSeenChangelog: '9999' },
])).insertedIds;
const USERS = [['tulajdonos', await token(ids[0], 'Tulaj', 'owner')], ['szervező', await token(ids[1], 'Szervezo', 'admin')]];
const read = (p) => p.$eval('nav[aria-label="Gyors gombok"]', n => ({
  rows: Object.values([...n.children].reduce((m, e) => { const y = Math.round(e.getBoundingClientRect().top); m[y] = (m[y] || 0) + 1; return m; }, {})),
  side: n.scrollWidth > n.clientWidth + 1 || document.documentElement.scrollWidth > innerWidth,
  cut: [...n.children].filter(e => e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().right > innerWidth).map(e => e.textContent),
  h: Math.min(...[...n.children].map(e => e.offsetHeight)), border: getComputedStyle(n.children[0]).borderTopWidth,
}));
const b = await browser();
try {
  for (const [who, tok] of USERS) {
    for (const w of [402, 360, 320]) {
      const p = await page(b, tok, w, 874);
      await p.goto(`${BASE}/admin`, { waitUntil: 'networkidle2', timeout: 240000 });
      await p.waitForSelector('nav[aria-label="Gyors gombok"] a', { timeout: 60000 });
      await wait(800);
      const r = await read(p);
      ok(!r.side && !r.cut.length && r.h >= 44 && r.border === '1px' && Math.max(...r.rows) <= 4 && Math.max(...r.rows) - Math.min(...r.rows) <= 1, `${who}, ${w} képpont: minden gomb látszik, keretben, teli sorokban (${r.rows.join(' + ')}${r.cut.length ? `; kilóg: ${r.cut.join(', ')}` : ''})`);
      if (w === 402) await p.screenshot({ path: `${SHOTS}gyorsgombok-${who === 'szervező' ? 'szervezo' : 'tulaj'}.jpg`, quality: 75 });
      await p.close();
    }
  }
  const d = await page(b, USERS[0][1]);
  await d.goto(`${BASE}/admin`, { waitUntil: 'networkidle2' });
  await d.waitForSelector('nav[aria-label="Gyors gombok"] a', { timeout: 60000 });
  // gépen (2026-12-09, a látványterv szerint) a gyors gombok az oldalsávban vannak, a tartalomban nem jelennek meg
  const deskQuick = await d.evaluate(() => ({ shown: [...document.querySelectorAll('nav[aria-label="Gyors gombok"]')].some(n => n.offsetParent), quick: [...document.querySelectorAll('nav[aria-label="Gyors gombok"] a')].map(a => a.getAttribute('href')), side: [...document.querySelectorAll('[data-oldalsav] a')].map(a => a.getAttribute('href')) }));
  ok(!deskQuick.shown && deskQuick.quick.every(h => deskQuick.side.includes(h)), `gépen a gyors gombok mind az oldalsávban (${deskQuick.quick.length})`);
  console.log('  böngészőhibák:', d.errs.join(' | ') || 'nincs');
} finally {
  await b.close(); await client.close(); summary();
}
