// Hosszú link vagy szó az esemény leírásában (2026-12-08, az élő oldalon látott hiba: telefonon kilógott a keretből).
// Az esemény oldalán, a naptár eseményablakában és az előrendelés termékleírásában a szöveg a dobozon belül törik.
import { openDb, browser, page, ok, summary, wait, BASE } from './lib.mjs';

const { client, db } = await openDb();
const pad = (n) => String(n).padStart(2, '0');
const day = (o) => { const d = new Date(); d.setDate(d.getDate() + o); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const LINK = 'https://www.facebook.com/groups/tavernpokemondebrecenkozossegicsoport/permalink/1234567890123456789/?mibextid=abcdefghijkl';
const desc = `Gyere el!\nCsatlakozz a csoporthoz: ${LINK}\nNevezés a helyszínen.`;
const id = String((await db.collection('tournaments').insertOne({ name: 'Hosszú Link Verseny', date: `${day(1)}T17:00`, category: 'Pokémon TCG', store: 'debrecen', max_players: 16, current_players: 0, is_open: true, description: desc, createdAt: new Date() })).insertedId);
await db.collection('preorder_products').insertOne({ name: 'Hosszú leírású doboz', category: 'Pokémon TCG', price: 19990, isOpen: true, description: `Részletek: ${LINK}`, createdAt: new Date() });

// a doboz (és a lap) nem szélesebb a képernyőnél, a szöveg nem lóg ki a dobozából
const fits = (pg, sel) => pg.evaluate((sel) => {
  const el = document.querySelector(sel);
  if (!el) return { found: false };
  const r = el.getBoundingClientRect();
  return { found: true, inside: r.left >= 0 && r.right <= innerWidth + 0.5, noOverflow: el.scrollWidth <= el.clientWidth + 1, page: document.documentElement.scrollWidth <= innerWidth, w: Math.round(r.width), sw: el.scrollWidth, cw: el.clientWidth };
}, sel);

const b = await browser();
try {
  for (const [w, h] of [[402, 874], [320, 640]]) {
    const p = await page(b, null, w, h);
    await p.goto(`${BASE}/esemeny/${id}`, { waitUntil: 'networkidle2' });
    const f = await fits(p, '[data-esemeny-leiras]');
    ok(f.found && f.inside && f.noOverflow && f.page, `${w} px: az esemény oldalán a hosszú link a leírás dobozán belül törik (${JSON.stringify(f)})`);
    await p.close();
  }

  const c = await page(b, null, 402, 874);
  await c.evaluateOnNewDocument(() => { try { localStorage.setItem('tavern_selected_store', 'debrecen'); localStorage.setItem('tavern-naptar-nezet', 'list'); } catch { /* nincs tároló */ } });
  await c.goto(`${BASE}/naptar`, { waitUntil: 'networkidle2' });
  await c.waitForFunction(() => [...document.querySelectorAll('div, span, h3, h4, strong')].some(e => e.textContent.trim() === 'Hosszú Link Verseny'), { timeout: 20000 });
  await c.evaluate(() => {
    const t = [...document.querySelectorAll('div, span, h3, h4, strong')].filter(e => e.textContent.trim() === 'Hosszú Link Verseny' && e.offsetParent).pop();
    (t.closest('[role="button"], [style*="cursor: pointer"]') || t).click();
  });
  await c.waitForSelector('[data-esemeny-leiras]', { timeout: 10000 });
  await wait(500);
  const m = await fits(c, '[data-esemeny-leiras]');
  ok(m.found && m.inside && m.noOverflow && m.page, `a naptár eseményablakában is a dobozon belül törik (${JSON.stringify(m)})`);
  await c.close();

  const e = await page(b, null, 402, 874);
  await e.goto(`${BASE}/elorendeles`, { waitUntil: 'networkidle2' });
  const pr = await e.evaluate(() => {
    const el = [...document.querySelectorAll('span')].find(s => s.textContent.startsWith('Részletek: https://'));
    if (!el) return { found: false };
    const r = el.getBoundingClientRect();
    return { found: true, inside: r.right <= innerWidth + 0.5, page: document.documentElement.scrollWidth <= innerWidth, w: Math.round(r.width) };
  });
  ok(pr.found && pr.inside && pr.page, `az előrendelés termékleírásában is (${JSON.stringify(pr)})`);
} finally {
  await b.close(); await client.close(); summary();
}
