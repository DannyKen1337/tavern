import { openDb, token, browser, page, ok, summary, wait, clickText, SHOTS, BASE, SECRET, ObjectId } from './lib.mjs';
import { SignJWT } from 'jose';
import bcrypt from 'bcryptjs';

const { client, db } = await openDb();
const ids = (await db.collection('users').insertMany([
  { username: 'Tulaj', email: 'o@x.hu', password: await bcrypt.hash('Tulaj-Jelszo-123', 10), role: 'owner', lastSeenChangelog: '9999' },
  { username: 'Kettes', email: 'k@x.hu', password: await bcrypt.hash('Kettes-Jelszo-123', 10), role: 'admin', allowedCategories: null, features: ['personalBasic', 'personalData'], lastSeenChangelog: '9999' },
  { username: 'Egyes', email: 'e@x.hu', password: 'x', role: 'admin', allowedCategories: null, features: ['personalBasic', 'users'], lastSeenChangelog: '9999' },
])).insertedIds;
const tok = { owner: await token(ids[0], 'Tulaj', 'owner'), l2: await token(ids[1], 'Kettes', 'admin'), l1: await token(ids[2], 'Egyes', 'admin') };

const A = new ObjectId();
const B = new ObjectId();
const C = new ObjectId();
await db.collection('player_accounts').insertMany([
  { _id: A, email: 'elek.teszt@gmail.com', name: 'Teszt Elek', nick: 'Elek', google: { id: 'g-1001', email: 'elek.teszt@gmail.com', name: 'Teszt Elek' }, mailToken: 'TITKOS-LEVEL-TOKEN', sessionVersion: 2, prefs: { stores: ['debrecen'], games: ['Pokémon TCG'], topics: ['hir'], email: true, push: false }, emailConsentAt: new Date('2026-12-02'), createdAt: new Date('2026-12-01'), lastLoginAt: new Date('2026-12-07') },
  { _id: B, email: null, name: '', nick: 'Árvíztűrő', discord: { id: 'd-2002', username: 'arviz_tukor', nick: 'Árvíztűrő', email: null }, sessionVersion: 0, createdAt: new Date('2026-12-03'), lastLoginAt: new Date('2026-12-03') },
  { _id: C, email: 'anna@pelda.hu', name: 'Közös Anna', nick: 'Anna', google: { id: 'g-3003', email: 'anna@pelda.hu', name: 'Közös Anna' }, discord: { id: 'd-3003', username: 'anna_d', nick: 'Anna', email: 'anna@pelda.hu' }, prefs: { stores: ['debrecen', 'jatekceh', 'miskolc'], games: [], topics: [], email: true, push: false }, mailToken: 'ANNA-TOKEN', emailConsentAt: new Date('2026-12-05'), sessionVersion: 0, createdAt: new Date('2026-12-05'), lastLoginAt: new Date('2026-12-06') },
]);
const ev = (await db.collection('tournaments').insertOne({ name: 'Pokémon Liga december', date: '2030-12-20T18:00', category: 'Pokémon TCG', store: 'debrecen', max_players: 16, is_open: true })).insertedId;
await db.collection('registrations').insertMany([
  { tournamentId: String(ev), tournamentName: 'Pokémon Liga december', username: 'Elek', name: 'Teszt Elek', email: 'elek.teszt@gmail.com', accountId: String(A), status: 'Aktív', date: new Date(), cancelToken: 'TITKOS-LEMONDO-TOKEN' },
  { tournamentId: String(ev), tournamentName: 'Pokémon Liga december', username: 'Idegen', name: 'Idegen Ödön', email: 'idegen@pelda.hu', status: 'Aktív', date: new Date(), cancelToken: 'MASIK-TOKEN' },
]);
const prod = (await db.collection('preorder_products').insertOne({ name: 'Prismatic ETB', category: 'Pokémon TCG', price: 25000, isOpen: true, stores: ['debrecen'] })).insertedId;
await db.collection('preorders').insertOne({ productId: String(prod), email: 'anna@pelda.hu', name: 'Közös Anna', quantity: 2, date: new Date(), cancelToken: 'ELOREND-TOKEN' });

const api = async (t, { id, body, cookie } = {}) => {
  const r = await fetch(`${BASE}/api/admin-player-accounts${id ? `?id=${id}` : ''}`, {
    method: body ? 'POST' : 'GET',
    headers: { Cookie: cookie || (t ? `tavern_session=${t}` : ''), Origin: BASE, ...(body && { 'Content-Type': 'application/json' }) },
    body: body && JSON.stringify(body),
  });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch { json = null; }
  return { status: r.status, text, json, cache: r.headers.get('cache-control') || '' };
};

