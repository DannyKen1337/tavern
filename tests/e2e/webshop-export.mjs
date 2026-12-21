import { openDb, token, browser, page, ok, summary, wait, BASE } from './lib.mjs';

const { client, db } = await openDb();
const users = db.collection('users');
const owner = (await users.insertOne({ username: 'Tulaj', email: 'o@x.hu', password: 'x', role: 'owner', lastSeenChangelog: '9999' })).insertedId;
const misk = (await users.insertOne({ username: 'Miskolci', email: 'm@x.hu', password: 'x', role: 'admin', features: ['orders', 'preorders'], allowedStores: ['miskolc'], lastSeenChangelog: '9999' })).insertedId;
const liga = (await users.insertOne({ username: 'Ligas', email: 'l@x.hu', password: 'x', role: 'admin', features: ['leagues'], lastSeenChangelog: '9999' })).insertedId;
const tok = await token(owner, 'Tulaj', 'owner');
const miskTok = await token(misk, 'Miskolci', 'admin');
const ligaTok = await token(liga, 'Ligas', 'admin');

const products = db.collection('preorder_products');
const { insertedIds } = await products.insertMany([
  { name: 'Export booster box', category: 'Pokémon TCG', price: 10000, stock: 10, kind: 'stock', isOpen: true, shopEnabled: true, reservedStock: 0, weightGrams: 300, dimensions: { lengthCm: 20, widthCm: 10, heightCm: 5 }, createdAt: new Date() },
  { name: 'Ár nélküli termék', category: 'Pokémon TCG', price: null, stock: 5, kind: 'stock', isOpen: true, shopEnabled: false, reservedStock: 0, createdAt: new Date() },
  { name: 'Foglalt termék', category: 'Pokémon TCG', price: 5000, stock: 6, kind: 'stock', isOpen: true, shopEnabled: true, reservedStock: 2, createdAt: new Date() },
  { name: 'Csak debreceni', category: 'Pokémon TCG', price: 5000, stock: 6, kind: 'stock', isOpen: true, shopEnabled: true, reservedStock: 0, stores: ['debrecen'], createdAt: new Date() },
]);
const [box, noPrice, held, debOnly] = [0, 1, 2, 3].map(i => insertedIds[i]);
await db.collection('preorders').insertOne({ productId: String(held), name: 'Előrendelő', email: 'e@x.hu', quantity: 1, date: new Date() });

const mk = (n, extra) => ({ orderNumber: n, createdAt: new Date(), status: 'paid', paidAt: new Date(), totalHuf: 12700, items: [{ productId: String(box), name: 'Export booster box', unitPriceHuf: 5500, quantity: 2 }], shipping: { type: 'parcel_locker', store: 'debrecen', feeHuf: 1700, pointId: 'FOX123', address: null }, customer: { name: `Vevő ${n}`, email: `${n}@x.hu`, phone: '+36 30 123 4567', billingAddress: { postalCode: '4025', city: 'Debrecen', line1: 'Piac utca', line2: '', country: 'HU' } }, stripeSessionId: `cs_${n}`, stripePaymentIntentId: `pi_${n}`, ...extra });
await db.collection('orders').insertMany([
  mk('TV-E01', { customer: { name: '=HYPERLINK("http://x")', email: 'h@x.hu', phone: '+36 1' } }),
  mk('TV-E02', { shipping: { type: 'pickup', store: 'miskolc', feeHuf: 0 } }),
  mk('TV-E03', { status: 'pending_payment', paidAt: null }),
]);

