// Riftbound liga: a verseny állásának (…-standings-round-N.csv) feltöltése. Az ablak előbb megkérdezi, hány pont jár a
// győzelemért, a döntetlenért, a vereségért és a megjelenésért, utána a fájlból kiszámolja, és az előnézet jóváhagyása után
// a játékosok összpontjához adja. Párosítás Riot-azonosító, ennek hiányában név szerint; akit nem talál, új játékos lesz.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { openDb, token, browser, page, ok, summary, wait, SHOTS, BASE } from './lib.mjs';

const CSV = '\uFEFFRank,Player Name,Record,Score,OMW%,GW%,OGW%,Deck Legend\r\n'
  + '1,Gegegeri#EUNE,"=""4-0-0""",12,52.00,80.00,50.01,\r\n'
  + '2,DannyKen#1337,"=""3-1-0""",9,55.44,50.00,52.48,\r\n'
  + '5,Jäg#PASUY,"=""2-1-1""",7,54.08,62.50,50.72,\r\n'
  + '10,Flagger#7777,"=""1-2-1""",4,58.25,44.44,53.87,\r\n';
const FILE = join(tmpdir(), 'tavern-evzaro-nexus-night-standings-round-4.csv');
writeFileSync(FILE, CSV);

const { client, db } = await openDb();
const owner = (await db.collection('users').insertOne({ username: 'Tulaj', email: 'o@x.hu', password: 'x', role: 'owner', lastSeenChangelog: '9999' })).insertedId;
const tok = await token(owner, 'Tulaj', 'owner');
const post = async (actionType, payload) => { const r = await fetch(`${BASE}/api/admin-leagues`, { method: 'POST', headers: { Cookie: `tavern_session=${tok}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ actionType, payload }) }); return { status: r.status, ...(await r.json().catch(() => ({}))) }; };

const b = await browser();
try {
  const rb = await post('CREATE_LEAGUE', { category: 'Riftbound', name: 'Riftbound liga', autoStores: [] });
  const op = await post('CREATE_LEAGUE', { category: 'One Piece Card Game', name: 'One Piece liga', autoStores: [] });
  await db.collection('league_players').insertMany([
    { leagueId: rb.id, nickname: 'DannyKen', riotId: 'DannyKen#1337', points: 10, source: 'rgn', eventIds: [], createdAt: new Date() },
    { leagueId: rb.id, nickname: 'Flagger', fullName: '', riotId: null, source: 'event', eventIds: [], createdAt: new Date() },
    { leagueId: rb.id, nickname: 'Garen', riotId: 'Garen#EUNE', points: 4, source: 'rgn', eventIds: [], createdAt: new Date() },
  ]);

  ok((await post('UPLOAD_RB_CSV', { leagueId: rb.id, csv: CSV, rules: { win: 3, draw: 1 } })).status === 400, 'pontozás nélkül nem tölthető fel');
  ok((await post('UPLOAD_RB_CSV', { leagueId: op.id, csv: CSV, rules: { win: 3, draw: 1, loss: 0, attendance: 1 } })).status === 400, 'más játék ligájába nem tölthető fel');

  const p = await page(b, tok);
  await p.goto(`${BASE}/admin/liga`, { waitUntil: 'networkidle2', timeout: 240000 });
  await p.waitForFunction(() => document.body.innerText.includes('Játék'), { timeout: 60000 });
  await p.evaluate(() => [...document.querySelectorAll('.ant-segmented-item')].find(x => x.textContent.trim() === 'Riftbound')?.click());
  await p.waitForSelector('[data-rb-csv-gomb]', { timeout: 15000 });
  await p.click('[data-rb-csv-gomb]');
  await p.waitForSelector('[data-rb-csv]', { visible: true, timeout: 10000 });
  const labels = await p.$$eval('[data-rb-szabaly]', els => els.map(e => e.closest('label').innerText.trim()));
  ok(labels.join(',') === 'Győzelem,Döntetlen,Vereség,Megjelenés', `először a négy pontot kérdezi (${labels.join(', ')})`);
  ok(await p.$eval('[data-rb-csv-mentes]', el => el.disabled), 'fájl nélkül a jóváhagyás nem nyomható');

  for (const [key, v] of [['win', 3], ['draw', 1], ['loss', 0], ['attendance', 1]]) await p.type(`input[data-rb-szabaly="${key}"]`, String(v));
  await (await p.$('[data-rb-csv] input[type=file]')).uploadFile(FILE);
  await p.waitForSelector('[data-rb-csv-sor]', { timeout: 10000 });
  const row = (name) => p.$eval(`[data-rb-csv-sor="${name}"]`, el => el.innerText);
  const val = (name) => p.$eval(`[data-rb-csv-sor="${name}"] .ant-input-number input`, el => el.value);
  ok(await val('DannyKen#1337') === '10' && /Már a ligában: DannyKen#1337/.test(await row('DannyKen#1337')) && /10 → 20/.test(await row('DannyKen#1337')), 'Riot-azonosító szerint párosít: DannyKen 3-1-0 = 10 pont, összpont 10 → 20');
  ok(await val('Flagger#7777') === '5' && /Már a ligában: Flagger/.test(await row('Flagger#7777')), 'Riot-azonosító nélkül név szerint párosít: Flagger 1-2-1 = 5 pont');
  ok(await val('Gegegeri#EUNE') === '13' && /Új játékos/.test(await row('Gegegeri#EUNE')), 'akit nem talál, új játékos: Gegegeri 4-0-0 = 13 pont');
  ok(/2 győzelem · 1 döntetlen · 1 vereség/.test(await row('Jäg#PASUY')), 'a Record mezőből győzelem, döntetlen, vereség');
  ok(/4\. forduló/.test(await p.$eval('[data-rb-csv]', el => el.innerText)), 'jelzi, hányadik forduló utáni az állás');

  const jag = await p.$('[data-rb-csv-sor="Jäg#PASUY"] .ant-input-number input');
  await jag.click({ clickCount: 3 });
  await jag.type('20');
  await wait(200);
  ok(/Kézzel átírva \(számolt: 8\)/.test(await row('Jäg#PASUY')), 'a pont kézzel átírható (Jäg: számolt 8 → 20)');
  await p.screenshot({ path: `${SHOTS}liga-riftbound-csv.jpg`, quality: 60 });

  await p.click('[data-rb-csv-mentes]');
  await p.waitForSelector('.ant-popconfirm', { visible: true, timeout: 5000 });
  await p.evaluate(() => [...document.querySelectorAll('.ant-popconfirm button')].find(x => x.textContent.includes('Igen, rögzítsd'))?.click());
  await p.waitForFunction(() => !document.querySelector('[data-rb-csv]') || !document.querySelector('[data-rb-csv]').offsetParent, { timeout: 15000 }).catch(() => {});
  await wait(500);
  const saved = await db.collection('league_players').find({ leagueId: rb.id }).toArray();
  const by = (riot) => saved.find(x => x.riotId === riot);
  ok(by('DannyKen#1337')?.points === 20, `a meglévő pontjához adódott: DannyKen 20 (${by('DannyKen#1337')?.points})`);
  ok(by('Flagger#7777')?.points === 5 && by('Flagger#7777')?.nickname === 'Flagger', 'a név szerint párosított játékos megkapta a Riot-azonosítót és a pontot');
  ok(by('Gegegeri#EUNE')?.points === 13 && by('Gegegeri#EUNE')?.nickname === 'Gegegeri', 'az új játékos bekerült (becenév: Gegegeri, 13 pont)');
  ok(by('Jäg#PASUY')?.points === 20, 'a kézzel átírt pont került be (Jäg 20)');
  ok(by('Garen#EUNE')?.points === 4, 'aki nem volt a versenyen, annak a pontja nem változott');
  const log = await db.collection('audit_logs').findOne({ action: 'LIGA PONTOK', details: /CSV feltöltve \(Riftbound\)/ });
  ok(!!log && /győzelem 3, döntetlen 1, vereség 0, megjelenés 1/.test(log.details) && /DannyKen#1337: 10 → 20/.test(log.details) && /Jäg#PASUY: 8 → 20/.test(log.details), 'naplózva: pontozás, régi → új összpont, kézi átírás');

  ok((await post('UPLOAD_RB_CSV', { leagueId: rb.id, csv: CSV, rules: { win: 3, draw: 1, loss: 0, attendance: 1 } })).status === 409, 'ugyanaz az állás kétszer nem tölthető fel');

  await p.waitForSelector('[data-rb-csv-gomb]', { visible: true, timeout: 10000 });
  await p.click('[data-rb-csv-gomb]');
  await p.waitForSelector('[data-rb-csv]', { visible: true, timeout: 10000 });
  const pre = await p.$$eval('input[data-rb-szabaly]', els => els.map(e => e.value).join(','));
  ok(pre === '3,1,0,1', `legközelebb a legutóbbi pontozás van beírva (${pre})`);
  await p.keyboard.press('Escape');

  const m = await page(b, tok, 402, 874);
  await m.goto(`${BASE}/admin/liga`, { waitUntil: 'networkidle2', timeout: 240000 });
  await m.waitForFunction(() => document.body.innerText.includes('Játék'), { timeout: 60000 });
  await m.evaluate(() => [...document.querySelectorAll('.ant-segmented-item')].find(x => x.textContent.trim() === 'Riftbound')?.click());
  await m.waitForSelector('[data-rb-csv-gomb]', { timeout: 15000 });
  await m.evaluate(() => document.querySelector('[data-rb-csv-gomb]').click());
  await m.waitForSelector('[data-rb-csv]', { visible: true, timeout: 10000 });
  await (await m.$('[data-rb-csv] input[type=file]')).uploadFile(FILE);
  await m.waitForSelector('[data-rb-csv-sor]', { timeout: 10000 });
  await wait(300);
  ok(await m.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1 && [...document.querySelectorAll('[data-rb-csv-sor]')].every(el => el.getBoundingClientRect().right <= window.innerWidth + 1)), 'telefonon az ablak kifér, nincs vízszintes görgetés');
  ok(/már feltöltötték/.test(await m.$eval('[data-rb-csv]', el => el.innerText)), 'a már feltöltött fájlnál az ablak is szól');
  await m.screenshot({ path: `${SHOTS}liga-riftbound-csv-telefon.jpg`, quality: 60 });
  console.log('  böngészőhibák:', [...p.errs, ...m.errs].join(' | ') || 'nincs');
} finally {
  await b.close(); await client.close(); summary();
}
