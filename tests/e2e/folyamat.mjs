// A futó e2e tesztek haladása egy sávval, külön ablakban. Csak olvas (shots/_futas.json, a run.mjs írja), így a tesztet nem
// zavarja. Az ablak nyitva maradhat: a következő futást is mutatja. Mappa nélkül a projekt legutóbb tesztelt példányát figyeli
// (git worktree is). Használat: npm run test:folyamat [-- <projektmappa>] [--terv teszt1,teszt2] (a terv csak régi futtatónál kell)
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const planArg = args.includes('--terv') ? args[args.indexOf('--terv') + 1]?.split(',') : null;
const dirArg = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--terv');
const shotsOf = (dir) => `${dir.replace(/\/$/, '')}/tests/e2e/shots/`;
const changed = (dir) => { try { return statSync(`${shotsOf(dir)}_futas.json`).mtimeMs; } catch { return 0; } };
function copies() {
  try { return execFileSync('git', ['worktree', 'list', '--porcelain'], { cwd: fileURLToPath(new URL('.', import.meta.url)), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split('\n').filter(l => l.startsWith('worktree ')).map(l => l.slice(9)); } catch { return []; }
}
const own = fileURLToPath(new URL('./shots/', import.meta.url));
const json = (file) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; } };
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
const color = (n, t) => `\x1b[${n}m${t}\x1b[0m`;
const mins = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); return s < 60 ? `${s} mp` : `${Math.floor(s / 60)} perc ${s % 60} mp`; };
const DEFAULT_MS = 40000;

function draw() {
  const newest = dirArg || copies().sort((a, b) => changed(b) - changed(a))[0];
  const shots = newest ? shotsOf(newest) : own;
  const log = json(`${shots}_futas.json`);
  if (!log) return '\n  Még nem futott teszt. Ha elindul, itt látszik.\n';
  const times = { ...json(`${own}_idok.json`), ...json(`${shots}_idok.json`) };
  const plan = log.plan || planArg || log.tests.map(t => t.name);
  const now = Date.now();
  const finished = log.tests.filter(t => t.end), bad = finished.filter(t => !t.ok);
  // párhuzamos futásnál (log.workers > 1) egyszerre több teszt fut; a hátralévő idő a szerverek számával osztva
  const runningAll = log.tests.filter(t => !t.end);
  const running = runningAll[0];
  const workers = Math.max(1, log.workers || 1);
  const left = plan.filter(name => !log.tests.some(t => t.name === name));
  const current = running?.name || (log.plan ? null : left[0]); // a régi futtató csak a kész tesztet írja ki
  const expect = (name) => times[name] || DEFAULT_MS;
  const spentOf = (t) => now - t.start;
  const spent = current ? now - (running?.start || finished.at(-1)?.end || log.startedAt) : 0;
  const inFlight = runningAll.length ? runningAll.reduce((sum, t) => sum + Math.max(expect(t.name) - spentOf(t), 3000), 0) : (current ? Math.max(expect(current) - spent, 3000) : 0);
  const remaining = log.endedAt ? 0 : (left.filter(n => n !== current).reduce((sum, n) => sum + expect(n), 0) + inFlight) / workers;
  const passed = finished.reduce((sum, t) => sum + expect(t.name), 0) / workers + (runningAll.length ? runningAll.reduce((sum, t) => sum + Math.min(spentOf(t), expect(t.name) * 0.95), 0) / workers : 0);
  const ratio = log.endedAt ? 1 : Math.min(0.99, passed / Math.max(passed + remaining, 1));
  const width = Math.max(20, Math.min((process.stdout.columns || 80) - 12, 60));
  const fill = Math.round(width * ratio);
  const bar = color(bad.length ? 31 : 33, '█'.repeat(fill)) + color(90, '░'.repeat(width - fill));
  const lost = !log.endedAt && log.pid && !alive(log.pid);
  const checks = finished.reduce((sum, t) => sum + t.lines.filter(l => /^\s*ok - /.test(l)).length, 0);
  const rows = [
    '', `  ${color(1, 'Tavern – tesztek')}`, '',
    `  ${bar} ${String(Math.round(ratio * 100)).padStart(3)}%`, '',
    `  ${finished.length} / ${Math.max(plan.length, log.tests.length)} teszt kész, ${checks} ellenőrzés rendben`,
  ];
  if (log.endedAt) rows.push(`  Eltelt: ${mins(log.endedAt - log.startedAt)}, vége: ${new Date(log.endedAt).toLocaleString('hu-HU', { month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' })}`, '', bad.length || log.failed?.length ? color(31, '  VÉGE: hiba van') : color(32, '  VÉGE: minden rendben'));
  else if (lost) rows.push('', color(31, '  A futás megszakadt.'));
  else rows.push(`  Eltelt: ${mins(now - log.startedAt)}, hátra kb. ${mins(remaining)}`, '', `  Most: ${runningAll.length > 1 ? runningAll.map(t => color(36, t.name)).join(', ') : current ? color(36, current) : 'előkészület…'}${workers > 1 ? color(90, ` (párhuzamosan, ${workers} szerver)`) : ''}`);
  for (const t of bad) rows.push('', color(31, `  ✗ ${t.name}`), ...t.lines.filter(l => /NOT OK|IDŐTÚLLÉPÉS|^\S*Error/.test(l)).slice(0, 4).map(l => `    ${l.trim().slice(0, 110)}`));
  if (log.endedAt || lost) rows.push('', color(90, '  Az ablak bezárható. Nyitva hagyva a következő futást is mutatja.'));
  return `${rows.join('\n')}\n`;
}

process.stdout.write('\x1b]0;Tavern tesztek\x07\x1b[?25l');
const restore = () => process.stdout.write('\x1b[?25h');
process.on('exit', restore);
process.on('SIGINT', () => process.exit(0));
const tick = () => process.stdout.write(`\x1b[H\x1b[2J${draw()}`);
tick();
setInterval(tick, 1000);
