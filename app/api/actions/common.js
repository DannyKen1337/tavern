// Az admin műveletek (app/api/actions) közös segédfüggvényei: az esemény mezőinek ellenőrzése, várólista-előléptetés,
// napló, jelentkezés törlése, a jelentkezők levelei. A route és a handlers/* használja.
import { logSystemError } from '@/lib/systemLog';
import { ObjectId } from 'mongodb';
import { randomBytes } from 'crypto';
import { canManageEvent } from '@/lib/permissions';
import { isMailConfigured, sendMail, appUrl, escapeHtml, mailLayout, mailButton } from '@/lib/mailer';
import { notifyPromoted } from '@/lib/eventReminder';
import { sanitizeEventType, sanitizeReservedSeats, isPokemonPrerelease, RESERVED_SEATS_MAX } from '@/lib/eventTypes';
import { effectiveAccess, getGroupsMap } from '@/lib/userAccess';
import { hasFreeSeat } from '@/lib/seatHolds';
import { validPrice, formatFt } from '@/lib/prerelease';
import { getTavernDb } from '@/lib/mongodb';
import { refreshPublic, TAG } from '@/lib/publicCache';

export const TEMP_PASSWORD_TTL_MS = 7 * 24 * 60 * 60 * 1000; // az ideiglenes jelszó 7 napig érvényes

export const TOURNAMENT_EDIT_FIELDS = [
  'name', 'store', 'category', 'date', 'max_players', 'external_url',
  'description', 'imageUrl', 'isExternalEvent', 'color', 'isFeatured', 'isOpenAttendance', 'eventType', 'decklistEnabled', 'reservedSeats', 'prereleaseGroup', 'price',
];

// Kötetlen létszámú esemény: nincs max. létszám, nincs jelentkezés, nincs külső jelentkezési link
export function applyOpenAttendance(doc) {
  if (doc.isOpenAttendance === true) {
    doc.max_players = 0;
    doc.external_url = '';
    doc.isExternalEvent = false;
  }
  return doc;
}

// Csak http(s) link mentődhet el (pl. "javascript:" link ne futhasson le a látogatónál)
export const safeUrl = (value) => {
  let s = String(value ?? '').trim();
  if (!s) return '';
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = `https://${s}`; // "www.pelda.hu" => "https://www.pelda.hu"
  try {
    const u = new URL(s);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : '';
  } catch {
    return '';
  }
};

// A mezők típusa: a szöveg szöveg marad (legfeljebb a megadott hosszon), a szám szám, a pipa igaz/hamis.
// Hibás típusú mező (pl. objektum a név helyén) kimarad, így nem törheti el a naptár megjelenítését.
export const TEXT_LIMITS = { name: 200, store: 60, category: 60, date: 40, description: 20000, external_url: 2000, imageUrl: 2000, prereleaseGroup: 40 };
export const BOOL_FIELDS = ['isExternalEvent', 'isFeatured', 'isOpenAttendance'];
export const SAFE_COLOR = /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|[a-z]{3,20})$/i;

export function typedTournamentField(key, value) {
  if (key in TEXT_LIMITS) {
    if (value === null) return '';
    return typeof value === 'string' ? value.slice(0, TEXT_LIMITS[key]) : undefined;
  }
  if (BOOL_FIELDS.includes(key)) return value === true;
  if (key === 'max_players') {
    const n = Number(value);
    return Number.isFinite(n) ? Math.max(0, Math.min(10000, Math.round(n))) : undefined;
  }
  if (key === 'price') return value == null || value === '' ? null : (validPrice(Number(value)) ? Number(value) : undefined);
  if (key === 'color') return value == null || value === '' ? '' : (typeof value === 'string' && SAFE_COLOR.test(value.trim()) ? value.trim() : undefined);
  return value; // eventType, decklistEnabled, reservedSeats: lent külön ellenőrizve
}

