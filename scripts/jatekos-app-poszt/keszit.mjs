// Bemutató képek a közönségnek a telefonos alkalmazásról (PWA) és a játékosfiókról (2026-12-09, a felhasználó kérése:
// „ne legyen szépen kidolgozott és ne AI slop”; 2026-12-10: „kicsit figyelemfelhívóbb, Androidra is terjedjen ki”).
// Sötét és arany lapok felváltva, nagy cím, valódi képernyőképek a tesztágról. Androidon a „Telepítés appként” sáv
// és a lépések is, iPhone-on a sáv és a lépések. node scripts/jatekos-app-poszt/keszit.mjs [mappa] (alapból az asztalra, „Tavern app és fiók poszt”).
// Elindítja a tesztszervert (memóriabeli adatbázis, mintaadatok: kitalált versenyek és egy mintajátékos), és a végén leállítja.
// Előtte ne fusson másik tesztszerver (3179-es port). A szöveg: szoveg.txt.
import { spawn } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { MongoClient, ObjectId } from 'mongodb';
import { SignJWT } from 'jose';
import puppeteer from 'puppeteer-core';
import sharp from 'sharp';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const OUT = process.argv[2] || join(homedir(), 'Desktop', 'Tavern app és fiók poszt');
const BASE = 'http://localhost:3179';
const SECRET = 'e2e_secret_e2e_secret_e2e_secret_123'; // a tesztszerver kulcsa (tests/e2e/server.mjs)
const NAMES = ['1-lett-appunk', '2-android', '3-iphone', '4-fiok', '5-fiokom', '6-ertesites', '7-push'];
const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const wait = (ms) => new Promise(r => setTimeout(r, ms));
const tmp = mkdtempSync(join(tmpdir(), 'fiok-poszt-'));
mkdirSync(OUT, { recursive: true });

// tesztszerver a Google- és Discord-belépés gombjaival (a kulcsok csak próba-értékek, belépni velük nem lehet)
const server = spawn(process.execPath, [join(ROOT, 'tests/e2e/server.mjs')], {
  cwd: ROOT, stdio: 'ignore',
  env: { ...process.env, GOOGLE_CLIENT_ID: 'kep', GOOGLE_CLIENT_SECRET: 'kep', DISCORD_CLIENT_ID: 'kep', DISCORD_CLIENT_SECRET: 'kep' },
});
const stopServer = () => { try { server.kill('SIGTERM'); } catch { /* már leállt */ } };
process.on('exit', stopServer);
for (let i = 0; i < 180; i++) { try { if ((await fetch(BASE)).status < 500) break; } catch { /* még indul */ } await wait(1000); }

