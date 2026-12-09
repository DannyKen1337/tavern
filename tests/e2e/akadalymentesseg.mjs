// Akadálymentesség (2026-12-08): az axe-core (az eslint-plugin-jsx-a11y hozza, a node_modules-ban van) minden fontosabb
// oldalon, gépen és telefonon, a WCAG 2.1 A és AA szabályaival. A talált hibákat oldalanként kiírja; a teszt akkor
// rendben, ha egyetlen oldalon sincs „serious” vagy „critical” súlyú hiba (a kisebbeket csak kiírja).
// Egyedül: npm run test:e2e -- akadalymentesseg
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { SignJWT } from 'jose';
import { openDb, token, browser, page, wait, ok, summary, BASE, SECRET, SHOTS } from './lib.mjs';

const AXE = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const RULES = { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] }, resultTypes: ['violations'] };
const ALL = process.env.AXE_MIND === '1'; // a kisebb súlyú hibák részleteit is kiírja

const { client, db } = await openDb();
const pad = (n) => String(n).padStart(2, '0');
const day = (o) => { const d = new Date(); d.setDate(d.getDate() + o); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const ev = String((await db.collection('tournaments').insertOne({ name: 'Akadálymentes Kupa', date: `${day(2)}T17:00`, category: 'Pokémon TCG', store: 'debrecen', max_players: 16, current_players: 1, is_open: true, description: 'Gyere el!', createdAt: new Date() })).insertedId);
await db.collection('preorder_products').insertOne({ name: 'Próba doboz', category: 'Pokémon TCG', price: 19990, isOpen: true, createdAt: new Date() });
await db.collection('registrations').insertOne({ tournamentId: ev, username: 'Kartyas Karcsi', email: 'karcsi@pelda.hu', status: 'registered', createdAt: new Date() });
const owner = (await db.collection('users').insertOne({ username: 'AxeTulaj', email: 'axe@pelda.hu', password: 'x', role: 'owner', lastSeenChangelog: '9999' })).insertedId;
const ownTok = await token(owner, 'AxeTulaj', 'owner');

const PUBLIC = ['/', '/hirek', '/galeria', '/aszf', '/adatkezeles', '/impresszum', '/naptar', `/esemeny/${ev}`, `/jelentkezes/${ev}`, '/elorendeles', '/asztalfoglalas', '/liga', '/fiok', '/nincs-ilyen-oldal', '/embed', '/elorendeles?embed=1', '/asztalfoglalas?embed=1', '/pokemon/prerelease-debrecen'];
const ADMIN = ['/admin', '/admin?lap=foglalasok', '/admin?lap=tovabbiak', `/admin/checkin?event=${ev}`, '/admin/jatekosok', '/admin/jatekosfiokok', '/admin/elorendeles', '/admin/uzenetek', '/admin/levelek', '/admin/generator', '/admin/felhasznalok', '/admin/liga', '/admin/statisztika', '/admin/telitettseg', '/admin/prerelease', '/admin/ertesitesek', '/admin/nyitvatartas', '/admin/rendszer', '/weblapteszt/admin'];

const b = await browser();
const bad = [];
let checked = 0;
// axe az oldal aktuális állapotán; a súlyos hibás nézetet feljegyzi
async function audit(p, name) {
  await p.evaluate(AXE);
  const v = await p.evaluate((rules) => window.axe.run(document, rules).then(r => r.violations.map(x => ({ id: x.id, impact: x.impact, help: x.help, nodes: x.nodes.slice(0, 4).map(n => `${n.target.join(' ')} – ${(n.failureSummary || '').replace(/\s+/g, ' ').slice(0, 160)}`), count: x.nodes.length }))), RULES);
  checked++;
  const serious = v.filter(x => x.impact === 'serious' || x.impact === 'critical');
  if (serious.length) bad.push(name);
  for (const x of v) {
    if (!ALL && !(x.impact === 'serious' || x.impact === 'critical')) { console.log(`  (${name}: ${x.impact} ${x.id} ×${x.count})`); continue; }
    console.log(`  ${name}: ${x.impact} ${x.id} ×${x.count} – ${x.help}`);
    for (const n of x.nodes) console.log(`      ${n}`);
  }
}
async function open(cookie, w, h, path, view) {
  const p = await page(b, cookie, w, h);
  await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await p.evaluateOnNewDocument((view) => { try { localStorage.setItem('tavern_selected_store', 'debrecen'); if (view) localStorage.setItem('tavern-naptar-nezet', view); } catch { /* nincs tároló */ } }, view);
  await p.goto(`${BASE}${path}`, { waitUntil: 'networkidle2', timeout: 240000 });
  await wait(2500);
  return p;
}
try {
  for (const [cookie, paths] of [[null, PUBLIC], [ownTok, ADMIN]]) {
    for (const [w, h] of [[1280, 900], [402, 874]]) {
      for (const path of paths) {
        const p = await open(cookie, w, h, path);
        await audit(p, `${w} ${path.replace(ev, 'ESEMENY')}`);
        await p.close();
      }
    }
  }
  ok(checked === (PUBLIC.length + ADMIN.length) * 2, `${checked} oldalnézet átnézve`);

  // Felugró ablakok és állapotok: a nap eseményei (havi nézet, gépen), az esemény ablaka (lista, telefonon),
  // a jelentkezés hibás kitöltése, a belépett játékos Fiókom oldala
  const states = [];
  {
    const p = await open(null, 1280, 900, '/naptar', 'month');
    const d = await p.$(`[data-day="${day(2)}"]`);
    if (d) {
      await d.click();
      await p.waitForSelector('.ant-modal', { visible: true, timeout: 10000 });
      await wait(600);
      await audit(p, '1280 /naptar – a nap ablaka');
      states.push('nap ablaka');
      // billentyűzettel is megnyitható: a nap száma gomb, Enterre nyílik
      await p.keyboard.press('Escape');
      await wait(600);
      await p.focus(`[data-day="${day(2)}"]`);
      await p.keyboard.press('ArrowLeft');
      await p.keyboard.press('ArrowRight');
      await p.screenshot({ path: `${SHOTS}akadalymentesseg-havi-fokusz.png` });
      await p.keyboard.press('Enter');
      ok(!!(await p.waitForSelector('.ant-modal', { visible: true, timeout: 5000 }).catch(() => null)), 'a havi nézetben a nap billentyűzettel is megnyílik');
    }
    await p.close();
  }
  {
    const p = await open(null, 402, 874, '/naptar', 'list');
    await p.waitForFunction(() => [...document.querySelectorAll('div, span, h3, h4, strong')].some(e => e.textContent.trim() === 'Akadálymentes Kupa'), { timeout: 20000 });
    await p.evaluate(() => {
      const t = [...document.querySelectorAll('div, span, h3, h4, strong')].filter(e => e.textContent.trim() === 'Akadálymentes Kupa' && e.offsetParent).pop();
      (t.closest('[role="button"], [style*="cursor: pointer"]') || t).click();
    });
    await p.waitForSelector('[data-esemeny-leiras]', { timeout: 10000 });
    await wait(600);
    await audit(p, '402 /naptar – az esemény ablaka');
    states.push('esemény ablaka');
    await p.close();
  }
  for (const [w, h] of [[1280, 900], [402, 874]]) {
    const p = await open(null, w, h, `/jelentkezes/${ev}`);
    const btn = await p.$('form button[type="submit"]');
    if (btn) {
      await btn.click();
      await wait(800);
      await audit(p, `${w} /jelentkezes – üres beküldés`);
      states.push(`jelentkezés ${w}`);
    }
    await p.close();
  }
  {
    const accId = (await db.collection('player_accounts').insertOne({ nick: 'AxeJatekos', name: 'Axe Játékos', email: 'axe.jatekos@pelda.hu', google: { id: 'g-axe', email: 'axe.jatekos@pelda.hu', name: 'Axe Játékos', at: new Date() }, sessionVersion: 0, createdAt: new Date(), lastLoginAt: new Date() })).insertedId;
    const pTok = await new SignJWT({ typ: 'player', id: String(accId), sv: 0 }).setProtectedHeader({ alg: 'HS256' }).setAudience('tavern-jatekos').setIssuedAt().setExpirationTime('1h').sign(new TextEncoder().encode(`${SECRET}|jatekosfiok`));
    for (const [w, h] of [[1280, 900], [402, 874]]) {
      for (const hash of ['', '#ertesitesek', '#fiok']) {
        const p = await page(b, null, w, h);
        await b.setCookie({ name: 'tavern_jatekos', value: pTok, domain: 'localhost', path: '/' });
        await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
        await p.goto(`${BASE}/fiok${hash}`, { waitUntil: 'networkidle2', timeout: 240000 });
        await wait(2000);
        const inside = await p.evaluate(() => !document.querySelector('[data-fiok-belepes]'));
        if (inside) { await audit(p, `${w} /fiok${hash} (belépve)`); states.push(`fiók${hash} ${w}`); }
        await p.close();
      }
    }
  }
  // A főoldal ablakai: a bolt térképe és az „Írj nekünk” űrlap (üresen beküldve is)
  for (const [w, h] of [[1280, 900], [402, 874]]) {
    const p = await open(null, w, h, '/');
    const map = await p.$('[data-map]');
    if (map) {
      await map.evaluate(e => e.scrollIntoView({ block: 'center' }));
      await map.click();
      await wait(2500);
      await audit(p, `${w} / – a bolt térképe`);
      states.push(`térkép ${w}`);
      await p.keyboard.press('Escape');
      await wait(1500);
    }
    const ask = await p.$('[data-weboldal-kerdes] [data-kerdes-gomb]');
    if (ask) {
      await ask.evaluate(e => { e.scrollIntoView({ block: 'center' }); e.click(); });
      await wait(1500);
      await audit(p, `${w} / – Írj nekünk`);
      const send = await p.$('[data-weboldal-kerdes] form button[type="submit"]');
      if (send) { await send.click(); await wait(800); await audit(p, `${w} / – Írj nekünk, üresen beküldve`); }
      states.push(`Írj nekünk ${w}`);
    }
    await p.close();
  }
  // Az admin „Új esemény” ablaka
  {
    const p = await open(ownTok, 1280, 900, '/admin');
    const clicked = await p.evaluate(() => { const x = [...document.querySelectorAll('button')].find(e => e.textContent.includes('Új esemény') && e.offsetParent); x?.click(); return !!x; });
    if (clicked) {
      await p.waitForSelector('.ant-modal, [role="dialog"]', { visible: true, timeout: 10000 }).catch(() => {});
      await wait(1000);
      await audit(p, '1280 /admin – Új esemény');
      states.push('új esemény');
    }
    await p.close();
  }
  ok(states.length >= 14, `a felugró ablakok és állapotok is átnézve (${states.join(', ')})`);
  ok(bad.length === 0, `nincs súlyos akadálymentességi hiba (${bad.join(', ') || 'egy sem'})`);
} finally {
  await b.close();
  await client.close();
  summary();
}
