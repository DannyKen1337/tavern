// Verseny-emlékeztető (lib/eventReminder.js): a jelentkezés után az „Emlékeztess a verseny előtt” gomb a készüléket a jelentkezéshez
// köti; a leiratkozó oldalon, ahová az értesítés visz, link az eseményhez; az óránkénti futás csak a titokkal indul. Éles builden
// (a nyilvános service worker kell hozzá); a böngésző feliratkozása utánzat, valódi készülékre nem megy semmi. A küldés: unit teszt.
import { openDb, page, browser, ok, summary, wait, SHOTS, BASE } from './lib.mjs';

const { client, db } = await openDb();
const d = new Date(); d.setDate(d.getDate() + 3);
const ev = String((await db.collection('tournaments').insertOne({ name: 'Emlékeztetős kupa', date: `${d.toLocaleDateString('sv-SE')}T17:00`, category: 'Pokémon TCG', store: 'debrecen', max_players: 8, current_players: 0, queue_count: 0, is_open: true, createdAt: new Date() })).insertedId);
const device = { endpoint: 'https://fcm.googleapis.com/fcm/send/emlekezteto-teszt', keys: { p256dh: `B${'A'.repeat(86)}`, auth: 'a'.repeat(22) } };

const b = await browser();
try {
  const p = await page(b, null, 402, 874);
  await p.evaluateOnNewDocument((sub) => {
    Object.defineProperty(Navigator.prototype, 'standalone', { get: () => true, configurable: true });
    const perm = () => localStorage.getItem('t-engedely') || 'default';
    Object.defineProperty(Notification, 'permission', { get: perm, configurable: true });
    Notification.requestPermission = async () => { localStorage.setItem('t-engedely', 'granted'); return 'granted'; };
    const fake = { toJSON: () => sub, unsubscribe: async () => true };
    PushManager.prototype.getSubscription = async () => (localStorage.getItem('t-fel') ? fake : null);
    PushManager.prototype.subscribe = async () => { localStorage.setItem('t-fel', '1'); return fake; };
  }, device);
  await p.goto(`${BASE}/jelentkezes/${ev}`, { waitUntil: 'networkidle2', timeout: 240000 });
  await p.type('#reg-username', 'emlekezo');
  await p.type('#reg-name', 'Emlékező Emma');
  await p.type('#reg-email', 'emma@pelda.hu');
  for (const box of await p.$$('form input[type="checkbox"]')) await box.click();
  await p.evaluate(() => [...document.querySelectorAll('button')].find(x => x.type === 'submit')?.click());
  await p.waitForSelector('[data-emlekeztess]', { timeout: 20000 }).catch(() => {});
  ok(!!(await p.$('[data-emlekeztess]')), 'a jelentkezés után ott az „Emlékeztess a verseny előtt” gomb');
  ok(await p.$eval('[data-emlekeztess]', e => e.getBoundingClientRect().height >= 44 && e.getBoundingClientRect().right <= innerWidth), 'a gomb ujjal is jól nyomható, elfér');
  await p.screenshot({ path: `${SHOTS}emlekezteto-gomb.jpg`, quality: 70 });
  await p.click('[data-emlekeztess]');
  await p.waitForSelector('[data-emlekezteto="be"]', { timeout: 10000 }).catch(() => {});
  const reg = await db.collection('registrations').findOne({ tournamentId: ev, username: 'emlekezo' });
  ok(reg?.remindPush?.length === 1 && reg.remindPush[0].endpoint === device.endpoint, 'a készülék a jelentkezéshez kötődött');
  ok(!(await db.collection('public_push').findOne({ _id: device.endpoint })), 'a hírlevél-szerű értesítésekre nem iratkozott fel');
  await p.screenshot({ path: `${SHOTS}emlekezteto-kesz.jpg`, quality: 70 });

  // rossz tokennel nem
  const bad = await fetch(`${BASE}/api/ertesitesek`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'remind', token: 'x'.repeat(32), subscription: device }) });
  ok(bad.status === 404, 'ismeretlen jelentkezéshez nem köthető');

  // ahová az értesítés visz: a leiratkozó oldal, link az eseményhez
  await p.goto(`${BASE}/leiratkozas?token=${encodeURIComponent(reg.cancelToken)}`, { waitUntil: 'networkidle2' });
  ok(await p.$eval('[data-esemeny-link]', e => e.getAttribute('href')) === `/esemeny/${ev}`, 'a leiratkozó oldalon link az eseményhez („Mégis megyek”)');
  await p.screenshot({ path: `${SHOTS}emlekezteto-leiratkozas.jpg`, quality: 70 });

  // az óránkénti futás csak a titokkal
  ok((await fetch(`${BASE}/api/cron/emlekezteto`)).status === 401, 'az időzített futás titok nélkül nem indítható');
  await wait(200);
  console.log('  böngészőhibák:', p.errs.join(' | ') || 'nincs');
} finally {
  await b.close(); await client.close(); summary();
}
