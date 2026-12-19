// Közös mozgásrendszer (app/motion.css): időzítések, csökkentett mozgás, egységes toast (kosárba rakás), feliratváltás
// elrendezés-ugrás nélkül, rajzolódó pipa (ÁSZF), a „Több” menü nyílása és zárása, nyilas linkek. Gépen és telefonon.
import { openDb, browser, page, ok, summary, wait, SHOTS, BASE } from './lib.mjs';

const { client, db } = await openDb();
const id = (await db.collection('preorder_products').insertOne({ isOpen: true, shopEnabled: true, reservedStock: 0, createdAt: new Date(), name: 'Mozgás Booster Box', category: 'Pokémon TCG', price: 45990, stock: 5, kind: 'stock', perPersonLimit: 2, stores: ['debrecen'] })).insertedId;

const b = await browser();
try {
  const ph = await page(b, null, 390, 844);
  await ph.goto(`${BASE}/webshop`, { waitUntil: 'networkidle2', timeout: 240000 });
  await ph.waitForSelector(`[data-termekkartya="${id}"]`, { timeout: 60000 });
  const ms = (v) => (/ms$/.test(v) ? parseFloat(v) : parseFloat(v) * 1000);
  const vars = await ph.evaluate(() => { const c = getComputedStyle(document.documentElement); return ['--motion-fast', '--motion-base', '--motion-panel', '--motion-ease'].map(v => c.getPropertyValue(v).trim()); });
  ok(ms(vars[0]) === 150 && ms(vars[1]) === 200 && ms(vars[2]) === 240 && /0?\.22,\s*1,\s*0?\.36,\s*1/.test(vars[3]), `közös időzítések (${vars.join(', ')})`);

  await ph.click(`[data-termekkartya="${id}"] [data-kosarba]`);
  await ph.waitForSelector('[data-toast]', { timeout: 4000 }).catch(() => {});
  await wait(300);
  const t = await ph.evaluate(() => { const el = document.querySelector('[data-toast]'); if (!el) return null; const r = el.getBoundingClientRect(); return { text: el.innerText, bottom: innerHeight - r.bottom, live: el.closest('[aria-live]')?.getAttribute('aria-live'), anim: getComputedStyle(el).animationName }; });
  ok(t && /Kosárba tettük/.test(t.text) && t.live === 'polite' && /tvToastIn/.test(t.anim) && t.bottom >= 16, `kosárba rakáskor egységes toast, alul, a képernyőn belül (${JSON.stringify(t)})`);
  ok(await ph.$eval(`[data-termekkartya="${id}"] .tv-swap-cell`, e => e.hasAttribute('data-anim') && !!e.querySelector('[data-darab]')), 'a „Kosárba” gomb helyén beúszik a léptető');
  await ph.screenshot({ path: `${SHOTS}mozgas-toast-telefon.jpg`, quality: 60 });
  await wait(4200);
  ok(!(await ph.$('[data-toast]')), 'a toast pár másodperc után eltűnik');

  await ph.goto(`${BASE}/webshop/pokemon/mozgas-booster-box`, { waitUntil: 'networkidle2' });
  await ph.waitForSelector('[data-kosarba-teszem]');
  const before = await ph.$eval('[data-kosarba-teszem]', e => ({ w: e.offsetWidth, h: e.offsetHeight, text: e.textContent }));
  await ph.click('[data-kosarba-teszem]');
  await wait(350);
  const after = await ph.$eval('[data-kosarba-teszem]', e => ({ w: e.offsetWidth, h: e.offsetHeight, text: e.textContent }));
  ok(/Kosárba teszem/.test(before.text) && /^Kosárban \(2 db\)$/.test(after.text) && before.w === after.w && before.h === after.h, `a felirat ugrás nélkül vált (${before.text} → ${after.text}, ${before.w}×${before.h} → ${after.w}×${after.h})`);
  const lift = await ph.evaluate(() => { const el = document.querySelector('[data-toast]'); const bar = document.querySelector('[data-vasarlas]'); return el && bar ? { toast: Math.round(el.getBoundingClientRect().bottom), bar: Math.round(bar.getBoundingClientRect().top) } : null; });
  ok(lift && lift.toast <= lift.bar, `a terméklapon a toast a ragadós vásárlási sáv fölött jelenik meg (${JSON.stringify(lift)})`);

  await ph.goto(`${BASE}/webshop/kosar`, { waitUntil: 'networkidle2' });
  await ph.waitForSelector('[data-aszf]');
  const off = await ph.$eval('.tv-tick-mark', e => getComputedStyle(e).strokeDashoffset);
  await ph.$eval('[data-aszf]', e => e.scrollIntoView({ block: 'center' }));
  await ph.click('[data-aszf]');
  await wait(450);
  const on = await ph.evaluate(() => ({ dash: getComputedStyle(document.querySelector('.tv-tick-mark')).strokeDashoffset, checked: document.querySelector('[data-aszf]').checked }));
  ok(parseFloat(off) === 1 && parseFloat(on.dash) === 0 && on.checked, `az ÁSZF pipája kirajzolódik (${off} → ${on.dash})`);

  const home = await page(b, null, 390, 844);
  await home.goto(`${BASE}/`, { waitUntil: 'networkidle2' });
  if (await home.$('[data-tobb]')) {
    await home.click('[data-tobb]');
    await wait(60);
    const opening = await home.$eval('[data-tobb-lista]', e => ({ hidden: e.hidden, origin: getComputedStyle(e).transformOrigin, op: Number(getComputedStyle(e).opacity) }));
    await wait(300);
    const open = await home.$eval('[data-tobb-lista]', e => Number(getComputedStyle(e).opacity));
    await home.keyboard.press('Escape');
    await wait(40);
    const closing = await home.$eval('[data-tobb-lista]', e => ({ hidden: e.hidden, display: getComputedStyle(e).display }));
    await wait(300);
    const closed = await home.$eval('[data-tobb-lista]', e => getComputedStyle(e).display);
    ok(!opening.hidden && opening.op < 1 && open === 1 && /^\d/.test(opening.origin), `a „Több” menü a gomb felől nyílik (${opening.origin}, ${opening.op.toFixed(2)} → ${open})`);
    ok(closing.hidden && closing.display !== 'none' && closed === 'none', 'bezáráskor is áttűnik, utána eltűnik');
  } else ok(true, 'a fejlécben nincs „Több” menü (minden pont kifér)');

  const desk = await page(b, null, 1440, 900);
  await desk.goto(`${BASE}/`, { waitUntil: 'networkidle2' });
  const link = await desk.$('a .tv-arrow');
  if (link) {
    await desk.$eval('a .tv-arrow', e => e.closest('a').scrollIntoView({ block: 'center' }));
    await wait(300);
    const box = await desk.$eval('a .tv-arrow', e => { const r = e.closest('a').getBoundingClientRect(); return { x: r.x + 4, y: r.y + r.height / 2 }; });
    await desk.mouse.move(box.x, box.y);
    await wait(320);
    const tf = await desk.$eval('a .tv-arrow', e => getComputedStyle(e).transform);
    ok(/matrix\(1, 0, 0, 1, 3, 0\)/.test(tf), `rámutatáskor a nyíl 3 px-et jobbra mozdul (${tf})`);
  } else ok(false, 'a főoldalon van nyilas link');
  await desk.screenshot({ path: `${SHOTS}mozgas-fooldal-gep.jpg`, quality: 60 });

  const r = await page(b, null, 390, 844);
  await r.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await r.goto(`${BASE}/webshop`, { waitUntil: 'networkidle2' });
  const rm = await r.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--motion-base').trim());
  ok(ms(rm) === 0, `csökkentett mozgásnál minden időzítés 0 (${rm})`);

  console.log('  böngészőhibák:', [...ph.errs, ...home.errs, ...desk.errs].join(' | ') || 'nincs');
} finally {
  await b.close();
  await client.close();
}
summary();
