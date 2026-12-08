// A stílus-összevetés első fele: a fejlesztői szerveren minden elem kiszámolt stílusa (leírás: stilus-lib.mjs).
import { writeFileSync } from 'node:fs';
import { ok, summary } from './lib.mjs';
import { capture, FILE } from './stilus-lib.mjs';

try {
  const res = await capture();
  writeFileSync(FILE, JSON.stringify({ at: Date.now(), res }));
  const n = Object.values(res).reduce((a, m) => a + Object.keys(m).length, 0);
  ok(Object.keys(res).length === 30 && n > 3000, `a fejlesztői szerveren felvéve: ${Object.keys(res).length} oldalnézet, ${n} elem`);
} finally {
  summary();
}
