// Közös rész a gombok*.mjs tesztekhez. Minden gomb és kattintás (2026-12-01, a felhasználó kérése: „minden gomb és kattintás jó hivatkozást hozzon be”).
// Az oldalakon (látogatóként, tulajdonosként, telefonon is) sorra rákattint minden látható gombra, fülre, menüpontra és
// belső linkre. Ha a kattintás máshová visz (vagy új lapot nyit), a cél oldalnak működnie kell (nem 404, nem hibás
// válasz), egy linknél pontosan oda kell vinnie, ahová a linkje mutat, és közben nem lehet JavaScript-hiba.
// Biztonság: a teszt alatt a módosító kérések (POST, PUT, DELETE…) nem mennek ki (a böngésző megszakítja), így a
// kattintgatás semmit nem ment, nem töröl, és nem küld levelet. A kijelentkezést kihagyja, külső linkre nem kattint
// (azokat a linkek teszt nézi: tests/e2e/linkek.mjs). A felugró ablakokat (antd Modal, Popconfirm) Escape-pel bezárja,
// a bennük lévő megerősítő gombokat nem nyomja meg.
import { openDb, token, page, ok, wait, browser, BASE } from './lib.mjs';

const PER_PAGE = 45;
const T0 = Date.now();
export const { client, db } = await openDb();
const pad = (n) => String(n).padStart(2, '0');
const day = (o) => { const d = new Date(); d.setDate(d.getDate() + o); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const owner = (await db.collection('users').insertOne({ username: 'GombTulaj', email: 'gt@pelda.hu', password: 'x', role: 'owner', lastSeenChangelog: '9999' })).insertedId;
export const evIds = (await db.collection('tournaments').insertMany([
  { name: 'Gomb Teszt Verseny', date: `${day(2)}T17:00`, category: 'Pokémon TCG', store: 'debrecen', max_players: 16, current_players: 1, is_open: true, description: 'Gyere el!', createdAt: new Date() },
  { name: 'Gomb Teszt Megjelenés', date: `${day(3)}T18:00`, category: 'One Piece Card Game', store: 'jatekceh', eventType: 'release', max_players: 30, current_players: 0, is_open: true, createdAt: new Date() },
  { name: 'Gomb Teszt Külső', date: `${day(4)}T16:00`, category: 'Riftbound', store: 'miskolc', max_players: 12, current_players: 0, is_open: true, external_url: 'https://example.com/nevezes', createdAt: new Date() },
])).insertedIds;
await db.collection('registrations').insertOne({ tournamentId: String(evIds[0]), name: 'Jelentkező Jani', email: 'jani@pelda.hu', status: 'registered', createdAt: new Date() });
await db.collection('leagues').insertOne({ category: 'Pokémon TCG', name: 'Pokémon Liga', slug: 'pokemon-liga', published: { at: new Date(), rows: [{ playerId: 'p1', nickname: 'K. Levente', rank: 1, points: 30, delta: 0 }] }, createdAt: new Date() });
await db.collection('preorder_products').insertOne({ name: 'Gomb teszt doboz', category: 'Pokémon TCG', price: 19990, isOpen: true, createdAt: new Date() });
export const postId = String((await db.collection('website_posts_live').insertOne({ title: 'Gomb teszt hír', text: 'Szombaton verseny!', date: new Date(), published: true, createdAt: new Date() })).insertedId);
await db.collection('table_bookings').insertOne({ name: 'Foglaló Feri', email: 'feri@pelda.hu', phone: '+36301234567', store: 'debrecen', date: day(3), from: '16:00', to: '18:00', maxPeople: 4, status: 'pending', createdAt: new Date() });
await db.collection('inbox_mails').insertOne({ _id: '<gomb1@teszt>', from: { name: 'Kérdező Kata', address: 'kata@pelda.hu' }, to: [], subject: 'Kérdés', date: new Date(), storedAt: new Date(), text: 'Szia!', attachments: [] });
// több adat, hogy az admin oldalak gombjai (sorok, szerkesztés, szűrők) is előjöjjenek
const prodId = (await db.collection('preorder_products').findOne({}))._id;
await db.collection('preorders').insertMany([
  { productId: String(prodId), name: 'Szabó Csilla', email: 'csilla@pelda.hu', phone: '+36 30 555 1234', quantity: 1, store: 'debrecen', date: new Date() },
  { productId: String(prodId), name: 'Elő Ede', email: 'ede@pelda.hu', phone: '+36 30 999 9999', quantity: 2, store: 'jatekceh', date: new Date() },
]);
await db.collection('registrations').insertMany([
  { tournamentId: String(evIds[0]), name: 'Kovács Kata', email: 'kata@pelda.hu', status: 'registered', createdAt: new Date() },
  { tournamentId: String(evIds[1]), name: 'Nagy Péter', email: 'peter@pelda.hu', status: 'registered', createdAt: new Date() },
]);
await db.collection('message_threads').insertOne({ kind: 'registration', refId: String(evIds[0]), toName: 'Jelentkező Jani', toEmail: 'jani@pelda.hu', createdById: 'x', createdBy: 'GombTulaj', createdAt: new Date(), lastAt: new Date(), token: '0123456789abcdef01234567', unread: true, messages: [{ from: 'staff', by: 'GombTulaj', text: 'Szia! Jössz szombaton?', at: new Date() }, { from: 'guest', text: 'Igen!', at: new Date() }] });
await db.collection('audit_logs').insertMany([{ adminName: 'GombTulaj', action: 'ESEMÉNY', details: 'Gomb Teszt Verseny létrehozva', date: new Date() }, { adminName: 'GombTulaj', action: 'FIÓK', details: 'próba', date: new Date() }]);
await db.collection('users').insertMany([
  { username: 'Szervezo1', email: 'sz1@pelda.hu', password: 'x', role: 'admin', features: ['mailbox'], allowedStores: ['debrecen'], lastSeenChangelog: '9999' },
  { username: 'Szervezo2', email: 'sz2@pelda.hu', password: 'x', role: 'admin', features: [], allowedStores: ['miskolc'], lastSeenChangelog: '9999' },
]);
await db.collection('inbox_mails').insertOne({ _id: '<gomb2@teszt>', from: { name: 'Vevő Vilma', address: 'vilma@pelda.hu' }, to: [], subject: 'Előrendelés', date: new Date(), storedAt: new Date(), text: 'Megjött a doboz?', attachments: [], replies: [{ at: new Date(), by: 'GombTulaj', to: 'vilma@pelda.hu', text: 'Igen!' }] });
const ligaId = String((await db.collection('leagues').findOne({}))._id);
await db.collection('league_players').insertMany(['Levente', 'Bianka', 'Ádám'].map(n => ({ leagueId: ligaId, nickname: n, eventIds: [], createdAt: new Date() })));
export const ownTok = await token(owner, 'GombTulaj', 'owner');

export const PUBLIC = ['/', '/hirek', `/hirek/${postId}`, '/galeria', '/naptar', '/naptar?nezet=lista', '/elorendeles', '/asztalfoglalas', '/liga', '/liga/pokemon-liga', '/pokemon/prerelease-debrecen', '/pokemon/prerelease-miskolc',
  `/esemeny/${evIds[0]}`, `/jelentkezes/${evIds[0]}`, '/aszf'];
export const ADMIN = ['/admin', '/admin?lap=foglalasok', '/admin?lap=tovabbiak', '/admin/checkin', '/admin/elorendeles', '/admin/felhasznalok', '/admin/generator',
  '/admin/jatekosok', '/admin/levelek', '/admin/liga', '/admin/prerelease', '/admin/rendszer', '/admin/statisztika', '/admin/telitettseg', '/admin/uzenetek', '/weblapteszt/admin'];
export const PHONE = ['/', '/naptar', '/admin'];
// a fejlesztői szerver zaja, és a szándékosan megszakított módosító kérések következménye
const NOISE = /Failed to fetch|NetworkError|net::ERR_FAILED|aborted|Load failed|ResizeObserver loop/i;
const SKIP_TEXT = /Kijelentkez/i;

const pageStatus = new Map();
const statusOf = (url) => {
  if (!pageStatus.has(url)) pageStatus.set(url, fetch(url, { headers: { Cookie: `tavern_session=${ownTok}` } }).then(async r => { await r.arrayBuffer(); return { status: r.status, final: r.url }; }).catch(e => ({ status: `hiba: ${e.message}` })));
  return pageStatus.get(url);
};
const short = (u) => u.replace(BASE, '') || '/';

async function setup(b, cookie, w, h) {
  const p = await page(b, cookie, w, h);
  await p.setRequestInterception(true);
  p.on('request', r => {
    const u = r.url();
    if (!u.startsWith(BASE) && !u.startsWith('data:') && !u.startsWith('blob:')) return r.abort(); // külső oldal: nem kérjük le
    if (r.method() !== 'GET' && r.method() !== 'HEAD' && r.method() !== 'OPTIONS') return r.abort(); // semmi nem módosul
    r.continue();
  });
  const cdp = await p.createCDPSession();
  await cdp.send('Browser.setDownloadBehavior', { behavior: 'deny' }).catch(() => {});
  return p;
}

// a kattintható elemek „aláírása”: ugyanazt (pl. a sok egyforma kártyát) csak egyszer nyomjuk meg
const COLLECT = () => {
  const inLayer = (e) => e.closest('.ant-modal-root, .ant-modal-wrap, .ant-popover, .ant-dropdown, .ant-drawer, .ant-picker-dropdown, .ant-select-dropdown, .ant-message, .ant-notification, [role="dialog"]');
  const els = [...document.querySelectorAll('button, [role="button"], [role="tab"], [role="menuitem"], [role="link"], a[href], summary, .ant-segmented-item, label.ant-radio-button-wrapper')];
  return els.map((e, i) => {
    const r = e.getBoundingClientRect();
    const style = getComputedStyle(e);
    const visible = r.width > 0 && r.height > 0 && style.visibility !== 'hidden' && style.pointerEvents !== 'none' && !e.disabled && e.getAttribute('aria-disabled') !== 'true';
    const href = e.tagName === 'A' ? e.getAttribute('href') : null;
    const text = (e.getAttribute('aria-label') || e.textContent || e.getAttribute('title') || '').replace(/\s+/g, ' ').trim().slice(0, 50);
    const named = !!(e.getAttribute('aria-labelledby') || e.closest('label')?.textContent.trim() || e.querySelector('img[alt]:not([alt=""])') || (e.id && document.querySelector(`label[for="${e.id}"]`)));
    return { i, visible, layer: !!inLayer(e), href, unnamed: visible && !named && !(e.getAttribute('aria-label') || e.textContent || e.getAttribute('title') || '').trim() ? (e.querySelector("[role=img][aria-label]") ? `ikon: ${e.querySelector("[role=img]").getAttribute("aria-label")}` : e.outerHTML.slice(0, 200)) : null, target: e.getAttribute('target'), text, sig: `${e.tagName}|${e.getAttribute('role') || ''}|${text}|${href || ''}` };
  });
};

// A böngésző: ha a fej nélküli Chrome magától kilép (a Macen néha előfordul, az oldaltól függetlenül), újraindul
export const makeBrowser = async () => ({ b: await browser(), restarts: 0 });
export async function clickAll(br, cookie, paths, label, w = 1280, h = 900) {
  if (!br.b.connected) { br.b = await browser(); br.restarts++; }
  let b = br.b;
  const problems = [];
  let clicks = 0, navs = 0, tabs = 0;
  let lastClick = '';
  if (process.env.GOMB_NAPLO && !b.__naplo) {
    b.__naplo = true; const tail = [];
    b.process()?.stderr?.on('data', d => { tail.push(...String(d).split('\n')); tail.splice(0, Math.max(0, tail.length - 25)); });
    b.on('disconnected', () => console.log('  CHROME LEÁLLT az utolsó kattintás után:', lastClick, '\n   ', tail.join('\n    ')));
  }
  const perPage = [];
  let p = await setup(b, cookie, w, h);
  // ha a lap közben „leválik” (pl. letöltés vagy másik folyamatba költöző oldal), újat nyitunk
  const renew = async () => {
    if (!b.connected) { b = br.b = await browser(); br.restarts++; b.on('targetcreated', onTarget); p = await setup(b, cookie, w, h); return; }
    const old = p; p = await setup(b, cookie, w, h); await old.close().catch(() => {}); // előbb az új (az utolsó lap bezárásakor a Chrome kilépne)
  };
  const newTabs = [];
  // csak az oldal által nyitott lapokat zárjuk be (a teszt saját lapjait nem)
  const onTarget = async (t) => { if (t.type() === 'page' && t.opener()) { newTabs.push(t.url()); const np = await t.page().catch(() => null); if (np) { await wait(300); newTabs.push(np.url()); await np.close().catch(() => {}); } } };
  b.on('targetcreated', onTarget);
  for (const path of paths) {
    const start = `${BASE}${path}`;
    const done = new Set();
    const load = async () => { await p.goto(start, { waitUntil: 'networkidle2', timeout: 240000 }); await wait(400); };
    try { await load(); } catch (e) { problems.push(`${path}: nem töltött be (${e.message})`); continue; }
    let n = 0, renewals = 0;
    while (n < PER_PAGE) {
      let list;
      try { list = await p.evaluate(COLLECT); } catch {
        if (++renewals > 8) { problems.push(`${path}: az oldal többször összeomlott`); break; }
        await renew(); await load().catch(() => {}); continue;
      }
      for (const x of list) if (x.unnamed && !x.layer) problems.push(`${path}: felirat nélküli gomb (a felolvasó nem tudja megmondani, mire való): ${x.unnamed}`);
      const next = list.find(x => x.visible && !x.layer && !done.has(x.sig) && !SKIP_TEXT.test(x.text)
        && !(x.href && (/^(mailto|tel|sms|javascript):/i.test(x.href) || /^https?:\/\//i.test(x.href) && !x.href.startsWith(BASE))));
      if (!next) { if (process.env.GOMB_NAPLO) console.log('  vége:', path, list.length, 'elem,', list.filter(x => x.visible).length, 'látható,', list.filter(x => x.layer).length, 'rétegben;', list.filter(x => x.visible && !done.has(x.sig)).map(x => x.sig).slice(0, 8).join(' ; ')); break; }
      done.add(next.sig);
      n++; clicks++;
      p.errs.length = 0; newTabs.length = 0;
      lastClick = `${path} › ${next.text || next.sig}`;
      if (process.env.GOMB_NAPLO) console.log(`  ${Math.round((Date.now() - T0) / 1000)} mp kattint:`, lastClick);
      const before = p.url();
      const expected = next.href && !next.href.startsWith('#') ? new URL(next.href, before).href : null;
      try {
        await p.evaluate((i) => { const els = [...document.querySelectorAll('button, [role="button"], [role="tab"], [role="menuitem"], [role="link"], a[href], summary, .ant-segmented-item, label.ant-radio-button-wrapper')]; els[i]?.scrollIntoView({ block: 'center' }); }, next.i);
        const els = await p.$$('button, [role="button"], [role="tab"], [role="menuitem"], [role="link"], a[href], summary, .ant-segmented-item, label.ant-radio-button-wrapper');
        await els[next.i].click({ delay: 10 });
      } catch {
        // eltakarja valami vagy közben eltűnt: JavaScriptből kattintunk
        await p.evaluate((i) => { const els = [...document.querySelectorAll('button, [role="button"], [role="tab"], [role="menuitem"], [role="link"], a[href], summary, .ant-segmented-item, label.ant-radio-button-wrapper')]; els[i]?.click(); }, next.i).catch(() => {});
      }
      await wait(500);
      await p.waitForNetworkIdle({ idleTime: 300, timeout: 8000 }).catch(() => {});
      const after = p.url();
      const what = `${path} › „${next.text || next.sig}”`;
      for (const e of p.errs) if (!NOISE.test(e)) problems.push(`${what}: JavaScript-hiba: ${e.slice(0, 160)}`);
      // új lap
      for (const u of [...new Set(newTabs)].filter(u => u && u !== 'about:blank')) {
        tabs++;
        if (u.startsWith(BASE)) { const s = await statusOf(u); if (typeof s.status !== 'number' || s.status >= 400) problems.push(`${what}: új lapon ${short(u)} → ${s.status}`); }
        else if (!u.startsWith('https://')) problems.push(`${what}: új lapon nem https cím: ${u}`);
      }
      if (after !== before) {
        const sameDoc = after.split('#')[0] === before.split('#')[0];
        if (!sameDoc) {
          navs++;
          const notFound = await p.$('[data-nem-talalhato]').catch(() => null);
          const s = await statusOf(after.split('#')[0]);
          if (notFound || typeof s.status !== 'number' || s.status >= 400) problems.push(`${what}: ${short(after)} nem működik (${notFound ? '404-es oldal' : s.status})`);
          if (expected && next.target !== '_blank') {
            const want = new URL((await statusOf(expected.split('#')[0])).final || expected);
            const got = new URL(after);
            if (got.pathname !== want.pathname || got.search !== want.search && !/^\?(lap|nezet|bolt|szal|id)=/.test(got.search)) problems.push(`${what}: ${short(after)}-ra vitt, a linkje ${short(expected)}`);
          }
        }
        await load().catch(() => {});
      } else {
        // felugró ablak / menü bezárása
        await p.keyboard.press('Escape').catch(() => {}); await wait(150); await p.keyboard.press('Escape').catch(() => {}); await wait(250);
        const stuck = await p.$('.ant-modal-wrap:not([style*="display: none"]) .ant-modal, .ant-drawer-open').catch(() => null);
        if (stuck) await load().catch(() => {});
      }
    }
    perPage.push(`${path} ${n}`);
  }
  b.off('targetcreated', onTarget);
  ok(problems.length === 0, `${label}: ${clicks} kattintás (${navs} átvitt máshová, ${tabs} új lapot nyitott) rendben${problems.length ? `\n      ${[...new Set(problems)].slice(0, 40).join('\n      ')}` : ''}`);
  console.log(`  ${label} – kattintás oldalanként: ${perPage.join(', ')}${br.restarts ? ` (a Chrome ${br.restarts}× újraindult)` : ''}`);
  await p.goto('about:blank').catch(() => {}); // nyitva marad: az utolsó lap bezárásakor a Chrome kilépne
  return clicks;
}

