// Telefonon ne lógjanak egymásba a gombok (2026-12-05, a felhasználó jelezte): az eseményoldal gombsora az alkalmazásban
// (Jelentkezés, Naptárba, Megosztás), és a szervezői Üzenet ablakban a karakterszámláló (0 / 4000) és a Küldés gomb.
import { openDb, token, browser, page, ok, summary, wait, SHOTS, BASE } from './lib.mjs';

const { client, db } = await openDb();
const inDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv-SE'); };
const owner = (await db.collection('users').insertOne({ username: 'Tulaj', email: 'o@x.hu', password: 'x', role: 'owner', lastSeenChangelog: '9999' })).insertedId;
const tok = await token(owner, 'Tulaj', 'owner');
const ev = String((await db.collection('tournaments').insertOne({ name: 'Pokémon Challenge December', date: `${inDays(2)}T18:00`, category: 'Pokémon TCG', store: 'debrecen', max_players: 16, current_players: 1, is_open: true, createdAt: new Date() })).insertedId);
await db.collection('tournaments').insertOne({ name: 'Saturday Store Standard', date: `${inDays(2)}T15:00`, category: 'One Piece Card Game', store: 'debrecen', external_url: 'https://example.com/store-standard', description: ['Tavern Klub', 'One Piece Card Game', 'Standard Constructed Swiss Best of 1 tournament'].join('\n'), is_open: true, createdAt: new Date() });
await db.collection('registrations').insertOne({ tournamentId: ev, tournamentName: 'Pokémon Challenge December', username: 'Teszt', name: 'Teszt Elek', email: 'teszt@pelda.hu', status: 'Aktív', date: new Date() });