export function pickTournamentFields(source) {
  const doc = {};
  for (const key of TOURNAMENT_EDIT_FIELDS) {
    if (source[key] === undefined) continue;
    const value = typedTournamentField(key, source[key]);
    if (value !== undefined) doc[key] = value;
  }
  if (doc.external_url !== undefined) doc.external_url = safeUrl(doc.external_url);
  if (doc.imageUrl !== undefined) doc.imageUrl = safeUrl(doc.imageUrl);
  if (doc.eventType !== undefined) doc.eventType = sanitizeEventType(doc.eventType);
  if (doc.decklistEnabled !== undefined) doc.decklistEnabled = doc.decklistEnabled === true;
  if (doc.reservedSeats !== undefined) doc.reservedSeats = sanitizeReservedSeats(doc.reservedSeats);
  return doc;
}

// Közösségi esemény (pl. Pokeween): kötelező a lefoglalt helyek száma, jelentkezés nincs rá (kötetlen létszám).
// Más típusnál a lefoglalt hely törlődik. merged: az esemény mentés utáni állapota; doc: amit mentünk. Hiba: szöveg, különben null.
export const RESERVED_ERROR = `Közösségi eseménynél add meg, hány helyet foglal le (1–${RESERVED_SEATS_MAX}).`;
export function applyCommunity(doc, merged) {
  if (merged.eventType === 'community') {
    if (!sanitizeReservedSeats(merged.reservedSeats)) return RESERVED_ERROR;
    doc.isOpenAttendance = true;
    applyOpenAttendance(doc);
  } else if (merged.reservedSeats != null) {
    doc.reservedSeats = null;
  }
  return null;
}

// Pokémon prerelease: nincs decklist, külső jelentkezési link és kötetlen létszám (a saját oldalán lehet rá jelentkezni), a
// férőhely kötelező. merged: az esemény mentés utáni állapota; doc: amit mentünk. Hiba: szöveg, különben null.
export function applyPrerelease(doc, merged) {
  if (!isPokemonPrerelease(merged)) return null;
  if (!(Number(merged.max_players) >= 1)) return 'A prerelease-hez add meg, hány férőhely van (legalább 1).';
  Object.assign(doc, { decklistEnabled: false, external_url: '', isExternalEvent: false, isOpenAttendance: false });
  return null;
}

// Az eseményt tartó szervezők (felhasználó-azonosítók). Csak létező admin / tulajdonos maradhat benne,
// aki az esemény játékát és boltját kezelheti (a prerelease külön joga a tartásához nem kell); a nem jogosultakat csendben kihagyjuk. Csak az adminok látják.
export async function sanitizeHosts(db, value, evt) {
  if (!Array.isArray(value)) return [];
  const ids = [...new Set(value.map(String))].filter(id => ObjectId.isValid(id) && id.length === 24).slice(0, 20);
  if (ids.length === 0) return [];
  const users = await db.collection('users')
    .find({ _id: { $in: ids.map(id => new ObjectId(id)) }, role: { $in: ['admin', 'owner'] }, disabled: { $ne: true } }, { projection: { role: 1, allowedCategories: 1, allowedStores: 1, features: 1, groupIds: 1, accessMode: 1 } })
    .toArray();
  const groupsById = await getGroupsMap(db);
  const eligible = new Set(users.filter(u => canManageEvent({ role: u.role, ...effectiveAccess(u, groupsById) }, { category: evt.category, store: evt.store })).map(u => String(u._id)));
  return ids.filter(id => eligible.has(id));
}

export const isActiveStatus = (status) => status === 'Aktív' || status === 'Active';