const b = await browser();
try {
  ok((await api(null)).status === 401, 'belépés nélkül 401');
  const l1 = await api(tok.l1);
  ok(l1.status === 403 && /2\. szint/.test(l1.json?.error || ''), `2. szintű személyes adat jog nélkül 403, magyar üzenettel (${l1.json?.error})`);
  ok((await api(tok.l1, { body: { action: 'LOGOUT_ALL', id: String(A) } })).status === 403, 'jog nélkül a művelet is 403');
  const playerJwt = await new SignJWT({ typ: 'player', id: String(A), sv: 2 }).setProtectedHeader({ alg: 'HS256' }).setAudience('tavern-jatekos').setIssuedAt().setExpirationTime('1h').sign(new TextEncoder().encode(`${SECRET}|jatekosfiok`));
  ok((await api(null, { cookie: `tavern_jatekos=${playerJwt}` })).status === 401, 'játékos belépéssel sem érhető el (401)');

  const list = await api(tok.l2);
  const rows = list.json?.accounts || [];
  const row = (id) => rows.find(r => r.id === String(id));
  ok(list.status === 200 && rows.length === 3 && /no-store/.test(list.cache), `2. szinten a lista megjön, nem kerül gyorsítótárba (${rows.length} fiók)`);
  ok(!/TITKOS-LEVEL-TOKEN|mailToken|sessionVersion|g-1001|d-2002|TITKOS-LEMONDO-TOKEN/.test(list.text), 'a válaszban nincs belső mező (mailToken, sessionVersion, szolgáltatói azonosító, lemondó token)');
  ok(row(A)?.registrations === 1 && row(B)?.registrations === 0 && row(C)?.preorders === 1 && row(A)?.prefs?.stores?.[0] === 'debrecen' && row(B)?.email === '' && row(B)?.discord?.username === 'arviz_tukor', 'darabszámok (accountId és e-mail alapján), beállítások, Discord-adatok');
  ok(list.json.canDelete === false, '2. szinten törölni nem lehet (canDelete: false)');

  const det = await api(tok.l2, { id: String(A) });
  ok(det.status === 200 && det.json.registrations?.[0]?.name === 'Pokémon Liga december' && !/TITKOS-LEMONDO-TOKEN|leiratkozas\?token|TITKOS-LEVEL-TOKEN/.test(det.text), 'részletek: a jelentkezés látszik, lemondó link és token nélkül');
  ok((await api(tok.l2, { id: 'rossz' })).status === 404 && (await api(tok.l2, { id: String(new ObjectId()) })).status === 404, 'ismeretlen fiók: 404');
  ok((await api(tok.l2, { body: { action: 'DELETE', id: String(B) } })).status === 403 && !!(await db.collection('player_accounts').findOne({ _id: B })), '2. szinten a törlés 403, a fiók megmarad');
  ok((await api(tok.l2, { body: { action: 'VALAMI', id: String(B) } })).status === 400 && (await api(tok.l2, { body: { action: 'LOGOUT_ALL', id: { $ne: null } } })).status === 400, 'hibás művelet vagy azonosító: 400');
  const out = await api(tok.l2, { body: { action: 'LOGOUT_ALL', id: String(A) } });
  const afterOut = await db.collection('player_accounts').findOne({ _id: A });
  const log1 = await db.collection('audit_logs').findOne({ action: 'JÁTÉKOSFIÓK' });
  ok(out.status === 200 && afterOut.sessionVersion === 3 && log1?.adminName === 'Kettes' && /Kijelentkeztetve/.test(log1.details) && !log1.details.includes('@'), `kijelentkeztetés: sessionVersion nő, napló e-mail-cím nélkül (${log1?.details})`);
  const upd = (t, changes, password) => api(t, { body: { action: 'UPDATE', id: String(C), changes, password } });
  ok((await upd(tok.l2, { nick: 'Kettes Anna' }, 'Kettes-Jelszo-123')).status === 403 && (await db.collection('player_accounts').findOne({ _id: C })).nick === 'Anna', '2. szinten a szerkesztés 403, semmi nem változik');
  const wrongPw = await upd(tok.owner, { nick: 'Rossz Anna', name: 'Rossz Név' }, 'nem-ez-a-jelszo');
  const cWrong = await db.collection('player_accounts').findOne({ _id: C });
  ok(wrongPw.status === 403 && wrongPw.json?.field === 'password' && cWrong.nick === 'Anna' && cWrong.name === 'Közös Anna', `hibás jelszóval egyik változtatás sem megy át (${wrongPw.json?.error})`);
  ok((await upd(tok.owner, { nick: 'Anna' }, 'Tulaj-Jelszo-123')).status === 400, 'változtatás nélkül 400');
  ok((await upd(tok.owner, { nick: 'x' }, 'Tulaj-Jelszo-123')).json?.field === 'nick', 'hibás becenév: a mező hibája');
  const dup = await upd(tok.owner, { email: 'ELEK.teszt@gmail.com' }, 'Tulaj-Jelszo-123');
  ok(dup.status === 409 && (await db.collection('player_accounts').findOne({ _id: C })).email === 'anna@pelda.hu', 'másik fiók e-mail-címe: 409, nem változik');
  const good = await upd(tok.owner, { nick: 'Anna B', name: 'Közös Anna Beáta', email: 'anna.uj@pelda.hu', role: 'owner', sessionVersion: 99 }, 'Tulaj-Jelszo-123');
  const cGood = await db.collection('player_accounts').findOne({ _id: C });
  const log3 = await db.collection('audit_logs').findOne({ action: 'JÁTÉKOSFIÓK', details: /Adatok módosítva/ });
  ok(good.status === 200 && cGood.nick === 'Anna B' && cGood.name === 'Közös Anna Beáta' && cGood.email === 'anna.uj@pelda.hu' && cGood.prefs.email === false && !cGood.mailToken && !cGood.role && cGood.sessionVersion === 0 && log3?.adminName === 'Tulaj' && !log3.details.includes('@'), `helyes jelszóval minden egyszerre átmegy; az e-mail-csere kikapcsolja az e-mailes értesítést; más mező nem írható; napló (${log3?.details})`);
  await db.collection('player_accounts').updateOne({ _id: C }, { $set: { nick: 'Anna', name: 'Közös Anna', email: 'anna@pelda.hu' } });
  const fiokRes = await fetch(`${BASE}/api/fiok`, { headers: { Cookie: `tavern_jatekos=${playerJwt}` } }).then(r => r.json());
  ok(fiokRes.account === null, 'a régi játékos-süti a kijelentkeztetés után érvénytelen');

  const p1 = await page(b, tok.l1);
  await p1.goto(`${BASE}/admin/jatekosfiokok`, { waitUntil: 'networkidle2', timeout: 240000 });
  await p1.waitForFunction(() => location.pathname === '/admin', { timeout: 60000 }).catch(() => {});
  ok(new URL(p1.url()).pathname === '/admin', 'jog nélkül az oldal visszairányít az admin kezdőlapra');
  await p1.waitForSelector('nav[aria-label="Gyors gombok"]', { timeout: 60000 });
  ok(!(await p1.$('nav[aria-label="Gyors gombok"] a[href="/admin/jatekosfiokok"]')), 'jog nélkül nincs Játékosfiókok gomb');
  await p1.close();

  const p = await page(b, tok.owner);
  p.on('console', msg => { if (msg.type() === 'error') p.errs.push(`console: ${msg.text().slice(0, 300)}`); });
  await p.goto(`${BASE}/admin`, { waitUntil: 'networkidle2' });
  await p.waitForSelector('nav[aria-label="Gyors gombok"]', { timeout: 60000 });
  ok(!!(await p.$('nav[aria-label="Gyors gombok"] a[href="/admin/jatekosfiokok"]')) && !!(await p.$('[data-oldalsav] a[href="/admin/jatekosfiokok"]')), 'a tulajdonosnál Játékosfiókok gomb a gyors gombok és az oldalsáv között');
  await p.goto(`${BASE}/admin?lap=tovabbiak`, { waitUntil: 'networkidle2' });
  await p.waitForSelector('[data-eszkoz]', { timeout: 60000 });
  ok(await p.evaluate(() => [...document.querySelectorAll('a')].some(a => a.getAttribute('href') === '/admin/jatekosfiokok' && a.textContent.includes('Játékosfiókok'))), 'a Továbbiak lapon is ott a Játékosfiókok');

  await p.goto(`${BASE}/admin/jatekosfiokok`, { waitUntil: 'networkidle2' });
  await p.waitForSelector('[data-jatekosfiok-tabla] tbody tr[data-sor]', { timeout: 60000 });
  const rowCount = () => p.$$eval('[data-jatekosfiok-tabla] tbody tr[data-sor]', els => els.length);
  ok(await rowCount() === 3, 'a táblázatban mindhárom játékosfiók');
  ok(await p.$eval(`tr[data-sor="${B}"]`, tr => !!tr.querySelector('[data-nincs-email]') && tr.textContent.includes('arviz_tukor')) && await p.$eval(`tr[data-sor="${A}"]`, tr => !tr.querySelector('[data-nincs-email]')), 'az e-mail nélküli Discord-fióknál jelvény, a többinél nincs');
  ok(/Felhasználók között/.test(await p.$eval('main', m => m.innerText)), 'a nézet elmondja, hogy ez nem a szervezők listája');
  await p.screenshot({ path: `${SHOTS}jatekosfiokok-gep.jpg`, quality: 60 });

  await p.type('input[placeholder^="Keresés"]', 'ARVIZ');
  await wait(400);
  ok(await rowCount() === 1 && await p.$(`tr[data-sor="${B}"]`), 'keresés Discord-névre (kis- és nagybetű, ékezet nélkül)');
  await p.click('input[placeholder^="Keresés"]', { clickCount: 3 });
  await p.keyboard.press('Backspace');
  await wait(300);
  await clickText(p, '.ant-segmented-item', 'Nincs e-mail');
  await wait(400);
  ok(await rowCount() === 1 && await p.$(`tr[data-sor="${B}"]`), 'szűrő: hiányzó e-mail');
  await clickText(p, '.ant-segmented-item', 'Google');
  await wait(400);
  ok(await rowCount() === 2, 'szűrő: van Google');
  await clickText(p, '.ant-segmented-item', 'Mind');
  await wait(400);

  await p.$eval(`tr[data-sor="${A}"] [data-jatekosfiok-reszletek]`, el => el.click());
  await p.waitForSelector('[data-jatekosfiok-reszlet]', { timeout: 30000 });
  const detText = await p.$eval('[data-jatekosfiok-reszlet]', el => el.innerText);
  ok(/Tavern Debrecen/.test(detText) && /Pokémon TCG/.test(detText) && /Pokémon Liga december/.test(detText) && /Kér értesítést/.test(detText) && !!(await p.$('[data-jatekosfiok-torles]')), 'részletek: boltok, játékok, e-mailes értesítés, a jelentkezés; a tulajdonosnál Törlés gomb');
  await p.screenshot({ path: `${SHOTS}jatekosfiokok-reszlet.jpg`, quality: 60 });
  await p.click('[data-jatekosfiok-torles]');
  await p.waitForSelector('.ant-modal-confirm', { timeout: 10000 });
  ok(/nem vonható vissza/.test(await p.$eval('.ant-modal-confirm', m => m.innerText)), 'törlés előtt megerősítő ablak');
  await clickText(p, '.ant-modal-confirm .ant-btn', 'Végleges törlés');
  await p.waitForFunction(() => document.querySelectorAll('[data-jatekosfiok-tabla] tbody tr[data-sor]').length === 2, { timeout: 15000 }).catch(() => {});
  const regAfter = await db.collection('registrations').findOne({ cancelToken: 'TITKOS-LEMONDO-TOKEN' });
  const log2 = await db.collection('audit_logs').findOne({ action: 'JÁTÉKOSFIÓK', details: /Fiók törölve/ });
  ok(!(await db.collection('player_accounts').findOne({ _id: A })) && await rowCount() === 2 && regAfter && !regAfter.accountId && log2?.adminName === 'Tulaj', 'törlés: a fiók eltűnik, a jelentkezés megmarad fiók nélkül, napló a tulajdonos nevével');

  await p.$eval(`tr[data-sor="${C}"] [data-jatekosfiok-reszletek]`, el => el.click());
  await p.waitForFunction(() => document.querySelector('[data-jatekosfiok-reszlet]')?.innerText.includes('Közös Anna'), { timeout: 30000 });
  ok(/Mindegyik \(az újak is\)/.test(await p.$eval('[data-jatekosfiok-reszlet]', el => el.innerText)), 'üres játéklista: „Mindegyik (az újak is)”, nem „nincs kiválasztva”');
  await wait(700);
  await p.$eval('[data-jatekosfiok-szerkesztes]', el => el.click());
  await p.waitForSelector('[data-jatekosfiok-urlap] input#nick', { timeout: 10000 });
  await p.click('[data-jatekosfiok-urlap] input#nick', { clickCount: 3 });
  await p.type('[data-jatekosfiok-urlap] input#nick', 'Anna Admin');
  await p.$eval('[data-jatekosfiok-mentes]', el => el.click());
  await p.waitForSelector('[data-jelszo-urlap] input[type="password"]', { visible: true, timeout: 10000 });
  ok((await db.collection('player_accounts').findOne({ _id: C })).nick === 'Anna', 'a Mentés után jelszót kér, addig semmi nem változik');
  await wait(500);
  ok(await p.$eval('[data-jelszo-urlap] input[type="password"]', i => { const r = i.getBoundingClientRect(); const el = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return el === i || !!el?.closest('[data-jelszo-urlap]'); }) && await p.$eval('.ant-modal-footer .ant-btn-primary', btn => { const r = btn.getBoundingClientRect(); return btn.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); }), 'a jelszóablak a részletek panele fölött van (a mező és a gomb kattintható)');
  await p.type('[data-jelszo-urlap] input[type="password"]', 'rossz-jelszo');
  await p.keyboard.press('Enter');
  await p.waitForFunction(() => /Hibás jelszó/.test(document.querySelector('[data-jelszo-urlap]')?.innerText || ''), { timeout: 15000 }).catch(() => {});
  ok(/Hibás jelszó/.test(await p.$eval('[data-jelszo-urlap]', el => el.innerText)) && (await db.collection('player_accounts').findOne({ _id: C })).nick === 'Anna', 'hibás jelszó: az ablakban hibaüzenet, a fiók nem változik');
  await p.screenshot({ path: `${SHOTS}jatekosfiokok-jelszo.jpg`, quality: 60 });
  await p.type('[data-jelszo-urlap] input[type="password"]', 'Tulaj-Jelszo-123');
  await p.click('.ant-modal-footer .ant-btn-primary');
  await p.waitForFunction(() => !document.querySelector('[data-jelszo-urlap]')?.closest('.ant-modal-wrap')?.offsetParent && !document.querySelector('[data-jatekosfiok-urlap]') && document.querySelector('[data-jatekosfiok-reszlet]')?.innerText.includes('Anna Admin'), { timeout: 15000 }).catch(() => {});
  ok((await db.collection('player_accounts').findOne({ _id: C })).nick === 'Anna Admin' && /Anna Admin/.test(await p.$eval('[data-jatekosfiok-reszlet]', el => el.innerText)), 'helyes jelszóval, a gombra kattintva elmentődik, az ablak bezárul, a részletek frissülnek');
  await db.collection('player_accounts').updateOne({ _id: C }, { $set: { nick: 'Anna' } });

  const ph = await page(b, tok.l2, 402, 874);
  await ph.goto(`${BASE}/admin/jatekosfiokok`, { waitUntil: 'networkidle2' });
  await ph.waitForSelector('[data-jatekosfiok-kartyak] [data-sor]', { timeout: 60000 });
  ok((await ph.$$('[data-jatekosfiok-kartyak] [data-sor]')).length === 2 && (await ph.evaluate(() => document.documentElement.scrollWidth)) === 402, 'telefonon kártyák, nincs vízszintes görgetés');
  ok(await ph.$eval(`[data-jatekosfiok-kartyak] [data-sor="${B}"]`, el => !!el.querySelector('[data-nincs-email]')), 'telefonon is látszik a jelvény');
  await ph.$eval(`[data-jatekosfiok-kartyak] [data-sor="${C}"] [data-jatekosfiok-reszletek]`, el => el.click());
  await ph.waitForSelector('[data-jatekosfiok-reszlet]', { timeout: 30000 });
  ok(/Prismatic ETB × 2/.test(await ph.$eval('[data-jatekosfiok-reszlet]', el => el.innerText)) && !(await ph.$('[data-jatekosfiok-torles]')) && !(await ph.$('[data-jatekosfiok-szerkesztes]')) && !!(await ph.$('[data-kijelentkeztetes]')), 'telefonon a részletek: az előrendelés látszik; 2. szinten csak kijelentkeztetés, törlés és szerkesztés nincs');
  await ph.screenshot({ path: `${SHOTS}jatekosfiokok-telefon.jpg`, quality: 60 });
  console.log('  böngészőhibák:', [...p.errs, ...ph.errs].join(' | ') || 'nincs');
} finally {
  await b.close(); await client.close(); summary();
}
