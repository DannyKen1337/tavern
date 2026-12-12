// Mentett események (lib/savedEvents.js, a felhasználó kérése, 2026-12-12): belépés nélkül a „Mentés” gomb a belépést kínálja
// (vissza az eseményre, ?mentes=1); belépve a visszatéréskor magától ment, újra koppintva kiveszi; a naptár esemény-ablakában
// is ott van; a Fiókom › Eseményeim listában a jelentkezésekkel együtt látszik („Mentve”, „Jelentkezem”, „Kiveszem”), a
// rendezés választható és megmarad; lezajlott eseményt nem lehet menteni; a fiók törlése a mentéseket is viszi.
// A játékosfiókos körben fut (be vannak állítva a belépési módok).
import { SignJWT } from 'jose';
import { openDb, browser, page, ok, summary, wait, SHOTS, BASE, SECRET } from './lib.mjs';

const { client, db } = await openDb();
const day = (n, time) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.toLocaleDateString('sv-SE')}T${time}`; };
const ins = async (doc) => String((await db.collection('tournaments').insertOne({ store: 'debrecen', category: 'Magic: The Gathering', current_players: 0, queue_count: 0, ...doc })).insertedId);
const openEv = await ins({ name: 'Mentős kötetlen est', date: day(3, '17:00'), isOpenAttendance: true, max_players: 0, is_open: true });
const regEv = await ins({ name: 'Mentős jelentkezős kupa', date: day(5, '16:00'), max_players: 8, is_open: true });
const extEv = await ins({ name: 'Mentős külső verseny', date: day(4, '10:00'), external_url: 'https://example.com/verseny', max_players: 0, is_open: true });
const joinedEv = await ins({ name: 'Mentős bejutott kupa', date: day(6, '18:00'), max_players: 8, current_players: 1, is_open: true });
const pastEv = await ins({ name: 'Mentős régi kupa', date: day(-3, '18:00'), max_players: 8, is_open: true });
const acc = (await db.collection('player_accounts').insertOne({ nick: 'Mentőke', name: 'Mentő Márta', email: 'marta@pelda.hu', google: { id: 'g-mento' }, prefs: { stores: ['debrecen'], games: [], topics: ['esemeny'], email: false, push: false }, sessionVersion: 1, createdAt: new Date() })).insertedId;
await db.collection('registrations').insertOne({ tournamentId: joinedEv, username: 'Mentőke', name: 'Mentő Márta', email: 'marta@pelda.hu', accountId: String(acc), status: 'Aktív', cancelToken: 'm'.repeat(40), date: new Date(Date.now() - 86400000) });
const jwt = await new SignJWT({ typ: 'player', id: String(acc), sv: 1 }).setProtectedHeader({ alg: 'HS256' }).setAudience('tavern-jatekos').setIssuedAt().setExpirationTime('1h').sign(new TextEncoder().encode(`${SECRET}|jatekosfiok`));
const player = { Cookie: `tavern_jatekos=${jwt}` };
const post = (body, headers = {}) => fetch(`${BASE}/api/fiok/mentes`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: BASE, ...headers }, body: JSON.stringify(body) });
const savedIds = async () => (await db.collection('saved_events').find({ accountId: String(acc) }).toArray()).map(r => r.eventId);
const until = async (fn) => { for (let i = 0; i < 40 && !(await fn()); i++) await wait(200); return fn(); };
const pressed = (p) => p.$eval('[data-mentes-gomb]', el => el.getAttribute('aria-pressed')).catch(() => null);

const b = await browser();
try {
  // --- végpont ---
  ok((await post({ eventId: openEv })).status === 401, 'belépés nélkül nem menthet (401)');
  ok((await post({ eventId: pastEv }, player)).status === 400, 'lezajlott eseményt nem lehet menteni');
  ok((await (await fetch(`${BASE}/api/fiok/mentes`)).json()).providers?.includes('google'), 'belépés nélkül a belépési módokat adja');

  // --- belépés nélkül: a gomb a belépést kínálja ---
  const anon = await page(b, null, 402, 874);
  await anon.goto(`${BASE}/esemeny/${openEv}`, { waitUntil: 'networkidle2', timeout: 240000 });
  await anon.waitForSelector('[data-mentes-gomb]:not([aria-busy])', { timeout: 30000 });
  ok(/szervezők látják, hogy elmentetted/.test(await anon.$eval('[data-mentes]', el => el.innerText)), 'a gomb mellett: a szervezők látják a mentést');
  await anon.click('[data-mentes-gomb]');
  await anon.waitForSelector('[data-mentes-belepes] a[data-belepes="google"]', { timeout: 5000 }).catch(() => {});
  const href = await anon.$eval('[data-mentes-belepes] a[data-belepes="google"]', a => a.getAttribute('href')).catch(() => '');
  ok(href.includes(`vissza=${encodeURIComponent(`/esemeny/${openEv}?mentes=1`)}`), `a belépés után az eseményre tér vissza és ment (${href})`);
  const btnH = await anon.$eval('[data-mentes-gomb]', el => el.getBoundingClientRect().height);
  ok(btnH >= 44, `a gomb legalább 44 px magas (${btnH})`);
  await anon.screenshot({ path: `${SHOTS}mentes-belepes.jpg`, quality: 60 });
  await anon.close();

  // --- belépve: a visszatéréskor magától ment ---
  await b.setCookie({ name: 'tavern_jatekos', value: jwt, domain: 'localhost', path: '/' });
  const p = await page(b, null, 402, 874);
  await p.goto(`${BASE}/esemeny/${openEv}?mentes=1`, { waitUntil: 'networkidle2' });
  await p.waitForFunction(() => document.querySelector('[data-mentes-gomb]')?.getAttribute('aria-pressed') === 'true', { timeout: 15000 }).catch(() => {});
  ok((await pressed(p)) === 'true' && (await savedIds()).includes(openEv), 'a belépés után magától elmentette');
  ok(!p.url().includes('mentes=1'), 'a címből eltűnt a ?mentes=1 (frissítéskor nem ment újra)');
  ok(/Elmentve a fiókodba/.test(await p.$eval('[data-mentes]', el => el.innerText)) && !!(await p.$('[data-mentes] a[href="/fiok"]')), 'visszajelzés és Fiókom link');
  await p.screenshot({ path: `${SHOTS}mentes-mentve.jpg`, quality: 60 });
  await p.click('[data-mentes-gomb]');
  await p.waitForFunction(() => document.querySelector('[data-mentes-gomb]')?.getAttribute('aria-pressed') === 'false', { timeout: 8000 }).catch(() => {});
  ok(await until(async () => !(await savedIds()).includes(openEv)), 'újra koppintva kivette');
  await p.click('[data-mentes-gomb]');
  await p.waitForFunction(() => document.querySelector('[data-mentes-gomb]')?.getAttribute('aria-pressed') === 'true', { timeout: 8000 }).catch(() => {});
  ok(await until(async () => (await savedIds()).includes(openEv)), 'és újra elmentette');
  await p.goto(`${BASE}/esemeny/${pastEv}`, { waitUntil: 'networkidle2' });
  ok(!(await p.$('[data-mentes-gomb]')), 'lezajlott eseménynél nincs Mentés gomb');

  // --- a naptár esemény-ablakában ---
  await p.evaluateOnNewDocument(() => { try { localStorage.setItem('tavern-naptar-nezet', 'list'); localStorage.setItem('tavern_selected_store', 'debrecen'); } catch { /* nincs tárhely */ } });
  await p.goto(`${BASE}/naptar`, { waitUntil: 'networkidle2' });
  // a lista nézetben az esemény nevére kattintva nyílik az ablak (components/calendar/EventList.jsx)
  await p.waitForFunction((n) => [...document.querySelectorAll('body *')].some(x => x.children.length === 0 && x.textContent.trim() === n), { timeout: 20000 }, 'Mentős külső verseny').catch(() => {});
  // a lista kártyáján csak a külső jelentkezésű eseménynél van (kisebb) Mentés gomb
  const cardSave = await p.evaluate(() => [...document.querySelectorAll('.ant-card [data-mentes-gomb]')].map(b => b.closest('.ant-card').innerText));
  ok(cardSave.length === 1 && /Mentős külső verseny/.test(cardSave[0]) && /Tovább a weboldalra/.test(cardSave[0]), `a lista kártyáján a külső eseménynél Mentés gomb (${cardSave.length})`);
  await p.evaluate((n) => [...document.querySelectorAll('body *')].find(x => x.children.length === 0 && x.textContent.trim() === n)?.click(), 'Mentős külső verseny');
  await p.waitForSelector('.ant-modal [data-mentes-gomb]:not([aria-busy])', { timeout: 10000 }).catch(() => {});
  ok(!!(await p.$('.ant-modal [data-mentes-gomb]')), 'a naptár esemény-ablakában is van Mentés gomb');
  await p.click('.ant-modal [data-mentes-gomb]').catch(() => {});
  for (let i = 0; i < 30 && !(await savedIds()).includes(extEv); i++) await wait(200);
  ok((await savedIds()).includes(extEv), 'az ablakból is elmenti (külső jelentkezésű esemény)');
  ok(await until(async () => (await p.$eval('.ant-card [data-mentes-gomb]', b => b.getAttribute('aria-pressed')).catch(() => null)) === 'true'), 'a kártya gombja is Mentve lett');
  await p.screenshot({ path: `${SHOTS}mentes-ablak.jpg`, quality: 60 });
  ok((await post({ eventId: regEv }, player)).status === 200 && (await post({ eventId: joinedEv }, player)).status === 200, 'a jelentkezős és a már bejutott esemény is menthető');

  // --- Fiókom › Eseményeim ---
  for (const [w, h, name] of [[1280, 900, 'gep'], [402, 874, 'telefon']]) {
    await p.setViewport({ width: w, height: h, isMobile: w < 500, hasTouch: w < 500 });
    await p.goto(`${BASE}/fiok`, { waitUntil: 'networkidle2' });
    await p.waitForSelector('[data-fiok-jelentkezesek], [data-fiok-kovetkezo]', { timeout: 20000 }).catch(() => {});
    await p.screenshot({ path: `${SHOTS}mentes-fiok-${name}.jpg`, quality: 60, fullPage: true });
  }
  const rows = await p.evaluate(() => [...document.querySelectorAll('[data-jelentkezes]')].map(el => ({ id: el.getAttribute('data-jelentkezes'), text: el.innerText, join: !!el.querySelector('[data-jelentkezem]'), remove: !!el.querySelector('[data-kiveszem]'), cancel: !!el.querySelector('[data-lemondas]') })));
  const row = (id) => rows.find(r => r.id === id);
  ok(rows.filter(r => r.id === joinedEv).length === 1, 'a mentett és jelentkezett esemény egy sorban');
  ok(row(joinedEv) && /Hely biztosítva/.test(row(joinedEv).text) && !row(joinedEv).remove && row(joinedEv).cancel, 'a jelentkezett esemény a jelentkezés állapotával, lemondással');
  ok(row(openEv) && /Mentve/.test(row(openEv).text) && /Nincs jelentkezés/.test(row(openEv).text) && !row(openEv).join && row(openEv).remove, 'a kötetlen esemény: Mentve, nincs jelentkezés, Kiveszem');
  ok(row(regEv) && row(regEv).join, 'a jelentkezős mentett eseménynél Jelentkezem gomb');
  ok(row(extEv) && /szervező oldalán/.test(row(extEv).text), 'a külső eseménynél: a jelentkezés a szervező oldalán');
  ok(!!(await p.$('[data-fiok-negyhet] [class*="markSaved"]')), 'a négy hét naptárában a mentett esemény jelölése');

  // rendezés: Legutóbb hozzáadott (a mentés / jelentkezés ideje szerint), és megmarad
  const order = () => p.evaluate(() => [...document.querySelectorAll('[data-fiok-jelentkezesek] [data-jelentkezes]')].map(el => el.getAttribute('data-jelentkezes')));
  const before = await order();
  // terhelés alatt a kattintás a betöltés vége előtt elveszhet: addig nyomja, amíg a gomb bekapcsol
  await until(async () => {
    if ((await p.$eval('[data-rendezes="uj"]', el => el.getAttribute('aria-pressed')).catch(() => null)) === 'true') return true;
    await p.click('[data-rendezes="uj"]').catch(() => {});
    return false;
  });
  await until(async () => [joinedEv, regEv].includes((await order())[0]));
  const after = await order();
  ok(after[0] === joinedEv || after[0] === regEv, `legutóbb hozzáadott elöl (${after.join(',')})`);
  ok(JSON.stringify(before) !== JSON.stringify(after) || before.length < 2, 'a sorrend változott');
  await p.reload({ waitUntil: 'networkidle2' });
  await p.waitForSelector('[data-rendezes="uj"]', { timeout: 15000 }).catch(() => {});
  ok((await p.$eval('[data-rendezes="uj"]', el => el.getAttribute('aria-pressed')).catch(() => null)) === 'true', 'a rendezés újratöltés után is megmarad');

  // Kiveszem: a sor azonnal eltűnik, és az adatbázisból is
  await p.evaluate((id) => document.querySelector(`[data-jelentkezes="${id}"] [data-kiveszem]`)?.click(), openEv);
  await p.waitForFunction((id) => !document.querySelector(`[data-jelentkezes="${id}"]`), { timeout: 8000 }, openEv).catch(() => {});
  ok(!(await p.$(`[data-jelentkezes="${openEv}"]`)) && await until(async () => !(await savedIds()).includes(openEv)), 'Kiveszem: eltűnt a listából és a mentettek közül');
  ok(p.errs.length === 0, `nincs hiba az oldalon (${p.errs.slice(0, 2).join(' | ')})`);

  // --- az esemény törlése és a fiók törlése a mentéseket is viszi ---
  const before2 = await db.collection('saved_events').countDocuments({ eventId: regEv });
  const del = await fetch(`${BASE}/api/fiok`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: BASE, ...player }, body: JSON.stringify({ action: 'DELETE' }) });
  ok(before2 === 1 && del.ok && (await db.collection('saved_events').countDocuments({ accountId: String(acc) })) === 0, 'a fiók törlésekor a mentések is törlődnek');
} finally {
  await b.close();
  await client.close();
}
summary();