// Felszabadult helyekre a várólista legkorábbi jelentkezői lépnek elő (leiratkozás, jelentkező törlése, létszámemelés után).
// Előbb atomikusan foglal helyet az eseményen, csak utána állítja át a jelentkezést, így párhuzamos kérésnél sem lépi túl a max. létszámot.
// request: ha megvan, az előlépők e-mailt kapnak (2026-12-01: „Felkerültél”, a leiratkozó linkkel; sendPromotedMail)
export async function promoteFromQueue(db, tournamentId, request = null) {
  const tournaments = db.collection('tournaments');
  const registrations = db.collection('registrations');
  const tId = String(tournamentId);
  let tQuery;
  try { tQuery = { $or: [{ id: tId }, { _id: new ObjectId(tId) }] }; } catch { tQuery = { id: tId }; }
  const promoted = [];

  for (let i = 0; i < 500; i++) {
    const next = await registrations.findOne({ tournamentId: tId, status: { $nin: ['Aktív', 'Active'] }, pending: { $ne: true } }, { sort: { date: 1 } }); // csak megerősített jelentkezés léphet elő
    if (!next) break;

    const seat = await tournaments.findOneAndUpdate(
      { $and: [tQuery, { isOpenAttendance: { $ne: true } }, { $expr: hasFreeSeat() }] }, // az épp tartott hely (lib/seatHolds.js) nem szabad
      [{ $set: { current_players: { $add: ['$current_players', 1] }, queue_count: { $max: [0, { $subtract: ['$queue_count', 1] }] } } }]
    );
    if (!seat) break; // nincs szabad hely

    const updated = await registrations.updateOne({ _id: next._id, status: next.status }, { $set: { status: 'Aktív', promotedAt: new Date() } });
    if (updated.modifiedCount !== 1) {
      // Közben valaki más módosította ezt a jelentkezést (pl. leiratkozott): a lefoglalt helyet visszaadjuk
      await tournaments.updateOne(tQuery, [{ $set: { current_players: { $max: [0, { $subtract: ['$current_players', 1] }] }, queue_count: { $add: ['$queue_count', 1] } } }]);
      continue;
    }
    promoted.push(next.name);
    await notifyPromoted(db, next, seat, { subject: request ? appUrl(request) : undefined }).catch(err => logSystemError('várólista: előlépő értesítése', err));
    if (request && next.email && isMailConfigured()) await sendPromotedMail(request, db, seat, next);
  }
  return promoted;
}

// A prerelease jelentkezések rendezése: a meg nem erősítettek törlése; ha a helyet egy közben lejárt helytartás (lib/seatHolds.js) fogta vissza, a sor eleje most bejut
export async function settlePrereleases(request) {
  try {
    const db = await getTavernDb();
    const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Budapest' });
    // a 15 percen belül meg nem erősített jelentkezések törlése (a hely a várólista elejéé)
    const expired = await db.collection('registrations').find({ pending: true, confirmBy: { $lte: new Date() } }).limit(100).toArray();
    let removed = 0;
    for (const reg of expired) if (await removeRegistration(db, reg, request, { pending: true })) removed++;
    if (removed) await addLog(db, 'Rendszer', 'PRERELEASE', `Törölve, mert nem erősítették meg időben: ${removed} jelentkezés`);
    const stuck = await db.collection('tournaments').find({ eventType: 'prerelease', date: { $gte: today }, queue_count: { $gt: 0 }, $expr: hasFreeSeat() }, { projection: { name: 1 } }).toArray();
    let moved = 0;
    for (const t of stuck) {
      const promoted = await promoteFromQueue(db, String(t._id), request);
      if (promoted.length) { moved += promoted.length; await addLog(db, 'Rendszer', 'VÁRÓLISTA', `Előléptetve (${t.name}): ${promoted.join(', ')}`); }
    }
    if (moved || removed) refreshPublic(TAG.naptar);
    return moved;
  } catch (err) {
    await logSystemError('prerelease várólista', err);
    return 0;
  }
}

