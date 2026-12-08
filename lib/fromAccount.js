// Fiókomból a naptárba vagy egy eseményhez (2026-12-08, a felhasználó kérése): ha a játékos a Fiókom oldalról megy át, a naptár és az esemény oldalának tetején
// „Vissza a fiókomba” gomb jelenik meg, és oda viszi vissza, ahonnan jött (a nézet: #ertesitesek, #fiok). sessionStorage, két óráig.
const KEY = 'tavern-fiokbol';
const MAX_AGE = 2 * 60 * 60 * 1000;
const VIEWS = ['attekintes', 'ertesitesek', 'fiok'];

export function markFromAccount(view = '') {
  try { sessionStorage.setItem(KEY, JSON.stringify({ at: Date.now(), view: VIEWS.includes(view) ? view : '' })); } catch { /* nincs tárhely */ }
}

export function rawFromAccount() {
  try { return sessionStorage.getItem(KEY) || ''; } catch { return ''; }
}

export function readFromAccount(raw = rawFromAccount()) {
  try {
    const v = JSON.parse(raw || 'null');
    return v && typeof v.at === 'number' && Date.now() - v.at < MAX_AGE ? { view: VIEWS.includes(v.view) ? v.view : '' } : null;
  } catch { return null; }
}

export function clearFromAccount() {
  try { sessionStorage.removeItem(KEY); } catch { /* nincs tárhely */ }
}

export const accountBackHref = (from) => `/fiok${from?.view && from.view !== 'attekintes' ? `#${from.view}` : ''}`;
