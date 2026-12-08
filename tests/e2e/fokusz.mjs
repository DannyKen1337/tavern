// Látható fókusz (WCAG 2.4.7, 2026-12-08): oldalanként Tabbal végigmegy a vezérlőkön, és mindegyikről képet készít
// fókuszban és fókusz nélkül (Shift+Tab az előzőre, majd vissza). Ha a két kép pixelre azonos, a billentyűzettel
// navigáló látogató nem látja, hol jár: ez hiba. Az axe ezt nem tudja ellenőrizni.
// Egyedül: npm run test:e2e -- fokusz   (FOKUSZ_LAPOK=/naptar,/fiok: csak ezek)
import { openDb, token, browser, page, wait, ok, summary, BASE, SHOTS } from './lib.mjs';

const MAX_TABS = 45; // oldalanként legfeljebb ennyi vezérlő
const { client, db } = await openDb();
const pad = (n) => String(n).padStart(2, '0');
const day = (o) => { const d = new Date(); d.setDate(d.getDate() + o); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const ev = String((await db.collection('tournaments').insertOne({ name: 'Fókusz Kupa', date: `${day(2)}T17:00`, category: 'Pokémon TCG', store: 'debrecen', max_players: 16, current_players: 1, is_open: true, description: 'Gyere el!', createdAt: new Date() })).insertedId);
await db.collection('preorder_products').insertOne({ name: 'Fókusz doboz', category: 'Pokémon TCG', price: 19990, isOpen: true, createdAt: new Date() });
const owner = (await db.collection('users').insertOne({ username: 'FokuszTulaj', email: 'fk@pelda.hu', password: 'x', role: 'owner', lastSeenChangelog: '9999' })).insertedId;
const ownTok = await token(owner, 'FokuszTulaj', 'owner');

const PUBLIC = ['/', '/hirek', '/galeria', '/aszf', '/naptar', `/esemeny/${ev}`, `/jelentkezes/${ev}`, '/elorendeles', '/asztalfoglalas', '/liga', '/fiok'];
const ADMIN = ['/admin', '/admin/jatekosok', '/admin/elorendeles', '/admin/rendszer', '/weblapteszt/admin'];
const only = (process.env.FOKUSZ_LAPOK || '').split(',').filter(Boolean);

const b = await browser();
const missing = [];
let seen = 0;
const describe = () => {
  const e = document.activeElement;
  if (!e || e === document.body) return null;
  const r = e.getBoundingClientRect();
  const label = (e.getAttribute('aria-label') || e.innerText || e.getAttribute('placeholder') || e.getAttribute('name') || e.tagName).replace(/\s+/g, ' ').trim().slice(0, 50);
  const where = []; for (let x = e; x && x !== document.body && where.length < 3; x = x.parentElement) where.unshift(x.tagName.toLowerCase() + (x.className && typeof x.className === 'string' ? '.' + x.className.split(' ')[0].slice(0, 30) : ''));
  return { label, where: where.join('>'), x: r.x, y: r.y, w: r.width, h: r.height, sx: window.scrollX, sy: window.scrollY };
};
try {
  for (const [cookie, paths] of [[null, PUBLIC], [ownTok, ADMIN]]) {
    for (const path of paths) {
      if (only.length && !only.includes(path.replace(ev, 'ESEMENY')) && !only.includes(path)) continue;
      const p = await page(b, cookie, 1280, 900);
      await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
      await p.evaluateOnNewDocument(() => { try { localStorage.setItem('tavern_selected_store', 'debrecen'); } catch { /* nincs tároló */ } });
      await p.goto(`${BASE}${path}`, { waitUntil: 'networkidle2', timeout: 240000 });
      await wait(2500);
      await p.mouse.move(1, 1);
      const name = path.replace(ev, 'ESEMENY');
      const done = new Set();
      for (let i = 0; i < MAX_TABS; i++) {
        await p.keyboard.press('Tab');
        await wait(150);
        if (!p.url().startsWith(`${BASE}${path.split('?')[0]}`)) break; // a Tab nem navigál, de egy fókuszra nyíló elem igen: vége
        const d = await p.evaluate(describe);
        if (!d) break;
        const key = `${d.where}|${d.label}|${Math.round(d.x)},${Math.round(d.y)}`;
        if (done.has(key)) break; // körbeért
        done.add(key);
        if (d.w < 2 || d.h < 2 || d.y + d.h < 0 || d.y > 900 || d.x > 1280) continue; // nem látszik (pl. rejtett ugrólink)
        // a kivágás a dokumentum koordinátáiban (a Puppeteer így várja), nem a látható részéiben. captureBeyondViewport: false:
        // különben a Chrome a kép idejére 1×1-esre méretezi a lapot, a naptár erre telefonos nézetre vált, újraépíti a
        // keresőt, és a fókusz elvész (2026-12-08: emiatt jelzett hamisan a /naptar keresője és „Havi” gombja)
        const clip = { x: Math.max(0, d.x + d.sx - 6), y: Math.max(0, d.y + d.sy - 6), width: Math.min(1280, d.w + 12), height: Math.min(900, d.h + 12) };
        const on = await p.screenshot({ clip, encoding: 'base64', captureBeyondViewport: false });
        await p.keyboard.down('Shift'); await p.keyboard.press('Tab'); await p.keyboard.up('Shift');
        await wait(150);
        // ha az előző elem fókusza elgörgetett, vissza ugyanoda (különben a két kép nem ugyanazt a helyet mutatja)
        await p.evaluate((sx, sy) => { document.documentElement.style.scrollBehavior = 'auto'; if (window.scrollX !== sx || window.scrollY !== sy) window.scrollTo(sx, sy); }, d.sx, d.sy);
        await wait(100);
        const off = await p.screenshot({ clip, encoding: 'base64', captureBeyondViewport: false });
        await p.keyboard.press('Tab');
        await wait(150);
        seen++;
        if (on === off) {
          missing.push(`${name}: „${d.label}” (${d.where})`);
          if (process.env.FOKUSZ_KEPEK) { const big = { x: Math.max(0, clip.x - 30), y: Math.max(0, clip.y - 30), width: clip.width + 60, height: clip.height + 60 }; await p.keyboard.press('Tab'); await wait(150); await p.screenshot({ path: `${SHOTS}fokusz-${missing.length}.png`, clip: big, captureBeyondViewport: false }); await p.keyboard.down('Shift'); await p.keyboard.press('Tab'); await p.keyboard.up('Shift'); await wait(100); }
        }
      }
      await p.close();
    }
  }
  for (const m of missing) console.log('  fókusz nem látszik –', m);
  ok(seen > 100, `${seen} vezérlő átnézve Tabbal`);
  ok(missing.length === 0, `minden vezérlőn látszik a fókusz (${missing.length} hiány)`);
} finally {
  await b.close();
  await client.close();
  summary();
}
