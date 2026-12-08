// Játékosfiók (lib/playerOAuth.js, lib/playerAccount.js, lib/playerPrefs.js): belépés Google- és Discord-fiókkal egy hamis
// szolgáltatóval (OAUTH_TEST_BASE, a tesztfájl indítja a 25878-as porton), az első belépés utáni „Mi érdekel?” kérdés,
// előre kitöltött jelentkezés, a „Fiókom” oldal (jelentkezések, lemondás, adatok, összekötés, kilépés, törlés), ugyanazzal
// az e-mail-címmel ugyanaz a fiók, e-mailes értesítés a szervezőtől (téma, bolt szerint) és leiratkozás belépés nélkül.
// Biztonság: a játékos és a szervező sütije nem cserélhető fel, a hamis vagy lejárt belépés nem lép be.
import http from 'node:http';
import { createHash } from 'node:crypto';
import { openDb, token, browser, page, ok, summary, wait, settle, bodyText, SHOTS, BASE } from './lib.mjs';
import { startSmtp } from './fake-smtp.mjs';

const smtp = await startSmtp();
const { client, db } = await openDb();

// --- hamis Google / Discord ---
const users = {
  google: { sub: 'g-1001', email: 'elek.teszt@gmail.com', email_verified: true, name: 'Teszt Elek' },
  discord: { id: 'd-2002', username: 'kartyas_karcsi', global_name: 'Karcsi', email: 'karcsi@pelda.hu', verified: true },
};
const codes = new Map(); // code → { user, nonce, challenge, clientId, redirectUri }
const seen = { pkce: false, discordPkce: false, discordScope: '', discordPrompt: '' };
const b64url = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const oauth = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  const [, provider, step] = u.pathname.split('/');
  const json = (status, obj) => res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(obj));
  if (step === 'auth') {
    if (provider === 'discord') { seen.discordScope = u.searchParams.get('scope'); seen.discordPrompt = u.searchParams.get('prompt'); }
    const code = `${provider}-${Math.random().toString(36).slice(2)}`;
    codes.set(code, { user: { ...users[provider] }, nonce: u.searchParams.get('nonce'), challenge: u.searchParams.get('code_challenge'), clientId: u.searchParams.get('client_id'), redirectUri: u.searchParams.get('redirect_uri') });
    const back = new URL(u.searchParams.get('redirect_uri'));
    back.searchParams.set('code', code);
    back.searchParams.set('state', u.searchParams.get('state'));
    return res.writeHead(302, { Location: back.toString() }).end();
  }
  let body = '';
  for await (const chunk of req) body += chunk;
  const form = new URLSearchParams(body);
  if (step === 'token') {
    const c = codes.get(form.get('code'));
    codes.delete(form.get('code')); // egyszer váltható be
    if (!c || form.get('redirect_uri') !== c.redirectUri || !form.get('client_secret')) return json(400, { error: 'invalid_grant' });
    const pkceOk = !!c.challenge && createHash('sha256').update(form.get('code_verifier') || '').digest('base64url') === c.challenge;
    if (!pkceOk) return json(400, { error: 'invalid_grant' });
    if (provider === 'discord') seen.discordPkce = true;
    if (provider === 'google') {
      seen.pkce = pkceOk;
      const idToken = `${b64url({ alg: 'none' })}.${b64url({ iss: 'https://accounts.google.com', aud: c.clientId, exp: Math.floor(Date.now() / 1000) + 600, nonce: c.nonce, ...c.user })}.`;
      return json(200, { access_token: 'g-at', id_token: idToken });
    }
    return json(200, { access_token: `d-at:${JSON.stringify(c.user)}` });
  }
  if (step === 'user') {
    const auth = req.headers.authorization || '';
    if (!auth.startsWith('Bearer d-at:')) return json(401, {});
    return json(200, JSON.parse(auth.slice('Bearer d-at:'.length)));
  }
  json(404, {});
});
await new Promise(r => oauth.listen(25878, '127.0.0.1', r));

