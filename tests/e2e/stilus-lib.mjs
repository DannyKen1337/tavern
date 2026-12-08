// A stílus-összevetés közös része (2026-12-08, a felhasználó kérése). A fejlesztői szerveren a stíluslapok az import
// sorrendjében jönnek (ez a helyes állapot); az éles buildben a Next csomagokba vonja őket össze (experimental.cssChunking),
// és ha ez a sorrendet összekeveri, egy-egy szabály felülírja a másikat. A stilus-felvetel.mjs (fejlesztői kör) minden
// elem kiszámolt stílusát elmenti, a stilus.mjs (éles kör) ugyanazt felveszi, és összeveti. A méreteket (szélesség,
// magasság) nem veti össze, mert azok a tartalomtól is függnek (pl. a telepítő gomb csak éles buildben látszik).
import { openDb, token, browser, page, wait, BASE } from './lib.mjs';

export const FILE = new URL('./shots/_stilus-fejlesztoi.json', import.meta.url);
export const PROPS = ['display', 'position', 'color', 'background-color', 'font-size', 'font-weight', 'font-style', 'line-height', 'letter-spacing', 'text-transform', 'text-align', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'border-top-width', 'border-top-style', 'border-top-color', 'border-bottom-width', 'border-radius', 'gap', 'flex-direction', 'justify-content', 'align-items', 'z-index', 'box-shadow', 'cursor', 'visibility'];

export async function capture() {
  const { client, db } = await openDb();
  const pad = (n) => String(n).padStart(2, '0');
  const day = (o) => { const d = new Date(); d.setDate(d.getDate() + o); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const ev = String((await db.collection('tournaments').insertOne({ name: 'Stílus Verseny', date: `${day(2)}T17:00`, category: 'Pokémon TCG', store: 'debrecen', max_players: 16, current_players: 1, is_open: true, description: 'Gyere el!', createdAt: new Date() })).insertedId);
  await db.collection('preorder_products').insertOne({ name: 'Stílus doboz', category: 'Pokémon TCG', price: 19990, isOpen: true, createdAt: new Date() });
  const owner = (await db.collection('users').insertOne({ username: 'StilusTulaj', email: 'st@pelda.hu', password: 'x', role: 'owner', lastSeenChangelog: '9999' })).insertedId;
  const ownTok = await token(owner, 'StilusTulaj', 'owner');
  const PUBLIC = ['/', '/hirek', '/galeria', '/aszf', '/naptar', '/naptar?nezet=lista', `/esemeny/${ev}`, `/jelentkezes/${ev}`, '/elorendeles', '/asztalfoglalas', '/liga', '/fiok'];
  const ADMIN = ['/admin', '/admin/jatekosfiokok', '/weblapteszt/admin'];
  const b = await browser();
  const res = {};
  try {
    for (const [cookie, paths] of [[null, PUBLIC], [ownTok, ADMIN]]) {
      for (const [w, h] of [[1280, 900], [402, 874]]) {
        for (const path of paths) {
          const p = await page(b, cookie, w, h);
          await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
          await p.evaluateOnNewDocument(() => { try { localStorage.setItem('tavern_selected_store', 'debrecen'); } catch { /* nincs tároló */ } });
          await p.goto(`${BASE}${path}`, { waitUntil: 'networkidle2', timeout: 240000 });
          await wait(2500);
          res[`${w} ${path.replace(ev, 'ESEMENY')}`] = await p.evaluate((PROPS) => {
            const where = (e) => { const parts = []; for (let x = e; x && x !== document.body; x = x.parentElement) parts.unshift(`${x.tagName.toLowerCase()}:${[...x.parentElement.children].indexOf(x)}`); return parts.join('>'); };
            const m = {};
            for (const e of document.body.querySelectorAll('*')) {
              if (e.closest('svg, iframe, script, style, noscript, nextjs-portal')) continue;
              const cs = getComputedStyle(e);
              // a végén az elem állapota (osztályai a CSS-modul előtagja nélkül, attribútumainak neve): a dátumváltáskor
              // (stilus.mjs) ebből látszik, melyik elem lett más (pl. a tegnapi nap elmúlt nap lett), és az nem stílushiba
              const state = `${[...e.classList].map(c => c.replace('css-dev-only-do-not-override-', 'css-').replace(/^.*_/, '')).sort().join(' ')}|${[...e.attributes].map(a => a.name).filter(n => n !== 'class' && n !== 'style').sort().join(',')}`;
              m[where(e)] = [...PROPS.map(k => cs.getPropertyValue(k)), state];
            }
            return m;
          }, PROPS);
          await p.close();
        }
      }
    }
  } finally {
    await b.close(); await client.close();
  }
  return res;
}
