// Az admin tetején nagy felhívás, ha új dolog vár (components/AdminAlerts.jsx): új asztalfoglalási kérés, új válasz a saját
// üzenetekre, új levél a postafiókban (jog szerint). A sor egész sora link a megfelelő helyre (44 px fölött), a „Később”
// elrejti, de egy újabb dolog újra megjeleníti. A levél megnyitása után már nem új (lib/inboxUnread.js). Telefonon is.
import { openDb, token, browser, page, ok, summary, wait, SHOTS, BASE } from './lib.mjs';

const { client, db } = await openDb();
const owner = (await db.collection('users').insertOne({ username: 'FelhivasTulaj', email: 'tulaj@pelda.hu', password: 'x', role: 'owner', lastSeenChangelog: '9999' })).insertedId;
const org = (await db.collection('users').insertOne({ username: 'SimaSzervezo', email: 'sz@pelda.hu', password: 'x', role: 'admin', features: [], allowedStores: ['debrecen'], lastSeenChangelog: '9999' })).insertedId;
const pad = (n) => String(n).padStart(2, '0');
const day = (o) => { const d = new Date(); d.setDate(d.getDate() + o); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
await db.collection('table_bookings').insertMany([
  { name: 'Foglaló Feri', email: 'feri@pelda.hu', phone: '+36301234567', store: 'debrecen', date: day(3), from: '16:00', to: '18:00', maxPeople: 4, status: 'pending', createdAt: new Date() },
  { name: 'Foglaló Fanni', email: 'fanni@pelda.hu', phone: '+36301234568', store: 'debrecen', date: day(4), from: '16:00', to: '18:00', maxPeople: 6, status: 'pending', createdAt: new Date() },
  { name: 'Régi Rezső', email: 'r@pelda.hu', phone: '+36301234569', store: 'debrecen', date: day(2), from: '16:00', to: '18:00', maxPeople: 2, status: 'accepted', createdAt: new Date() },
]);
await db.collection('message_threads').insertOne({ kind: 'registration', refId: 'x', toName: 'Kata', toEmail: 'k@pelda.hu', createdById: String(owner), createdBy: 'FelhivasTulaj', createdAt: new Date(), lastAt: new Date(), token: '0123456789abcdef01234567', unread: true, messages: [] });
await db.collection('inbox_mails').insertMany([
  { _id: '<uj1@teszt>', from: { name: 'Kérdező Kata', address: 'kata@pelda.hu' }, to: [], subject: 'Lesz Commander szombaton?', date: new Date(), storedAt: new Date(), text: 'Szia!', attachments: [] },
  { _id: '<regi@teszt>', from: { name: 'Régi', address: 'r@pelda.hu' }, to: [], subject: 'Régi levél', date: new Date('2026-11-01T10:00:00Z'), storedAt: new Date('2026-11-01T10:00:00Z'), text: 'régi', attachments: [] },
  { _id: '<valasz@teszt>', from: { name: 'Kata', address: 'k@pelda.hu' }, to: [], subject: 'Re: jelentkezés', date: new Date(), storedAt: new Date(), text: 'köszi', attachments: [], threadId: 'x' },
]);
const own = await token(owner, 'FelhivasTulaj', 'owner');
const read = (p) => p.evaluate(() => { const box = document.querySelector('[data-felhivas]'); if (!box) return null; return { title: box.querySelector('h2')?.textContent, rows: [...box.querySelectorAll('[data-felhivas-sor]')].map(a => ({ key: a.dataset.felhivasSor, text: a.textContent, href: a.getAttribute('href'), h: a.getBoundingClientRect().height })) }; });

const b = await browser();
try {
  const p = await page(b, own, 402, 874);
  await p.goto(`${BASE}/admin`, { waitUntil: 'networkidle2', timeout: 240000 });
  await p.waitForSelector('[data-felhivas]', { timeout: 60000 }).catch(() => {});
  const a = await read(p);
  ok(!!a && /4 új teendő/.test(a.title), `nagy felhívás az admin tetején (${a?.title})`);
  ok(a?.rows.map(r => r.key).join(',') === 'foglalas,uzenet,level', `sorok: foglalás, üzenet, levél (${a?.rows.map(r => r.key).join(',')})`);
  ok(/2 asztalfoglalási kérés vár döntésre/.test(a?.rows[0]?.text) && /1 új válasz az üzenetedre/.test(a?.rows[1]?.text) && /1 új levél/.test(a?.rows[2]?.text), 'a darabszámok: 2 foglalás (az elfogadott nem), 1 válasz, 1 levél (a régi és a szál válasza nem)');
  ok(a?.rows.every(r => r.h >= 44) && a.rows[1].href === '/admin/uzenetek' && a.rows[2].href === '/admin/levelek', 'az egész sor link, legalább 44 px');
  // az Események fülön a cím és a napi összegzés alatt, az áttekintés előtt (2026-12-09, a látványterv szerint)
  const top = await p.evaluate(() => { const r = document.querySelector('[data-felhivas]').getBoundingClientRect(); const sum = document.querySelector('[data-napi-osszegzes]').getBoundingClientRect(); const kpi = document.querySelector('[data-szamsor]').getBoundingClientRect(); return { ok: sum.bottom <= r.top && r.bottom <= kpi.top }; });
  ok(top.ok, 'a napi összegzés alatt, az események előtt');
  ok((await p.evaluate(() => document.documentElement.scrollWidth)) === 402, 'telefonon nincs vízszintes görgetés');
  await p.screenshot({ path: `${SHOTS}admin-felhivas-telefon.jpg`, quality: 60 });
  // telefonon (2026-12-08): a kártyán csak egy rövid sor (a nevek / a feladó), a részletek nem; az alsó sávban szám
  const ph = await p.evaluate(() => ({
    hint: document.querySelector('[data-felhivas-sor="foglalas"]')?.textContent || '', mailHint: document.querySelector('[data-felhivas-sor="level"]')?.textContent || '',
    details: [...document.querySelectorAll('[data-felhivas-foglalas], [data-felhivas-level]')].some(e => e.getBoundingClientRect().height > 0),
    tab: document.querySelector('[data-ful="foglalasok"] [data-ful-szam]')?.textContent, mailTab: document.querySelector('[data-ful="levelek"]')?.textContent || '',
  }));
  ok(/Foglaló Feri/.test(ph.hint) && /Foglaló Fanni/.test(ph.hint) && /Kérdező Kata/.test(ph.mailHint) && !ph.details, `telefonon rövid sor a nevekkel, részletek nélkül (${ph.hint})`);
  ok(ph.tab === '2' && /Levelek\s*1/.test(ph.mailTab), `az alsó sávban a Foglalások és a Levelek száma (${ph.tab}, ${ph.mailTab})`);

  // gépen (2026-12-08, a látványterv szerint): a kártyák egymás mellett, a foglalási kérések gombokkal, a levelek feladóval
  const dp = await page(b, own, 1440, 900);
  await dp.goto(`${BASE}/admin`, { waitUntil: 'networkidle2', timeout: 240000 });
  await dp.waitForSelector('[data-felhivas-foglalas]', { timeout: 60000 }).catch(() => {});
  const d = await dp.evaluate(() => {
    const box = (k) => document.querySelector(`[data-felhivas-kartya="${k}"]`)?.getBoundingClientRect();
    const f = box('foglalas'), l = box('level'), u = box('uzenet');
    const mail = document.querySelector('[data-felhivas-level]');
    return {
      side: !!f && !!l && !!u && Math.abs(f.top - l.top) < 2 && f.left < l.left && u.top >= Math.max(f.bottom, l.bottom) && u.width > f.width * 1.8,
      rows: [...document.querySelectorAll('[data-felhivas-foglalas]')].map(r => ({ text: r.textContent, ok: !!r.querySelector('[data-felhivas-elfogad]'), no: !!r.querySelector('[data-felhivas-elutasit]') })),
      mail: mail && { text: mail.textContent, href: mail.getAttribute('href') },
      sideMail: [...document.querySelectorAll('[data-oldalsav] a')].find(a => a.getAttribute('href') === '/admin/levelek')?.textContent || '',
      tab: document.querySelector('[data-ful="foglalasok"] [data-ful-szam]')?.textContent,
      phoneTab: (() => { const t = document.querySelector('[data-ful="levelek"]'); return !t || t.getBoundingClientRect().height === 0; })(),
    };
  });
  ok(d.side, 'gépen a két részletes kártya egymás mellett, a rövid alattuk teljes szélességben');
  ok(d.rows.length === 2 && d.rows.every(r => r.ok && r.no) && /Foglaló Feri.*4 fő/.test(d.rows[0].text) && /Tavern Debrecen/.test(d.rows[0].text), `a foglalási kérések a kártyán, Elfogadom / Elutasítom gombbal (${d.rows.map(r => r.text).join(' | ')})`);
  ok(!!d.mail && /Kérdező Kata/.test(d.mail.text) && /Lesz Commander szombaton\?/.test(d.mail.text) && d.mail.href === `/admin/levelek?level=${encodeURIComponent('<uj1@teszt>')}`, `az új levél feladóval, tárggyal, a levélre visz (${d.mail?.href})`);
  ok(/levelek\s*1/i.test(d.sideMail) && d.tab === '2' && d.phoneTab, `az oldalsávban a Levelek és a Foglalások száma (${d.sideMail}, ${d.tab})`);
  await dp.screenshot({ path: `${SHOTS}admin-felhivas-gep.jpg`, quality: 60 });
  // Elfogadom: ugyanaz a szerkeszthető levél nyílik, mint a Foglalások fülön; elküldve a kérés eltűnik a kártyáról
  await dp.click('[data-felhivas-foglalas] [data-felhivas-elfogad]');
  await dp.waitForSelector('[data-foglalas-kuld]', { visible: true, timeout: 15000 }).catch(() => {});
  ok(!!(await dp.$('[data-foglalas-level]')), 'az Elfogadom a döntés levelét nyitja');
  await dp.click('[data-foglalas-kuld]');
  for (let i = 0; i < 40 && (await dp.$$('[data-felhivas-foglalas]')).length !== 1; i++) await wait(250);
  const accepted = await db.collection('table_bookings').findOne({ name: 'Foglaló Feri' });
  ok(accepted?.status === 'accepted' && accepted.seats === 4 && (await dp.$$('[data-felhivas-foglalas]')).length === 1, `elfogadva a megadott létszámmal, a kártyán egy kérés maradt (${accepted?.status}, ${accepted?.seats})`);
  console.log('  gépi böngészőhibák:', dp.errs.join(' | ') || 'nincs');
  await dp.close();

  // a foglalás sora a Foglalások fülre visz (helyben), ott a foglalás sora nem kell
  await p.click('[data-felhivas-sor="foglalas"]');
  await wait(600);
  ok(/lap=foglalasok/.test(p.url()) && /Asztalfoglalások/.test(await p.evaluate(() => document.querySelector('main h1')?.textContent || '')), `a foglalás sora a Foglalások fülre visz (${p.url().replace(BASE, '')})`);
  ok(!(await p.$('[data-felhivas-sor="foglalas"]')) && !!(await p.$('[data-felhivas-sor="level"]')), 'a Foglalások fülön a foglalás sora nem, a többi igen');

  // Később: elrejti; újratöltve is rejtve, amíg nem jön újabb
  await p.goto(`${BASE}/admin`, { waitUntil: 'networkidle2' });
  await p.waitForSelector('[data-felhivas-kesobb]', { timeout: 30000 });
  await p.click('[data-felhivas-kesobb]');
  await wait(300);
  ok(!(await p.$('[data-felhivas]')), 'a „Később” elrejti');
  await p.reload({ waitUntil: 'networkidle2' });
  await wait(1500);
  ok(!(await p.$('[data-felhivas]')), 'újratöltve is rejtve marad (ugyanazok a teendők)');
  await db.collection('inbox_mails').insertOne({ _id: '<uj2@teszt>', from: { name: 'Új Ödön', address: 'o@pelda.hu' }, to: [], subject: 'Még egy kérdés', date: new Date(), storedAt: new Date(), text: 'Szia!', attachments: [] });
  await p.waitForSelector('[data-felhivas]', { timeout: 30000 }).catch(() => {});
  ok(/2 új levél/.test((await read(p))?.rows.find(r => r.key === 'level')?.text || ''), 'egy újabb levél (a háttérfrissítéssel) újra megjeleníti');

  // a levél megnyitása után már nem új; a listában jelölve volt
  const lp = await page(b, own, 1280, 900);
  await lp.goto(`${BASE}/admin/levelek`, { waitUntil: 'networkidle2' });
  await lp.waitForSelector('[data-level]', { timeout: 30000 });
  const marks = await lp.$$eval('[data-level]', els => els.filter(e => e.querySelector('[data-uj-level]')).map(e => e.dataset.level));
  ok(marks.sort().join(',') === '<uj1@teszt>,<uj2@teszt>', `a listában az új levelek jelölve (${marks.join(', ')})`);
  await lp.click('[data-level="<uj1@teszt>"]');
  await wait(1200);
  const after = await (await fetch(`${BASE}/api/admin-data`, { headers: { Cookie: `tavern_session=${own}` } })).json();
  ok(after.inbox?.unread === 1, `megnyitás után eggyel kevesebb új levél (${after.inbox?.unread})`);

  // megválaszolt levél senkinek nem új (2026-12-01)
  await db.collection('inbox_mails').updateOne({ _id: '<uj2@teszt>' }, { $push: { replies: { at: new Date(), by: 'masvalaki', to: 'o@pelda.hu', text: 'Szia!' } } });
  const answered = await (await fetch(`${BASE}/api/admin-data`, { headers: { Cookie: `tavern_session=${own}` } })).json();
  ok(answered.inbox?.unread === 0 && answered.inbox?.persistent === false, `a megválaszolt levél már nem új (${answered.inbox?.unread})`);

  // „nem rejthető el” (a tulajdonos kapcsolja be a fióknál): a levél sora a „Később” után is ott marad
  const mailer = (await db.collection('users').insertOne({ username: 'LevelesSzervezo', email: 'l@pelda.hu', password: 'x', role: 'admin', features: ['mailbox'], lastSeenChangelog: '9999' })).insertedId;
  const up = await page(b, own, 1280, 900);
  await up.goto(`${BASE}/admin/felhasznalok`, { waitUntil: 'networkidle2' });
  await up.waitForSelector('[data-levelfelhivas]', { timeout: 30000 }).catch(() => {});
  await up.evaluate(() => { const l = [...document.querySelectorAll('[data-levelfelhivas]')][0]; l?.querySelector('button[role="switch"], .ant-switch')?.click(); });
  await wait(1200);
  ok(!!(await db.collection('users').findOne({ _id: mailer }))?.mailAlertPersistent, 'a tulajdonos a Felhasználók oldalon bekapcsolja a levelezési joggal rendelkező fióknál');
  await db.collection('inbox_mails').insertOne({ _id: '<uj3@teszt>', from: { name: 'Harmadik', address: 'h@pelda.hu' }, to: [], subject: 'Harmadik kérdés', date: new Date(), storedAt: new Date(), text: 'Szia!', attachments: [] });
  const mp = await page(b, await token(mailer, 'LevelesSzervezo', 'admin'), 402, 874);
  await mp.goto(`${BASE}/admin`, { waitUntil: 'networkidle2' });
  await mp.waitForSelector('[data-felhivas]', { timeout: 30000 }).catch(() => {});
  ok(!!(await mp.$('[data-felhivas-sor="level"]')) && !(await mp.$('[data-felhivas-kesobb]')), 'nála a levél sora látszik, és nincs „Később” gomb (nem rejthető el)');
  await mp.reload({ waitUntil: 'networkidle2' });
  await wait(1500);
  ok(!!(await mp.$('[data-felhivas-sor="level"]')), 'újratöltve is ott van');
  // (nála két új levél van: az első és a harmadik; mindkettőt megnyitja)
  for (const id of ['<uj1@teszt>', '<uj3@teszt>']) await fetch(`${BASE}/api/inbox?id=${encodeURIComponent(id)}`, { headers: { Cookie: `tavern_session=${await token(mailer, 'LevelesSzervezo', 'admin')}` } });
  await mp.reload({ waitUntil: 'networkidle2' });
  await wait(1500);
  ok(!(await mp.$('[data-felhivas]')), 'miután megnyitotta az új leveleit, eltűnik');

  // jog nélkül: se foglalás, se levél sor (a saját üzenet válasza nélkül nincs felhívás)
  const sp = await page(b, await token(org, 'SimaSzervezo', 'admin'), 402, 874);
  await sp.goto(`${BASE}/admin`, { waitUntil: 'networkidle2' });
  await wait(1500);
  ok(!(await sp.$('[data-felhivas]')), 'jog nélküli szervezőnél nincs felhívás');
  console.log('  böngészőhibák:', [...p.errs, ...lp.errs, ...sp.errs].join(' | ') || 'nincs');
} finally {
  await b.close(); await client.close(); summary();
}