// Az előlépő levele: felkerült a versenyre (az esemény adataival és linkjével), és ha mégsem jön, a leiratkozó link,
// hogy a helyét más kaphassa meg. Hiba esetén csak naplóz (az előléptetés attól még megtörtént).
export async function sendPromotedMail(request, db, tournament, reg) {
  try {
    let token = reg.cancelToken;
    if (!token) {
      token = newCancelToken();
      await db.collection('registrations').updateOne({ _id: reg._id }, { $set: { cancelToken: token } });
    }
    if (isPokemonPrerelease(tournament)) {
      // a prerelease-re két nyelven jelentkeznek
      const pre = mailLayout('Bejutottál a prerelease-re! / You got a place!', `
        <p>Kedves ${escapeHtml(reg.firstName || reg.name || '')}! / Dear ${escapeHtml(reg.firstName || reg.name || '')}!</p>
        <p>Felszabadult egy hely, így a <b>várólistáról bejutottál</b>. A helyed biztos, nincs más teendőd.<br><i>A place freed up and you moved up from the waitlist. Your place is confirmed, there is nothing else to do.</i></p>
        <p style="font-size:18px;color:#E5B15D"><b>${escapeHtml(tournament.name)}</b><br><span style="color:#baaaac">${escapeHtml(formatHuDate(tournament.date))}${validPrice(tournament.price) ? `, ${formatFt(tournament.price)}` : ''}</span></p>
        <p>Ha mégsem tudsz jönni, iratkozz le, hogy a helyed másé lehessen. / If you can't come, please unregister so someone else can have your place.</p>
        ${mailButton(cancelLink(request, token), 'Leiratkozás / Unregister')}
      `);
      await sendMail({ to: reg.email, subject: `Bejutottál / You got a place: ${tournament.name}`, html: pre, account: 'op', eventDate: tournament.date });
      await db.collection('registrations').updateOne({ _id: reg._id }, { $set: { promotedMailAt: new Date() } });
      return;
    }
    const eventLink = `${appUrl(request)}/esemeny/${encodeURIComponent(String(tournament._id || tournament.id))}`;
    const html = mailLayout('Felkerültél a versenyre!', `
      <p>Kedves ${escapeHtml(reg.name || reg.username || '')}!</p>
      <p>Felszabadult egy hely, így a <b>várólistáról felkerültél</b> erre az eseményre:</p>
      <p style="font-size:18px;color:#E5B15D"><b>${escapeHtml(tournament.name)}</b><br><span style="color:#baaaac">${escapeHtml(formatHuDate(tournament.date))}</span></p>
      <p>Várunk szeretettel! Az esemény adatai: <a href="${escapeHtml(eventLink)}" style="color:#E5B15D">${escapeHtml(eventLink)}</a></p>
      <p>Ha mégsem tudsz jönni, kérlek, iratkozz le, hogy a helyedet más kaphassa meg:</p>
      ${mailButton(cancelLink(request, token), 'Leiratkozás')}
    `);
    await sendMail({ to: reg.email, subject: `Felkerültél: ${tournament.name}`, html, account: 'op', eventDate: tournament.date });
    await db.collection('registrations').updateOne({ _id: reg._id }, { $set: { promotedMailAt: new Date() } });
  } catch (err) {
    console.error('promoted mail error:', err);
    await logSystemError('várólista: előlépő levele', err);
  }
}

export async function addLog(db, adminName, action, details) {
  await db.collection('audit_logs').insertOne({
    adminName: adminName || 'Rendszer',
    action,
    details,
    date: new Date()
  });
}

// Jelentkezés törlése + számláló csökkentése + várólista előléptetés (leiratkozás és admin törlés közös része)
// match: csak akkor törli, ha ez is igaz rá (pl. közben meg nem erősítette)
export async function removeRegistration(db, reg, request = null, match = {}) {
  const deleted = await db.collection('registrations').deleteOne({ _id: reg._id, ...match });
  if (deleted.deletedCount !== 1) return false; // párhuzamos kérés már törölte
  const tId = String(reg.tournamentId);
  let tQuery;
  try { tQuery = { $or: [{ id: tId }, { _id: new ObjectId(tId) }] }; } catch { tQuery = { id: tId }; }
  const isActive = isActiveStatus(reg.status);
  const counterField = isActive ? 'current_players' : 'queue_count';
  await db.collection('tournaments').updateOne(
    { $and: [tQuery, { [counterField]: { $gt: 0 } }] },
    { $inc: { [counterField]: -1 } }
  );
  if (isActive) {
    const promoted = await promoteFromQueue(db, tId, request);
    if (promoted.length > 0) await addLog(db, 'Rendszer', 'VÁRÓLISTA', `Előléptetve (${reg.tournamentName}): ${promoted.join(', ')}`);
  }
  return true;
}

