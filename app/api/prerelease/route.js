import { NextResponse, after } from 'next/server';
import { timingSafeEqual } from 'node:crypto';
import { getTavernDb } from '@/lib/mongodb';
import { consumeRateLimit, isValidEmail } from '@/lib/rateLimit';
import { checkEmailDomain } from '@/lib/emailDomain';
import { logSystemError } from '@/lib/systemLog';
import { isMailConfigured, sendMail, escapeHtml, mailLayout, mailButton, appUrl } from '@/lib/mailer';
import { queuePosition } from '@/lib/attendance';
import { STORE_NAMES } from '@/lib/permissions';
import { choiceError, newPrereleaseCode, normalizeCode, bi, isCity, cityPath, cityOfStore, formatFt, validPrice, CONFIRM_MINUTES, PRERELEASE_CITIES } from '@/lib/prerelease';
import { upcomingPrereleases, citySettings, loadPrereleasePage, SETTINGS_ID } from '@/lib/prereleaseData';
import { setHolds, validHolder, ipKey, HOLD_SECONDS } from '@/lib/seatHolds';
import { settlePrereleases, promoteFromQueue, addLog } from '@/app/api/actions/common';
import { ObjectId } from 'mongodb';
import { seatRegistration, removeRegistration, newCancelToken, cancelLink, formatHuDate } from '@/app/api/actions/common';
import { refreshPublic, TAG } from '@/lib/publicCache';

export const dynamic = 'force-dynamic';

// Pokémon prerelease jelentkezés (www.tavern.hu/pokemon/prerelease-<város>, lib/prerelease.js). A place a város: minden
// művelet csak annak az időpontjaira vonatkozik. Műveletek:
// - register: vezetéknév, keresztnév, e-mail, város és a választott időpontok (a szabály: legfeljebb N, csoportonként egy –
//   a már meglévő jelentkezésekkel együtt). Időpontonként ugyanaz a helyfoglalás, mint a naptárban (betelt: várólista).
//   A hely 15 percre foglalt (pending, confirmBy), és egy levél megy a megerősítő gombbal.
// - confirm: a levél gombja (confirmToken; egy beküldés összes időpontja): innen biztos a hely, és megy a második levél: az
//   állapot (várólistán a hely), időpontonként leiratkozó link és a lemondó kód. Meg nem erősítve törlődik (settlePrereleases).
// - unregister: e-mail + lemondó kód + időpontok. Lezárt (is_open: false) időpontról nem lehet leiratkozni.
// - hold: a kijelölt dátumok helyének fenntartása 1 percre (lib/seatHolds.js); üres lista: elengedés.
// GET ?place=<város>: az oldal friss adata (létszámok, nevek, szabály); az oldal pár másodpercenként kéri.
// - resend_code: a lemondó kód újraküldése (mindig ugyanaz a válasz, hogy ne derüljön ki, kinek van jelentkezése).
// A lemondó kód városonként és e-mail címenként egy (a közelgő prerelease-ek jelentkezésein: prereleaseCode).
const json = (data, status = 200, headers = undefined) => NextResponse.json(data, { status, headers });
const err = (hu, en, status = 400, extra = {}) => json({ error: bi(hu, en), ...extra }, status);
const clean = (v, max) => String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, max);
const ipOf = (request) => (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown';
const sameCode = (a, b) => { const x = Buffer.from(String(a)); const y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y); };

// e-mail címenként egy kód: a meglévő, különben új; a kód nélküli (pl. a szervező által felvett) jelentkezések is megkapják
async function ensureCode(db, email, upcomingIds) {
  const regs = db.collection('registrations');
  const withCode = await regs.findOne({ email, tournamentId: { $in: upcomingIds }, prereleaseCode: { $exists: true } }, { projection: { prereleaseCode: 1 } });
  const code = withCode?.prereleaseCode || newPrereleaseCode();
  await regs.updateMany({ email, tournamentId: { $in: upcomingIds }, prereleaseCode: { $exists: false } }, { $set: { prereleaseCode: code } });
  return code;
}