const req = (url, cookie, init = {}) => fetch(`${BASE}${url}`, { ...init, headers: { ...(init.headers || {}), ...(cookie ? { Cookie: `tavern_session=${cookie}` } : {}) }, redirect: 'manual' });
const patch = (id, body, cookie, headers = {}) => req(`/api/admin-products/${id}/quick`, cookie, { method: 'PATCH', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Budapest', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

const b = await browser();
try {
  ok((await req('/api/admin-orders/export')).status === 401, 'export: belépés nélkül 401');
  ok((await req('/api/admin-orders/export', ligaTok)).status === 403, 'export: rendelés-jog nélkül 403');

  const csv = await req('/api/admin-orders/export?preset=accounting&format=csv', tok);
  const csvBytes = Buffer.from(await csv.arrayBuffer());
  const csvText = csvBytes.toString('utf8').replace(/^\uFEFF/, '');
  const disp = csv.headers.get('content-disposition') || '';
  ok(csv.status === 200 && new RegExp(`attachment; filename="tavern-rendelesek-konyveles-${today}\\.csv"`).test(disp), `könyvelési CSV: letöltés, fájlnév a mai nappal (${disp})`);
  ok(csvBytes.subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf])) && csvText.split('\r\n')[0].split(';').length > 15 && csv.headers.get('x-export-rows') === '3', 'UTF-8 BOM, pontosvesszős fejléc, mindhárom rendelés');
  ok(csvText.includes(`"'=HYPERLINK(""http://x"")"`) && !/;=HYPERLINK/.test(csvText), 'képletnek látszó név aposztróffal védve');
  ok(/TV-E01;[^\r\n]*;10000;2700;12700;1700;/.test(csvText) && csvText.includes('4025, Debrecen, Piac utca') && csvText.includes('pi_TV-E01'), 'nettó, áfa, bruttó, szállítási díj külön, számlázási cím, Stripe-azonosító');

  const pending = await (await req('/api/admin-orders/export?preset=accounting&format=csv&status=pending_payment', tok)).text();
  ok(pending.includes('TV-E03') && !pending.includes('TV-E01'), 'az állapotszűrő az exportra is érvényes');
  const future = await req(`/api/admin-orders/export?preset=accounting&format=csv&from=2099-01-01`, tok);
  ok(future.headers.get('x-export-rows') === '0', 'időszak: jövőbeli kezdőnappal üres');
  const todayOnly = await req(`/api/admin-orders/export?preset=accounting&format=csv&from=${today}&to=${today}`, tok);
  ok(todayOnly.headers.get('x-export-rows') === '3', 'időszak: a mai nap mindhármat tartalmazza');
  const listToday = await (await req(`/api/admin-orders?from=2099-01-01`, tok)).json();
  ok(listToday.total === 0 && listToday.counts.all === 0, 'a lista is szűr az időszakra (a számlálók is)');

  const mine = await (await req('/api/admin-orders/export?preset=accounting&format=csv', miskTok)).text();
  ok(mine.includes('TV-E02') && !mine.includes('TV-E01') && !mine.includes('TV-E03'), 'boltjogosultság: a miskolci szervező csak a miskolci rendelést kapja');
  const evil = await (await req('/api/admin-orders/export?preset=accounting&format=csv&store=debrecen', miskTok)).text();
  ok(!evil.includes('TV-E01'), 'más bolt kérése üres eredményt ad');

  const xlsx = await req('/api/admin-orders/export?preset=courier&format=xlsx', tok);
  const buf = Buffer.from(await xlsx.arrayBuffer());
  ok(xlsx.status === 200 && /spreadsheetml/.test(xlsx.headers.get('content-type') || '') && buf.subarray(0, 2).toString() === 'PK' && /futar-\d{4}-\d{2}-\d{2}\.xlsx/.test(xlsx.headers.get('content-disposition') || ''), 'futár Excel: valódi xlsx, futár fájlnév');
  const courier = await (await req('/api/admin-orders/export?preset=courier&format=csv', tok)).text();
  ok(/TV-E01;Csomagautomata;Tavern Debrecen;FOX123;[^\r\n]*;600;Legnagyobb tétel: 20 × 10 × 5 cm;Fizetve/.test(courier), 'futár CSV: automata-azonosító, összsúly a termékekből, csomagméret, fizetés');

  const logs = await db.collection('audit_logs').find({ action: 'RENDELÉS EXPORT' }).toArray();
  const last = logs.find(l => l.preset === 'courier' && l.format === 'csv');
  ok(logs.length >= 8 && last?.rows === 3 && last.adminName === 'Tulaj' && 'from' in (last.filters || {}), `minden export naplózva (${logs.length}), szűrőkkel és sorszámmal`);

  ok((await patch(box, { stock: 3 })).status === 401, 'gyors szerkesztés: belépés nélkül 401');
  ok((await patch(box, { stock: 3 }, ligaTok)).status === 403, 'gyors szerkesztés: termékjog nélkül 403');
  const extra = await patch(box, { stock: 3, price: 1 }, tok);
  ok(extra.status === 400 && (await products.findOne({ _id: box })).price === 10000, 'más mező (ár) nem küldhető, semmi nem változik');
  ok((await patch(box, { isOpen: 'false' }, tok)).status === 400, 'a kapcsoló csak igaz/hamis lehet');
  ok((await patch(debOnly, { stock: 1 }, miskTok)).status === 404 && (await products.findOne({ _id: debOnly })).stock === 6, 'boltszűrés: a miskolci szervező a csak debreceni terméket nem írhatja át');
  ok((await patch(box, { stock: 7 }, miskTok)).status === 200, 'a minden boltban árult terméket a miskolci szervező is átírhatja');
  ok((await patch(noPrice, { shopEnabled: true }, tok)).status === 409, 'ár nélkül nem kapcsolható be az online fizetés');
  const low = await patch(held, { stock: 2 }, tok);
  ok(low.status === 409 && /3 darab/.test((await low.json()).error), 'a foglalt és előrendelt darab (2 + 1) alá nem mehet a készlet');
  ok((await patch(held, { stock: 3 }, tok)).status === 200, 'pont a foglalt darabszámra mehet');
  const cross = await patch(box, { stock: 1 }, tok, { Origin: 'https://evil.example' });
  ok(cross.status === 403 && (await products.findOne({ _id: box })).stock === 7, 'idegen oldalról érkező kérés elutasítva (CSRF)');
  ok(await db.collection('audit_logs').countDocuments({ action: 'WEBSHOP GYORS SZERKESZTÉS' }) === 2, 'a sikeres gyors szerkesztések naplózva');

  const a = await page(b, tok, 1280, 900);
  await a.goto(`${BASE}/admin/webshop`, { waitUntil: 'networkidle2', timeout: 240000 });
  await a.waitForSelector('[data-rendeles-kartya]', { timeout: 60000 });
  await a.click('[data-export-gomb]');
  await a.waitForSelector('.ant-dropdown-menu', { visible: true, timeout: 5000 });
  const menu = await a.evaluate(() => document.querySelector('.ant-dropdown-menu').innerText);
  ok(/Könyvelésnek/.test(menu) && /Futárnak/.test(menu), 'Exportálás menü: Könyvelésnek és Futárnak');
  const menuBg = await a.evaluate(() => getComputedStyle(document.querySelector('.ant-dropdown-menu')).backgroundColor);
  ok(menuBg === 'rgb(255, 255, 255)', `a lenyíló is világos (${menuBg})`);
  const [resp] = await Promise.all([
    a.waitForResponse(r => r.url().includes('/api/admin-orders/export'), { timeout: 15000 }),
    a.evaluate(() => document.querySelector('[data-export="accounting:csv"]')?.click()),
  ]);
  await wait(500);
  ok(resp.status() === 200 && /preset=accounting/.test(resp.url()) && /format=csv/.test(resp.url()), 'a menüpont a könyvelési CSV-t kéri');
  ok(/3 rendelés letöltve/.test(await a.evaluate(() => document.querySelector('.ant-message')?.innerText || '')), 'visszajelzés: „3 rendelés letöltve”');
  await a.click('[data-rendeles-ful="pending"]');
  await wait(800);
  const [resp2] = await Promise.all([
    a.waitForResponse(r => r.url().includes('/api/admin-orders/export'), { timeout: 15000 }),
    (async () => { await a.click('[data-export-gomb]'); await a.waitForSelector('[data-export="courier:xlsx"]', { visible: true, timeout: 5000 }); await a.click('[data-export="courier:xlsx"]'); })(),
  ]);
  ok(/status=pending_payment/.test(resp2.url()) && /preset=courier/.test(resp2.url()), 'az aktív fül szűrője az exportba is bekerül');
  await a.type('[data-rendeles-kereses] input', 'nincs ilyen');
  await a.keyboard.press('Enter');
  await a.waitForSelector('[data-rendeles-ures]', { timeout: 10000 });
  ok(await a.$eval('[data-export-gomb]', e => e.disabled), 'üres találatnál az Exportálás nem nyomható');

  await a.click('[data-webshop-ful="termekek"]');
  await a.waitForSelector('[data-gyors-keszlet]', { timeout: 30000 });
  await a.click(`[data-gyors-keszlet="${box}"]`);
  await a.waitForSelector('[data-gyors-keszlet-mezo]', { visible: true, timeout: 5000 });
  ok(!(await a.$('[data-termek-szerkeszto]')), 'a készletre kattintva helyben szerkeszthető, a szerkesztő nem nyílik meg');
  await a.click('[data-gyors-keszlet-mezo]', { clickCount: 3 });
  await a.keyboard.type('12');
  await a.keyboard.press('Enter');
  await wait(900);
  ok((await products.findOne({ _id: box })).stock === 12 && /12 szabad/.test(await a.$eval(`[data-gyors-keszlet="${box}"]`, e => e.innerText)), 'Enter: a készlet mentve, a lista frissült');
  await a.click(`[data-gyors-keszlet="${held}"]`);
  await a.waitForSelector('[data-gyors-keszlet-mezo]', { visible: true, timeout: 5000 });
  await a.click('[data-gyors-keszlet-mezo]', { clickCount: 3 });
  await a.keyboard.type('1');
  await a.click('[data-gyors-keszlet-mentes]');
  await a.waitForSelector('[data-gyors-keszlet-hiba]', { timeout: 5000 }).catch(() => {});
  ok(/3 darab/.test(await a.evaluate(() => document.querySelector('[data-gyors-keszlet-hiba]')?.innerText || '')) && (await products.findOne({ _id: held })).stock === 3, 'túl kevés készletnél a hiba a mező alatt, semmi nem változik');
  await a.keyboard.press('Escape');
  await wait(300);
  ok(!(await a.$('[data-gyors-keszlet-mezo]')), 'Esc: a szerkesztés bezárul');
  const rows = await a.$$eval('[data-webshop-termek]', els => els.map(e => e.innerText.split('\n')[0]));
  const noPriceRow = rows.findIndex(t => t.includes('Ár nélküli termék'));
  await (await a.$$('[data-gyors-kapcsolo="shopEnabled"]'))[noPriceRow].click();
  await wait(900);
  ok((await products.findOne({ _id: noPrice })).shopEnabled === false && /előbb add meg az árat/.test(await a.evaluate(() => document.querySelector('.ant-message')?.innerText || '')), 'ár nélkül az online fizetés kapcsoló hibát jelez, nem kapcsol be');

  const m = await page(b, tok, 402, 874);
  await m.goto(`${BASE}/admin/webshop?nezet=termekek`, { waitUntil: 'networkidle2', timeout: 120000 });
  await m.waitForSelector('[data-gyors-kapcsolo]', { timeout: 30000 });
  const tap = await m.$eval('[data-gyors-keszlet]', e => e.getBoundingClientRect().height);
  ok(tap >= 44 && (await m.$$('[data-gyors-kapcsolo]')).length >= 8, `telefonon is: készlet gomb (${tap} px) és két kapcsoló kártyánként`);
  await m.goto(`${BASE}/admin/webshop`, { waitUntil: 'networkidle2' });
  await m.waitForSelector('[data-export-gomb]', { timeout: 30000 });
  const w = await m.$eval('[data-export-gomb]', e => e.getBoundingClientRect().width);
  ok(w > 300, `telefonon az Exportálás gomb teljes szélességű (${Math.round(w)} px)`);
} finally {
  await b.close();
  await client.close();
}
summary();
