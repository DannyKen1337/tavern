// Weboldal-szerkesztő, Galéria fül telefonon (a felhasználó jelezte, 2026-12-11: „nagyon össze van csúszva, a lenyíló nyíl stb.”):
// semmi nem lóg ki, a szövegek nem takarják egymást, a lenyíló sorok nyila a helyén, a gombok és mezők ujjal is nyomhatók.
import { openDb, token, browser, page, ok, summary, wait, SHOTS, BASE } from './lib.mjs';

const { client, db } = await openDb();
const id = (await db.collection('users').insertOne({ username: 'Galeria', email: 'g@x.hu', password: 'x', role: 'admin', features: ['website'], allowedCategories: [], allowedStores: [] })).insertedId;
const tok = await token(id, 'Galeria', 'admin');
const pic = (n) => ({ picture: `https://teszt.public.blob.vercel-storage.com/galeria/kep-${n}-400x300-1000.jpg`, caption: n % 2 ? '' : 'Döntő, asztal 1' });
const albums = [
  { title: 'Pokémon Prerelease Ascended Heroes – nagyon hosszú esemény neve', date: '2026-11-22', game: 'Pokémon TCG', store: 'debrecen', pictures: Array.from({ length: 6 }, (_, i) => pic(i)) },
  { title: 'Pokeween', date: '2026-10-31', game: 'Pokémon TCG', store: 'miskolc', pictures: Array.from({ length: 3 }, (_, i) => pic(i + 10)) },
  { title: 'Riftbound Skirmish', date: '2026-11-08', game: 'Riftbound', store: 'jatekceh', pictures: [] },
];
await db.collection('website_content').insertOne({ _id: 'draft', albums: { title: 'Galéria', lead: 'Képek a versenyekről.', albums } });

// a látható elemek gondjai: kilóg a képernyőből, vagy két szöveg / vezérlő egymásra csúszik
const problems = (p) => p.evaluate(() => {
  // látható: nem rejtett (a csukott album belseje, a csak felolvasónak szóló felirat sem), és nem a rögzített sávokban (fejléc, mentés, fülek)
  const pinned = (el) => { for (let e = el; e; e = e.parentElement) { const p = getComputedStyle(e).position; if (p === 'fixed' || p === 'sticky') return true; } return false; };
  const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 2 && r.height > 2 && el.checkVisibility({ checkVisibilityCSS: true, contentVisibilityAuto: true }) && !pinned(el); };
  const label = (el) => `${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? `.${el.className.split(' ')[0].slice(0, 24)}` : ''} „${(el.innerText || el.value || el.getAttribute('aria-label') || '').trim().slice(0, 30)}”`;
  const main = document.querySelector('main') || document.body;
  const all = [...main.querySelectorAll('button, a, input, select, textarea, summary, label, h1, h2, h3, p, small, b, span, img, [role="button"]')].filter(vis);
  const out = all.filter(el => el.getBoundingClientRect().right > innerWidth + 1 || el.getBoundingClientRect().left < -1).map(el => `kilóg: ${label(el)} (${Math.round(el.getBoundingClientRect().left)}–${Math.round(el.getBoundingClientRect().right)})`);
  const ctrl = all.filter(el => el.matches('button, a, input, select, textarea, summary, [role="button"]'));
  const leaf = all.filter(el => el.matches('b, span, small, p, h1, h2, h3') && !el.querySelector('button, input, select, textarea, a') && el.innerText.trim());
  const hit = (a, b) => { const r = a.getBoundingClientRect(); const s = b.getBoundingClientRect(); const x = Math.min(r.right, s.right) - Math.max(r.left, s.left); const y = Math.min(r.bottom, s.bottom) - Math.max(r.top, s.top); return x > 3 && y > 3; };
  const over = [];
  for (const a of [...ctrl, ...leaf]) for (const b of ctrl) if (a !== b && !a.contains(b) && !b.contains(a) && hit(a, b)) over.push(`egymáson: ${label(a)} × ${label(b)}`);
  const small = ctrl.filter(el => !el.matches('input[type="checkbox"], input[type="radio"]') && el.getBoundingClientRect().height < 40 && el.offsetParent).map(el => `kicsi (${Math.round(el.getBoundingClientRect().height)} px): ${label(el)}`);
  return { out: [...new Set(out)].slice(0, 15), over: [...new Set(over)].slice(0, 15), small: [...new Set(small)].slice(0, 15), sw: document.documentElement.scrollWidth };
});

const b = await browser();
try {
  for (const w of [402, 360]) {
    const p = await page(b, tok, w, 874);
    await p.goto(`${BASE}/weblapteszt/admin?lap=albums`, { waitUntil: 'networkidle2', timeout: 240000 });
    await p.waitForSelector('details summary', { timeout: 60000 }).catch(async () => { await p.screenshot({ path: `${SHOTS}galeria-szerk-hiba.jpg`, quality: 70 }); console.log('  oldal:', p.url(), (await p.evaluate(() => document.body.innerText)).slice(0, 600)); throw new Error('nincs album sor'); });
    await wait(800);
    let r = await problems(p);
    await p.screenshot({ path: `${SHOTS}galeria-szerk-${w}-1.jpg`, quality: 75, fullPage: true });
    ok(r.sw === w && !r.out.length && !r.over.length, `${w} px, zárt albumok: nincs kilógás, nincs egymásra csúszás ${JSON.stringify(r)}`);
    // az első album kinyitva
    await p.click('details summary b');
    await wait(600);
    r = await problems(p);
    await p.screenshot({ path: `${SHOTS}galeria-szerk-${w}-2.jpg`, quality: 75, fullPage: true });
    ok(r.sw === w && !r.out.length && !r.over.length, `${w} px, nyitott album: nincs kilógás, nincs egymásra csúszás ${JSON.stringify(r)}`);
    // a vissza nyíl: a lap alján is látszik, bal felül, az adminba visz
    await p.evaluate(() => scrollTo(0, document.body.scrollHeight));
    await wait(400);
    const back = await p.$eval('[data-vissza]', e => { const r = e.getBoundingClientRect(); return { href: e.getAttribute('href'), top: r.top, left: r.left, w: r.width, h: r.height, fits: [...e.parentElement.children].every(c => c.getBoundingClientRect().right <= innerWidth + 1) }; });
    ok(back.href === '/admin' && back.top >= 0 && back.top < 60 && back.left < 30 && back.w >= 44 && back.h >= 44 && back.fits, `${w} px: lejjebb görgetve is ott a vissza nyíl bal felül, és a fejléc elfér (${JSON.stringify(back)})`);
    if (w === 360) await p.screenshot({ path: `${SHOTS}galeria-szerk-vissza.jpg`, quality: 75 });
    ok(!r.small.length, `${w} px: minden gomb és mező legalább 40 px magas ${JSON.stringify(r.small)}`);
    await p.close();
  }
} finally {
  await b.close(); await client.close(); summary();
}
