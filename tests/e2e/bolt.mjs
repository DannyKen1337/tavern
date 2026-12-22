import { openDb, browser, page, ok, summary, wait, BASE } from './lib.mjs';

const { client, db } = await openDb();
const now = Date.now();
const add = async (doc, i) => (await db.collection('preorder_products').insertOne({ isOpen: true, shopEnabled: true, reservedStock: 0, createdAt: new Date(now - i * 1000), ...doc })).insertedId;
const box = await add({ name: 'Bolt Booster Box', category: 'Pokémon TCG', price: 45990, stock: 5, kind: 'stock', perPersonLimit: 2, stores: ['debrecen'] }, 1);
const lorcana = await add({ name: 'Bolt Lorcana előrendelés', category: 'Disney Lorcana', price: 12990, stock: null, kind: 'preorder', stores: [] }, 2);
const soldOut = await add({ name: 'Elfogyott pakli', category: 'Pokémon TCG', price: 5990, stock: 0, kind: 'stock', stores: [] }, 3);
const etb = await add({ name: 'Kevés ETB', category: 'Pokémon TCG', price: 21990, stock: 2, kind: 'stock', stores: [], description: 'Elite Trainer Box kilenc boosterrel.', images: ['/jatekok/pokemon.png', '/jatekok/lorcana.png'] }, 4);
const hiddenId = await add({ name: 'Rejtett termék', category: 'Pokémon TCG', price: 1000, stock: 3, shopEnabled: false }, 5);
const count = (p) => p.$$eval('[data-termekkartya]', els => els.length);
const text = (p, sel) => p.$eval(sel, e => e.innerText).catch(() => '');

