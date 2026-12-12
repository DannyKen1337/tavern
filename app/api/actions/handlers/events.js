// Admin műveletek – Események: új, szerkesztés, sorozat, törlés, jelentkezés nyitása / zárása, kézi takarítás.
// (app/api/actions/route.js hívja; a ctx a route közös adatai. Ha nem ismeri a műveletet: null.)
import { NextResponse } from 'next/server';
import { logSystemError } from '@/lib/systemLog';
import { verifyOwner } from '@/lib/auth';
import { canManageEvent } from '@/lib/permissions';
import { runCleanup } from '@/lib/cleanup';
import { normalizeEventDate, budapestDateTime } from '@/lib/eventDates';
import { SERIES_ID_RE, SERIES_FIELDS, seriesMembers } from '@/lib/series';
import { rgnEventId } from '@/lib/rgn';
import { deleteSavedFor } from '@/lib/savedEvents';
import { applyOpenAttendance, pickTournamentFields, applyCommunity, applyPrerelease, sanitizeHosts, promoteFromQueue, addLog } from '../common';

export async function handle({ request, actionType, payload, session, db, getQuery, noPermission }) {
  // --- ESEMÉNYEK ---
  if (actionType === 'ADD_TOURNAMENT') {
    const doc = applyOpenAttendance(pickTournamentFields(payload));
    if (!doc.name || !doc.category || !doc.date) {
      return NextResponse.json({ error: 'Hiányzó kötelező mezők (név, kategória, dátum).' }, { status: 400 });
    }
    const communityError = applyCommunity(doc, doc);
    if (communityError) return NextResponse.json({ error: communityError }, { status: 400 });
    const prereleaseError = applyPrerelease(doc, doc);
    if (prereleaseError) return NextResponse.json({ error: prereleaseError }, { status: 400 });
    // Az időpont mindig magyar helyi idő; a böngésző időzónája nem számít
    doc.date = normalizeEventDate(doc.date);
    if (!doc.date) return NextResponse.json({ error: 'Érvénytelen dátum vagy időpont.' }, { status: 400 });
    if (!canManageEvent(session, doc)) return noPermission();
    // A generátor egy generálás minden alkalmának közös sorozat-azonosítót ad (a tömeges szerkesztéshez)
    if (typeof payload.seriesId === 'string' && SERIES_ID_RE.test(payload.seriesId)) doc.seriesId = payload.seriesId;
    const result = await db.collection('tournaments').insertOne({
      ...doc,
      hosts: await sanitizeHosts(db, payload.hosts, doc),
      current_players: 0,
      queue_count: 0,
      is_open: true,
      created_at: new Date(),
    });
    await addLog(db, session.username, 'ÚJ ESEMÉNY', `Létrehozta: ${doc.name}`);
    return NextResponse.json({ success: true, id: result.insertedId });
  }
  if (actionType === 'EDIT_TOURNAMENT') {
    const { id, ...rest } = payload;
    const existingEvent = await db.collection('tournaments').findOne(getQuery(id));
    if (!existingEvent) return NextResponse.json({ error: 'Esemény nem található.' }, { status: 404 });
    const updates = applyOpenAttendance(pickTournamentFields(rest));
    if (updates.date !== undefined) {
      updates.date = normalizeEventDate(updates.date);
      if (!updates.date) return NextResponse.json({ error: 'Érvénytelen dátum vagy időpont.' }, { status: 400 });
    }
    // A jelenlegi és (ha változik) az új játékhoz és bolthoz is jogosultság kell, így a szervező nem "viheti át" az eseményt
    // más játékba vagy olyan boltba, amelyet nem kezelhet
    const updatedEvent = { ...existingEvent, ...updates };
    if (!canManageEvent(session, existingEvent) || !canManageEvent(session, updatedEvent)) {
      return noPermission();
    }
    const communityError = applyCommunity(updates, updatedEvent);
    if (communityError) return NextResponse.json({ error: communityError }, { status: 400 });
    const prereleaseError = applyPrerelease(updates, updatedEvent);
    if (prereleaseError) return NextResponse.json({ error: prereleaseError }, { status: 400 });
    if (rest.hosts !== undefined) updates.hosts = await sanitizeHosts(db, rest.hosts, updatedEvent);
    // Ha a Riftbound link másik eseményre mutat (vagy megszűnt), a korábbi jelentkezőlista már nem érvényes
    const linkChanged = updates.external_url !== undefined && rgnEventId(updates.external_url) !== rgnEventId(existingEvent.external_url);
    await db.collection('tournaments').updateOne(getQuery(id), { $set: updates, ...(linkChanged ? { $unset: { rgn: '' } } : {}) });
    if (linkChanged) {
      await db.collection('external_registrations').deleteMany({ tournamentId: String(existingEvent._id || existingEvent.id) });
      await db.collection('external_registration_events').deleteMany({ tournamentId: String(existingEvent._id || existingEvent.id) });
    }
    await addLog(db, session.username, 'MÓDOSÍTÁS', `Szerkesztette: ${updates.name ?? payload.name ?? 'esemény'}`);
    // Ha nőtt a max. létszám, a várólistáról előlépnek a következők
    const promoted = await promoteFromQueue(db, id, request);
    if (promoted.length > 0) await addLog(db, 'Rendszer', 'VÁRÓLISTA', `Előléptetve (létszámváltozás): ${promoted.join(', ')}`);
    return NextResponse.json({ success: true });
  }
  // Ismétlődő esemény (sorozat) tömeges szerkesztése: a megadott alkalom utáni ('following') vagy az összes jövőbeli ('all')
  // alkalmon beállítja a módosított mezőket, és ha kell, az új kezdési időpontot (a nap és a külső link alkalmanként marad).
  // Magát a megadott alkalmat nem módosítja (azt a kliens a szokásos szerkesztéssel menti). Csak a kezelhető alkalmak változnak.
  if (actionType === 'EDIT_TOURNAMENT_SERIES' || actionType === 'DELETE_TOURNAMENT_SERIES') {
    const anchor = await db.collection('tournaments').findOne(getQuery(payload.id));
    if (!anchor) return NextResponse.json({ error: 'Esemény nem található.' }, { status: 404 });
    if (!canManageEvent(session, anchor)) return noPermission();
    const scope = payload.scope === 'all' ? 'all' : 'following';
    const today = budapestDateTime(Date.now()).slice(0, 10);
    const candidates = await db.collection('tournaments')
      .find(anchor.seriesId ? { seriesId: anchor.seriesId } : { name: anchor.name, category: anchor.category, date: { $gte: today } })
      .toArray();
    const members = seriesMembers(candidates, anchor, scope, today);
    const anchorId = String(anchor._id);
    const scopeText = scope === 'all' ? 'összes jövőbeli alkalom' : 'ettől az alkalomtól';

    if (actionType === 'DELETE_TOURNAMENT_SERIES') {
      let deleted = 0, skipped = 0;
      for (const m of members) {
        if (!canManageEvent(session, m)) { skipped++; continue; }
        const mid = String(m._id);
        await db.collection('tournaments').deleteOne({ _id: m._id });
        await db.collection('registrations').deleteMany({ tournamentId: { $in: [mid, m._id] } });
        await db.collection('external_registrations').deleteMany({ tournamentId: mid });
        await db.collection('external_registration_events').deleteMany({ tournamentId: mid });
        await deleteSavedFor(db, [mid]);
        deleted++;
      }
      await addLog(db, session.username, 'SOROZAT TÖRLÉS', `${anchor.name}: ${deleted} alkalom törölve (${scopeText})${skipped ? `, ${skipped} kimaradt (nincs jogosultság)` : ''}`);
      return NextResponse.json({ success: true, deleted, skipped });
    }

    const raw = payload.changes && typeof payload.changes === 'object' ? payload.changes : {};
    const allowed = Object.fromEntries(Object.entries(raw).filter(([k]) => SERIES_FIELDS.includes(k)));
    const changes = pickTournamentFields(allowed);
    if ('isOpenAttendance' in allowed) changes.isOpenAttendance = allowed.isOpenAttendance === true;
    if ('isFeatured' in allowed) changes.isFeatured = allowed.isFeatured === true;
    if (changes.isOpenAttendance) applyOpenAttendance(changes);
    if (changes.max_players !== undefined) changes.max_players = Math.max(0, Math.min(10000, Number(changes.max_players) || 0));
    const time = typeof payload.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(payload.time) ? payload.time : null;
    const hostsChanged = Array.isArray(allowed.hosts);
    if (!Object.keys(changes).length && !time && !hostsChanged) return NextResponse.json({ success: true, updated: 0, skipped: 0 });

    let updated = 0, skipped = 0;
    for (const m of members) {
      if (String(m._id) === anchorId) continue;
      const set = { ...changes, ...(time ? { date: `${String(m.date).slice(0, 10)}T${time}` } : {}) };
      const next = { ...m, ...set };
      if (!canManageEvent(session, m) || !canManageEvent(session, next) || applyPrerelease(set, next)) { skipped++; continue; }
      if (hostsChanged) set.hosts = await sanitizeHosts(db, allowed.hosts, next);
      await db.collection('tournaments').updateOne({ _id: m._id }, { $set: set });
      const promoted = await promoteFromQueue(db, String(m._id), request);
      if (promoted.length > 0) await addLog(db, 'Rendszer', 'VÁRÓLISTA', `Előléptetve (létszámváltozás): ${promoted.join(', ')}`);
      updated++;
    }
    const labels = { name: 'név', category: 'játék', store: 'bolt', max_players: 'létszám', isOpenAttendance: 'kötetlen létszám', description: 'leírás', isFeatured: 'kiemelés', decklistEnabled: 'decklist', eventType: 'típus', hosts: 'szervezők', color: 'szín' };
    const what = [...Object.keys(allowed).map(k => labels[k] || k), ...(time ? [`időpont: ${time}`] : [])].join(', ');
    await addLog(db, session.username, 'SOROZAT MÓDOSÍTÁS', `${anchor.name}: további ${updated} alkalom (${scopeText}), módosítva: ${what}${skipped ? `; ${skipped} kimaradt (nincs jogosultság)` : ''}`);
    return NextResponse.json({ success: true, updated, skipped });
  }
  if (actionType === 'DELETE_TOURNAMENT') {
    const event = await db.collection('tournaments').findOne(getQuery(payload.tournamentId || payload.id));
    // nem létező eseménynél nem törlünk (különben a jelentkezések jogosultság-ellenőrzés nélkül törlődnének)
    if (!event) return NextResponse.json({ error: 'Az esemény nem található.' }, { status: 404 });
    if (!canManageEvent(session, event)) return noPermission();
    await db.collection('tournaments').deleteMany(getQuery(payload.tournamentId || payload.id));
    await db.collection('registrations').deleteMany({ tournamentId: String(payload.tournamentId || payload.id) });
    if (event) {
      await db.collection('external_registrations').deleteMany({ tournamentId: String(event._id || event.id) });
      await db.collection('external_registration_events').deleteMany({ tournamentId: String(event._id || event.id) });
      await deleteSavedFor(db, [String(event._id)]);
    }
    if (event) await addLog(db, session.username, 'TÖRLÉS', `Törölte az eseményt: ${event.name}`);
    return NextResponse.json({ success: true });
  }
  if (actionType === 'TOGGLE_GATE') {
    const event = await db.collection('tournaments').findOne(getQuery(payload.tournamentId));
    if (!event) return NextResponse.json({ error: 'Esemény nem található.' }, { status: 404 });
    if (!canManageEvent(session, event)) return noPermission();
    await db.collection('tournaments').updateOne(getQuery(payload.tournamentId), { $set: { is_open: payload.newState === true } });
    await addLog(db, session.username, 'KAPU NYITÁS/ZÁRÁS', `${payload.newState ? 'Megnyitotta' : 'Lezárta'}: ${event?.name}`);
    return NextResponse.json({ success: true });
  }
  // Kézi takarítás (tulajdonos): ugyanaz, mint a heti (lib/cleanup.js), a mentéssel együtt (lib/backupStore.js)
  if (actionType === 'CLEANUP_OLD_EVENTS') {
    const ownerSession = await verifyOwner();
    if (!ownerSession) {
      return NextResponse.json({ error: 'Csak Admin2 futtathatja a takarítást!' }, { status: 403 });
    }
    try {
      const result = await runCleanup(db, { by: session.username });
      return NextResponse.json({ success: true, count: result.deletedCount, ...result });
    } catch (err) {
      await logSystemError('kézi takarítás', err);
      return NextResponse.json({ error: `A takarítás nem futott le, semmi nem törlődött: ${String(err?.message || 'ismeretlen hiba').slice(0, 200)}` }, { status: 502 });
    }
  }
  return null;
}
