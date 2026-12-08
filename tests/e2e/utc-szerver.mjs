// A szerver UTC-ben (mint a Vercelen), a böngésző magyar időben (2026-12-08). A run.mjs saját körben, TZ=UTC-vel indítja
// a szervert. Ha egy oldal a szerveren másképp írja ki az időt, mint a böngészőben (pl. az időzóna nélküli
// "2026-12-10T17:00" eseményidőt a gép idejeként olvassa), a React hydration-hibát jelez, és az első pillanatban rossz
// idő látszik. Így bukott meg a Fiókom oldal (a verseny 17:00 helyett 18:00-kor).
// Egyedül: npm run test:e2e -- utc-szerver
import { SignJWT } from 'jose';
import { openDb, token, browser, page, wait, ok, summary, BASE, SECRET } from './lib.mjs';

const { client, db } = await openDb();
const pad = (n) => String(n).padStart(2, '0');
const day = (o) => { const d = new Date(); d.setDate(d.getDate() + o); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const ev = String((await db.collection('tournaments').insertOne({ name: 'UTC Kupa', date: `${day(2)}T17:00`, category: 'Pokémon TCG', store: 'debrecen', max_players: 16, current_players: 1, is_open: true, description: 'Gyere el!', createdAt: new Date() })).insertedId);
await db.collection('tournaments').insertOne({ name: 'Ma esti verseny', date: `${day(0)}T20:30`, category: 'Riftbound', store: 'debrecen', max_players: 16, current_players: 0, is_open: true, createdAt: new Date() });
await db.collection('preorder_products').insertOne({ name: 'UTC doboz', category: 'Pokémon TCG', price: 19990, isOpen: true, releaseDate: day(20), createdAt: new Date() });
const accId = (await db.collection('player_accounts').insertOne({ nick: 'UtcJatekos', name: 'Utc Játékos', email: 'utc.jatekos@pelda.hu', google: { id: 'g-utc', email: 'utc.jatekos@pelda.hu', name: 'Utc Játékos', at: new Date() }, sessionVersion: 0, createdAt: new Date(), lastLoginAt: new Date() })).insertedId;
await db.collection('registrations').insertOne({ tournamentId: ev, tournamentName: 'UTC Kupa', username: 'UtcJatekos', email: 'utc.jatekos@pelda.hu', accountId: String(accId), status: 'Aktív', date: new Date() });
const owner = (await db.collection('users').insertOne({ username: 'UtcTulaj', email: 'utc@pelda.hu', password: 'x', role: 'owner', lastSeenChangelog: '9999' })).insertedId;
const ownTok = await token(owner, 'UtcTulaj', 'owner');
const pTok = await new SignJWT({ typ: 'player', id: String(accId), sv: 0 }).setProtectedHeader({ alg: 'HS256' }).setAudience('tavern-jatekos').setIssuedAt().setExpirationTime('1h').sign(new TextEncoder().encode(`${SECRET}|jatekosfiok`));

const b = await browser();
try {
  // a szerver tényleg UTC-ben jár-e (különben a teszt semmit nem bizonyít): a Date fejléc nem elég, a szerver
  // időzónáját a Fiókom oldal mutatja meg (lent); itt a gép időzónája Budapest kell legyen
  ok(new Date(2026, 0, 1).getTimezoneOffset() === -60, 'a tesztek és a böngésző magyar időben');
  const PAGES = [[null, '/'], [null, '/naptar'], [null, `/esemeny/${ev}`], [null, `/jelentkezes/${ev}`], [null, '/elorendeles'], [null, '/liga'], [null, '/hirek'],
    ['player', '/fiok'], ['player', '/fiok#ertesitesek'], [ownTok, '/admin'], [ownTok, '/admin/elorendeles'], [ownTok, '/admin/rendszer']];
  for (const [w, h] of [[1280, 900], [402, 874]]) {
    for (const view of ['month', 'list']) {
      for (const [who, path] of PAGES) {
        if (view === 'list' && path !== '/naptar') continue;
        const p = await page(b, who === 'player' ? null : who, w, h);
        await p.emulateTimezone('Europe/Budapest');
        if (who === 'player') await b.setCookie({ name: 'tavern_jatekos', value: pTok, domain: 'localhost', path: '/' });
        await p.evaluateOnNewDocument((v) => { try { localStorage.setItem('tavern_selected_store', 'debrecen'); localStorage.setItem('tavern-naptar-nezet', v); } catch { /* nincs tároló */ } }, view);
        await p.goto(`${BASE}${path}`, { waitUntil: 'networkidle2', timeout: 240000 });
        await wait(2000);
        const hyd = p.errs.filter(e => /hydrat|did not match|didn't match/i.test(e));
        ok(hyd.length === 0, `${w} ${path.replace(ev, 'ESEMENY')}${path === '/naptar' ? ` (${view})` : ''}: a szerver és a böngésző ugyanazt mutatja${hyd.length ? ` – ${hyd[0].slice(0, 200)}` : ''}`);
        if (who === 'player' && path === '/fiok' && w === 1280) {
          const text = await p.evaluate(() => document.body.innerText);
          ok(/UTC Kupa/.test(text) && /17:00/.test(text) && !/18:00/.test(text), 'a Fiókom oldalon a verseny ideje 17:00 (nem az UTC-vel elcsúszott 18:00)');
        }
        if (path === `/esemeny/${ev}` && w === 1280) {
          const text = await p.evaluate(() => document.body.innerText);
          ok(/17:00/.test(text) && !/18:00/.test(text), 'az esemény oldalán 17:00');
        }
        await p.close();
        if (who === 'player') await b.deleteCookie({ name: 'tavern_jatekos', domain: 'localhost' }).catch(() => {});
      }
    }
  }
} finally {
  await b.close();
  await client.close();
  summary();
}
