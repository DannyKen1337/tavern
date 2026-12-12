// Tömeges üzenet egy esemény résztvevőinek (a felhasználó kérése, 2026-12-12): a sablonok, a korlátok és az ellenőrzés.
// Tiszta függvények: a böngésző (components/EventBulkMessage.jsx) és a szerver (lib/eventBulk.js, app/api/admin-event-bulk) is használja.

export const GROUPS = [
  ['registered', 'Jelentkezők'],
  ['queue', 'Várólista'],
  ['saved', 'Mentették'],
];
export const GROUP_IDS = GROUPS.map(([id]) => id);
export const CHANNELS = ['email', 'push'];
export const DAILY_LIMIT = 3; // eseményenként naponta ennyi tömeges üzenet
export const PUSH_TITLE_MAX = 50;
export const PUSH_BODY_MAX = 160;
export const SUBJECT_MAX = 150;
export const TEXT_MAX = 20000; // az e-mailnek nincs látható korlátja, ez csak a visszaélés ellen

const STORE = { debrecen: 'Tavern Debrecen', jatekceh: 'JátékCéh', miskolc: 'Tavern Miskolc' };
const cut = (s, n) => { const t = String(s || ''); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

// Az esemény ideje szövegként: „december 14., szombat 17:00” és röviden „dec. 14. 17:00”
// (az esemény ideje időzóna nélküli magyar idő: falióraként kezeljük)
export function whenText(date) {
  const v = String(date || '');
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v)) return { long: '', short: '' };
  const d = new Date(`${v.slice(0, 16)}:00Z`);
  if (Number.isNaN(d.getTime())) return { long: '', short: '' };
  const f = (o) => d.toLocaleString('hu-HU', { timeZone: 'UTC', ...o });
  const time = v.slice(11, 16);
  return {
    long: `${f({ month: 'long', day: 'numeric' })}, ${f({ weekday: 'long' })} ${time}`,
    short: `${f({ month: 'short', day: 'numeric' })} ${time}`,
  };
}

export const storeOf = (evt) => STORE[evt?.store || 'debrecen'] || '';

// Sablonok. Mindegyik kitölti a tárgyat, a levél szövegét és a telefonos értesítést; a szervező mindent átírhat.
// groups: kiket jelöl be (a „Felszabadult egy hely” a várólistának és a mentőknek szól)
export const TEMPLATES = [
  ['sajat', 'Saját szöveg'],
  ['elmarad', 'Elmarad'],
  ['idopont', 'Változott az időpont'],
  ['fontos', 'Fontos tudnivaló'],
  ['hely', 'Felszabadult egy hely'],
];
export const TEMPLATE_IDS = TEMPLATES.map(([id]) => id);

export function fillTemplate(id, evt, { url = '' } = {}) {
  const name = String(evt?.name || 'Esemény');
  const when = whenText(evt?.date);
  const store = storeOf(evt);
  const at = [when.long, store].filter(Boolean).join(', ');
  const atShort = [when.short, store].filter(Boolean).join(', ');
  const t = (subject, text, pushTitle, pushBody, groups = GROUP_IDS) => ({ subject: cut(subject, SUBJECT_MAX), text, pushTitle: cut(pushTitle, PUSH_TITLE_MAX), pushBody: cut(pushBody, PUSH_BODY_MAX), groups });
  switch (id) {
    case 'elmarad':
      return t(`Elmarad: ${name}`, `Sajnos elmarad ez az esemény:\n${name}\n${at}\n\nElnézést kérünk a kellemetlenségért.`, `Elmarad: ${name}`, `${atShort}. Sajnos elmarad, elnézést kérünk.`);
    case 'idopont':
      return t(`Új időpont: ${name}`, `Változott az esemény időpontja:\n${name}\nAz új időpont: ${at}\n\nHa így nem tudsz jönni, kérjük, iratkozz le, hogy más jöhessen a helyedre.`, `Új időpont: ${name}`, `Az új időpont: ${atShort}.`);
    case 'fontos':
      return t(`Fontos tudnivaló: ${name}`, `Fontos tudnivaló erről az eseményről:\n${name}\n${at}\n\n`, `Fontos: ${name}`, `${atShort}. `);
    case 'hely':
      return t(`Felszabadult egy hely: ${name}`, `Felszabadult egy hely ezen az eseményen:\n${name}\n${at}\n\nHa szeretnél jönni, jelentkezz most${url ? `:\n${url}` : ' a naptárban.'}`, `Szabad hely: ${name}`, `${atShort}. Jelentkezz most, koppints ide.`, ['queue', 'saved']);
    default:
      return t(`${name}: üzenet a szervezőtől`, '', name, '');
  }
}

// A küldés ellenőrzése. Visszaad: { value } vagy { error }
export function checkBulk(input) {
  const groups = GROUP_IDS.filter(g => Array.isArray(input?.groups) && input.groups.includes(g));
  const channels = CHANNELS.filter(c => Array.isArray(input?.channels) && input.channels.includes(c));
  const subject = String(input?.subject || '').trim().replace(/\s+/g, ' ');
  const text = String(input?.text || '').replace(/\r\n/g, '\n').trim();
  const pushTitle = String(input?.pushTitle || '').trim().replace(/\s+/g, ' ');
  const pushBody = String(input?.pushBody || '').trim().replace(/\s+/g, ' ');
  if (!groups.length) return { error: 'Válaszd ki, kiknek menjen.' };
  if (!channels.length) return { error: 'Válaszd ki, hogyan menjen: e-mailben, telefonos értesítésben vagy mindkettőben.' };
  if (channels.includes('email')) {
    if (!subject) return { error: 'Írd be a levél tárgyát.', field: 'subject' };
    if (subject.length > SUBJECT_MAX) return { error: `A tárgy legfeljebb ${SUBJECT_MAX} karakter lehet.`, field: 'subject' };
    if (!text) return { error: 'Írd be a levél szövegét.', field: 'text' };
    if (text.length > TEXT_MAX) return { error: 'A levél túl hosszú.', field: 'text' };
  }
  if (channels.includes('push')) {
    if (!pushTitle) return { error: 'Írd be az értesítés címét.', field: 'pushTitle' };
    if (pushTitle.length > PUSH_TITLE_MAX) return { error: `Az értesítés címe legfeljebb ${PUSH_TITLE_MAX} karakter lehet.`, field: 'pushTitle' };
    if (!pushBody) return { error: 'Írd be az értesítés szövegét.', field: 'pushBody' };
    if (pushBody.length > PUSH_BODY_MAX) return { error: `Az értesítés szövege legfeljebb ${PUSH_BODY_MAX} karakter lehet.`, field: 'pushBody' };
  }
  return { value: { groups, channels, subject, text, pushTitle, pushBody } };
}
