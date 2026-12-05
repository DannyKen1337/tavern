// Az elküldött levelek másolata (2026-12-06, a felhasználó kérése: „Elküldött levelek is látszódjanak az admin felületen”).
// A rendszer minden kimenő levele (sendMail, lib/mailer.js) a sent_mails gyűjteménybe kerül: a Beérkezett levelek oldal
// „Elküldött” fülén látszik, a „Beérkezett levelek” joggal (app/api/inbox). 12 hónap után magától törlődik (TTL index,
// lib/mongodb.js), ahogy az adatkezelési tájékoztató írja (4.7. pont).
// Biztonság: a levelekben lévő személyes linkek (leiratkozás, lemondás, megerősítés: tokenes címek) nem kerülnek a
// másolatba, hogy a szervezők ne tudjanak más nevében leiratkozni / lemondani; a kódot tartalmazó levél (pl. a prerelease
// lemondó kódja) a hívónál record: false-szal ki van hagyva.

export const SENT = 'sent_mails';
export const SENT_RETENTION_DAYS = 365;
// az eseményekhez kapcsolódó visszaigazolások (jelentkezés, várólista, leiratkozás, prerelease) az esemény után
// 2 héttel törlődnek (2026-12-06, a felhasználó kérése); TTL index az expireAt mezőn (lib/mongodb.js)
export const EVENT_MAIL_KEEP_DAYS = 14;
export function eventExpiry(eventDate) {
  const d = eventDate ? new Date(eventDate) : null;
  return d && !Number.isNaN(d.getTime()) ? new Date(d.getTime() + EVENT_MAIL_KEEP_DAYS * 86400000) : null;
}
const TEXT_MAX = 20000;

// tokenes link: van benne lekérdezés (?token=…), vagy egy legalább 28 karakteres, tokenszerű útvonal-darab
// (a 24 jegyű azonosítók, pl. /esemeny/<id>, maradnak)
const URL_RE = /https?:\/\/[^\s<>"'()[\]]+/gi;
export function redactLinks(text) {
  return String(text || '').replace(URL_RE, (url) => {
    let u;
    try { u = new URL(url); } catch { return url; }
    const tokenLike = u.search.length > 1 || u.hash.length > 16 || u.pathname.split('/').some(seg => seg.length >= 28 && /^[A-Za-z0-9_%-]+$/.test(seg));
    return tokenLike ? '[személyes link]' : url;
  });
}

// a mentendő adatok (tiszta függvény, a teszthez)
export function sentRecord({ to, subject, text, from, fromName, account, eventDate, at = new Date() }) {
  const expireAt = eventExpiry(eventDate);
  return {
    ...(expireAt && { expireAt }),
    at,
    to: String(to || '').slice(0, 320),
    subject: String(subject || '').slice(0, 300),
    text: redactLinks(text).slice(0, TEXT_MAX),
    from: String(from || ''),
    fromName: fromName ? String(fromName).slice(0, 120) : null,
    account: account === 'op' ? 'op' : 'info',
  };
}

// Mentés; hiba esetén csendben kihagyja (a levél attól már elment). Adatbázis nélkül (pl. unit teszt) nem csinál semmit.
export async function recordSent(data) {
  if (!process.env.MONGODB_URI) return;
  try {
    const { getTavernDb } = await import('./mongodb.js');
    const db = await getTavernDb();
    await db.collection(SENT).insertOne(sentRecord(data));
  } catch { /* a másolat nem fontosabb a levélnél */ }
}
