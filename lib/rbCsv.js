// Riftbound: a Riot versenyrendszeréből letöltött állás (…-standings-round-N.csv) feldolgozása az összpontos ligához.
// Kliens- és szerveroldalon is ez fut: az előnézetet a böngésző számolja, mentéskor a szerver a fájlból újraszámol;
// a kliensből csak a pontozást és a szervező által kézzel átírt pontot veszi át (naplózva).
// Oszlopok: Rank, Player Name (Riot-azonosító, Név#TAG), Record ("=""W-L-D""": győzelem-vereség-döntetlen), Score, …
// A pontozást (győzelem, döntetlen, vereség, megjelenés) a szervező adja meg feltöltéskor (a felhasználó kérése, 2026-12-19).
import { parseCsvRows, fingerprintText } from './csvRows.js';

export const RB_CSV_MAX_BYTES = 512 * 1024;
export const RB_CSV_CATEGORY = 'Riftbound';
export const RB_RULE_MAX = 9999;
export const RB_RULE_FIELDS = [['win', 'Győzelem'], ['draw', 'Döntetlen'], ['loss', 'Vereség'], ['attendance', 'Megjelenés']];
const GAMES_MAX = 99;

const COLUMNS = { rank: 'rank', name: 'player name', record: 'record' };

export const rbNameKey = (s) => String(s || '').normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();

// Visszatérés: { error } vagy { players, fingerprint }. players: helyezés szerint, győzelemmel, vereséggel, döntetlennel.
export function parseRbCsv(input) {
  const rows = parseCsvRows(input);
  if (rows.length === 0) return { error: 'A fájl üres.' };
  const header = rows[0].map(h => h.trim().toLowerCase());
  const col = Object.fromEntries(Object.entries(COLUMNS).map(([key, name]) => [key, header.indexOf(name)]));
  const scoreCol = header.indexOf('score');
  if (Object.values(col).some(i => i === -1)) return { error: 'Ez nem a Riftbound verseny állása: hiányzik a Rank, a Player Name vagy a Record oszlop. A versenyoldalról letöltött …-standings-….csv fájlt töltsd fel.' };

  const players = [];
  const seen = new Set();
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const line = `${i + 1}. sor`;
    const rank = Number(String(r[col.rank] ?? '').trim());
    const name = String(r[col.name] ?? '').trim().replace(/\s+/g, ' ');
    const record = String(r[col.record] ?? '').match(/(\d{1,3})\s*-\s*(\d{1,3})(?:\s*-\s*(\d{1,3}))?/);
    if (!Number.isInteger(rank) || rank < 1) return { error: `A(z) ${line} helyezése nem értelmezhető.` };
    if (!name || name.length > 60) return { error: `A(z) ${line} játékosának nincs neve.` };
    if (!record) return { error: `A(z) ${line} eredménye (Record) nem értelmezhető.` };
    const [wins, losses, draws] = [record[1], record[2], record[3] ?? '0'].map(Number);
    if (wins + losses + draws > GAMES_MAX) return { error: `A(z) ${line} eredménye (Record) nem értelmezhető.` };
    if (seen.has(rbNameKey(name))) return { error: `${name} kétszer szerepel a fájlban.` };
    seen.add(rbNameKey(name));
    const hash = name.lastIndexOf('#');
    const score = scoreCol === -1 ? null : Number(String(r[scoreCol] ?? '').trim());
    players.push({
      name, place: rank, wins, losses, draws,
      displayName: hash > 0 ? name.slice(0, hash).trim() : name,
      tag: hash > 0 ? name.slice(hash + 1).trim() : '',
      score: Number.isInteger(score) ? score : null,
    });
  }
  if (players.length === 0) return { error: 'A fájlban nincs játékos.' };
  players.sort((a, b) => a.place - b.place || a.name.localeCompare(b.name, 'hu'));
  return { players, fingerprint: fingerprintText(players.map(p => `${p.place}|${rbNameKey(p.name)}|${p.wins}-${p.losses}-${p.draws}`).join(';')) };
}

// A pontozás: négy nemnegatív egész szám. null, ha valamelyik hiányzik vagy hibás.
export function sanitizeRbRules(input) {
  const rules = {};
  for (const [key] of RB_RULE_FIELDS) {
    const raw = input?.[key];
    const n = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : NaN;
    if (!Number.isInteger(n) || n < 0 || n > RB_RULE_MAX) return null;
    rules[key] = n;
  }
  return rules;
}

export const rbPoints = (p, rules) => rules.attendance + p.wins * rules.win + p.draws * rules.draw + p.losses * rules.loss;

// A fájlnévből: "tavern-évzáró-nexus-night-bo3-standings-round-4.csv" => megnevezés "tavern évzáró nexus night bo3", forduló 4
export const rbTitleFromFileName = (fileName) => String(fileName || '')
  .replace(/\.csv$/i, '').replace(/[-_ ]*standings?([-_ ]*round[-_ ]*\d+)?$/i, '').replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
export const rbRoundFromFileName = (fileName) => {
  const m = String(fileName || '').match(/round[-_ ]*(\d{1,2})(?:\.csv)?$/i);
  return m ? Number(m[1]) : null;
};