const eventLine = (e) => `<b>${escapeHtml(e.name)}</b><br><span style="color:#baaaac">${escapeHtml(formatHuDate(e.date))} · ${escapeHtml(STORE_NAMES[e.store || 'debrecen'] || 'Tavern')}${validPrice(e.price) ? ` · ${formatFt(e.price)}` : ''}</span>`;

// Az első levél: a megerősítő gomb. A lemondó kód és a leiratkozó link csak a megerősítés utáni levélben van.
function confirmMail(request, { firstName, results, token, place }) {
  const link = `${appUrl(request)}/pokemon/megerosites?token=${encodeURIComponent(token)}&hely=${place}`;
  const html = mailLayout('Erősítsd meg a jelentkezésed! / Please confirm!', `
    <p>Kedves ${escapeHtml(firstName)}! / Dear ${escapeHtml(firstName)}!</p>
    <p>A helyedet <b>${CONFIRM_MINUTES} percig</b> tartjuk fenn. Nyomd meg a gombot, hogy biztos legyen, különben a jelentkezésed törlődik.<br><i>We hold your place for <b>${CONFIRM_MINUTES} minutes</b>. Press the button to confirm, otherwise your registration is deleted.</i></p>
    ${mailButton(link, 'Megerősítem / Confirm')}
    <ul style="padding-left:18px">${results.map(r => `<li style="margin:0 0 14px">${eventLine(r.event)}${r.isQueue ? `<br><b style="color:#faad14">Várólista / Waitlist</b>${r.queuePosition ? ` – ${r.queuePosition}. a sorban / #${r.queuePosition} in line` : ''}` : ''}</li>`).join('')}</ul>
    <p style="color:#9a8a8c;font-size:13px">Ha nem te jelentkeztél, nincs teendőd. / If this wasn't you, just ignore this email.</p>
  `);
  return { subject: `Erősítsd meg / Please confirm – Prerelease ${PRERELEASE_CITIES[place].name}`, html };
}

function registerMail(request, { firstName, results, code, place }) {
  const items = results.map(r => `
    <li style="margin:0 0 14px">${eventLine(r.event)}<br>
      ${r.isQueue
        ? `<b style="color:#faad14">Várólista / Waitlist</b>${r.queuePosition ? ` – ${r.queuePosition}. a sorban / #${r.queuePosition} in line` : ''}`
        : '<b style="color:#52c41a">Biztos hely / Place confirmed</b>'}<br>
      <a href="${escapeHtml(cancelLink(request, r.cancelToken))}" style="color:#E5B15D">Leiratkozás erről az időpontról / Unregister from this date</a>
    </li>`).join('');
  const html = mailLayout(`Prerelease ${PRERELEASE_CITIES[place].name} – jelentkezés / registration`, `
    <p>Kedves ${escapeHtml(firstName)}! / Dear ${escapeHtml(firstName)}!</p>
    <p>Megkaptuk a jelentkezésed az alábbi időpontokra:<br><i>We have received your registration for these dates:</i></p>
    <ul style="padding-left:18px">${items}</ul>
    ${results.some(r => r.isQueue) ? '<p>Ha felszabadul egy hely, automatikusan előlépsz, és erről e-mailt kapsz.<br><i>If a place frees up, you move up automatically and we will email you.</i></p>' : ''}
    <p>Lemondó kódod / Your cancellation code: <b style="font-size:20px;letter-spacing:2px">${escapeHtml(code)}</b><br>
    <span style="color:#baaaac">A prerelease oldalon ezzel is leiratkozhatsz. / You can also unregister with it on the prerelease page.</span></p>
    ${mailButton(`${appUrl(request)}${cityPath(place)}`, 'Prerelease oldal / page')}
    <p style="color:#9a8a8c;font-size:13px">Lezárt időpontról már nem lehet leiratkozni. / You can't unregister from a closed date.</p>
  `);
  return { subject: `Prerelease ${PRERELEASE_CITIES[place].name} – jelentkezés / registration`, html };
}

const eventsOf = async (db, regs) => new Map((await db.collection('tournaments').find({ _id: { $in: regs.map(r => new ObjectId(r.tournamentId)) } }).toArray()).map(e => [String(e._id), e]));

// A levélben lévő gomb. Másodszorra is ugyanazt az eredményt adja (nem küld újabb levelet).
async function confirm(request, token) {
  if (typeof token !== 'string' || token.length < 20 || token.length > 100) return err('Érvénytelen link.', 'Invalid link.');
  const db = await getTavernDb();
  if (!(await consumeRateLimit(db, `prerelease-confirm-ip:${ipOf(request)}`, 120, 60 * 60 * 1000))) return err('Túl sok próbálkozás. Próbáld újra később.', 'Too many attempts. Please try again later.', 429);
  const regs = db.collection('registrations');
  // a lejárt jelentkezés akkor sem erősíthető meg, ha a takarítás még nem ért oda: előbb törlődik, a hely a várólistáé
  if (await regs.findOne({ confirmToken: token, pending: true, confirmBy: { $lte: new Date() } }, { projection: { _id: 1 } })) await settlePrereleases(request);
  const changed = await regs.updateMany({ confirmToken: token, pending: true, confirmBy: { $gt: new Date() } }, { $set: { confirmedAt: new Date() }, $unset: { pending: '', confirmBy: '' } });
  let mine = await regs.find({ confirmToken: token }).toArray();
  if (!mine.length) return err('Ez a link már nem érvényes.', 'This link is no longer valid.', 404);
  const events = await eventsOf(db, mine);
  if (changed.modifiedCount) {
    // ha közben felszabadult egy hely, és a megerősített van a sor elején, rögtön bejut
    for (const r of mine.filter(x => x.status === 'Várólista')) {
      const promoted = await promoteFromQueue(db, r.tournamentId);
      if (promoted.length) await addLog(db, 'Rendszer', 'VÁRÓLISTA', `Előléptetve (${r.tournamentName}): ${promoted.join(', ')}`);
    }
    mine = await regs.find({ confirmToken: token }).toArray();
    refreshPublic(TAG.naptar);
  }
  const results = [];
  for (const r of mine) {
    const event = events.get(r.tournamentId);
    if (event) results.push({ event, isQueue: r.status === 'Várólista', queuePosition: await queuePosition(db, r), cancelToken: r.cancelToken });
  }
  results.sort((a, b) => String(a.event.date).localeCompare(String(b.event.date)));
  if (changed.modifiedCount && results.length && isMailConfigured()) {
    try { await sendMail({ account: 'op', record: false /* lemondó kód van benne: nem kerül az elküldött levelek közé */, to: mine[0].email, ...registerMail(request, { firstName: mine[0].firstName, results, code: mine[0].prereleaseCode, place: cityOfStore(results[0].event.store) }) }); } catch (e) { await logSystemError('prerelease mail', e); }
  }
  return json({ success: true, results: results.map(r => ({ id: String(r.event._id), name: r.event.name, date: r.event.date, price: validPrice(r.event.price) ? r.event.price : null, isQueue: r.isQueue, queuePosition: r.queuePosition })) });
}

async function handle(request) {
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') return err('Hiányzó adatok.', 'Missing data.');
  if (body.website) return json({ success: true, results: [] }); // robotcsapda
  const action = body.action;
  if (action === 'confirm') return confirm(request, body.token);
  const place = body.place;
  if (!isCity(place)) return err('Ismeretlen prerelease oldal.', 'Unknown prerelease page.');
  const db = await getTavernDb();
  const global = await db.collection('settings').findOne({ _id: 'global_settings' });
  if (global?.isMaintenance) return err('A jelentkezés átmenetileg nem elérhető. Nézz vissza később!', 'Registration is temporarily unavailable. Please check back later.', 503);
  const settings = citySettings(await db.collection('settings').findOne({ _id: SETTINGS_ID }), place);
  if (!settings.open) return err('Ez a prerelease oldal most ki van kapcsolva.', 'This prerelease page is switched off right now.', 403, { code: 'OFF' });
  const holder = validHolder(body.holder) ? body.holder : '';
  if (action === 'hold') {
    if (!holder) return err('Hibás kérés.', 'Bad request.');
    const evts = await upcomingPrereleases(db, place);
    const wanted = evts.filter(e => (Array.isArray(body.eventIds) ? body.eventIds : []).map(String).includes(String(e._id)));
    const allowedHold = !wanted.length || (!choiceError(wanted, settings) && await consumeRateLimit(db, `prerelease-hold-ip:${ipOf(request)}`, 600, 60 * 60 * 1000));
    const held = await setHolds(db, { holder, ip: ipKey(ipOf(request)), wantedIds: allowedHold ? wanted.map(e => e._id) : [], allIds: evts.map(e => e._id) });
    return json({ success: true, held, seconds: HOLD_SECONDS });
  }
  const email = String(body.email ?? '').trim().toLowerCase();
  if (!isValidEmail(email)) return err('Érvényes e-mail címet adj meg.', 'Please enter a valid email address.', 400, { field: 'email' });
  const ip = ipOf(request);
  const events = await upcomingPrereleases(db, place);
  const upcomingIds = events.map(e => String(e._id));
  const byId = new Map(events.map(e => [String(e._id), e]));

  if (action === 'resend_code') {
    const ok = await consumeRateLimit(db, `prerelease-resend-ip:${ip}`, 20, 60 * 60 * 1000) && await consumeRateLimit(db, `prerelease-resend:${email}`, 1, 2 * 60 * 1000);
    if (!ok) return err('Kérjük, várj egy kicsit, mielőtt újra kéred.', 'Please wait a little before asking again.', 429);
    const has = upcomingIds.length && await db.collection('registrations').findOne({ email, tournamentId: { $in: upcomingIds } }, { projection: { name: 1, firstName: 1 } });
    if (has && isMailConfigured()) {
      const code = await ensureCode(db, email, upcomingIds);
      const name = has.firstName || String(has.name || '').split(' ').slice(-1)[0] || '';
      try {
        await sendMail({ account: 'op', record: false /* lemondó kód van benne: nem kerül az elküldött levelek közé */, to: email, subject: 'Lemondó kód / Cancellation code – Prerelease', html: mailLayout('Lemondó kód / Cancellation code', `
          <p>Kedves ${escapeHtml(name)}! / Dear ${escapeHtml(name)}!</p>
          <p>A lemondó kódod / Your cancellation code: <b style="font-size:20px;letter-spacing:2px">${escapeHtml(code)}</b></p>`) });
      } catch (e) { await logSystemError('prerelease resend code', e); }
    }
    return json({ success: true, message: bi('Ha ezzel az e-mail címmel van jelentkezésed, elküldtük a lemondó kódot.', 'If this address has a registration, we have emailed the cancellation code.') });
  }

  const ids = [...new Set((Array.isArray(body.eventIds) ? body.eventIds : []).map(String))].slice(0, 30);

  if (action === 'unregister') {
    const ok = await consumeRateLimit(db, `prerelease-unreg-ip:${ip}`, 30, 60 * 60 * 1000) && await consumeRateLimit(db, `prerelease-unreg:${email}`, 10, 60 * 60 * 1000);
    if (!ok) return err('Túl sok próbálkozás. Próbáld újra később.', 'Too many attempts. Please try again later.', 429);
    const code = normalizeCode(body.code);
    if (!code) return err('Add meg a lemondó kódot (a visszaigazoló e-mailben találod).', 'Please enter your cancellation code (it is in your confirmation email).', 400, { field: 'code' });
    if (!ids.length) return err('Jelöld be, melyik időpontról iratkozol le.', 'Please tick the date(s) you want to unregister from.', 400, { field: 'events' });
    const regs = await db.collection('registrations').find({ email, tournamentId: { $in: ids.filter(id => byId.has(id)) } }).toArray();
    const expected = regs.find(r => r.prereleaseCode)?.prereleaseCode;
    if (!regs.length) return err('Ezzel az e-mail címmel nincs jelentkezésed a bejelölt időpontokra.', 'This email has no registration for the selected dates.', 404);
    if (!expected || !sameCode(expected, code)) return err('Hibás lemondó kód.', 'Wrong cancellation code.', 403, { field: 'code' });
    const results = [];
    for (const id of ids) {
      const e = byId.get(id);
      const reg = regs.find(r => r.tournamentId === id);
      if (!e || !reg) { results.push({ id, error: bi('Erre az időpontra nincs jelentkezésed.', 'You have no registration for this date.') }); continue; }
      if (e.is_open === false) { results.push({ id, error: bi('Lezárt időpontról már nem lehet leiratkozni.', "You can't unregister from a closed date.") }); continue; }
      await removeRegistration(db, reg, request);
      results.push({ id, removed: true });
    }
    if (results.some(r => r.removed)) refreshPublic(TAG.naptar);
    return json({ success: true, results });
  }

  if (action !== 'register') return err('Ismeretlen művelet.', 'Unknown action.');
  const lastName = clean(body.lastName, 60), firstName = clean(body.firstName, 60), city = clean(body.city, 60);
  if (!lastName) return err('Add meg a vezetékneved.', 'Please enter your last name.', 400, { field: 'lastName' });
  if (!firstName) return err('Add meg a keresztneved.', 'Please enter your first name.', 400, { field: 'firstName' });
  if (!city) return err('Add meg a városod.', 'Please enter your city.', 400, { field: 'city' });
  const ok = await consumeRateLimit(db, `join-ip:${ip}`, 60, 60 * 60 * 1000) && await consumeRateLimit(db, `prerelease:${email}`, 10, 60 * 60 * 1000);
  if (!ok) return err('Túl sok jelentkezési kísérlet. Próbáld újra később.', 'Too many attempts. Please try again later.', 429);
  { const mail = await checkEmailDomain(email); if (!mail.ok) return json({ error: mail.error, field: 'email', ...(mail.suggestion && { suggestion: mail.suggestion }) }, 400); }
  if (await db.collection('blacklist').findOne({ email })) return err('Erről az e-mail címről a jelentkezés le van tiltva.', 'Registration from this email address is blocked.', 403);

  const chosen = ids.map(id => byId.get(id));
  if (!ids.length) return err('Válassz legalább egy időpontot.', 'Please pick at least one date.', 400, { field: 'events' });
  if (chosen.some(e => !e)) return err('Valamelyik időpont már nem elérhető. Frissítsd az oldalt.', 'One of the dates is no longer available. Please refresh the page.', 409, { field: 'events' });
  if (chosen.some(e => e.is_open !== true)) return err('Valamelyik időpontra a jelentkezés lezárult.', 'Registration for one of the dates is closed.', 409, { field: 'events' });
  const mine = await db.collection('registrations').find({ email, tournamentId: { $in: upcomingIds } }, { projection: { tournamentId: 1 } }).toArray();
  const mineIds = new Set(mine.map(r => r.tournamentId));
  // ugyanarra az időpontra még meg nem erősített jelentkezés: a levelet küldjük újra, nem kell újra jelentkeznie
  const waiting = isMailConfigured() ? await db.collection('registrations').findOne({ email, tournamentId: { $in: ids }, pending: true }) : null;
  if (waiting) {
    const same = await db.collection('registrations').find({ confirmToken: waiting.confirmToken }).toArray();
    const evts = await eventsOf(db, same);
    const again = [];
    for (const r of same) if (evts.get(r.tournamentId)) again.push({ event: evts.get(r.tournamentId), isQueue: r.status === 'Várólista', queuePosition: await queuePosition(db, r) });
    try { await sendMail({ account: 'op', eventDate: lastEventDate(again), to: email, ...confirmMail(request, { firstName: waiting.firstName, results: again, token: waiting.confirmToken, place }) }); } catch (e) { await logSystemError('prerelease confirm mail', e); }
    return err('Erre már jelentkeztél, csak még nem erősítetted meg. A megerősítő levelet most újra elküldtük.', 'You have already registered but not confirmed yet. We have just sent the confirmation email again.', 409, { code: 'PENDING' });
  }
  if (ids.some(id => mineIds.has(id))) return err('Erre az időpontra már jelentkeztél ezzel az e-mail címmel.', 'You have already registered for this date with this email.', 400, { field: 'events' });
  const rule = choiceError(chosen, settings, [...mineIds].map(id => byId.get(id)).filter(Boolean));
  if (rule) return json({ error: bi(rule.hu, rule.en), field: 'events' }, 400);

  const code = await ensureCode(db, email, upcomingIds);
  // levélküldés nélkül (nincs beállítva) nincs mit megerősíteni: rögtön biztos
  const confirmToken = newCancelToken();
  const pending = isMailConfigured() ? { pending: true, confirmBy: new Date(Date.now() + CONFIRM_MINUTES * 60 * 1000), confirmToken } : {};
  const results = [];
  for (const e of chosen) {
    const cancelToken = newCancelToken();
    const seat = await seatRegistration(db, { _id: e._id }, {
      tournamentId: String(e._id), name: `${lastName} ${firstName}`, lastName, firstName, city, email, cancelToken, prereleaseCode: code, source: 'prerelease', ...pending,
    }, { holder });
    if (seat.error) { results.push({ id: String(e._id), event: e, error: seat.error }); continue; }
    const pos = seat.isQueue ? await queuePosition(db, await db.collection('registrations').findOne({ _id: seat.insertedId })) : null;
    results.push({ id: String(e._id), regId: seat.insertedId, event: e, isQueue: seat.isQueue, queuePosition: pos, cancelToken });
  }
  const okResults = results.filter(r => !r.error);
  let mailSent = false;
  if (okResults.length && isMailConfigured()) {
    try {
      await sendMail({ account: 'op', eventDate: lastEventDate(okResults), to: email, ...confirmMail(request, { firstName, results: okResults, token: confirmToken, place }) });
      mailSent = true;
    } catch (e) {
      // levél nélkül nem tudná megerősíteni: a helyek rögtön felszabadulnak
      await logSystemError('prerelease confirm mail', e);
      for (const reg of await db.collection('registrations').find({ confirmToken }).toArray()) await removeRegistration(db, reg, request);
      refreshPublic(TAG.naptar);
      return err('A megerősítő levelet most nem sikerült elküldeni, ezért a jelentkezés nem jött létre. Próbáld újra pár perc múlva.', 'We could not send the confirmation email, so you are not registered. Please try again in a few minutes.', 502);
    }
  }
  if (okResults.length) refreshPublic(TAG.naptar);
  return json({ success: okResults.length > 0, mailSent, confirm: mailSent, minutes: CONFIRM_MINUTES, results: results.map(r => ({ id: r.id, name: r.event.name, date: r.event.date, isQueue: !!r.isQueue, queuePosition: r.queuePosition || null, ...(r.error && { error: r.error }) })) });
}

// Az oldal friss adata. A CDN 2 mp-ig tárolja, így sok nyitott oldal is csak egy lekérdezés; a háttérben az is bejut a sorból,
// akinek a helyét egy közben lejárt foglalás tartotta vissza (a kétperces időzítő is megnézi: app/api/cron/mailbox).
export async function GET(request) {
  const place = new URL(request.url).searchParams.get('place');
  if (!isCity(place)) return err('Ismeretlen prerelease oldal.', 'Unknown prerelease page.');
  try {
    const data = await loadPrereleasePage(place);
    after(() => settlePrereleases(request));
    return json(data.settings.open ? data : { settings: data.settings, events: [] }, 200, { 'Cache-Control': 'public, max-age=0, must-revalidate', 'Vercel-CDN-Cache-Control': 'max-age=2' });
  } catch (error) {
    await logSystemError('prerelease GET', error);
    return err('Most nem tölthető be.', 'Could not load.', 500);
  }
}

export async function POST(request) {
  try {
    return await handle(request);
  } catch (error) {
    console.error('prerelease error:', error);
    await logSystemError('prerelease', error);
    return err('Most nem sikerült. Próbáld újra később.', 'Something went wrong. Please try again later.', 500);
  }
}

// a visszaigazolás másolata a legkésőbbi esemény után 2 héttel törlődik (lib/sentMail.js)
function lastEventDate(results) {
  return (results || []).map(r => r.event?.date).filter(Boolean).sort().at(-1) || null;
}
