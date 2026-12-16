// A játékosfiók „Saját” oldalának adatai: a fiókhoz tartozó jelentkezések és előrendelések (lib/playerAccount.js
// ownedQuery: a fiókkal leadottak és az ellenőrzött e-mail-címmel leadottak). A lemondás a meglévő, levélben is kiküldött
// linkekkel megy (/leiratkozas, /elorendeles/lemondas): ugyanaz a megerősítő oldal, külön lemondó logika nincs.
import { ObjectId } from 'mongodb';
import { ownedQuery } from '@/lib/playerAccount';
import { queuePosition, isQueued } from '@/lib/attendance';
import { isPokemonPrerelease } from '@/lib/eventTypes';
import { cancelBlockReason } from '@/lib/preorderCancel';
import { STORE_NAMES } from '@/lib/permissions';
import { budapestDateTime } from '@/lib/eventDates';
import { canRegisterFor } from '@/lib/savedEvents';
import { listNotifications } from '@/lib/playerNotifications';

const toIds = (list) => list.map(id => { try { return new ObjectId(String(id)); } catch { return null; } }).filter(Boolean);
const dayOf = (s) => String(s || '').slice(0, 10);

export async function loadOwnData(db, acc, { now = new Date() } = {}) {
  const query = ownedQuery(acc);
  const [regs, orders, saves] = await Promise.all([
    db.collection('registrations').find(query, { projection: { tournamentId: 1, tournamentName: 1, username: 1, status: 1, date: 1, cancelToken: 1, pending: 1 } }).toArray(),
    db.collection('preorders').find(query, { projection: { productId: 1, quantity: 1, date: 1, pickupStore: 1, paidAt: 1, handedOverAt: 1, arrivalMailAt: 1, cancelToken: 1 } }).toArray(),
    db.collection('saved_events').find({ accountId: String(acc._id) }, { projection: { eventId: 1, at: 1 } }).toArray(),
  ]);

  const tIds = [...new Set([...regs.map(r => String(r.tournamentId)), ...saves.map(s => s.eventId)])];
  const events = tIds.length ? await db.collection('tournaments').find({ $or: [{ _id: { $in: toIds(tIds) } }, { id: { $in: tIds } }] }, { projection: { name: 1, date: 1, store: 1, category: 1, id: 1, eventType: 1, is_open: 1, isOpenAttendance: 1, external_url: 1 } }).toArray() : [];
  const savedAt = new Map(saves.map(s => [s.eventId, s.at]));
  const eventById = new Map(events.flatMap(e => [[String(e._id), e], ...(e.id ? [[String(e.id), e]] : [])]));
  const today = budapestDateTime(now.getTime()).slice(0, 10); // magyar idő szerint (a szerver UTC-ben jár)
  const registrations = [];
  for (const r of regs) {
    const e = eventById.get(String(r.tournamentId));
    if (!e) continue; // törölt esemény
    const upcoming = dayOf(e.date) >= today;
    const closedPrerelease = isPokemonPrerelease(e) && e.is_open === false;
    registrations.push({
      eventId: String(e._id),
      name: e.name || r.tournamentName || '',
      date: e.date,
      store: STORE_NAMES[e.store || 'debrecen'] || '',
      category: e.category || '',
      username: r.username || '',
      queue: isQueued(r),
      queuePosition: upcoming && isQueued(r) ? await queuePosition(db, r) : null,
      pending: !!r.pending,
      upcoming,
      // a Fiókom „Legutóbb hozzáadott” rendezéséhez: a jelentkezés ideje (ha el is mentette, az eseményt egy sor mutatja)
      addedAt: r.date || savedAt.get(String(e._id)) || null,
      saved: savedAt.has(String(e._id)),
      // a lemondó link csak a közelgő eseménynél (a lezárt prerelease-ről nem lehet leiratkozni)
      cancelUrl: upcoming && r.cancelToken && !closedPrerelease ? `/leiratkozas?token=${encodeURIComponent(r.cancelToken)}` : null,
    });
  }
  // elmentett, de nem jelentkezett események (lib/savedEvents.js): a jelentkezésekkel egy listában, „Mentve” jelöléssel
  const registered = new Set(registrations.map(r => r.eventId));
  for (const sv of saves) {
    const e = eventById.get(sv.eventId);
    if (!e || registered.has(String(e._id))) continue;
    registered.add(String(e._id));
    const mode = e.isOpenAttendance ? 'open' : e.external_url ? 'external' : isPokemonPrerelease(e) ? 'prerelease' : e.is_open === false ? 'closed' : 'register';
    registrations.push({
      eventId: String(e._id),
      name: e.name || '',
      date: e.date,
      store: STORE_NAMES[e.store || 'debrecen'] || '',
      category: e.category || '',
      saved: true,
      savedOnly: true,
      mode,
      canRegister: canRegisterFor(e, today),
      upcoming: dayOf(e.date) >= today,
      addedAt: sv.at || null,
    });
  }
  registrations.sort((a, b) => (a.upcoming === b.upcoming ? (a.upcoming ? String(a.date).localeCompare(String(b.date)) : String(b.date).localeCompare(String(a.date))) : a.upcoming ? -1 : 1));

  const pIds = [...new Set(orders.map(o => String(o.productId)))];
  const products = pIds.length ? await db.collection('preorder_products').find({ _id: { $in: toIds(pIds) } }, { projection: { name: 1, category: 1, price: 1, releaseDate: 1, isOpen: 1, stores: 1 } }).toArray() : [];
  const productById = new Map(products.map(p => [String(p._id), p]));
  const preorders = orders.map(o => {
    const p = productById.get(String(o.productId));
    if (!p) return null;
    const status = o.handedOverAt ? 'atveve' : o.paidAt ? 'fizetve' : o.arrivalMailAt ? 'megerkezett' : 'varakozik';
    return {
      productId: String(p._id),
      name: p.name || '',
      category: p.category || '',
      releaseDate: p.releaseDate || '',
      quantity: o.quantity || 1,
      price: Number.isInteger(p.price) ? p.price : null,
      pickupStore: o.pickupStore ? STORE_NAMES[o.pickupStore] || '' : '',
      status,
      date: o.date || null,
      cancelUrl: o.cancelToken && !cancelBlockReason(o) ? `/elorendeles/lemondas?token=${encodeURIComponent(o.cancelToken)}` : null,
    };
  }).filter(Boolean).sort((a, b) => (a.status === 'atveve') - (b.status === 'atveve') || new Date(b.date || 0) - new Date(a.date || 0));

  // a régebbi, már lezajlott események közül csak a legutóbbi 10
  const past = registrations.filter(r => !r.upcoming).slice(0, 10);
  // az értesítési előzmények (lib/playerNotifications.js), az „Új” jelöléssel
  const notifications = await listNotifications(db, acc._id, { seenAt: acc.notifSeenAt || null });
  return { registrations: [...registrations.filter(r => r.upcoming), ...past], preorders, notifications };
}