const client = await MongoClient.connect(readFileSync(join(ROOT, 'tests/e2e/.uri'), 'utf8'));
const db = client.db('Tavern');
await db.dropDatabase();
const pad = (n) => String(n).padStart(2, '0');
const day = (o) => { const d = new Date(); d.setDate(d.getDate() + o); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const ev = (name, o, time, category, store, max, cur) => ({ name, date: `${day(o)}T${time}`, category, store, max_players: max, current_players: cur, queue_count: 0, is_open: true, description: '', createdAt: new Date() });
const events = await db.collection('tournaments').insertMany([
  ev('Pokémon Liga', 1, '17:00', 'Pokémon TCG', 'debrecen', 16, 11),
  ev('Riftbound Nexus Night', 2, '18:00', 'Riftbound', 'debrecen', 24, 19),
  ev('Commander este', 3, '18:00', 'Magic: The Gathering', 'miskolc', 20, 8),
  ev('Yu-Gi-Oh! Locals', 4, '17:30', 'Yu-Gi-Oh!', 'jatekceh', 16, 9),
  ev('One Piece verseny', 6, '14:00', 'One Piece Card Game', 'debrecen', 24, 14),
  ev('Lorcana kezdő este', 8, '18:00', 'Disney Lorcana', 'miskolc', 12, 5),
]);
const product = (await db.collection('preorder_products').insertOne({ name: 'Riftbound booster doboz', category: 'Riftbound', price: 52000, isOpen: true, releaseDate: day(20), createdAt: new Date() })).insertedId;

// mintajátékos (Google-lel belépve), és egy friss fiók, ahol még nincs beállítva az érdeklődés (az első belépés kérdése)
const accounts = db.collection('player_accounts');
const me = (await accounts.insertOne({ email: 'adam@pelda.hu', name: 'Kovács Ádám', nick: 'adamka', google: { id: 'kep-1', email: 'adam@pelda.hu', name: 'Kovács Ádám', at: new Date() }, prefs: { stores: ['debrecen'], games: ['Pokémon TCG', 'Riftbound'], topics: ['esemeny', 'elorendeles'], email: true, push: false }, sessionVersion: 0, createdAt: new Date(), lastLoginAt: new Date() })).insertedId;
const fresh = (await accounts.insertOne({ email: 'uj@pelda.hu', name: 'Szabó Lili', nick: 'lili', discord: { id: 'kep-2', username: 'lili', nick: 'Lili', email: 'uj@pelda.hu', at: new Date() }, sessionVersion: 0, createdAt: new Date(), lastLoginAt: new Date() })).insertedId;
const reg = (i, status) => ({ tournamentId: String(events.insertedIds[i]), tournamentName: '', username: 'adamka', name: 'Kovács Ádám', email: 'adam@pelda.hu', accountId: String(me), status, date: new Date(), cancelToken: new ObjectId().toHexString() });
await db.collection('registrations').insertMany([reg(0, 'Aktív'), reg(1, 'Aktív'), reg(4, 'Aktív')]);
await db.collection('preorders').insertOne({ productId: String(product), name: 'Kovács Ádám', email: 'adam@pelda.hu', accountId: String(me), quantity: 1, pickupStore: 'debrecen', date: new Date(), cancelToken: new ObjectId().toHexString() });
const key = new TextEncoder().encode(`${SECRET}|jatekosfiok`);
const cookieFor = (id) => new SignJWT({ typ: 'player', id: String(id), sv: 0 }).setProtectedHeader({ alg: 'HS256' }).setAudience('tavern-jatekos').setIssuedAt().setExpirationTime('1h').sign(key);

const b = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'), headless: 'new' });
try {
  const phone = async (ua, cookieId) => {
    const p = await b.newPage();
    await p.setUserAgent(ua);
    await p.setViewport({ width: 390, height: 780, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    await p.evaluateOnNewDocument(() => { sessionStorage.setItem('tavern-tolto', '1'); localStorage.setItem('tavern_selected_store', 'debrecen'); });
    if (cookieId) await p.setCookie({ name: 'tavern_jatekos', value: await cookieFor(cookieId), url: BASE });
    return p;
  };
  // a fejlesztői szerver „N” jele nem kell a képre
  const open = async (p, path, ms = 2500) => { await p.goto(BASE + path, { waitUntil: 'networkidle2', timeout: 240000 }); await p.addStyleTag({ content: 'nextjs-portal{display:none!important}' }); await wait(ms); };
  const noBanner = (p) => p.evaluate(() => document.querySelector('[data-telepito-banner] [aria-label="Bezárás"]')?.click());
  const shot = async (p, name, bar) => {
    const img = await p.screenshot({ captureBeyondViewport: false });
    const out = join(tmp, `${name}.png`);
    if (bar) await sharp(img).composite([{ input: join(HERE, '../app-poszt', `sav-${bar}.png`), left: 0, top: 1440 }]).png().toFile(out);
    else await sharp(img).toFile(out);
  };
  // a telepítő gomb a lap alján: odagörget, és megnyitja a lépéseket
  const installSteps = async (p) => {
    await noBanner(p);
    await p.evaluate(() => { const btn = document.querySelector('[data-telepites]'); btn?.scrollIntoView({ block: 'center' }); btn?.click(); });
    await wait(1200);
    if (!(await p.evaluate(() => !!document.querySelector('dialog.tavern-app-dialog[open]')))) throw new Error('nem nyílt meg a telepítés lépései');
  };

  // a telepítő sáv a naptár alján (elsőként: a többi képnél a sávot bezárjuk, és azt a böngésző megjegyzi) (4 mp után jelenik meg); iPhone-on magától, Androidon a böngésző telepítési jelzésére
  const waitBanner = async (p, name) => {
    await p.waitForSelector('[data-telepito-banner]', { timeout: 20000 }).catch(() => { throw new Error(`nincs telepítő sáv: ${name}`); });
    await wait(800); await shot(p, name);
  };
  const iosBar = await phone(IOS);
  await open(iosBar, '/naptar', 1000); await waitBanner(iosBar, 'sav-ios');
  const androidBar = await phone(ANDROID);
  await open(androidBar, '/naptar', 500);
  // ha a gépi Chrome nem küldi magától, egy utánzott telepítési jelzés (a sávot ugyanígy mutatná a telefonos Chrome)
  await androidBar.evaluate(() => { if (document.querySelector('[data-telepito-banner]')) return; const e = new Event('beforeinstallprompt', { cancelable: true }); e.prompt = async () => {}; e.userChoice = Promise.resolve({ outcome: 'dismissed' }); window.dispatchEvent(e); });
  await waitBanner(androidBar, 'sav-android');
  const ios = await phone(IOS);
  await open(ios, '/', 4000); await shot(ios, 'fooldal', 'fooldal');
  await open(ios, '/naptar', 4000); await noBanner(ios); await wait(500); await shot(ios, 'naptar', 'naptar');
  await open(ios, '/', 3000); await installSteps(ios); await shot(ios, 'telepites-ios');
  const android = await phone(ANDROID);
  // a gépi Chrome felkínálná a saját telepítőjét (azt nem lehet lefényképezni): így az oldal a saját lépéseit mutatja
  await android.evaluateOnNewDocument(() => window.addEventListener('beforeinstallprompt', (e) => e.stopImmediatePropagation(), true));
  await open(android, '/', 3000); await installSteps(android); await shot(android, 'telepites-android');
  const guest = await phone(IOS);
  await open(guest, '/fiok', 2500); await shot(guest, 'belepes');
  const adam = await phone(IOS, me);
  await open(adam, '/fiok', 3000); await shot(adam, 'fiokom');
  const lili = await phone(IOS, fresh);
  await open(lili, '/fiok', 3000); await shot(lili, 'erdeklodes');

  copyFileSync(join(HERE, 'kepek.html'), join(tmp, 'kepek.html'));
  copyFileSync(join(ROOT, 'public/tavern-icon-512.png'), join(tmp, 'ikon.png'));
  copyFileSync(join(ROOT, 'public/weblapteszt/photos/bolt-asztalok.webp'), join(tmp, 'hatter.webp'));
  const q = await b.newPage();
  await q.setViewport({ width: 1080, height: 1350 });
  await q.goto(pathToFileURL(join(tmp, 'kepek.html')).href, { waitUntil: 'networkidle0' });
  await q.evaluate(() => document.fonts.ready);
  for (const [i, n] of NAMES.entries()) await (await q.$(`section:nth-of-type(${i + 1})`)).screenshot({ path: join(OUT, `${n}.png`) });
  copyFileSync(join(HERE, 'szoveg.txt'), join(OUT, 'szoveg.txt'));
  console.log(`Kész: ${OUT}`);
} finally {
  await b.close(); await client.close(); stopServer(); rmSync(tmp, { recursive: true, force: true });
}
