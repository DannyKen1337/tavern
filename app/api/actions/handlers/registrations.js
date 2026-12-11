// Admin műveletek – Jelentkezések: jelentkezés, leiratkozás, kézi versenyző, megjelenés, decklist, Riftbound-szinkron.
// (app/api/actions/route.js hívja; a ctx a route közös adatai. Ha nem ismeri a műveletet: null.)
import { NextResponse } from 'next/server';
import { checkEmailDomain } from '@/lib/emailDomain';
import { logSystemError } from '@/lib/systemLog';
import { consumeRateLimit, isValidEmail } from '@/lib/rateLimit';
import { canManageEvent } from '@/lib/permissions';
import { isPokemonPrerelease } from '@/lib/eventTypes';
import { isMailConfigured } from '@/lib/mailer';
import { normalizeUsername, queuePosition } from '@/lib/attendance';
import { syncRgnEvent } from '@/lib/rgnSync';
import { rgnEventId } from '@/lib/rgn';
import { addLog, removeRegistration, newCancelToken, sendJoinMail, sendUnsubscribeMail, seatRegistration } from '../common';
import { getPlayerAccount } from '@/lib/playerAccount';

export async function handle({ request, actionType, payload, session, db, getQuery, noPermission }) {
  // --- PUBLIKUS AKCIÓK (JELENTKEZŐKNEK) ---
  if (actionType === 'JOIN_TOURNAMENT') {
    const { tournamentId, name, email } = payload;
    const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const displayName = typeof name === 'string' ? name.trim() : ''; // teljes név: csak a szervezők látják
    const username = normalizeUsername(payload.username);           // nyilvános felhasználónév

    if (!username) {
      return NextResponse.json({ error: 'A felhasználónév 2-24 karakter lehet (betű, szám, szóköz, pont, aláhúzás, kötőjel).', field: 'username' }, { status: 400 });
    }
    if (!displayName || displayName.length > 120) {
      return NextResponse.json({ error: 'Érvényes teljes nevet adj meg.', field: 'name' }, { status: 400 });
    }
    if (!isValidEmail(normalizedEmail)) {
      return NextResponse.json({ error: 'Érvényes e-mail címet adj meg.' }, { status: 400 });
    }

    // Kitalált e-mail címekkel való tömeges jelentkezés ellen IP-címenként is korlátozunk.
    // Bőkezű határ: egy bolt wifijéről egy versenyestén sokan jelentkezhetnek ugyanarról az IP-ről.
    const ip = (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown';
    const allowed = await consumeRateLimit(db, `join-ip:${ip}`, 60, 60 * 60 * 1000)
      && await consumeRateLimit(db, `join:${normalizedEmail}`, 15, 60 * 60 * 1000);
    if (!allowed) {
      return NextResponse.json({ error: 'Túl sok jelentkezési kísérlet. Próbáld újra később.' }, { status: 429 });
    }
    // fogad-e levelet a cím (MX-rekord; elírásnál javaslat): a visszaigazolás így célba ér
    { const mail = await checkEmailDomain(normalizedEmail); if (!mail.ok) return NextResponse.json({ error: mail.error, field: 'email', ...(mail.suggestion && { suggestion: mail.suggestion }) }, { status: 400 }); }

    const isBanned = await db.collection('blacklist').findOne({ email: normalizedEmail });
    if (isBanned) {
      return NextResponse.json({ error: "Sajnáljuk, de erről az e-mail címről a jelentkezés letiltásra került a Tavern rendszerében." }, { status: 403 });
    }

    const tQuery = getQuery(tournamentId);
    const targetEvent = await db.collection('tournaments').findOne(tQuery);
    if (!targetEvent) return NextResponse.json({ error: "Esemény nem található" }, { status: 404 });
    if (targetEvent.isOpenAttendance) {
      return NextResponse.json({ error: "Ehhez az eseményhez nincs jelentkezés (kötetlen létszám)." }, { status: 400 });
    }
    // a prerelease-re a saját oldalán lehet jelentkezni (ott érvényes a több időpontos szabály: lib/prerelease.js)
    if (isPokemonPrerelease(targetEvent)) {
      return NextResponse.json({ error: 'Erre a prerelease-re a naptárban nem lehet jelentkezni. A linket a helyi közösségben osztjuk meg.', code: 'PRERELEASE' }, { status: 400 });
    }
    const existing = await db.collection('registrations').findOne({ tournamentId: String(tournamentId), email: normalizedEmail });
    if (existing) return NextResponse.json({ error: "Már jelentkeztél erre az eseményre.", code: 'ALREADY_REGISTERED' }, { status: 400 });
    // Egy eseményen belül a felhasználónév egyedi (kis- és nagybetű, ékezet nem számít), hogy a listában ne legyen két egyforma név
    const nameTaken = await db.collection('registrations').findOne(
      { tournamentId: String(tournamentId), username },
      { collation: { locale: 'hu', strength: 1 } }
    );
    if (nameTaken) return NextResponse.json({ error: 'Ez a felhasználónév már foglalt ennél az eseménynél. Válassz másikat!', field: 'username' }, { status: 400 });

    const cancelToken = newCancelToken();
    // belépett játékos (lib/playerAccount.js): a jelentkezés a fiókjához kerül (a „Saját” oldalon látszik)
    const account = await getPlayerAccount();
    const seat = await seatRegistration(db, tQuery, {
      tournamentId: String(tournamentId),
      username,
      name: displayName,
      email: normalizedEmail,
      cancelToken,
      ...(account ? { accountId: String(account._id) } : {}),
    });
    if (seat.error) return NextResponse.json({ error: seat.error, ...(seat.code && { code: seat.code }) }, { status: seat.status });
    const { isQueue, tournament, insertedId } = seat;
    // a fiókban még üres nevet megjegyezzük, hogy legközelebb ki legyen töltve
    if (account && (!account.nick || !account.name)) {
      await db.collection('player_accounts').updateOne({ _id: account._id }, { $set: { ...(!account.nick ? { nick: username } : {}), ...(!account.name ? { name: displayName } : {}) } }).catch(() => {});
    }

    // várólistán: hányadik a sorban (a sikeroldalon és a levélben)
    const queuePos = isQueue ? await queuePosition(db, await db.collection('registrations').findOne({ _id: insertedId })) : null;
    // A visszaigazoló levél hibája ne rontsa el a már sikeres jelentkezést
    let mailSent = false;
    if (isMailConfigured()) {
      try {
        await sendJoinMail(request, { email: normalizedEmail, name: displayName, tournament, isQueue, token: cancelToken, queuePos });
        mailSent = true;
      } catch (mailErr) {
        console.error('join mail error:', mailErr);
        await logSystemError('join mail', mailErr);
      }
    }

    // remindToken: az „Emlékeztess a verseny előtt” gombhoz (a jelentkező saját leiratkozó tokenje, a levelében is benne van)
    return NextResponse.json({ success: true, isQueue, ...(queuePos ? { queuePosition: queuePos } : {}), mailSent, username, remindToken: cancelToken });
  }
  if (actionType === 'UNSUBSCRIBE_BY_EMAIL') {
    const { tournamentId, email } = payload;
    const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    if (!isValidEmail(normalizedEmail)) {
      return NextResponse.json({ error: 'Érvényes e-mail címet adj meg.' }, { status: 400 });
    }

    // E-mail küldésnél szigorúbb korlát, hogy ne lehessen valakinek a postafiókját telespammelni
    const ip = (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown';
    const allowed = await consumeRateLimit(db, `unsub-ip:${ip}`, 30, 60 * 60 * 1000)
      && await consumeRateLimit(db, `unsub:${normalizedEmail}`, 5, 60 * 60 * 1000);
    if (!allowed) {
      return NextResponse.json({ error: 'Túl sok kísérlet. Próbáld újra később.' }, { status: 429 });
    }

    const reg = await db.collection('registrations').findOne({ tournamentId: String(tournamentId), email: normalizedEmail });

    if (isMailConfigured()) {
      // Megerősítő levél: csak az tud leiratkozni, aki hozzáfér a postafiókhoz.
      // A válasz mindig ugyanaz, így nem derül ki, hogy az adott cím jelentkezett-e.
      if (reg) {
        let token = reg.cancelToken;
        if (!token) {
          token = newCancelToken();
          await db.collection('registrations').updateOne({ _id: reg._id }, { $set: { cancelToken: token } });
        }
        try {
          const evDate = (await db.collection('tournaments').findOne(getQuery(String(tournamentId)), { projection: { date: 1 } }))?.date;
          await sendUnsubscribeMail(request, { email: normalizedEmail, reg, token, eventDate: evDate });
        } catch (mailErr) {
          console.error('unsubscribe mail error:', mailErr);
          await logSystemError('unsubscribe mail', mailErr);
          return NextResponse.json({ error: 'A megerősítő e-mailt most nem sikerült elküldeni. Próbáld újra később.' }, { status: 502 });
        }
      }
      return NextResponse.json({ success: true, emailSent: true });
    }

    // E-mail szolgáltatás nélkül (még nincs beállítva): azonnali leiratkozás, megerősítés nélkül
    if (!reg) return NextResponse.json({ error: "Nincs jelentkezés erről az e-mail címről." }, { status: 404 });
    await removeRegistration(db, reg, request);
    return NextResponse.json({ success: true });
  }
  // Leiratkozás az e-mailben kapott linkkel (a /leiratkozas oldal megerősítő gombja hívja)
  if (actionType === 'UNSUBSCRIBE_BY_TOKEN') {
    const token = typeof payload.token === 'string' ? payload.token : '';
    if (token.length < 20 || token.length > 100) return NextResponse.json({ error: 'Érvénytelen link.' }, { status: 400 });
    const reg = await db.collection('registrations').findOne({ cancelToken: token });
    if (!reg) return NextResponse.json({ error: 'Ez a link már nem érvényes (lehet, hogy már leiratkoztál).' }, { status: 404 });
    // lezárt prerelease-ről már nem lehet leiratkozni (a felhasználó kérése, a régi prerelease oldal szabálya)
    const evt = await db.collection('tournaments').findOne(getQuery(reg.tournamentId), { projection: { eventType: 1, category: 1, is_open: 1 } });
    if (isPokemonPrerelease(evt) && evt.is_open === false) return NextResponse.json({ error: 'A jelentkezés lezárult, erről a prerelease-ről már nem lehet leiratkozni. Ha nem tudsz jönni, írj nekünk.' }, { status: 409 });
    await removeRegistration(db, reg, request);
    return NextResponse.json({ success: true, tournamentName: reg.tournamentName });
  }
  // --- JELENTKEZÉSEK KEZELÉSE (ADMIN) ---
  if (actionType === 'REMOVE_REGISTRATION') {
    const reg = await db.collection('registrations').findOne(getQuery(payload.registrationId));
    if (!reg) return NextResponse.json({ error: "Nem található" }, { status: 404 });
    const event = await db.collection('tournaments').findOne(getQuery(reg.tournamentId));
    // törölt esemény jelentkezőjét csak a tulajdonos törölheti (nincs esemény, amely alapján a jogot ellenőrizni lehetne)
    if (event ? !canManageEvent(session, event) : session.role !== 'owner') return noPermission();
    await removeRegistration(db, reg, request);
    await addLog(db, session.username, 'JELENTKEZŐ TÖRLÉSE', `Törölte ${reg.name} jelentkezését (${reg.tournamentName})`);
    return NextResponse.json({ success: true });
  }
  // --- VERSENYZŐ HOZZÁADÁSA AZ ADMIN ÁLTAL (pl. helyszíni vagy telefonos jelentkezés) ---
  // A lezárt jelentkezés nem akadály; az e-mail opcionális. Ha betelt: várólista, vagy kérésre létszámon felül aktív.
  if (actionType === 'ADMIN_ADD_REGISTRATION') {
    const tId = String(payload.tournamentId || '');
    const event = await db.collection('tournaments').findOne(getQuery(tId));
    if (!event) return NextResponse.json({ error: 'Esemény nem található.' }, { status: 404 });
    if (!canManageEvent(session, event)) return noPermission();
    if (event.isOpenAttendance || event.external_url) {
      return NextResponse.json({ error: 'Ehhez az eseményhez nincs jelentkezés (kötetlen létszám vagy külső jelentkezés).' }, { status: 400 });
    }

    const rawUsername = String(payload.username ?? '').trim();
    const username = rawUsername ? normalizeUsername(rawUsername) : null;
    const fullName = String(payload.name ?? '').trim().slice(0, 120);
    const email = String(payload.email ?? '').trim().toLowerCase();
    if (rawUsername && !username) {
      return NextResponse.json({ error: 'A felhasználónév 2-24 karakter lehet (betű, szám, szóköz, pont, aláhúzás, kötőjel).', field: 'username' }, { status: 400 });
    }
    if (!username && !fullName) return NextResponse.json({ error: 'Adj meg legalább felhasználónevet vagy teljes nevet.', field: 'username' }, { status: 400 });
    if (email && !isValidEmail(email)) return NextResponse.json({ error: 'Érvénytelen e-mail cím.', field: 'email' }, { status: 400 });
    if (email) { const mail = await checkEmailDomain(email); if (!mail.ok) return NextResponse.json({ error: mail.error, field: 'email', ...(mail.suggestion && { suggestion: mail.suggestion }) }, { status: 400 }); }

    if (email && await db.collection('registrations').findOne({ tournamentId: tId, email })) {
      return NextResponse.json({ error: 'Erről az e-mail címről már van jelentkezés erre az eseményre.', field: 'email' }, { status: 400 });
    }
    if (username && await db.collection('registrations').findOne({ tournamentId: tId, username }, { collation: { locale: 'hu', strength: 1 } })) {
      return NextResponse.json({ error: 'Ez a felhasználónév már foglalt ennél az eseménynél.', field: 'username' }, { status: 400 });
    }

    // Hely foglalása: szabad helyre aktív; ha betelt, várólista – vagy kérésre létszámon felül aktív
    let isQueue = false;
    const seat = await db.collection('tournaments').findOneAndUpdate(
      { $and: [getQuery(tId), { $expr: { $lt: ['$current_players', '$max_players'] } }] },
      { $inc: { current_players: 1 } }
    );
    if (!seat) {
      if (payload.overCapacity === true) await db.collection('tournaments').updateOne(getQuery(tId), { $inc: { current_players: 1 } });
      else { isQueue = true; await db.collection('tournaments').updateOne(getQuery(tId), { $inc: { queue_count: 1 } }); }
    }

    const now = new Date();
    const attended = payload.attended === true;
    const doc = {
      tournamentId: tId,
      tournamentName: event.name,
      ...(username && { username }),
      name: fullName || username,
      ...(email && { email, cancelToken: newCancelToken() }),
      status: isQueue ? 'Várólista' : 'Aktív',
      date: now,
      addedBy: session.username,
      ...(attended && { attended: true, attendanceAt: now }),
    };
    try {
      const inserted = await db.collection('registrations').insertOne(doc);
      if (attended) {
        await db.collection('attendance_history').updateOne(
          { registrationId: String(inserted.insertedId) },
          { $set: { email: email || null, name: doc.name, username: username || null, tournamentId: tId, tournamentName: event.name, category: event.category, store: event.store || 'debrecen', eventDate: event.date, attended: true, recordedAt: now, recordedBy: session.username } },
          { upsert: true }
        );
      }
    } catch (insertErr) {
      await db.collection('tournaments').updateOne(getQuery(tId), { $inc: { [isQueue ? 'queue_count' : 'current_players']: -1 } });
      if (insertErr?.code === 11000) return NextResponse.json({ error: 'Erről az e-mail címről már van jelentkezés erre az eseményre.', field: 'email' }, { status: 400 });
      throw insertErr;
    }

    await addLog(db, session.username, 'JELENTKEZŐ HOZZÁADÁSA', `Hozzáadta: ${username || fullName} (${event.name})${isQueue ? ' – várólistára' : ''}`);
    return NextResponse.json({ success: true, isQueue });
  }
  // --- CHECK-IN: megjelent / nem jelent meg / visszavonás (attended: true | false | null) ---
  // A jelentkezésen kívül külön előzménybe is mentjük, mert a régi jelentkezések a takarításkor törlődnek,
  // a megbízhatósági statisztika (pl. "10-ből 3-szor nem jött el") viszont 1 évig megmarad.
  if (actionType === 'SET_ATTENDANCE') {
    const attended = payload.attended === true ? true : payload.attended === false ? false : null;
    const reg = await db.collection('registrations').findOne(getQuery(payload.registrationId));
    if (!reg) return NextResponse.json({ error: 'Jelentkezés nem található.' }, { status: 404 });
    const event = await db.collection('tournaments').findOne(getQuery(reg.tournamentId));
    if (!event) return NextResponse.json({ error: 'Esemény nem található.' }, { status: 404 });
    if (!canManageEvent(session, event)) return noPermission();

    const regId = String(reg._id);
    if (attended === null) {
      await db.collection('registrations').updateOne({ _id: reg._id }, { $unset: { attended: '', attendanceAt: '' } });
      await db.collection('attendance_history').deleteOne({ registrationId: regId });
    } else {
      const now = new Date();
      await db.collection('registrations').updateOne({ _id: reg._id }, { $set: { attended, attendanceAt: now } });
      await db.collection('attendance_history').updateOne(
        { registrationId: regId },
        { $set: { email: reg.email, name: reg.name, username: reg.username, tournamentId: String(reg.tournamentId), tournamentName: event.name, category: event.category, store: event.store || 'debrecen', eventDate: event.date, attended, recordedAt: now, recordedBy: session.username } },
        { upsert: true }
      );
    }
    return NextResponse.json({ success: true });
  }
  // --- RIFTBOUND: jelentkezők azonnali frissítése a Riftbound oldalról ---
  if (actionType === 'RGN_SYNC') {
    const event = await db.collection('tournaments').findOne(getQuery(payload.tournamentId));
    if (!event) return NextResponse.json({ error: 'Esemény nem található.' }, { status: 404 });
    if (!canManageEvent(session, event)) return noPermission();
    if (!rgnEventId(event.external_url)) return NextResponse.json({ error: 'Ennek az eseménynek nincs Riftbound linkje.' }, { status: 400 });
    const result = await syncRgnEvent(db, event);
    if (!result.ok) return NextResponse.json({ error: `A frissítés nem sikerült: ${result.error}` }, { status: 502 });
    return NextResponse.json({ success: true, ...result });
  }
  // --- DECKLIST: leadta / nem adta le / visszavonás (decklist: true | false | null) ---
  if (actionType === 'SET_DECKLIST') {
    const decklist = payload.decklist === true ? true : payload.decklist === false ? false : null;
    const reg = await db.collection('registrations').findOne(getQuery(payload.registrationId));
    if (!reg) return NextResponse.json({ error: 'Jelentkezés nem található.' }, { status: 404 });
    const event = await db.collection('tournaments').findOne(getQuery(reg.tournamentId));
    if (!event) return NextResponse.json({ error: 'Esemény nem található.' }, { status: 404 });
    if (!canManageEvent(session, event)) return noPermission();

    await db.collection('registrations').updateOne(
      { _id: reg._id },
      decklist === null ? { $unset: { decklist: '', decklistAt: '' } } : { $set: { decklist, decklistAt: new Date() } }
    );
    return NextResponse.json({ success: true });
  }
  return null;
}
