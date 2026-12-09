// Nyitvatartás: rendkívüli zárva napok (lib/storeClosures.js, /admin/nyitvatartas, „Nyitvatartás” jog). A jogok boltonként,
// beállítás a felületről (ma, előre egy időszakra) üzenettel, a naptár és a weboldal „Ma zárva” felirata és az üzenet, kivétel.
import { openDb, token, browser, page, ok, summary, wait, SHOTS, BASE } from './lib.mjs';

const { client, db } = await openDb();
const ids = (await db.collection('users').insertMany([
  { username: 'Tulaj', email: 'o@x.hu', password: 'x', role: 'owner', lastSeenChangelog: '9999' },
  { username: 'Miskolci', email: 'm@x.hu', password: 'x', role: 'admin', features: ['closures'], allowedStores: ['miskolc'], allowedCategories: null, lastSeenChangelog: '9999' },
  { username: 'Jogtalan', email: 'j@x.hu', password: 'x', role: 'admin', features: [], allowedStores: null, allowedCategories: null, lastSeenChangelog: '9999' },
])).insertedIds;
const tok = { owner: await token(ids[0], 'Tulaj', 'owner'), misk: await token(ids[1], 'Miskolci', 'admin'), none: await token(ids[2], 'Jogtalan', 'admin') };
const day = (n) => { const d = new Date(Date.now() + n * 86400000); return d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Budapest' }); };
const today = day(0);
await db.collection('tournaments').insertOne({ name: 'Zárva napi kupa', date: `${today}T20:30`, category: 'Pokémon TCG', store: 'debrecen', max_players: 16, current_players: 0, is_open: true });
const api = async (body, t = tok.owner) => { const r = await fetch(`${BASE}/api/admin-closures`, { method: body ? 'POST' : 'GET', headers: { ...(t && { Cookie: `tavern_session=${t}` }), ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body) }); return { status: r.status, data: await r.json().catch(() => null) }; };
const MSG = 'Leltár miatt ma zárva vagyunk, holnap várunk!';

const b = await browser();
try {
  // --- jogok ---
  ok((await api(null, '')).status === 401 && (await api(null, tok.none)).status === 403, 'belépés vagy „Nyitvatartás” jog nélkül nem érhető el');
  ok((await api(null, tok.misk)).data?.stores.join() === 'miskolc', 'a szervező csak a saját boltját állíthatja');
  ok((await api({ action: 'add', stores: ['debrecen'], from: today }, tok.misk)).status === 403, 'más boltra nem állíthat be zárva napot');
  ok((await api({ action: 'add', stores: ['miskolc'], from: day(-1) }, tok.misk)).status === 400 && (await api({ action: 'add', stores: ['miskolc'], from: today, to: day(40) }, tok.misk)).status === 400, 'múltbeli napra és 31 napnál hosszabbra nem');

  // --- a jog nélküli szervező nem látja a menüpontot ---
  const n = await page(b, tok.none, 1280, 900);
  await n.goto(`${BASE}/admin`, { waitUntil: 'networkidle2' });
  ok(!(await n.$('a[href="/admin/nyitvatartas"]')), 'jog nélkül nincs Nyitvatartás gomb');
  await n.goto(`${BASE}/admin/nyitvatartas`, { waitUntil: 'networkidle2' });
  ok(!(await n.$('[data-zarva-admin]')), 'jog nélkül az oldal sem nyílik meg');

  // --- a tulajdonos beállítja a mai zárva napot a felületről ---
  const a = await page(b, tok.owner, 1280, 900);
  await a.goto(`${BASE}/admin`, { waitUntil: 'networkidle2' });
  ok(!!(await a.$('a[href="/admin/nyitvatartas"]')), 'a tulajdonosnak van Nyitvatartás gombja');
  await a.goto(`${BASE}/admin/nyitvatartas`, { waitUntil: 'networkidle2' });
  await a.waitForSelector('[data-zarva-admin]', { timeout: 15000 });
  await a.evaluate(() => { for (const x of document.querySelectorAll('[data-bolt]')) if ((x.getAttribute('aria-pressed') === 'true') !== (x.dataset.bolt === 'debrecen')) x.click(); });
  await a.click('[data-mikor="today"]');
  await a.type('[data-uzenet]', MSG);
  await wait(300);
  ok((await a.$eval('[data-elonezet]', e => e.textContent)).includes(`Ma zárva: ${MSG}`), 'az előnézet mutatja, mit látnak a látogatók');
  ok((await a.$eval('[data-utkozes]', e => e.textContent).catch(() => '')).includes('Zárva napi kupa'), 'figyelmeztet a napra már meghirdetett eseményre');
  await a.screenshot({ path: `${SHOTS}nyitvatartas-admin.jpg`, quality: 70 });
  await a.click('[data-zarva-mentes]');
  await a.waitForSelector('[data-zarva-bejegyzes="debrecen"]', { timeout: 10000 }).catch(() => {});
  const saved = await db.collection('store_closures').find({}).toArray();
  ok(saved.length === 1 && saved[0].store === 'debrecen' && saved[0].from === today && saved[0].to === today && saved[0].message === MSG, `elmentve (${JSON.stringify(saved.map(c => [c.store, c.from, c.to]))})`);
  ok((await db.collection('audit_logs').countDocuments({ action: 'ZÁRVA NAP' })) === 1, 'naplózva');
  // előre: három nap múlva két napra, és egy másik boltra (nem látszhat a debreceni naptárban)
  ok((await api({ action: 'add', stores: ['debrecen'], from: day(3), to: day(4), message: 'Ünnepi zárva tartás.' })).status === 200, 'előre is beállítható egy időszakra');
  ok((await api({ action: 'add', stores: ['miskolc'], from: today, message: 'Miskolci leltár' }, tok.misk)).status === 200, 'a szervező a saját boltjára beállíthatja');

  // --- a nyilvános naptár ---
  const v = await page(b, null, 402, 874);
  await v.evaluateOnNewDocument(() => localStorage.setItem('tavern_selected_store', 'debrecen'));
  await v.goto(`${BASE}/naptar`, { waitUntil: 'networkidle2' });
  await v.waitForSelector('[data-zarva-nap]', { timeout: 15000 }).catch(() => {});
  const cal = await v.evaluate(() => ({ list: [...document.querySelectorAll('[data-zarva-nap] li')].map(li => li.textContent), head: document.querySelector('header')?.innerText || '' }));
  ok(cal.list.length === 2 && cal.list[0] === `Ma zárva: ${MSG}` && /zárva: Ünnepi zárva tartás\.$/.test(cal.list[1]), `a naptár mutatja a mai és a közelgő zárva napot (${JSON.stringify(cal.list)})`);
  ok(/ma zárva/.test(cal.head) && !cal.list.some(t => t.includes('Miskolci')), 'a fejlécben „ma zárva”, a másik bolt bejegyzése nem látszik');
  ok((await v.evaluate(() => document.documentElement.scrollWidth)) <= 402, 'a naptár telefonon nem görget oldalra');
  await v.screenshot({ path: `${SHOTS}nyitvatartas-naptar.jpg`, quality: 70 });

  // --- a weboldal ---
  const w = await page(b, null, 1280, 900);
  await w.goto(`${BASE}/`, { waitUntil: 'networkidle2' });
  const site = await w.evaluate(() => ({
    tile: document.querySelector('[data-bolt-csempe="debrecen"]')?.innerText || '',
    row: document.querySelector('#bolt-debrecen [data-nyitvatartas]')?.innerText || '',
    ahead: document.querySelector('#bolt-debrecen [data-zarva-elore]')?.innerText || '',
    marked: document.querySelectorAll('#bolt-debrecen [data-zarva]').length,
    other: document.querySelector('[data-bolt-csempe="jatekceh"]')?.innerText || '',
  }));
  ok(/Ma zárva/.test(site.tile) && site.tile.includes(MSG), `a főoldal boltcsempéje: „Ma zárva” és az üzenet (${site.tile.replace(/\s+/g, ' ')})`);
  ok(site.row.includes(MSG) && site.ahead.includes('Ünnepi zárva tartás.') && site.marked === 3, `a Boltok részben az üzenet, a közelgő zárva nap, és a hét napjai közt jelölve (${site.marked})`);
  ok(!/Ma zárva/.test(site.other), 'a többi bolt állapota nem változik');
  await w.screenshot({ path: `${SHOTS}nyitvatartas-weboldal.jpg`, quality: 70 });

  // --- kivétel a felületről ---
  // a háttérbe került lap (közben a naptár és a weboldal volt elöl) előre, különben a böngésző nem válaszol rajta
  await a.bringToFront();
  await a.reload({ waitUntil: 'networkidle2' });
  await a.waitForSelector('[data-zarva-bejegyzes="debrecen"] [data-zarva-torles]', { timeout: 15000 });
  await a.click('[data-zarva-bejegyzes="debrecen"] [data-zarva-torles]');
  await wait(600);
  await a.evaluate(() => [...document.querySelectorAll('.ant-popover button')].find(x => x.textContent.trim() === 'Kiveszem').click());
  await a.waitForFunction(() => document.querySelectorAll('[data-zarva-bejegyzes="debrecen"]').length === 1, { timeout: 10000 }).catch(() => {});
  ok((await db.collection('store_closures').countDocuments({ store: 'debrecen' })) === 1, 'kivehető (megerősítés után)');
  await w.bringToFront();
  await w.reload({ waitUntil: 'networkidle2' });
  ok(!/Ma zárva/.test(await w.$eval('[data-bolt-csempe="debrecen"]', e => e.innerText)), 'kivétel után a weboldalon sincs „Ma zárva”');

  // --- telefonon ---
  const m = await page(b, tok.misk, 402, 874);
  await m.bringToFront();
  await m.goto(`${BASE}/admin/nyitvatartas`, { waitUntil: 'networkidle2' });
  await m.waitForSelector('[data-zarva-admin]', { timeout: 15000 });
  ok(!(await m.$('[data-bolt]')) && (await m.$$('[data-zarva-bejegyzes]')).length === 2, `egyboltos szervezőnek nincs boltválasztó, a listában minden bolt bejegyzése látszik (${(await m.$$('[data-zarva-bejegyzes]')).length})`);
  ok((await m.$$('[data-zarva-bejegyzes="debrecen"] [data-zarva-torles]')).length === 0 && (await m.$$('[data-zarva-bejegyzes="miskolc"] [data-zarva-torles]')).length === 1, 'csak a saját boltja bejegyzését veheti ki');
  await m.click('[data-mikor="range"]');
  const fit = await m.evaluate(() => ({ w: document.documentElement.scrollWidth, small: [...document.querySelectorAll('[data-zarva-admin] [data-mikor], [data-zarva-admin] input')].filter(e => e.offsetHeight < 44).map(e => `${e.dataset.mikor || e.type}:${e.offsetHeight}`).join() }));
  ok(fit.w <= 402 && !fit.small, `telefonon elfér, a gombok és mezők legalább 44 px (${JSON.stringify(fit)})`);
  await m.screenshot({ path: `${SHOTS}nyitvatartas-telefon.jpg`, quality: 70, fullPage: true });
  ok(!a.errs.length && !v.errs.length && !w.errs.length && !m.errs.length, `nincs böngészőhiba (${[...a.errs, ...v.errs, ...w.errs, ...m.errs].join(' | ') || 'nincs'})`);
} finally {
  await b.close();
  await client.close();
}
summary();
