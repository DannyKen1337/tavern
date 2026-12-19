// Az admin kezdőoldala a látványterv szerint (2026-12-09): napi összegzés, három szám, a mai események sorai, a hét a
// boltokban, oldalt a mai várólista és a ma dolgozók, boltválasztó és kereső a felső sávban, csoportosított oldalsáv;
// telefonon a mai kártyák és az alsó sáv (Események, Foglalások, Levelek, Check-in, Továbbiak).
import { openDb, token, browser, page, ok, summary, wait, SHOTS, BASE } from './lib.mjs';

const { client, db } = await openDb();
const owner = (await db.collection('users').insertOne({ username: 'Tulaj', fullName: 'Nagy Péter', email: 'o@x.hu', password: 'x', role: 'owner', lastSeenChangelog: '9999' })).insertedId;
const org = (await db.collection('users').insertOne({ username: 'bence', fullName: 'Kovács Bence', email: 'b@x.hu', password: 'x', role: 'admin', features: [], lastSeenChangelog: '9999' })).insertedId;
const pad = (n) => String(n).padStart(2, '0');
const day = (offset) => { const d = new Date(); d.setDate(d.getDate() + offset); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const ins = await db.collection('tournaments').insertMany([
  { name: 'Teszt Liga', date: `${day(0)}T23:30`, category: 'Pokémon TCG', store: 'debrecen', max_players: 4, current_players: 4, queue_count: 2, is_open: true, hosts: [String(org)], createdAt: new Date() },
  { name: 'Kezdő este', date: `${day(0)}T23:45`, category: 'Disney Lorcana', store: 'miskolc', max_players: 6, current_players: 1, is_open: true, createdAt: new Date() },
  { name: 'Hétközi verseny', date: `${day(2)}T18:00`, category: 'Riftbound', store: 'debrecen', max_players: 24, current_players: 19, is_open: true, createdAt: new Date() },
  { name: 'Céhes este', date: `${day(3)}T17:30`, category: 'Yu-Gi-Oh!', store: 'jatekceh', max_players: 16, current_players: 9, is_open: true, createdAt: new Date() },
  { name: 'Távoli verseny', date: `${day(8)}T18:00`, category: 'Pokémon TCG', store: 'debrecen', max_players: 16, current_players: 2, is_open: true, createdAt: new Date() },
]);
const liga = String(ins.insertedIds[0]);
const reg = (username, status, min) => ({ tournamentId: liga, username, name: username, email: `${username}@x.hu`, status, date: new Date(Date.now() - (100 - min) * 60000) });
await db.collection('registrations').insertMany([
  ...['Elso', 'Masodik', 'Harmadik', 'Negyedik'].map((n, i) => reg(n, 'Aktív', i)),
  reg('VaroEgy', 'Várólista', 10), reg('VaroKetto', 'Várólista', 11),
]);
const tok = await token(owner, 'Tulaj', 'owner');

const b = await browser();
try {
  // Gép
  const d = await page(b, tok, 1440, 900);
  await d.goto(`${BASE}/admin`, { waitUntil: 'networkidle2', timeout: 240000 });
  await d.waitForSelector('[data-ma-sor]', { timeout: 60000 });
  await wait(600);
  const desk = await d.evaluate(() => {
    const t = (q) => document.querySelector(q)?.innerText.replace(/\s+/g, ' ').trim() || '';
    return {
      sum: t('[data-napi-osszegzes]'),
      kpi: ['ma', 'varo', 'het'].map(k => t(`[data-szam="${k}"]`)),
      rows: [...document.querySelectorAll('[data-ma-sor]')].map(r => ({ text: r.innerText.replace(/\s+/g, ' '), checkin: r.querySelector('a[href*="checkin"]')?.getAttribute('href') || '' })),
      queue: t('[data-varolista]'), hosts: t('[data-ma-dolgozik]'),
      week: document.querySelectorAll('[data-het-esemeny]').length,
      table: t('table'), listTitle: t('#kovetkezo-cim'),
      groups: [...document.querySelectorAll('[data-oldalsav] [role="group"]')].map(g => g.getAttribute('aria-label')),
      user: t('nav[aria-label="Admin"] > span:last-child'),
      wide: document.documentElement.scrollWidth,
      quickVisible: [...document.querySelectorAll('nav[aria-label="Gyors gombok"]')].some(n => n.offsetParent),
    };
  });
  ok(/^Ma, .+: 2 esemény\. A Teszt Liga betelt, 2 fő várólistán\.$/.test(desk.sum), `gép: napi összegzés a cím alatt (${desk.sum})`);
  ok(/boltonként/.test(desk.kpi[0]) && /Debrecen betelt · 4 \/ 4/.test(desk.kpi[0]) && /Miskolc 5 szabad · 1 \/ 6/.test(desk.kpi[0]), `gép: ma szabad hely boltonként (${desk.kpi[0]})`);
  ok(/2 fő/.test(desk.kpi[1]) && /Teszt Liga/.test(desk.kpi[1]), `gép: várólistán (${desk.kpi[1]})`);
  ok(/4 esemény/.test(desk.kpi[2]) && /Debrecen 2/.test(desk.kpi[2]) && /Miskolc 1/.test(desk.kpi[2]) && /JátékCéh 1/.test(desk.kpi[2]), `gép: a következő 7 nap (${desk.kpi[2]})`);
  ok(desk.rows.length === 2 && /Teszt Liga/.test(desk.rows[0].text) && /betelt, 2 várólistán/.test(desk.rows[0].text) && /Kovács Bence/.test(desk.rows[0].text) && /checkin/.test(desk.rows[0].checkin), 'gép: a mai események sorai (létszám, állapot, szervező, Check-in)');
  ok(/VaroEgy/.test(desk.queue) && desk.queue.indexOf('VaroEgy') < desk.queue.indexOf('VaroKetto') && /automatikusan bekerül/.test(desk.queue), `gép: a mai várólista névvel, sorrendben (${desk.queue.slice(0, 80)})`);
  ok(/Kovács Bence/.test(desk.hosts) && /Debrecen · Teszt Liga 23:30/.test(desk.hosts), `gép: ma dolgozik (${desk.hosts})`);
  ok(desk.week === 4, `gép: a hét a boltokban: 4 esemény a 7 napban (${desk.week})`);
  ok(!/Teszt Liga|Kezdő este/.test(desk.table) && /Következő napok|\d{4}\./.test(desk.listTitle), 'gép: a lista a mai napot nem ismétli');
  ok(['Játékosok', 'Bolt és látogatók', 'Rendszer'].every(g => desk.groups.includes(g)), `gép: csoportosított oldalsáv (${desk.groups.join(', ')})`);
  ok(/Nagy Péter/.test(desk.user) && /Tulajdonos/.test(desk.user), `gép: a felhasználó az oldalsáv alján (${desk.user})`);
  ok(!desk.quickVisible, 'gép: a gyors gombok az oldalsávban vannak, a tartalomban nem');
  ok(desk.wide === 1440, 'gép: nincs vízszintes görgetés');

  // a hét egy eseménye megnyitja az esemény ablakát
  await d.evaluate(() => [...document.querySelectorAll('[data-het-esemeny]')].find(x => /Céhes este/.test(x.getAttribute('aria-label'))).click());
  await wait(700);
  ok(/Céhes este/.test(await d.evaluate(() => document.querySelector('[data-esemeny-ablak]')?.innerText || '')), 'gép: a hét eseménye megnyitja az ablakát');
  await d.keyboard.press('Escape');
  await wait(500);

  // teljes oldal képe
  const fullH = await d.evaluate(() => document.documentElement.scrollHeight);
  await d.setViewport({ width: 1440, height: fullH });
  await wait(400);
  await d.screenshot({ path: `${SHOTS}kezdooldal-gep.jpg`, quality: 70, captureBeyondViewport: false });
  await d.setViewport({ width: 1440, height: 900 });
  await wait(300);

  // boltválasztó
  await d.click('[data-bolt-valaszto]');
  await d.waitForSelector('[role="group"][aria-label="Bolt"]:not([hidden])');
  await d.evaluate(() => [...document.querySelectorAll('[role="group"][aria-label="Bolt"] button')].find(x => x.textContent.includes('Tavern Miskolc')).click());
  await wait(300);
  const miskolc = await d.evaluate(() => ({ btn: document.querySelector('[data-bolt-valaszto]').innerText, het: document.querySelector('[data-szam="het"]').innerText, ma: document.querySelector('[data-szam="ma"]').innerText.replace(/\s+/g, ' '), rows: document.querySelectorAll('[data-ma-sor]').length, stores: [...document.querySelectorAll('[data-het] [role="rowheader"]')].map(x => x.textContent) }));
  ok(/Ma szabad hely, Miskolc 5 hely 1 \/ 6 jelentkezett, 1 eseményen/.test(miskolc.ma), `gép: egy boltnál nagy szám a szabad helyekkel (${miskolc.ma})`);
  ok(/Miskolc/.test(miskolc.btn) && /1\s*esemény/.test(miskolc.het) && miskolc.rows === 1 && miskolc.stores.join() === 'Miskolc', `gép: a boltválasztó szűr (${miskolc.btn.trim()}, ${miskolc.stores.join()})`);
  await d.keyboard.press('Escape');
  await wait(200);
  ok(!(await d.$('[role="group"][aria-label="Bolt"]:not([hidden])')) && await d.evaluate(() => document.activeElement?.hasAttribute('data-bolt-valaszto')), 'gép: Esc bezárja, a fókusz a gombra kerül vissza');

  // Telefon
  const p = await page(b, tok, 402, 874);
  await p.goto(`${BASE}/admin`, { waitUntil: 'networkidle2' });
  await p.waitForSelector('[data-kartya]', { timeout: 60000 });
  await wait(600);
  const ph = await p.evaluate(() => {
    const vis = (q) => [...document.querySelectorAll(q)].filter(e => e.offsetParent || getComputedStyle(e).position === 'fixed');
    return {
      tabs: vis('nav[aria-label="Admin"] [data-ful]').filter(e => e.getBoundingClientRect().width > 0).sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left).map(e => e.getAttribute('data-ful')),
      sum: !!vis('[data-napi-osszegzes]').length, kpis: vis('[data-szam]').length,
      ma: document.querySelector('[data-szam="ma"]')?.innerText.replace(/\s+/g, ' ').trim() || '',
      maOver: (() => { const k = document.querySelector('[data-szam="ma"]'); return k ? k.scrollWidth > k.clientWidth + 1 : true; })(),
      cards: vis('section[aria-label="Ma"] [data-kartya]').map(c => c.innerText), later: vis('[data-kartya]').length,
      week: vis('[data-het]').length, aside: vis('[data-ma-oldalt]').length,
      wide: document.documentElement.scrollWidth,
    };
  });
  ok(ph.tabs.join() === 'esemenyek,foglalasok,levelek,checkin,tovabbiak', `telefon: alsó sáv a terv szerint (${ph.tabs.join(', ')})`);
  ok(ph.sum && ph.kpis === 3, 'telefon: napi összegzés és a három szám');
  ok(ph.ma === 'Szabad ma Debrecen tele Miskolc 5' && !ph.maOver, `telefon: szabad hely boltonként, kilógás nélkül (${ph.ma})`);
  ok(ph.cards.length === 2 && ph.later > 2 && /Teszt Liga/.test(ph.cards[0]) && /Kezdő este/.test(ph.cards[1]), `telefon: a mai kártyák a Ma részben, a többi nap alattuk (${ph.cards.length} + ${ph.later - ph.cards.length})`);
  ok(ph.week === 0 && ph.aside === 0, 'telefon: a hét rácsa és az oldalsáv nem jelenik meg');
  ok(ph.wide === 402, 'telefon: nincs vízszintes görgetés');
  const phH = await p.evaluate(() => document.documentElement.scrollHeight);
  await p.setViewport({ width: 402, height: phH });
  await wait(400);
  await p.screenshot({ path: `${SHOTS}kezdooldal-telefon.jpg`, quality: 70, captureBeyondViewport: false });
  await p.setViewport({ width: 402, height: 874 });
  await wait(300);

  // telefonos kereső: a nagyító a cím helyére nyitja
  await p.click('button[aria-label="Keresés"]');
  await wait(300);
  const s1 = await p.evaluate(() => ({ focus: document.activeElement?.getAttribute('aria-label'), title: !!document.querySelector('header b')?.offsetParent }));
  await p.keyboard.type('Céhes');
  await wait(400);
  const found = await p.evaluate(() => document.querySelector('main')?.innerText || '');
  ok(s1.focus === 'Keresés' && !s1.title && /1 találat/.test(found) && /Céhes este/.test(found), 'telefon: a kereső a felső sávban nyílik, és talál');

  // Továbbiak: a Telítettség innen érhető el telefonon
  await p.evaluate(() => document.querySelector('[data-ful="tovabbiak"]').click());
  await wait(400);
  ok(await p.evaluate(() => [...document.querySelectorAll('[data-eszkoz]')].some(e => /Napi telítettség/.test(e.textContent))), 'telefon: a Napi telítettség a Továbbiak fülön');
  console.log('  böngészőhibák:', [...d.errs, ...p.errs].join(' | ') || 'nincs');
  ok(![...d.errs, ...p.errs].length, 'nincs hiba a böngészőben');
} finally {
  await b.close(); await client.close(); summary();
}