// --- adatok ---
const d = new Date(); d.setDate(d.getDate() + 5);
const evId = String((await db.collection('tournaments').insertOne({ name: 'Fiókos kupa', date: `${d.toLocaleDateString('sv-SE')}T14:00`, category: 'Pokémon TCG', store: 'debrecen', max_players: 16, current_players: 0, queue_count: 0, is_open: true })).insertedId);
const ownerId = (await db.collection('users').insertOne({ username: 'Tulaj', email: 'o@x.hu', password: 'x', role: 'owner', lastSeenChangelog: '9999' })).insertedId;
const ownerTok = await token(ownerId, 'Tulaj', 'owner');
const accounts = db.collection('player_accounts');
const playerCookie = async (p) => (await p.cookies()).find(c => c.name === 'tavern_jatekos')?.value || '';
const fiokApi = (cookie, body) => fetch(`${BASE}/api/fiok`, { method: body ? 'POST' : 'GET', headers: { Cookie: cookie, Origin: BASE, ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body) }).then(r => r.json());

const b = await browser();
try {
  const p = await page(b, null, 1280, 900);
  // 1. a jelentkezési oldalon a belépés gombjai, az űrlap fiók nélkül is megmarad
  await p.goto(`${BASE}/jelentkezes/${evId}`, { waitUntil: 'networkidle2', timeout: 240000 });
  await settle(p);
  const buttons = await p.$$eval('[data-belepes-sav] [data-belepes]', els => els.map(e => ({ p: e.dataset.belepes, h: e.getBoundingClientRect().height, href: e.getAttribute('href') })));
  ok(buttons.map(x => x.p).join() === 'google,discord' && buttons.every(x => x.h >= 44) && !!(await p.$('#reg-username')), `belépés nélkül két gomb (Google, Discord) az űrlap fölött, az űrlap is megvan (${buttons.map(x => `${x.p} ${Math.round(x.h)}px`).join(', ')})`);
  ok(buttons[0].href === `/api/fiok/belepes/google?vissza=${encodeURIComponent(`/jelentkezes/${evId}`)}`, 'a belépés után a jelentkezéshez tér vissza');

  const guard = await p.evaluate(async () => {
    const el = document.querySelector('[data-belepes-sav] [data-belepes="discord"]');
    const stop = (e) => e.preventDefault();
    el.addEventListener('click', stop);
    el.click();
    await new Promise(r => setTimeout(r, 100));
    const first = { dis: el.getAttribute('aria-disabled'), busy: el.getAttribute('aria-busy'), text: el.textContent };
    const second = new MouseEvent('click', { bubbles: true, cancelable: true });
    el.removeEventListener('click', stop);
    el.dispatchEvent(second);
    return { ...first, blocked: second.defaultPrevented, other: document.querySelector('[data-belepes-sav] [data-belepes="google"]').getAttribute('aria-disabled') };
  });
  ok(guard.dis === 'true' && guard.busy === 'true' && guard.text.includes('Átirányítás') && guard.blocked && guard.other === 'true', `dupla kattintás ellen: az első után a gombok tiltva, a második nem indít újat (${JSON.stringify(guard)})`);
  await p.goto(`${BASE}/jelentkezes/${evId}`, { waitUntil: 'networkidle2' });
  await p.goto(`${BASE}/api/fiok/vissza/google?error=access_denied&state=x`, { waitUntil: 'networkidle2' });
  const cancelled = new URL(p.url());
  ok(cancelled.pathname === '/fiok' && cancelled.searchParams.get('hiba') === 'megszakitva' && (await p.$eval('[data-fiok-hiba]', e => e.textContent)).includes('megszakadt') && !(await playerCookie(p)), 'a szolgáltatónál megszakított belépés (access_denied): érthető üzenet, nincs belépés');
  await p.goto(`${BASE}/jelentkezes/${evId}`, { waitUntil: 'networkidle2' });
  await settle(p);

  await p.goto(`${BASE}/impresszum`, { waitUntil: 'networkidle2' });
  await p.evaluate(() => new Promise(r => { localStorage.setItem('tavern_selected_store', 'debrecen'); const f = document.createElement('iframe'); f.src = '/naptar'; f.style.cssText = 'width:1200px;height:800px'; f.onload = r; document.body.appendChild(f); }));
  const calFrame = p.frames().find(f => new URL(f.url()).pathname === '/naptar');
  await calFrame.waitForSelector('[data-fiok-fejlec]', { timeout: 60000 });
  await Promise.all([p.waitForNavigation({ waitUntil: 'networkidle2' }), calFrame.click('[data-fiok-fejlec]')]);
  ok(new URL(p.url()).pathname === '/fiok', `keretből (a weboldal naptárablakából) a fiók linkje a teljes ablakban nyílik (${p.url()})`);
  await p.goto(`${BASE}/jelentkezes/${evId}`, { waitUntil: 'networkidle2' });
  await settle(p);

  // 2. első belépés Google-lel: új fiók, a „Mi érdekel?” kérdés, utána vissza a jelentkezéshez
  await Promise.all([p.waitForNavigation({ waitUntil: 'networkidle2' }), p.click('[data-belepes-sav] [data-belepes="google"]')]);
  ok(new URL(p.url()).pathname === '/fiok' && !!(await p.$('[data-fiok-elso]')) && seen.pkce, `új fióknál a /fiok oldal rákérdez, mi érdekli (PKCE rendben: ${seen.pkce})`);
  const acc1 = await accounts.findOne({ 'google.id': 'g-1001' });
  ok(acc1 && acc1.email === 'elek.teszt@gmail.com' && acc1.name === 'Teszt Elek' && !acc1.prefs && !('password' in acc1), 'a fiók a Google adataival készült (jelszó nincs)');
  const pre = await p.$$eval('[data-fiok-elso] input[type=checkbox]', els => els.map(e => ({ k: e.dataset.bolt || e.dataset.jatek || e.dataset.tema || e.dataset.mod, on: e.checked })));
  ok(pre.filter(x => ['email', 'push'].includes(x.k)).every(x => !x.on) && pre.filter(x => ['esemeny', 'elorendeles', 'hir'].includes(x.k)).every(x => x.on), 'az e-mail és a push nincs előre bepipálva, a témák igen');
  await p.click('[data-fiok-elso] [data-bolt="miskolc"]');
  await p.click('[data-fiok-elso] [data-tema="hir"]');
  await p.click('[data-fiok-elso] [data-mod="email"]');
  await p.screenshot({ path: `${SHOTS}jatekosfiok-kerdes.png`, fullPage: true });
  await Promise.all([p.waitForNavigation({ waitUntil: 'networkidle2' }), p.click('[data-ertesites-mentes]')]);
  const acc1b = await accounts.findOne({ _id: acc1._id });
  ok(new URL(p.url()).pathname === `/jelentkezes/${evId}`, `mentés után vissza a jelentkezéshez (${new URL(p.url()).pathname})`);
  ok(acc1b.prefs?.stores.join() === 'debrecen,jatekceh' && acc1b.prefs.topics.join() === 'esemeny,elorendeles' && acc1b.prefs.email === true && acc1b.prefs.push === false && !!acc1b.emailConsentAt && acc1b.mailToken?.length > 20, `a választás és az e-mailes hozzájárulás ideje mentve (${JSON.stringify(acc1b.prefs)})`);

  // 3. előre kitöltött jelentkezés, a fiókhoz kötve
  const vals = await p.evaluate(() => ['reg-username', 'reg-name', 'reg-email'].map(id => document.getElementById(id).value));
  ok(vals[1] === 'Teszt Elek' && vals[2] === 'elek.teszt@gmail.com' && !!(await p.$('[data-belepve]')), `a név és az e-mail kitöltve, „Belépve” sáv (${vals.join(' | ')})`);
  await p.type('#reg-username', 'ElekBa');
  await p.click('button[type=submit]');
  await p.waitForSelector('[data-fiok-link]', { timeout: 20000 });
  const reg = await db.collection('registrations').findOne({ tournamentId: evId });
  ok(reg?.accountId === String(acc1._id) && reg.email === 'elek.teszt@gmail.com', 'a jelentkezés a fiókhoz kötve');
  ok((await accounts.findOne({ _id: acc1._id })).nick === 'ElekBa', 'a felhasználónevet a fiók megjegyzi');

  // 4. a „Fiókom” oldal: a jelentkezés, lemondó link a megszokott megerősítő oldalra
  await p.goto(`${BASE}/fiok`, { waitUntil: 'networkidle2' });
  const row = await p.$eval(`[data-jelentkezes="${evId}"]`, el => ({ text: el.innerText, cancel: el.querySelector('[data-lemondas]')?.getAttribute('href') }));
  ok(/Fiókos kupa/.test(row.text) && /Hely biztosítva/.test(row.text) && row.cancel === `/leiratkozas?token=${encodeURIComponent(reg.cancelToken)}`, `a jelentkezés és a lemondó link (${row.text.replace(/\s+/g, ' ').slice(0, 80)})`);
  ok(await p.$eval('[data-fiok-kovetkezo]', el => el.innerText).then(t => /Fiókos kupa/.test(t) && /5 nap múlva/.test(t)), 'a következő esemény kártyáján a hátralévő napok');
  ok(!!(await p.$(`[data-fiok-negyhet] a[href="/esemeny/${evId}"]`)), 'a négy hét naptárában az esemény napja az eseményre visz');
  ok(!!(await p.$('nav[aria-label="Fiókom"] [data-nezet="attekintes"][aria-current="page"]')) && !(await p.$('[data-fiok-ertesitesek]')) && !(await p.$('[data-fiok-adatok]')), 'gépen bal oldali menü: az Áttekintés nézet látszik, a beállítások külön nézetben vannak');
  await p.screenshot({ path: `${SHOTS}jatekosfiok-oldal.png`, fullPage: true });
  await p.click('[data-nezet="ertesitesek"]');
  await p.waitForSelector('[data-fiok-ertesitesek=""]', { timeout: 10000 });
  ok(new URL(p.url()).hash === '#ertesitesek' && !(await p.$('[data-fiok-elso]')) && !(await p.$('[data-fiok-kovetkezo]')), 'a kérdés eltűnt, az Értesítések nézet szerkeszthető (#ertesitesek)');
  await p.click('[data-nezet="fiok"]');
  await p.waitForSelector('[data-fiok-adatok]', { timeout: 10000 });
  await p.click('#fiok-nick', { clickCount: 3 });
  await p.type('#fiok-nick', 'Elek  Próba');
  ok(/Elek Próba/.test(await p.$eval('[data-nev-elonezet]', el => el.innerText)), 'gépelés közben látszik, milyen névvel jelenik meg a naptárban');
  await p.screenshot({ path: `${SHOTS}jatekosfiok-fiok-nezet.png`, fullPage: true });
  await p.goBack();
  await p.waitForSelector('[data-fiok-ertesitesek=""]', { timeout: 10000 });
  ok(true, 'a böngésző Vissza gombja az előző nézetre visz');
  await p.click('header nav[aria-label="Tavern"] a[href="/naptar"]');
  await p.waitForSelector('[data-vissza-fiokba]', { timeout: 60000 });
  ok(new URL(p.url()).pathname === '/naptar', 'a Fiókomból a naptárba lépve ott a „Vissza a fiókomba” gomb');
  await Promise.all([p.waitForNavigation({ waitUntil: 'networkidle2' }), p.click('[data-vissza-fiokba]')]);
  await p.waitForSelector('[data-fiok-ertesitesek=""]', { timeout: 10000 });
  ok(new URL(p.url()).pathname === '/fiok' && new URL(p.url()).hash === '#ertesitesek', 'a gomb oda visz vissza, ahonnan jött (Értesítések nézet)');
  await p.goto(`${BASE}/naptar`, { waitUntil: 'networkidle2' });
  await p.waitForSelector('[data-fiok-fejlec]', { timeout: 60000 });
  ok(!(await p.$('[data-vissza-fiokba]')), 'közvetlenül megnyitott naptárban nincs „Vissza a fiókomba” gomb');
  await p.goto(`${BASE}/fiok`, { waitUntil: 'networkidle2' });
  await Promise.all([p.waitForNavigation({ waitUntil: 'networkidle2' }), p.click('[data-fiok-kovetkezo] h2 a')]);
  await p.waitForSelector('[data-vissza-fiokba]', { timeout: 60000 });
  ok(new URL(p.url()).pathname === `/esemeny/${evId}`, 'a Fiókomból az esemény oldalára lépve is ott a „Vissza a fiókomba” gomb');
  await Promise.all([p.waitForNavigation({ waitUntil: 'networkidle2' }), p.click('[data-vissza-fiokba]')]);
  ok(new URL(p.url()).pathname === '/fiok' && !!(await p.$('[data-fiok-kovetkezo]')), 'az esemény oldaláról a gomb a Fiókom áttekintésére visz vissza');
  await p.goto(`${BASE}${row.cancel}`, { waitUntil: 'networkidle2' });
  ok(!!(await p.$('[data-fiok-link]')), 'a leiratkozó oldalon „Vissza a fiókodba” link');

  // 5. a Discord összekötése a fiók oldaláról
  await p.goto(`${BASE}/fiok#fiok`, { waitUntil: 'networkidle2' });
  await p.waitForSelector('[data-osszekotes="discord"]', { timeout: 10000 });
  await Promise.all([p.waitForNavigation({ waitUntil: 'networkidle2' }), p.click('[data-osszekotes="discord"]')]);
  const linked = await accounts.findOne({ _id: acc1._id });
  ok(new URL(p.url()).searchParams.get('osszekotve') === 'discord' && linked.discord?.id === 'd-2002' && linked.email === 'elek.teszt@gmail.com' && (await accounts.countDocuments()) === 1, 'a Discord ugyanahhoz a fiókhoz kötődött (az e-mail-cím marad)');
  ok(seen.discordScope === 'identify email', `a Discordtól csak az azonosító és az e-mail kell (${seen.discordScope})`);
  ok(seen.discordPkce && seen.discordPrompt === 'consent', `Discord: PKCE rendben, összekötéskor rákérdez (${seen.discordPkce}, ${seen.discordPrompt})`);
  ok(await p.$$eval('[data-fiok-modok] [data-osszekotve]', els => els.length) === 2, 'mindkét belépési mód összekötve látszik');

  // 6. kilépés, belépés Discorddal: ugyanaz a fiók
  await Promise.all([p.waitForNavigation({ waitUntil: 'networkidle2' }), p.click('[data-kilepes]')]);
  ok(!(await playerCookie(p)) && !!(await p.$('[data-fiok-belepes]')), 'kilépés után a belépés gombjai');
  await Promise.all([p.waitForNavigation({ waitUntil: 'networkidle2' }), p.click('[data-fiok-belepes] [data-belepes="discord"]')]);
  ok(new URL(p.url()).pathname === '/fiok' && /Szia, ElekBa!/.test(await bodyText(p)) && (await accounts.countDocuments()) === 1, 'Discorddal belépve ugyanaz a fiók');

  users.discord = { id: 'd-3003', username: 'masik', global_name: 'Masik', email: 'kozos@pelda.hu', verified: true };
  users.google = { sub: 'g-4004', email: 'kozos@pelda.hu', email_verified: true, name: 'Közös Anna' };
  const ctx = await b.createBrowserContext();
  const q = await ctx.newPage();
  q.on('dialog', x => x.accept());
  await q.goto(`${BASE}/api/fiok/belepes/discord?vissza=/fiok`, { waitUntil: 'networkidle2' });
  await q.goto(`${BASE}/fiok`, { waitUntil: 'networkidle2' });
  await q.evaluate(() => fetch('/api/fiok', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'LOGOUT' }) }));
  await q.goto(`${BASE}/api/fiok/belepes/google?vissza=/fiok`, { waitUntil: 'networkidle2' });
  const sep = new URL(q.url());
  const sepText = await q.$eval('[data-fiok-hiba]', e => e.textContent).catch(() => '');
  ok(sep.pathname === '/fiok' && sep.searchParams.get('hiba') === 'letezik_discord' && sepText.includes('Lépj be Discorddal') && !(await accounts.findOne({ 'google.id': 'g-4004' })) && (await accounts.countDocuments()) === 2 && !(await q.cookies()).some(c => c.name === 'tavern_jatekos' && c.value), `külön Google-belépés ugyanazzal az e-mail-címmel: nem köti össze, magyarul kéri a Discordos belépést (${sepText})`);
  await q.goto(`${BASE}/api/fiok/belepes/discord?vissza=/fiok`, { waitUntil: 'networkidle2' });
  await q.goto(`${BASE}/fiok#fiok`, { waitUntil: 'networkidle2' });
  await q.waitForSelector('[data-osszekotes="google"]', { timeout: 10000 });
  await Promise.all([q.waitForNavigation({ waitUntil: 'networkidle2' }), q.click('[data-osszekotes="google"]')]);
  const both = await accounts.findOne({ 'discord.id': 'd-3003' });
  ok(both?.google?.id === 'g-4004' && (await accounts.countDocuments()) === 2, 'a Fiókom oldalról indított összekötéssel a Google ugyanahhoz a fiókhoz kötődött');
  // egy nem ellenőrzött e-mail-cím nem köt össze semmit
  users.discord = { id: 'd-5005', username: 'ellenorizetlen', email: 'elek.teszt@gmail.com', verified: false };
  await q.evaluate(() => fetch('/api/fiok', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'LOGOUT' }) }));
  await q.goto(`${BASE}/api/fiok/belepes/discord?vissza=/fiok`, { waitUntil: 'networkidle2' });
  const unverified = await accounts.findOne({ 'discord.id': 'd-5005' });
  ok(unverified && String(unverified._id) !== String(acc1._id) && unverified.email === null, 'nem ellenőrzött e-mail-címmel új fiók készül, e-mail nélkül');
  await q.goto(`${BASE}/fiok`, { waitUntil: 'networkidle2' });
  ok(((await q.$eval('[data-fiok-nincs-email]', e => e.textContent).catch(() => '')) || '').includes('Erősítsd meg a címed a Discordban'), 'e-mail nélküli fióknál a Fiókom oldalon magyar nyelvű tájékoztatás');
  ok((await fiokApi(`tavern_jatekos=${await q.cookies().then(cs => cs.find(c => c.name === 'tavern_jatekos')?.value)}`, { action: 'PREFS', prefs: { email: true, topics: ['hir'] } })).field === 'email', 'e-mail nélkül nem kérhető e-mailes értesítés');
  await ctx.close();

  // 8. a szervező értesítése e-mailben: csak a témának és a boltnak megfelelő fiókok kapják
  const adm = (body) => fetch(`${BASE}/api/admin-broadcast`, { method: 'POST', headers: { Cookie: `tavern_session=${ownerTok}`, 'Content-Type': 'application/json', Origin: BASE }, body: JSON.stringify(body) }).then(r => r.json());
  const hirCount = await adm({ action: 'count', stores: ['debrecen'], game: null, url: '/galeria' });
  const evCount = await adm({ action: 'count', stores: ['debrecen'], game: null, url: `/esemeny/${evId}` });
  const miskCount = await adm({ action: 'count', stores: ['miskolc'], game: null, url: `/esemeny/${evId}` });
  ok(hirCount.mails === 0 && evCount.mails === 1 && miskCount.mails === 0, `a hírt nem kéri, a debreceni versenyt igen, a miskolcit nem (${hirCount.mails}/${evCount.mails}/${miskCount.mails})`);
  const sent = await adm({ action: 'send', id: crypto.randomUUID(), title: 'Fiókos kupa szombaton', body: 'Még van hely!', url: `/esemeny/${evId}`, stores: ['debrecen'], game: 'Pokémon TCG', topic: 'esemeny' });
  let mails = [];
  for (let i = 0; i < 60 && !mails.length; i++) { mails = (await smtp.mails()).filter(m => m.subject === 'Fiókos kupa szombaton'); if (!mails.length) await wait(250); }
  const mail = mails[0];
  const offLink = (mail?.html.match(/href="([^"]*\/fiok\/leiratkozas\?t=[^"]+)"/) || [])[1]?.replace(/&amp;/g, '&');
  ok(sent.success && mails.length === 1 && mail.to.includes('elek.teszt@gmail.com') && mail.html.includes(`/esemeny/${evId}`) && !!offLink, `egy levél ment ki a játékosnak, a linkkel és a leiratkozással (${mails.length} db)`);
  const log = await db.collection('push_broadcasts').findOne({ title: 'Fiókos kupa szombaton' });
  for (let i = 0; i < 20 && !(await db.collection('push_broadcasts').findOne({ _id: log._id })).mailSent; i++) await wait(250);
  ok((await db.collection('push_broadcasts').findOne({ _id: log._id })).mailSent === 1 && log.topic === 'esemeny', 'a küldés naplója: téma és kiküldött levelek');

  // 9. leiratkozás a levél linkjével, belépés nélkül (a megnyitás még nem iratkoztat le)
  const r = await page(b, null, 402, 874);
  await r.goto(offLink.replace(/^https?:\/\/[^/]+/, BASE), { waitUntil: 'networkidle2' });
  ok((await accounts.findOne({ _id: acc1._id })).prefs.email === true, 'a link megnyitása még nem iratkoztat le');
  await r.click('[data-leiratkozas-gomb]');
  await r.waitForSelector('[data-leiratkozva]', { timeout: 10000 });
  ok((await accounts.findOne({ _id: acc1._id })).prefs.email === false, 'a gombra leiratkozott');
  await r.close();

  // 10. a sütik nem cserélhetők fel, a hamis visszatérés nem lép be
  const pc = await playerCookie(p);
  const asAdmin = await fetch(`${BASE}/api/auth/session`, { headers: { Cookie: `tavern_session=${pc}` } }).then(x => x.json());
  const asPlayer = await fiokApi(`tavern_jatekos=${ownerTok}`);
  ok(asAdmin.user === null && asPlayer.account === null && (await fiokApi(`tavern_jatekos=${pc}`)).account?.nick === 'ElekBa', 'a játékos sütije az adminban, a szervezőé a fiókban nem érvényes');
  const forged = await fetch(`${BASE}/api/fiok/vissza/google?code=x&state=hamis`, { redirect: 'manual' });
  ok(forged.status === 303 && /\/fiok\?hiba=lejart/.test(forged.headers.get('location') || '') && !(forged.headers.get('set-cookie') || '').includes('tavern_jatekos=ey'), 'state nélkül (más oldalról indítva) nem lép be');
  const open = await fetch(`${BASE}/api/fiok/belepes/google?vissza=https://gonosz.hu`, { redirect: 'manual' });
  ok(open.status === 303 && new URL(open.headers.get('location')).origin === 'http://127.0.0.1:25878', 'a belépés a szolgáltatóhoz visz (idegen visszatérési cím nem kerül bele)');
  ok((await fetch(`${BASE}/fiok`)).headers.get('content-security-policy')?.includes("frame-ancestors 'none'"), 'a fiók oldala nem ágyazható be');

  // 10b. korlát: fiókonként óránként legfeljebb 60 módosítás; utána is ki lehet lépni és törölni lehet
  const codes = await p.evaluate(async () => {
    const out = [];
    for (let i = 0; i < 65; i++) {
      const r = await fetch('/api/fiok', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'SAVE', nick: 'ElekBa', name: 'Elek Balázs' }) });
      out.push(r.status);
      if (r.status === 429) break;
    }
    return out;
  });
  ok(codes.at(-1) === 429 && codes.length <= 61 && codes.slice(0, -1).every(c => c === 200), `a sok módosítás után 429 (${codes.length}. kérés)`);
  ok((await accounts.findOne({ _id: acc1._id }))?.nick === 'ElekBa', 'a korlát után a fiók adatai épek');

  // 11. a fiók törlése: a fiók eltűnik, a jelentkezés megmarad, de már nem kötődik hozzá
  await p.goto(`${BASE}/fiok#fiok`, { waitUntil: 'networkidle2' });
  await p.waitForSelector('[data-fiok-torles]', { timeout: 10000 });
  await p.click('[data-fiok-torles]');
  await p.waitForSelector('[data-torles-igen]');
  await Promise.all([p.waitForNavigation({ waitUntil: 'networkidle2' }), p.click('[data-torles-igen]')]);
  const gone = await accounts.findOne({ _id: acc1._id });
  const regAfter = await db.collection('registrations').findOne({ _id: reg._id });
  ok(!gone && regAfter && !regAfter.accountId && !!(await p.$('[data-fiok-torolve]')), 'a fiók törölve, a jelentkezés megmaradt fiók nélkül');

  // 12. telefonon: a naptár fejlécében a belépés, a fiók oldala kifér
  const m = await page(b, null, 402, 874);
  await m.goto(`${BASE}/fiok`, { waitUntil: 'networkidle2' });
  const overflow = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  ok(overflow <= 0, `telefonon nincs vízszintes görgetés (${overflow} px)`);
  await m.screenshot({ path: `${SHOTS}jatekosfiok-telefon.png`, fullPage: true });
  ok(p.errs.length === 0 && m.errs.length === 0, `nincs hiba a böngészőben (${[...p.errs, ...m.errs].join(' | ').slice(0, 200)})`);
} finally {
  await b.close();
  await client.close();
  await smtp.close();
  oauth.close();
  summary();
}
