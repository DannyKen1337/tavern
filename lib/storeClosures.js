// Zárva napok (2026-12-10, a felhasználó kérése: „az adminban legyen egy gyors menüpont, hogy az oldal azt írja, aznap
// zárva van a bolt, és lehessen előre is beállítani; írjon ki valami mást is azon kívül, hogy zárva”).
// Egy bejegyzés: { store, from, to, message } (napok „ÉÉÉÉ-HH-NN” alakban, magyar idő szerint, a to is benne van).
// Admin: Nyitvatartás (/admin/nyitvatartas, „Nyitvatartás” jog). A szerver (app/api/admin-closures) és a böngésző (naptár, weboldal) is ezt használja; nincs adatbázis-függése.

export const CLOSURES = 'store_closures';
export const CLOSURE_MESSAGE_MAX = 140;
export const CLOSURE_MAX_DAYS = 31; // egy bejegyzés legfeljebb ennyi napra szól
export const CLOSURE_AHEAD_DAYS = 366; // legfeljebb ennyi nappal előre lehet beállítani

const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTHS = ['január', 'február', 'március', 'április', 'május', 'június', 'július', 'augusztus', 'szeptember', 'október', 'november', 'december'];

// valódi naptári nap-e (pl. 2026-02-30 nem)
export function isDay(s) {
  const m = String(s || '').match(DAY_RE);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}
const toUtc = (day) => { const m = day.match(DAY_RE); return Date.UTC(+m[1], +m[2] - 1, +m[3]); };
export const daysBetween = (a, b) => Math.round((toUtc(b) - toUtc(a)) / 86400000);
export function addDay(day, n) {
  const d = new Date(toUtc(day) + n * 86400000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

// Az üzenet: vezérlő- és irányjelző karakterek nélkül, egy sorban, legfeljebb CLOSURE_MESSAGE_MAX karakter
export const cleanMessage = (s) => String(s ?? '')
  .replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩]/g, ' ')
  .replace(/\s+/g, ' ').trim().slice(0, CLOSURE_MESSAGE_MAX);

// A beküldött bejegyzés ellenőrzése. stores: a választható boltok azonosítói; today: a mai nap (magyar idő).
// Visszaad: { value: { stores, from, to, message } } vagy { error } (magyar, a felületen megjeleníthető szöveg).
export function cleanClosure(input, { stores, today }) {
  const picked = [...new Set((Array.isArray(input?.stores) ? input.stores : [input?.store]).map(String))].filter(Boolean);
  if (!picked.length) return { error: 'Válaszd ki, melyik bolt van zárva.' };
  if (picked.some(id => !stores.includes(id))) return { error: 'Ismeretlen bolt.' };
  const from = String(input?.from || '');
  const to = String(input?.to || from);
  if (!isDay(from) || !isDay(to)) return { error: 'Adj meg egy érvényes napot.' };
  if (from < today) return { error: 'Múltbeli napra nem lehet zárva napot beállítani.' };
  if (to < from) return { error: 'Az utolsó nap nem lehet az első előtt.' };
  if (daysBetween(from, to) >= CLOSURE_MAX_DAYS) return { error: `Egyszerre legfeljebb ${CLOSURE_MAX_DAYS} napot lehet beállítani.` };
  if (daysBetween(today, from) > CLOSURE_AHEAD_DAYS) return { error: 'Legfeljebb egy évvel előre lehet beállítani.' };
  return { value: { stores: picked, from, to, message: cleanMessage(input?.message) } };
}

// A bolt aznapi zárva bejegyzése (ha több is van, a legkorábban kezdődő), vagy null
export function closureFor(closures, store, day) {
  return (closures || []).filter(c => c && c.store === store && c.from <= day && day <= c.to)
    .sort((a, b) => a.from.localeCompare(b.from))[0] || null;
}

// A bolt bejegyzései, amelyek a [from, from + days) időszakba esnek (vagy belelógnak), kezdés szerint
export function closuresAhead(closures, store, from, days) {
  const until = addDay(from, days - 1);
  return (closures || []).filter(c => c && c.store === store && c.to >= from && c.from <= until)
    .sort((a, b) => a.from.localeCompare(b.from));
}

// „december 24.” / „december 24–26.” / „december 31. – január 2.” (az év csak akkor, ha nem az idei: thisYear)
export function closureRangeText(c, thisYear) {
  const part = (day, withYear) => { const [y, m, d] = day.split('-').map(Number); return `${withYear ? `${y}. ` : ''}${MONTHS[m - 1]} ${d}`; };
  const yearOf = (day) => Number(day.slice(0, 4));
  const withYear = thisYear !== undefined && (yearOf(c.from) !== thisYear || yearOf(c.to) !== thisYear);
  if (c.from === c.to) return `${part(c.from, withYear)}.`;
  if (c.from.slice(0, 7) === c.to.slice(0, 7)) return `${part(c.from, withYear)}–${Number(c.to.slice(8))}.`;
  return `${part(c.from, withYear)}. – ${part(c.to, withYear && yearOf(c.to) !== yearOf(c.from))}.`;
}

// Egy rövid sor a látogatóknak: „Ma zárva: Leltár.” / „December 24–26.: zárva. Karácsony, boldog ünnepeket!”
export function closureLine(c, today) {
  const covers = c.from <= today && today <= c.to;
  const when = covers ? (c.to === today ? 'Ma zárva' : `Ma zárva, ${dayText(c.to)}-ig`) : `${capital(closureRangeText(c, Number(today.slice(0, 4))))} zárva`;
  return c.message ? `${when}: ${c.message}` : `${when}.`;
}
const dayText = (day) => { const [, m, d] = day.split('-').map(Number); return `${MONTHS[m - 1]} ${d}`; };
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