const b = await browser();
try {
  const ph = await page(b, null, 402, 874);
  await ph.goto(`${BASE}/webshop`, { waitUntil: 'networkidle2', timeout: 240000 });
  await ph.waitForSelector('[data-termekkartya]', { timeout: 60000 });
  ok(await count(ph) === 4 && !(await ph.$eval('body', e => e.innerText.includes('Rejtett termék'))), 'lista: a 4 online rendelhető termék, a rejtett nem látszik');
  const badges = await text(ph, `[data-termekkartya="${etb}"]`);
  ok(/Készletről/.test(badges) && /Már csak 2 db/.test(badges) && /21\s990\sFt/.test(badges), `kártya: típus, „kevés maradt” jelzés és tagolt ár (${badges.replace(/\n/g, ' | ')})`);
  ok(!(await ph.$(`[data-termekkartya="${soldOut}"] [data-kosarba]`)) && /Szólj, ha újra van/.test(await text(ph, `[data-termekkartya="${soldOut}"] [data-ujra-van]`)), 'az elfogyott terméknél kosár helyett „Szólj, ha újra van”');
  ok(await ph.$$eval('[data-termekkartya]', els => els.at(-1).dataset.termekkartya) === String(soldOut), 'az elfogyott termék a lista végén');

  await ph.click('[data-szuro="keszleten"]'); await wait(300);
  ok(await count(ph) === 2, `„Készleten”: a készletes, nem elfogyott termékek (${await count(ph)})`);
  await ph.click('[data-szuro="elorendeles"]'); await wait(300);
  ok(await count(ph) === 1 && !!(await ph.$(`[data-termekkartya="${lorcana}"]`)) && await ph.$eval('[data-szuro="keszleten"]', e => e.getAttribute('aria-checked')) === 'false', '„Előrendelés”: csak az előrendelhető, a „Készleten” kikapcsol');
  await ph.click('[data-szuro="mind"]'); await wait(300);
  await ph.select('[data-szuro-bolt]', 'miskolc'); await wait(300);
  ok(await count(ph) === 3 && !(await ph.$(`[data-termekkartya="${box}"]`)), 'átvétel szerinti szűrés: a csak Debrecenben átvehető kimarad');
  await ph.select('[data-szuro-jatek]', 'Disney Lorcana'); await wait(300);
  ok(await count(ph) === 1 && !!(await ph.$('[data-szurok-torlese]')), 'játék szerinti szűrés, „Szűrők törlése” link');
  ok(new URL(ph.url()).pathname === '/webshop/lorcana' && await text(ph, '[data-bolt-cim]') === 'Disney Lorcana', `a játék kiválasztásakor a cím is vált (${new URL(ph.url()).pathname})`);
  await ph.click('[data-szurok-torlese]'); await wait(300);
  ok(await count(ph) === 4 && new URL(ph.url()).pathname === '/webshop', 'a szűrők törlése után újra minden termék látszik, a cím /webshop');
  const etbHref = await ph.$eval(`[data-termekkartya="${etb}"] a[href^="/webshop/"]`, a => a.getAttribute('href'));
  ok(etbHref === '/webshop/pokemon/keves-etb', `a termék linkje a nevéből készül, a játék alatt (${etbHref})`);
  await ph.select('[data-rendezes]', 'price-asc'); await wait(300);
  const sorted = await ph.$$eval('[data-termekkartya]', els => els.map(e => ({ id: e.dataset.termekkartya, price: Number(e.querySelector('[data-ar]').innerText.replace(/\D/g, '')) })));
  const inStock = sorted.slice(0, -1).map(x => x.price);
  ok(sorted.at(-1).id === String(soldOut) && inStock.every((v, i) => i === 0 || inStock[i - 1] <= v), 'rendezés ár szerint növekvőben: a legolcsóbb elöl, az elfogyott hátul');
  await ph.select('[data-rendezes]', 'new'); await wait(300);
  const layout = await ph.evaluate(() => {
    const seg = document.querySelector('[data-szuro="mind"]').getBoundingClientRect();
    const sel = document.querySelector('[data-szuro-bolt]').getBoundingClientRect();
    const card = document.querySelector('[data-termekkartya]');
    return { seg: seg.height, sel: sel.height, page: document.documentElement.scrollWidth, border: getComputedStyle(card).borderTopWidth };
  });
  ok(layout.seg >= 44 && layout.sel >= 44 && layout.page <= 402 && layout.border === '1px', `szűrők érinthető méretben, a kártyának kerete van, nincs kilógás (${JSON.stringify(layout)})`);

  const btn = `[data-termekkartya="${box}"] [data-kosarba]`;
  const h = await ph.$eval(btn, e => e.getBoundingClientRect().height);
  ok(h >= 44, `a „Kosárba” gomb jól érinthető (${Math.round(h)} px)`);
  await ph.click(btn); await wait(300);
  ok(await text(ph, '[data-kosar-szam]') === '1' && !!(await ph.$(`[data-termekkartya="${box}"] [data-darab]`)), 'kosárba téve: a fejlécben 1, a gomb helyén léptető');
  await wait(700);
  await ph.click(`[data-termekkartya="${box}"] [data-leptet="+"]`); await wait(700);
  ok(await text(ph, `[data-termekkartya="${box}"] [data-darab]`) === '2 db' && await ph.$eval(`[data-termekkartya="${box}"] [data-leptet="+"]`, e => e.disabled), 'a léptető a 2 db/fő limitnél megáll');
  const stored = await ph.evaluate(() => JSON.parse(localStorage.getItem('tavern_kosar') || '[]'));
  ok(stored.length === 1 && Object.keys(stored[0]).sort().join() === 'productId,quantity', 'a kosárban csak termékazonosító és darabszám van');

  await ph.goto(`${BASE}/bolt/${etb}`, { waitUntil: 'networkidle2' });
  await ph.waitForSelector('[data-vasarlas]', { timeout: 60000 });
  ok(new URL(ph.url()).pathname === '/webshop/pokemon/keves-etb', `a régi /bolt/<azonosító> link a termék új címére visz (${new URL(ph.url()).pathname})`);
  const bar = await ph.$eval('[data-vasarlas]', e => ({ pos: getComputedStyle(e).position, bottom: Math.round(e.getBoundingClientRect().bottom) }));
  ok(bar.pos === 'fixed' && Math.abs(bar.bottom - 874) <= 2, `telefonon a vásárlás sávja alul ragad (${bar.pos}, alja ${bar.bottom}px)`);
  ok(await text(ph, '[data-galeria-szam]') === '1 / 2', 'galéria: „1 / 2” számláló');
  await ph.click('[data-galeria-kep]');
  await ph.waitForSelector('[data-nagyitas]', { timeout: 5000 }).catch(() => {});
  const zoomed = !!(await ph.$('[data-nagyitas]'));
  await ph.keyboard.press('Escape'); await wait(300);
  ok(zoomed && !(await ph.$('[data-nagyitas]')), 'a kép nagyítható, Esc-re bezárul');
  await ph.click('[data-kosarba-teszem]');
  await ph.waitForSelector('[data-toast]', { timeout: 5000 }).catch(() => {});
  ok(/Kosárba tettük: 1 db/.test(await text(ph, '[data-toast]')) && !!(await ph.$('[data-kosar-megnyitas]')), 'visszajelzés és a kosár megnyitásának felajánlása');
  ok(await text(ph, '[data-kosar-szam]') === '3', 'a fejléc darabszáma 3');

  const html = await (await fetch(`${BASE}/webshop/pokemon/keves-etb`)).text();
  ok(/<title>Kevés ETB – 21\s990\sFt \| Tavern<\/title>/.test(html) && /property="og:image" content="[^"]*\/jatekok\/pokemon\.png"/.test(html), 'terméklap: saját cím és megosztási kép');
  ok(/rel="canonical" href="[^"]*\/webshop\/pokemon\/keves-etb"/.test(html), 'a terméklap kanonikus címe a nevesített link');
  const missing = await fetch(`${BASE}/webshop/pokemon/nincs-ilyen-termek`);
  ok(missing.status === 404, `nem létező termék: 404 (${missing.status})`);
  const hidden = await fetch(`${BASE}/webshop/pokemon/rejtett-termek`);
  ok(hidden.status === 404, `rejtett termék: 404 (${hidden.status})`);
  const noGame = await fetch(`${BASE}/webshop/nincs-ilyen-jatek`, { redirect: 'manual' });
  ok([307, 308].includes(noGame.status) && /\/webshop$/.test(noGame.headers.get('location') || ''), `ismeretlen játék (pl. a régi webshop címe): a webshop főoldalára visz (${noGame.status})`);
  const upper = await fetch(`${BASE}/webshop/MTG`, { redirect: 'manual' });
  ok([307, 308].includes(upper.status) && /\/webshop\/mtg$/.test(upper.headers.get('location') || ''), `a nagybetűs /webshop/MTG a /webshop/mtg címre visz (${upper.status})`);
  const oldList = await fetch(`${BASE}/bolt`, { redirect: 'manual' });
  ok([307, 308].includes(oldList.status) && /\/webshop$/.test(oldList.headers.get('location') || ''), `a régi /bolt a /webshop címre visz (${oldList.status})`);
  const gamePage = await (await fetch(`${BASE}/webshop/pokemon`)).text();
  ok(/<title>Pokémon TCG – Webshop – Tavern<\/title>/.test(gamePage) && /data-termekkartya/.test(gamePage) && !/Bolt Lorcana előrendelés/.test(gamePage.replace(/<script[\s\S]*?<\/script>/g, '')), 'a játék oldala: saját cím, csak a játék termékei');

  await ph.click('[data-kosar-megnyitas]');
  await ph.waitForSelector('[data-kosar-sor]', { timeout: 60000 });
  ok(await ph.$$eval('[data-kosar-sor]', e => e.length) === 2 && /113\s970\sFt/.test(await text(ph, '[data-vegosszeg]')), `kosár: 2 tétel, végösszeg 113 970 Ft (${await text(ph, '[data-vegosszeg]')})`);
  await ph.type('#kosar-nev', 'Teszt Vevő');
  await ph.type('#kosar-email', 'vevo@example.com');
  await ph.type('#kosar-tel', '+36301234567');
  await ph.click('[data-fizetes]'); await wait(400);
  ok(/fogadd el az ÁSZF-et/.test(await text(ph, '[data-penztar]')), 'ÁSZF nélkül nem indul a fizetés');
  await ph.click('[data-aszf]');
  await wait(1600);
  await Promise.all([ph.waitForNavigation({ waitUntil: 'networkidle2', timeout: 60000 }).catch(() => {}), ph.click('[data-fizetes]')]);
  await ph.waitForSelector('[data-rendeles-allapot]', { timeout: 60000 }).catch(() => {});
  ok(await ph.$eval('[data-rendeles-allapot]', e => e.dataset.rendelesAllapot).catch(() => '') === 'paid', 'próbafizetés után a köszönő oldal: fizetve');
  await wait(500);
  ok(await ph.evaluate(() => localStorage.getItem('tavern_kosar')) === '[]', 'fizetés után a kosár kiürül');
  const order = await db.collection('orders').findOne({ 'customer.email': 'vevo@example.com' });
  ok(order?.totalHuf === 113970 && order.shipping?.store === 'debrecen' && order.items?.length === 2, `a rendelés a szerveren: 113 970 Ft, átvétel Debrecenben (${order?.totalHuf})`);
  const left = await db.collection('preorder_products').findOne({ _id: box });
  ok(left.stock === 3 && left.reservedStock === 0, `a készlet levonva (${left.stock})`);

  const pc = await page(b, null, 1280, 900);
  await pc.goto(`${BASE}/webshop/pokemon/keves-etb`, { waitUntil: 'networkidle2' });
  await pc.waitForSelector('[data-vasarlas]', { timeout: 60000 });
  ok(await pc.$eval('[data-vasarlas]', e => getComputedStyle(e).position) !== 'fixed' && (await pc.$$('[data-galeria-belyeg]')).length === 2, 'gépen: a vásárlás a termékadatok alatt, bélyegképek a galéria alatt');
  console.log('  böngészőhibák:', [...ph.errs, ...pc.errs].join(' | ') || 'nincs');
} finally {
  await b.close(); await client.close(); summary();
}