// két téglalap fedi-e egymást (1 px türelemmel)
const overlap = (a, b) => a && b && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
const b = await browser();
try {
  // --- eseményoldal az alkalmazásban (alsó menüsávval), iPhone méret ---
  for (const [w, h] of [[402, 874], [360, 740], [320, 640]]) {
    const p = await page(b, null, w, h);
    await p.evaluateOnNewDocument(() => Object.defineProperty(Navigator.prototype, 'standalone', { get: () => true, configurable: true }));
    await p.goto(`${BASE}/esemeny/${ev}`, { waitUntil: 'networkidle2', timeout: 240000 });
    // az alsó menüsáv csak ott van, ahol az alkalmazás (PWA) már él; nélküle is mérünk
    await p.waitForSelector('[data-app-sav]', { timeout: 15000 }).catch(() => {});
    await p.waitForFunction(() => [...document.querySelectorAll('main button, main a')].some(x => /Jelentkez/.test(x.textContent)), { timeout: 30000 });
    await wait(600);
    const r = await p.evaluate(() => {
      const box = (el) => el && el.getBoundingClientRect().toJSON();
      const row = [...document.querySelectorAll('main button, main a')].find(x => /Jelentkez/.test(x.textContent))?.parentElement;
      const items = row ? [...row.children].filter(x => x.offsetWidth).map(x => ({ t: (x.getAttribute('aria-label') || x.textContent).trim().slice(0, 20), r: box(x) })) : [];
      return { items, sw: document.documentElement.scrollWidth, bar: box(document.querySelector('[data-app-sav]')) };
    });
    const pairs = [];
    for (let i = 0; i < r.items.length; i++) for (let j = i + 1; j < r.items.length; j++) if (overlap(r.items[i].r, r.items[j].r)) pairs.push(`${r.items[i].t} × ${r.items[j].t}`);
    ok(r.items.length >= 2 && pairs.length === 0, `${w} px, alkalmazás: a gombsor elemei nem lógnak egymásba (${r.items.map(x => x.t).join(', ')}${pairs.length ? ' | ÁTFEDÉS: ' + pairs.join('; ') : ''})`);
    ok(r.items.every(x => x.r.right <= w + 0.5 && x.r.left >= -0.5) && r.sw === w, `${w} px: a gombok a képernyőn belül, nincs vízszintes görgetés`);
    ok(r.items.every(x => !overlap(x.r, r.bar)), `${w} px: a gombsor nem lóg az alsó menüsávba`);
    await p.screenshot({ path: `${SHOTS}gomb-atfedes-esemeny-${w}.jpg`, quality: 70 });
    await p.close();
  }

  // --- a naptár eseményablaka az alkalmazásban: Bezárás, Megosztás, Jelentkezés a láblécben ---
  for (const [name, [w, h]] of [['Pokémon Challenge December', [402, 874]], ['Saturday Store Standard', [402, 874]], ['Saturday Store Standard', [377, 800]], ['Saturday Store Standard', [360, 740]], ['Saturday Store Standard', [320, 640]]]) {
    const p = await page(b, null, w, h);
    await p.evaluateOnNewDocument(() => { Object.defineProperty(Navigator.prototype, 'standalone', { get: () => true, configurable: true }); try { localStorage.setItem('tavern_selected_store', 'debrecen'); } catch { /* nincs tárhely */ } });
    await p.goto(`${BASE}/naptar`, { waitUntil: 'networkidle2', timeout: 240000 });
    await p.waitForFunction(() => [...document.querySelectorAll('button')].some(x => x.textContent.trim() === 'Lista'), { timeout: 60000 });
    await p.evaluate(() => [...document.querySelectorAll('button')].find(x => x.textContent.trim() === 'Lista').click());
    // a nézettől függően gomb vagy kártya: a legbelső, látható elem, amelyben az esemény neve áll
    const find = (n) => [...document.querySelectorAll('main *')].filter(x => x.offsetParent && x.textContent.includes(n) && ![...x.children].some(c => c.textContent.includes(n))).at(0);
    await p.waitForFunction(find, { timeout: 60000 }, name);
    await p.evaluate((src, n) => (0, eval)(src)(n).click(), `(${find.toString()})`, name);
    await p.waitForSelector('.ant-modal-footer button', { timeout: 15000 });
    await wait(600);
    const f = await p.evaluate(() => {
      const foot = [...document.querySelectorAll('.ant-modal-footer')].find(x => x.offsetParent);
      return { items: [...foot.querySelectorAll(':scope > *')].filter(x => x.offsetWidth).map(x => ({ t: x.textContent.trim() || x.getAttribute('aria-label') || 'ikon', r: x.getBoundingClientRect().toJSON() })), foot: foot.getBoundingClientRect().toJSON(), sw: document.documentElement.scrollWidth };
    });
    // egymásba lógnak, vagy (sortörésnél) hézag nélkül egymás alatt vannak
    const touching = (a, b2) => a.left < b2.right - 1 && b2.left < a.right - 1 && Math.max(a.top, b2.top) - Math.min(a.bottom, b2.bottom) < 6;
    const pairs = [];
    for (let i = 0; i < f.items.length; i++) for (let j = i + 1; j < f.items.length; j++) if (overlap(f.items[i].r, f.items[j].r) || touching(f.items[i].r, f.items[j].r)) pairs.push(`${f.items[i].t} × ${f.items[j].t}`);
    ok(f.items.length === 3 && pairs.length === 0, `${w} px, eseményablak (${name}): a gombok nem lógnak egymásba (${f.items.map(x => x.t).join(', ')}${pairs.length ? ' | ÁTFEDÉS: ' + pairs.join('; ') : ''})`);
    ok(f.items.every(x => x.r.left >= f.foot.left - 0.5 && x.r.right <= f.foot.right + 0.5) && f.sw === w, `${w} px, eseményablak: a gombok az ablakon belül`);
    ok(p.errs.length === 0, `${w} px, eseményablak (${name}): nincs böngészőhiba${p.errs.length ? ' | ' + [...new Set(p.errs)].join(' | ') : ''}`);
    await p.screenshot({ path: `${SHOTS}gomb-atfedes-esemenyablak-${name.split(' ')[0]}-${w}.jpg`, quality: 70 });
    await p.close();
  }

  // --- az admin telefonos nézete (alkalmazásként): az esemény gombjai (Megosztás, Jelentkezési oldal, …) ---
  for (const [w, h] of [[402, 874], [375, 667], [320, 640]]) {
    const p = await page(b, tok, w, h);
    await p.evaluateOnNewDocument(() => Object.defineProperty(Navigator.prototype, 'standalone', { get: () => true, configurable: true }));
    await p.goto(`${BASE}/admin`, { waitUntil: 'networkidle2', timeout: 240000 });
    const find = () => [...document.querySelectorAll('main *, body *')].filter(x => x.offsetParent && x.textContent.includes('Pokémon Challenge December') && ![...x.children].some(c => c.textContent.includes('Pokémon Challenge December'))).at(0);
    await p.waitForFunction(find, { timeout: 60000 });
    await p.evaluate((src) => (0, eval)(src)().click(), `(${find.toString()})`);
    await p.waitForFunction(() => [...document.querySelectorAll('a, button')].some(x => x.offsetParent && /Jelentkezési oldal/.test(x.textContent)), { timeout: 15000 }).catch(() => {});
    await wait(500);
    const a = await p.evaluate(() => {
      const share = [...document.querySelectorAll('a, button')].find(x => x.offsetParent && x.textContent.trim() === 'Megosztás');
      const grid = share?.parentElement;
      return { items: grid ? [...grid.children].filter(x => x.offsetWidth).map(x => ({ t: x.textContent.trim(), r: x.getBoundingClientRect().toJSON(), spill: [...x.children].some(c => c.getBoundingClientRect().right > x.getBoundingClientRect().right + 0.5) || x.scrollWidth > x.clientWidth + 0.5 })) : [], sw: document.documentElement.scrollWidth };
    });
    const pairs = [];
    for (let i = 0; i < a.items.length; i++) for (let j = i + 1; j < a.items.length; j++) if (overlap(a.items[i].r, a.items[j].r)) pairs.push(`${a.items[i].t} × ${a.items[j].t}`);
    const spill = a.items.filter(x => x.spill).map(x => x.t);
    ok(a.items.length >= 2 && pairs.length === 0 && spill.length === 0, `${w} px, admin esemény: a gombok és a feliratuk nem lógnak egymásba (${a.items.map(x => x.t).join(', ')}${pairs.length ? ' | ÁTFEDÉS: ' + pairs.join('; ') : ''}${spill.length ? ' | KILÓG: ' + spill.join('; ') : ''})`);
    ok(a.sw === w, `${w} px, admin esemény: nincs vízszintes görgetés`);
    await p.screenshot({ path: `${SHOTS}gomb-atfedes-admin-${w}.jpg`, quality: 70 });
    await p.close();
  }

  // --- szervezői Üzenet ablak: a számláló és a gombok ---
  for (const [w, h] of [[1280, 900], [402, 874]]) {
    const p = await page(b, tok, w, h);
    await p.goto(`${BASE}/admin`, { waitUntil: 'networkidle2', timeout: 240000 });
    await p.waitForFunction(() => document.body.innerText.includes('Pokémon Challenge December'), { timeout: 60000 });
    await p.evaluate(() => [...document.querySelectorAll('button')].find(x => x.textContent.trim() === 'Jelentkezők').click());
    await p.waitForSelector('.ant-modal [data-uzenet]', { timeout: 15000 });
    // telefonon a lista kártyás, a táblázat rejtve: a látható gombra kell koppintani
    await p.evaluate(() => [...document.querySelectorAll('.ant-modal [data-uzenet]')].find(x => x.offsetParent).click());
    await p.waitForSelector('[data-uzenet-ablak] textarea', { timeout: 15000 });
    await wait(500);
    const m = await p.evaluate(() => {
      const win = document.querySelector('[data-uzenet-ablak]').closest('.ant-modal');
      const box = (el) => el && el.getBoundingClientRect().toJSON();
      const count = win.querySelector('.ant-input-data-count, [class*="data-count"]');
      return { count: box(count), countText: count?.textContent, buttons: [...win.querySelectorAll('.ant-modal-footer button')].map(box) };
    });
    ok(!!m.count && /0 \/ 4000/.test(m.countText || ''), `${w} px: látszik a karakterszámláló (${m.countText})`);
    ok(m.buttons.length === 2 && m.buttons.every(x => !overlap(x, m.count) && x.top >= m.count.bottom - 1), `${w} px: a számláló nem lóg a gombokba (számláló alja ${Math.round(m.count?.bottom)}, gombok teteje ${Math.round(Math.min(...m.buttons.map(x => x.top)))})`);
    await p.screenshot({ path: `${SHOTS}gomb-atfedes-uzenet-${w}.jpg`, quality: 70 });
    await p.close();
  }
} finally {
  await b.close();
  await client.close();
}
summary();
