// A stílus-összevetés második fele: az éles buildben ugyanazok az oldalak, és minden elem stílusa egyezzen a
// fejlesztői szerverével (leírás: stilus-lib.mjs). Előtte a stilus-felvetel kell (a teljes futásban az első körben van).
import { readFileSync } from 'node:fs';
import { ok, summary } from './lib.mjs';
import { capture, FILE, PROPS } from './stilus-lib.mjs';

// a pixelben számolt értékek (pl. margin: auto) a betűk kerekítése miatt tört pixellel eltérhetnek
const PX = /-?[\d.]+px/g;
const nums = (v) => (v.match(PX) || []).map(parseFloat);
const same = (a, b) => a === b || (a.replace(PX, '#') === b.replace(PX, '#') && nums(a).every((x, i) => Math.abs(x - nums(b)[i]) < 1));

try {
  let dev = null;
  try { dev = JSON.parse(readFileSync(FILE, 'utf8')); } catch { /* nincs felvétel */ }
  ok(!!dev && Date.now() - dev.at < 12 * 60 * 60 * 1000, 'van friss felvétel a fejlesztői szerverről (npm run test:e2e -- stilus-felvetel stilus)');
  if (dev) {
    const bp = (t) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Budapest' }).format(t);
    const dayChanged = bp(dev.at) !== bp(Date.now());
    const prod = await capture();
    for (const view of Object.keys(dev.res)) {
      const A = dev.res[view], B = prod[view] || {};
      const common = Object.keys(A).filter(k => k in B);
      // Ha a felvétel óta éjfél volt (hosszú teljes futás), a „ma” kiemelése máshová került, a tegnapi nap elmúlt nap
      // lett: ezeknek az elemeknek (és a bennük lévőknek) más az osztálya. Csak ilyenkor maradnak ki; a stíluslapok rossz
      // sorrendje az osztályokon nem változtat, azt így is jelzi.
      const S = PROPS.length;
      const changed = dayChanged ? common.filter(k => A[k][S] !== undefined && A[k][S] !== B[k][S]) : [];
      const skip = (k) => changed.some(c => k === c || k.startsWith(`${c}>`));
      const diffs = [];
      for (const k of common) {
        if (skip(k)) continue;
        const d = PROPS.map((p, i) => (same(A[k][i], B[k][i]) ? null : `${p}: ${A[k][i]} → ${B[k][i]}`)).filter(Boolean);
        if (d.length) diffs.push(`${k.split('>').slice(-3).join('>')}: ${d.join('; ')}`.slice(0, 240));
      }
      ok(common.length > 0.4 * Object.keys(A).length && diffs.length === 0, `${view}: ${common.length} elem, ugyanaz a stílus, mint fejlesztéskor${changed.length ? ` (${changed.length} elem a dátumváltás miatt kimaradt)` : ''}${diffs.length ? `\n      ${diffs.slice(0, 8).join('\n      ')}` : ''}`);
    }
  }
} finally {
  summary();
}
