// Értesítési előzmények (lib/playerNotifications.js, a felhasználó kérése, 2026-12-16): a telefonos értesítés koppintás után
// eltűnik, ezért a Fiókom › Értesítések nézet tetején 30 napig visszanézhető: napok szerint (Ma, Tegnap, dátum), a legújabb elöl,
// az újak „Új” felirattal, a fülön a számukkal; a nézet megnyitása után már nem újak. Az egész sor oda visz, ahová az
// értesítés vitt. Üres állapot: magyarázat és „Bekapcsolom” gomb. A fiók törlése az előzményeket is viszi.
// Telefonon a naptár fejlécében a fiók gombja ikont mutat (2026-12-16: üres karika volt, mert a CSS az ikont is elrejtette).
// A játékosfiókos körben fut (be vannak állítva a belépési módok).
import { SignJWT } from 'jose';
import { openDb, browser, page, ok, summary, wait, SHOTS, BASE, SECRET } from './lib.mjs';

const { client, db } = await openDb();
const prefs = (push) => ({ stores: ['debrecen'], games: [], topics: ['esemeny', 'hir'], email: false, push });
const newAcc = async (nick, push, extra = {}) => (await db.collection('player_accounts').insertOne({ nick, name: nick, email: `${nick.toLowerCase()}@pelda.hu`, google: { id: `g-${nick}` }, prefs: prefs(push), sessionVersion: 1, createdAt: new Date(), ...extra })).insertedId;
const jwtOf = (id) => new SignJWT({ typ: 'player', id: String(id), sv: 1 }).setProtectedHeader({ alg: 'HS256' }).setAudience('tavern-jatekos').setIssuedAt().setExpirationTime('1h').sign(new TextEncoder().encode(`${SECRET}|jatekosfiok`));
const until = async (fn, ms = 8000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await wait(200); } return false; };

const DAY = 86400000;
const now = Date.now();
const acc = await newAcc('Értesített', true, { notifSeenAt: new Date(now - 2 * DAY) });
const ev = String((await db.collection('tournaments').insertOne({ name: 'Előzményes kupa', store: 'debrecen', category: 'Pokémon TCG', date: new Date(now + 2 * DAY).toLocaleDateString('sv-SE') + 'T16:00', max_players: 8, current_players: 0, queue_count: 0, is_open: true })).insertedId);
const rows = [
  { tag: 'emlekezteto-r1', kind: 'emlekezteto', title: 'Holnap 16:00: Előzményes kupa', body: 'Tavern Debrecen. Ha mégsem tudsz jönni, koppints ide a leiratkozáshoz.', url: `/esemeny/${ev}`, at: new Date(now - 60000) },
  { tag: 'tavern-h1', kind: 'hir', title: 'Megjött az új Pokémon kiegészítő', body: 'Hétvégén bontós est.', url: '/naptar', at: new Date(now - DAY) },
  { tag: 'bejutott-r0', kind: 'bejutott', title: 'Bejutottál: Régi kupa', body: 'Felszabadult egy hely, a tiéd.', url: '/naptar', at: new Date(now - 5 * DAY) },
  ...Array.from({ length: 9 }, (_, i) => ({ tag: `uzenet-${i}`, kind: 'uzenet', title: `Szervezői üzenet ${i + 1}`, body: 'Ne felejtsd el a paklidat.', url: '/naptar', at: new Date(now - (6 + i) * DAY) })),
].map(r => ({ accountId: String(acc), ...r }));
await db.collection('player_notifications').insertMany(rows);
const empty = await newAcc('Csendes', false);