// Egy jelentkezés helyfoglalása (a naptár és a prerelease oldal közös része): ha van szabad hely, aktív, ha betelt,
// várólistás; a számlálót atomikusan lépteti, ütközésnél (dupla jelentkezés) visszaadja. doc: a jelentkezés mezői
// (tournamentId, név, e-mail, cancelToken…), a status, date és tournamentName ide kerül.
// holder: a böngésző helytartása (lib/seatHolds.js): a mások által tartott hely foglalt, a sajátja a jelentkezéssel megszűnik.
// { isQueue, tournament, insertedId } vagy { error, status, code? }
export async function seatRegistration(db, tQuery, doc, { holder = '' } = {}) {
  const release = holder ? { $pull: { holds: { h: holder } } } : {};
  const activeFilter = {
    $and: [tQuery, { is_open: true }, { $expr: hasFreeSeat(holder) }],
  };
  let isQueue = false;
  let tournament = await db.collection('tournaments').findOneAndUpdate(
    activeFilter,
    { $inc: { current_players: 1 }, ...release },
    { returnDocument: 'after' }
  );

  if (!tournament) {
    tournament = await db.collection('tournaments').findOneAndUpdate(
      { $and: [tQuery, { is_open: true }] },
      { $inc: { queue_count: 1 }, ...release },
      { returnDocument: 'after' }
    );
    if (!tournament) {
      const closed = await db.collection('tournaments').findOne(tQuery);
      if (!closed) return { error: 'Esemény nem található', status: 404 };
      return { error: 'A jelentkezés lezárult', status: 400 };
    }
    isQueue = true;
  }

  const counterField = isQueue ? 'queue_count' : 'current_players';
  let insertedId = null;
  try {
    insertedId = (await db.collection('registrations').insertOne({
      ...doc,
      tournamentName: tournament.name,
      status: isQueue ? 'Várólista' : 'Aktív',
      date: new Date(),
    })).insertedId;
  } catch (insertErr) {
    await db.collection('tournaments').updateOne(tQuery, { $inc: { [counterField]: -1 } });
    if (insertErr?.code === 11000) return { error: 'Már jelentkeztél erre az eseményre.', code: 'ALREADY_REGISTERED', status: 400 };
    throw insertErr;
  }
  return { isQueue, tournament, insertedId };
}

export const newCancelToken = () => randomBytes(24).toString('base64url');
export const cancelLink = (request, token) => `${appUrl(request)}/leiratkozas?token=${encodeURIComponent(token)}`;

export function formatHuDate(dateStr) {
  const m = String(dateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2})/);
  return m ? `${m[1]}. ${m[2]}. ${m[3]}. ${m[4]}` : String(dateStr || '');
}

// Visszaigazolás jelentkezéskor: ha valaki más e-mail címével jelentkezett, a tulajdonos egy kattintással törölheti
export async function sendJoinMail(request, { email, name, tournament, isQueue, token, queuePos = null }) {
  const html = mailLayout('Jelentkezés visszaigazolása', `
    <p>Kedves ${escapeHtml(name)}!</p>
    <p>${isQueue ? '<b>Várólistára</b> kerültél' : 'Sikeresen <b>jelentkeztél</b>'} erre az eseményre:</p>
    <p style="font-size:18px;color:#E5B15D"><b>${escapeHtml(tournament.name)}</b><br><span style="color:#baaaac">${escapeHtml(formatHuDate(tournament.date))}</span></p>
    ${isQueue ? `${queuePos ? `<p style="font-size:17px">Jelenleg <b>${queuePos}.</b> vagy a várólistán.</p>` : ''}<p>Ha felszabadul egy hely, automatikusan előlépsz, és erről e-mailt kapsz.</p>` : ''}
    <p>Ha mégsem tudsz jönni, vagy nem te jelentkeztél, itt leiratkozhatsz:</p>
    ${mailButton(cancelLink(request, token), 'Leiratkozás')}
  `);
  await sendMail({ to: email, subject: `Jelentkezés: ${tournament.name}`, html, account: 'op', eventDate: tournament.date });
}

export async function sendUnsubscribeMail(request, { email, reg, token, eventDate = null }) {
  const html = mailLayout('Leiratkozás megerősítése', `
    <p>Leiratkozást kértek erről az e-mail címről a(z) <b>${escapeHtml(reg.tournamentName)}</b> eseményről.</p>
    <p>A leiratkozáshoz kattints az alábbi gombra. Ha nem te kérted, hagyd figyelmen kívül ezt a levelet – a jelentkezésed megmarad.</p>
    ${mailButton(cancelLink(request, token), 'Leiratkozás megerősítése')}
  `);
  await sendMail({ to: email, subject: `Leiratkozás megerősítése: ${reg.tournamentName}`, html, account: 'op', eventDate });
}
