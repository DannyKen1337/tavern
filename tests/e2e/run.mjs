// Az e2e tesztek futtatója (npm run test:e2e): elindítja a tesztszervert, egymás után lefuttatja a teszteket, a végén leállít.
// Két kör: a szokásos (képfeltöltés kulcs nélkül), és egy ál-ImgBB-vel (sikeres feltöltések) a feltöltési versenyhelyzetekhez.
// Egy fájl: npm run test:e2e -- naptar-havi
// Sima vagy párhuzamos (2026-12-09, a felhasználó kérése: „kérdezze meg, mikor akarok párhuzamosat, mikor simát”):
// a terminálban indítva megkérdezi; közvetlenül: -- --sima, -- --parhuzamos (3 tesztszerver), -- --parhuzamos=4.
// Párhuzamosan a 3179-es mellett a 3180-as, 3181-es… porton is fut egy-egy tesztszerver (saját adatbázissal és build-mappával,
// server.mjs). A fix portú hamis szolgáltatásokat (levelezés, tárhely, belépés, Facebook) és az éles buildet használó körök,
// valamint a stilus-felvetel (a stilus előtt kell) mind a 3179-es szerveren futnak, a megszokott sorrendben.
// Előfeltétel: Google Chrome (CHROME_PATH-szal felülírható); a 3179-es port szabad; ne fusson közben másik `next dev` ebben a mappában.
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline/promises';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const TEST_TIMEOUT = 10 * 60 * 1000; // egy tesztfájl legfeljebb ennyi ideig fut
// a nyilvános oldalak minden gombja kb. 220 kattintás (hideg szerveren 10 percnél is több)
const LONG_TESTS = { gombok: 20 * 60 * 1000, 'gombok-admin': 20 * 60 * 1000, 'gombok-admin2': 20 * 60 * 1000 };
const ROUNDS = [
  { fake: false, tests: ['weblap-jog', 'weblap-ligak', 'weblap-elorendeles', 'weblap-asztalfoglalas', 'weblap-fooldal', 'weblap-kiemeles', 'weblap-jogi', 'weblap-boltok-sav', 'weblap-mozgasok', 'album-oldal', 'weblap-kepbetoltes', 'weblap-felulet', 'weblap-galeria-telefon', 'naptar-havi', 'naptar-oldalak', 'naptar-esemeny', 'nevezesi-dij', 'webshop-alap', 'termekszerkeszto', 'bolt', 'mozgasrendszer', 'admin-webshop', 'webshop-export', 'urlapok', 'admin', 'admin-kozossegi', 'admin-uzenetek', 'admin-levelek', 'admin-push', 'admin-gyorsgombok', 'admin-jatekosok', 'admin-jatekosfiokok', 'checkin-pipa', 'admin-jatek-ikon', 'telefon-ablakok', 'ligak-tobb', 'liga-riftbound', 'liga-riftbound-csv', 'naptar-booster', 'esemeny-kep', 'esemeny-leiras', 'elorendeles-boltok', 'elorendeles-osszecsukas', 'elorendelok', 'kerdes-animacio', 'admin-udvozlo', 'email-ellenorzes', 'regi-cimek', 'biztonsag', 'belepes-feloldas', 'csp', 'hiba-oldal', 'admin-felhivas', 'admin-kezdooldal', 'admin-also-sav', 'nyitvatartas', 'prerelease-elo', 'alkalmazas', 'gomb-atfedes', 'linkek', 'stilus-felvetel', 'akadalymentesseg', 'fokusz'] },
  // minden gomb és kattintás: friss szerveren (a sok teszt után a fejlesztői szerver annyira lelassul, hogy a 10 perc nem elég)
  { fake: false, tests: ['gombok'] },
  { fake: false, tests: ['gombok-admin'] },
  { fake: false, tests: ['gombok-admin2'] },
  // a szerver UTC-ben (mint a Vercelen), a böngésző magyar időben: a szerveren és a böngészőben ugyanaz az idő látszik-e
  { fake: false, env: { TZ: 'UTC' }, tests: ['utc-szerver'] },
  { fake: true, tests: ['weblap-javitasok', 'weblap-galeria', 'weblap-kepek', 'weblap-album-korlat'] },
  // rejtett admin: a szerver a titkos belépő címmel (ADMIN_PATH) fut
  // a boltok Facebook-posztjai a hamis Graph API-ból (a tesztfájl indítja a 25873-as porton)
  { fake: false, env: { META_GRAPH_TEST_BASE: 'http://127.0.0.1:25873', META_PAGES: JSON.stringify([{ store: 'debrecen', id: 'oldal-deb', token: 'deb-token' }, { store: 'miskolc', id: 'oldal-misk', token: 'misk-token' }]) }, tests: ['weblap-facebook-posztok'] },
  { fake: false, env: { ADMIN_PATH: '/kapu-teszt-2026' }, tests: ['admin-kapu', 'regi-vercel-cim'] },
  // bekapcsolt gyorsítótárral (lib/publicCache.js; fejlesztéskor egyébként ki van kapcsolva)
  { fake: false, env: { PUBLIC_CACHE: '1', CRON_SECRET: 'e2e-cron-titok' }, tests: ['gyorsitotar'] },
  // éles build: a service worker csak így fut (app/sw.js)
  { fake: false, env: { E2E_PROD: '1' }, tests: ['alkalmazas-offline', 'ertesitesek', 'emlekezteto', 'stilus'] },
  // tesztkörnyezet (lib/testEnv.js): saját adatbázis, csak a tesztfiókokkal belépve
  { fake: false, env: { TEST_ENV: '1', TEST_USERS: 'TesztTulaj, TavernAdmin', MONGODB_DB: 'TavernTeszt', TEST_SETUP_SECRET: 'e2e-teszt-kulcs' }, tests: ['tesztkornyezet'] },
  // a saját gépen futó tesztkörnyezet (asztali indító): belépés nélkül a belépőre visz, belépés után vissza
  { fake: false, env: { TEST_ENV: '1', TEST_LOCAL: '1', TEST_USERS: 'TavernAdmin', MONGODB_DB: 'TavernTeszt' }, tests: ['tesztkornyezet-helyi'] },
  // levelezéssel és mentéssel: a tesztszerver a hamis SMTP-szervernek és a hamis zárt Blob-tárhelynek küld (tests/e2e/fake-smtp.mjs, fake-blob.mjs; a tesztfájl indítja)
  { fake: false, env: { SMTP_HOST: '127.0.0.1', SMTP_PORT: '25871', SMTP_USER: 'bolt@teszt.hu', SMTP_PASS: 'x', SMTP_INSECURE_TEST: '1', CRON_SECRET: 'e2e-cron-titok', VERCEL_BLOB_API_URL: 'http://127.0.0.1:25876', BACKUP_BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_mentes_titok' }, tests: ['elorendeles-stripe', 'webshop-atvetel', 'webshop-penztar', 'elorendeles-kerdes', 'elorendeles-ertesites', 'admin-levelek-valasz', 'teljes-nev', 'takaritas-mentes', 'napi-mentes', 'korlevel', 'asztalfoglalas-valasz', 'fiok-szerkesztes', 'varolista-level', 'elorendeles-atvetel', 'elorendeles-lemondas', 'varolista-hely', 'prerelease', 'levelek-elkuldott', 'tomeges-uzenet'] },
  // a postafiók olvasásával: hamis IMAP-szerver, nem Gmail-beállítással (ahogy a tavern.hu postafiókja lesz); a tesztfájl indítja
  { fake: false, env: { SMTP_HOST: '127.0.0.1', SMTP_PORT: '25871', SMTP_USER: 'naptar@teszt.hu', SMTP_PASS: 'x', SMTP_INSECURE_TEST: '1', IMAP_HOST: '127.0.0.1', IMAP_PORT: '25877', CRON_SECRET: 'e2e-cron-titok', VERCEL_BLOB_API_URL: 'http://127.0.0.1:25876', BACKUP_BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_mentes_titok', FAKE_PRIVATE_BLOB: '1' }, tests: ['levelek-melleklet'] },
  // játékosfiók: belépés a hamis Google / Discord szolgáltatóval (a tesztfájl indítja a 25878-as porton), levelezéssel az értesítésekhez
  { fake: false, env: { GOOGLE_CLIENT_ID: 'g-teszt', GOOGLE_CLIENT_SECRET: 'g-titok', DISCORD_CLIENT_ID: 'd-teszt', DISCORD_CLIENT_SECRET: 'd-titok', OAUTH_TEST_BASE: 'http://127.0.0.1:25878', SMTP_HOST: '127.0.0.1', SMTP_PORT: '25871', SMTP_USER: 'info@teszt.hu', SMTP_PASS: 'x', SMTP_INSECURE_TEST: '1' }, tests: ['jatekosfiok', 'esemeny-mentes', 'ertesitesi-elozmenyek'] },
  // két postafiók (info és organized play) ugyanazon a szerveren
  { fake: false, env: { SMTP_HOST: '127.0.0.1', SMTP_PORT: '25871', SMTP_USER: 'info@teszt.hu', SMTP_PASS: 'x', SMTP_OP_USER: 'organized.play@teszt.hu', SMTP_OP_PASS: 'y', SMTP_INSECURE_TEST: '1', IMAP_HOST: '127.0.0.1', IMAP_PORT: '25877', CRON_SECRET: 'e2e-cron-titok' }, tests: ['levelek-ket-fiok'] },
];
const args = process.argv.slice(2);
const only = args.filter(a => !a.startsWith('--'));
const modeArg = args.find(a => a === '--sima' || a.startsWith('--parhuzamos'));
const wait = (ms) => new Promise(r => setTimeout(r, ms));
const listening = async (port = 3179) => { try { await fetch(`http://localhost:${port}/api/auth/session`); return true; } catch { return false; } };
// Node 26: ha a port-ellenőrzés kapcsolata épp leálló szerverhez megy, a beépített fetch elkapatlan setTypeOfService
// EINVAL hibát dob; ez csak annyit jelent, hogy a szerver még nem / már nem figyel, a futást nem szakíthatja meg
process.on('uncaughtException', (err) => { if (err?.syscall === 'setTypeOfService') return; throw err; });

// A tesztszerver indítása: a kimenetének utolsó sorai hiba esetén látszanak; ha a szerver kilép, nem várunk tovább
function startServer(fake, extraEnv = {}, port = 3179) {
  const tail = [];
  const keep = (d) => { tail.push(...String(d).split('\n')); tail.splice(0, Math.max(0, tail.length - 30)); };
  const proc = spawn(process.execPath, [`${HERE}server.mjs`], { env: { ...process.env, ...extraEnv, FAKE_IMGBB: fake ? '1' : '', E2E_PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'] });
  proc.stdout.on('data', keep);
  proc.stderr.on('data', keep);
  let exited = false;
  proc.on('exit', () => { exited = true; });
  const ready = async () => {
    for (let i = 0; i < 240; i++) {
      if (exited) throw new Error(`A tesztszerver leállt indulás közben:\n${tail.join('\n')}`);
      if (await listening(port)) return;
      await wait(1000);
    }
    throw new Error(`A tesztszerver nem indult el 4 perc alatt:\n${tail.join('\n')}`);
  };
  return { proc, ready, isAlive: () => !exited, tail };
}

// Bemelegítés: a fő oldalak első (hideg) fordítása itt történik meg, ne az első teszt időkeretében
async function warmUp(port = 3179) {
  for (const path of ['/', '/admin', '/naptar', '/weblapteszt/admin', '/esemeny/x', '/asztalfoglalas', '/elorendeles']) {
    // redirect: manual: a tesztkörnyezet köre belépés nélkül az élő oldalra irányítana
    try { await fetch(`http://localhost:${port}${path}`, { redirect: "manual", signal: AbortSignal.timeout(5 * 60 * 1000) }); } catch { /* a teszt majd jelzi */ }
  }
}

// A következő kör előtt a régi szervernek tényleg le kell állnia (különben a teszt egy leálló szerverbe fut)
async function gone(port = 3179) {
  for (let i = 0; i < 60; i++) {
    if (!(await listening(port))) return;
    await wait(500);
  }
  throw new Error('A tesztszerver nem állt le 30 mp alatt.');
}

// A futás jegyzőkönyve a képes beszámolóhoz (gallery.mjs): tesztenként a kezdete, a vége, az eredménye és a kiírt sorai.
// A képernyőképeket az időpontjuk alapján rendeli a tesztekhez.
mkdirSync(`${HERE}shots`, { recursive: true });
// plan, pid: a haladás kijelzőjéhez (folyamat.mjs)
const testsOf = (round) => round.tests.filter(t => existsSync(`${HERE}${t}.mjs`) && (!only.length || only.includes(t)));
const LOG = { startedAt: Date.now(), endedAt: null, pid: process.pid, plan: ROUNDS.flatMap(testsOf), tests: [] };
const saveLog = () => { try { writeFileSync(`${HERE}shots/_futas.json`, JSON.stringify(LOG)); } catch { /* a beszámoló nem fontosabb a tesztnél */ } };

// melyik teszt meddig tartott legutóbb: ebből becsüli a hátralévő időt a kijelző
const saveTime = (name, ms) => { const f = `${HERE}shots/_idok.json`; let t = {}; try { t = JSON.parse(readFileSync(f, 'utf8')); } catch { /* első futás */ } try { writeFileSync(f, JSON.stringify({ ...t, [name]: ms })); } catch { /* nem fontos */ } };

// quiet: párhuzamos futásnál a teszt kimenete egyben, a végén jelenik meg (különben a tesztek sorai összekeverednének)
const run = (file, round, port = 3179, quiet = false) => new Promise(resolve => {
  const entry = { name: file, fake: !!round?.fake, port, start: Date.now(), end: null, ok: null, lines: [] };
  LOG.tests.push(entry);
  saveLog();
  const child = spawn(process.execPath, [`${HERE}${file}.mjs`], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, E2E_PORT: String(port) } });
  const chunks = [];
  let buf = '';
  const take = (d, out) => {
    if (quiet) chunks.push(String(d)); else out.write(d);
    buf += String(d);
    const parts = buf.split('\n'); buf = parts.pop();
    entry.lines.push(...parts.filter(l => l.trim()).map(l => l.slice(0, 500)));
    if (entry.lines.length > 400) entry.lines.splice(0, entry.lines.length - 400);
  };
  child.stdout.on('data', d => take(d, process.stdout));
  child.stderr.on('data', d => take(d, process.stderr));
  const limit = LONG_TESTS[file] || TEST_TIMEOUT;
  const timer = setTimeout(() => { const m = `  IDŐTÚLLÉPÉS: ${file} (${limit / 60000} perc)`; console.log(m); entry.lines.push(m); child.kill('SIGKILL'); }, limit);
  child.on('exit', code => {
    clearTimeout(timer);
    if (buf.trim()) entry.lines.push(buf.slice(0, 500));
    Object.assign(entry, { end: Date.now(), ok: code === 0 });
    if (entry.ok) saveTime(file, entry.end - entry.start);
    if (quiet) process.stdout.write(`\n== ${file} (${port})\n${chunks.join('')}`);
    saveLog();
    resolve(code === 0);
  });
});

// Sima vagy párhuzamos: a kapcsolóból, a terminálban kérdésre; ha nem terminálból fut (pl. Claude indítja), sima
async function askWorkers() {
  if (modeArg === '--sima') return 1;
  if (modeArg) return Math.min(6, Math.max(2, Number(modeArg.split('=')[1]) || 3));
  if (!process.stdin.isTTY) { console.log('Sima futás (párhuzamosan: npm run test:e2e -- --parhuzamos).'); return 1; }
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const a = (await rl.question('\nHogyan fussanak az e2e tesztek?\n  1 – sima: egy tesztszerver, kevésbé terheli a gépet\n  2 – párhuzamos: 3 tesztszerver egyszerre, kb. 2–3-szor gyorsabb\nVálassz (1 vagy 2, Enter: 1): ')).trim();
  rl.close();
  return a === '2' ? 3 : 1;
}
const WORKERS = await askWorkers();
const PORTS = Array.from({ length: WORKERS }, (_, i) => 3179 + i);
for (const port of PORTS) {
  if (await listening(port)) {
    console.error(`A ${port}-es porton már fut valami (talán egy előző tesztszerver). Állítsd le, és futtasd újra.`);
    process.exit(1);
  }
}
LOG.workers = WORKERS;
saveLog();
const failed = [];

// Egy egység: egy kör (vagy a nagy kör egy szelete) egy tesztszerveren; a szerver az egység végén leáll
async function runUnit({ round, tests }, port, quiet) {
  const server = startServer(round.fake, round.env, port);
  try {
    await server.ready();
    await warmUp(port);
    for (const t of tests) {
      if (!quiet) console.log(`\n== ${t}${round.fake ? ' (ál-ImgBB)' : ''}${round.env?.ADMIN_PATH ? ' (rejtett admin)' : ''}${round.env?.SMTP_HOST ? ' (levelezéssel)' : ''}`);
      if (!server.isAlive()) { console.log(`\n== ${t} (${port})\n  A tesztszerver közben leállt:\n${server.tail.join('\n')}`); failed.push(t); continue; }
      if (!(await run(t, round, port, quiet))) failed.push(t);
    }
  } catch (err) {
    console.error(`[${port}] ${err.message}`);
    failed.push(...tests);
  } finally {
    server.proc.kill('SIGTERM');
    await gone(port);
  }
}

if (WORKERS === 1) {
  for (const round of ROUNDS) {
    const tests = testsOf(round);
    if (tests.length) await runUnit({ round, tests }, 3179, false);
  }
} else {
  // a 3179-es szerverhez kötött körök: fix portú hamis szolgáltatás, éles build, és a stilus-felvetel (a stilus előtt)
  const pinned = (round) => round.fake || !!round.env?.E2E_PROD || /:2587\d/.test(JSON.stringify(round.env || {}));
  let times = {}; try { times = JSON.parse(readFileSync(`${HERE}shots/_idok.json`, 'utf8')); } catch { /* első futás */ }
  const est = (t) => times[t] || 60000;
  const first = [], shared = [];
  for (const round of ROUNDS) {
    let tests = testsOf(round);
    if (!tests.length) continue;
    if (pinned(round)) { first.push({ round, tests }); continue; }
    if (tests.includes('stilus-felvetel')) { first.unshift({ round, tests: ['stilus-felvetel'] }); tests = tests.filter(t => t !== 'stilus-felvetel'); }
    // a nagy kört kb. 12 perces szeletekre bontjuk (minden szelet saját, friss szerveren fut)
    let slice = [], sum = 0;
    for (const t of tests) {
      slice.push(t); sum += est(t);
      if (sum >= 12 * 60000) { shared.push({ round, tests: slice, sum }); slice = []; sum = 0; }
    }
    if (slice.length) shared.push({ round, tests: slice, sum });
  }
  shared.sort((a, b) => b.sum - a.sum); // a leghosszabbak előre, hogy a végén ne egy szerver dolgozzon egyedül
  console.log(`Párhuzamos futás: ${WORKERS} tesztszerver (${PORTS.join(', ')}); a kész tesztek kimenete egyben jelenik meg.`);
  await Promise.all(PORTS.map(async (port, i) => {
    if (i) await wait(i * 20000); // a szerverek ne egyszerre forduljanak (a hideg fordítás sok gépidő)
    const mine = i === 0 ? first : [];
    for (let unit; (unit = mine.shift() || shared.shift());) await runUnit(unit, port, true);
  }));
}
LOG.endedAt = Date.now();
LOG.failed = failed;
saveLog();
console.log(failed.length ? `\nHIBÁS: ${failed.join(', ')}` : '\nMinden e2e teszt rendben.');
console.log('Képes beszámoló: node tests/e2e/gallery.mjs');
process.exit(failed.length ? 1 : 0);