const b = await browser();
try {
  // --- gépen: a fülön az újak száma, a listában napok szerint ---
  await b.setCookie({ name: 'tavern_jatekos', value: await jwtOf(acc), domain: 'localhost', path: '/' });
  const p = await page(b, null, 1280, 900);
  await p.goto(`${BASE}/fiok`, { waitUntil: 'networkidle2', timeout: 240000 });
  await p.waitForSelector('[data-nezet="ertesitesek"]', { timeout: 60000 });
  const count = await p.$eval('[data-nezet="ertesitesek"]', a => a.querySelector('[data-fiok-uj-ertesites]')?.textContent || '');
  ok(count === '2 új', `az Értesítések fülön az újak száma (${count})`);
  await p.click('[data-nezet="ertesitesek"]');
  await p.waitForSelector('[data-fiok-elozmenyek]', { timeout: 10000 });
  const view = await p.evaluate(() => {
    const box = document.querySelector('[data-fiok-elozmenyek]');
    return {
      days: [...box.querySelectorAll('h3')].map(h => h.textContent),
      items: [...box.querySelectorAll('[data-ertesites]')].map(a => ({ kind: a.dataset.ertesites, isNew: a.hasAttribute('data-uj'), title: a.querySelector('span span:nth-child(2)')?.textContent, href: a.getAttribute('href'), h: a.getBoundingClientRect().height, text: a.innerText })),
      chip: box.querySelector('[data-fiok-elozmeny-uj]')?.textContent || '',
      first: !!(box.compareDocumentPosition(document.getElementById('fiok-ert')) & Node.DOCUMENT_POSITION_FOLLOWING),
    };
  });
  ok(view.first, 'az előzmények a beállítások fölött');
  ok(view.days[0] === 'Ma' && view.days[1] === 'Tegnap' && view.days.length >= 3, `napok szerint: ${view.days.slice(0, 3).join(', ')}`);
  ok(view.items.length === 8 && view.items[0].kind === 'emlekezteto' && view.items[1].kind === 'hir', `a legújabb elöl, először 8 látszik (${view.items.length})`);
  ok(view.items.filter(i => i.isNew).length === 2 && view.items[0].isNew && !view.items[2].isNew && /Új/.test(view.items[0].text) && view.chip === '2 új', 'az újak „Új” felirattal (nem csak színnel), és a fejlécben „2 új”');
  ok(/Emlékeztető/.test(view.items[0].text) && /Hír a Taverntől/.test(view.items[1].text) && /Bejutottál/.test(view.items[2].text), 'minden sornál látszik, milyen értesítés volt');
  ok(view.items[0].href === `/esemeny/${ev}` && view.items.every(i => i.h >= 56), 'a sor oda visz, ahová az értesítés, és elég nagy a koppintáshoz');
  await p.click('[data-fiok-elozmeny-tobb]');
  ok((await p.$$eval('[data-fiok-elozmenyek] [data-ertesites]', els => els.length)) === 12, 'a „Korábbiak” gombbal a többi is');
  await p.screenshot({ path: `${SHOTS}ertesitesi-elozmenyek.jpg`, quality: 60, fullPage: true });
  ok(await until(async () => !!(await db.collection('player_accounts').findOne({ _id: acc }))?.notifSeenAt && (await db.collection('player_accounts').findOne({ _id: acc })).notifSeenAt.getTime() > now - 60000), 'megnyitás után a szerver megjegyzi, hogy látta');
  ok(!(await p.$('[data-fiok-uj-ertesites]')), 'a fülről eltűnt a szám');
  await p.reload({ waitUntil: 'networkidle2' });
  await p.waitForSelector('[data-fiok-elozmenyek]', { timeout: 10000 });
  ok((await p.$$eval('[data-fiok-elozmenyek] [data-uj]', els => els.length)) === 0, 'újratöltés után már egyik sem új');
  await Promise.all([p.waitForNavigation({ waitUntil: 'networkidle2' }), p.click('[data-fiok-elozmenyek] [data-ertesites="emlekezteto"]')]);
  ok(new URL(p.url()).pathname === `/esemeny/${ev}`, 'koppintásra az esemény oldala nyílik');
  console.log('  böngészőhibák:', p.errs.join(' | ') || 'nincs');
  await p.close();

  // --- telefonon: a lista kifér, a naptárban a fiók gombján ikon ---
  const m = await page(b, null, 402, 874);
  await m.goto(`${BASE}/fiok#ertesitesek`, { waitUntil: 'networkidle2' });
  await m.waitForSelector('[data-fiok-elozmenyek] [data-ertesites]', { timeout: 15000 });
  const fit = await m.evaluate(() => ({ sw: document.documentElement.scrollWidth, w: window.innerWidth, minH: Math.min(...[...document.querySelectorAll('[data-ertesites]')].map(a => a.getBoundingClientRect().height)) }));
  ok(fit.sw <= fit.w && fit.minH >= 56, `telefonon nincs vízszintes görgetés, a sorok elég nagyok (${fit.sw}/${fit.w}, ${Math.round(fit.minH)} px)`);
  await m.screenshot({ path: `${SHOTS}ertesitesi-elozmenyek-telefon.jpg`, quality: 60 });
  await m.goto(`${BASE}/naptar`, { waitUntil: 'networkidle2' });
  // telefonon először a boltválasztó jön
  await m.waitForFunction(() => document.querySelector('[data-fiok-fejlec]') || [...document.querySelectorAll('button')].some(b => /Megnyitom/.test(b.textContent)), { timeout: 60000 });
  if (!(await m.$('[data-fiok-fejlec]'))) await m.evaluate(() => [...document.querySelectorAll('button')].find(b => /Megnyitom/.test(b.textContent)).click());
  await m.waitForSelector('[data-fiok-fejlec]', { timeout: 60000 });
  const icon = await m.$eval('[data-fiok-fejlec]', a => { const svg = a.querySelector('svg'); const r = svg?.getBoundingClientRect(); const box = a.getBoundingClientRect(); return { w: r?.width || 0, h: r?.height || 0, visible: !!svg && getComputedStyle(svg.closest('.anticon') || svg).display !== 'none', label: a.getAttribute('aria-label'), bw: box.width, bh: box.height }; });
  ok(icon.visible && icon.w >= 12 && icon.h >= 12, `telefonon a naptár fejlécében a fiók gombján látszik az ikon (${Math.round(icon.w)}×${Math.round(icon.h)})`);
  ok(icon.label === 'Fiókom' && icon.bw >= 44 && icon.bh >= 44, `a gombnak van neve, és legalább 44 px (${icon.label}, ${Math.round(icon.bw)}×${Math.round(icon.bh)})`);
  await m.screenshot({ path: `${SHOTS}naptar-fiok-ikon-telefon.jpg`, quality: 60, clip: { x: 0, y: 0, width: 402, height: 200 } });
  await m.close();

  // --- üres állapot, és a törlés az előzményeket is viszi ---
  await b.setCookie({ name: 'tavern_jatekos', value: await jwtOf(empty), domain: 'localhost', path: '/' });
  const e = await page(b, null, 1280, 900);
  await e.goto(`${BASE}/fiok#ertesitesek`, { waitUntil: 'networkidle2' });
  await e.waitForSelector('[data-fiok-elozmeny-ures]', { timeout: 15000 });
  ok(/kapcsold be/.test(await e.$eval('[data-fiok-elozmeny-ures]', el => el.innerText)) && !!(await e.$('[data-fiok-elozmeny-beallitas]')) && !(await e.$('[data-fiok-uj-ertesites]')), 'üres állapot: magyarázat és „Bekapcsolom” gomb, a fülön nincs szám');
  await e.click('[data-fiok-elozmeny-beallitas]');
  ok(await until(async () => e.$eval('#fiok-ert', h => { const r = h.getBoundingClientRect(); return r.top >= 0 && r.top < window.innerHeight; })), 'a „Bekapcsolom” a beállításokhoz görget');
  await e.close();
  await db.collection('player_notifications').insertOne({ accountId: String(empty), tag: 'tavern-x', kind: 'hir', title: 'x', body: '', url: '/', at: new Date() });
  const del = await fetch(`${BASE}/api/fiok`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: BASE, Cookie: `tavern_jatekos=${await jwtOf(empty)}` }, body: JSON.stringify({ action: 'DELETE' }) });
  ok(del.ok && (await db.collection('player_notifications').countDocuments({ accountId: String(empty) })) === 0, 'a fiók törlése az előzményeket is törli');
} finally {
  await b.close();
  await client.close();
}
summary();
