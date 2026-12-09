import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { getTavernDb } from '@/lib/mongodb';
import { verifyAdmin } from '@/lib/auth';
import { canManageStore, hasFeature, STORE_NAMES } from '@/lib/permissions';
import { logSystemError } from '@/lib/systemLog';
import { refreshPublic } from '@/lib/publicCache';
import { budapestDateTime } from '@/lib/eventDates';
import { addLog } from '@/app/api/actions/common';
import { CLOSURES, cleanClosure, closureRangeText } from '@/lib/storeClosures';

export const dynamic = 'force-dynamic';

// Zárva napok (lib/storeClosures.js; oldal: /admin/nyitvatartas). A „Nyitvatartás” jog kell hozzá (closures), és csak a kezelt
// boltokban (canManageStore) állítható be és vehető ki; a tulajdonos mindet. GET: a mai és a későbbi bejegyzések, és mely boltokat kezelheti.
// POST { action: 'add', stores, from, to, message } | { action: 'delete', id }. Minden módosítás naplózva (ZÁRVA NAP),
// és a naptár meg a weboldal gyorsítótára azonnal frissül.
const STORES = Object.keys(STORE_NAMES);
const bad = (error, status = 400) => NextResponse.json({ error }, { status });
const today = () => budapestDateTime(Date.now()).slice(0, 10);
const view = (c) => ({ id: String(c._id), store: c.store, from: c.from, to: c.to, message: c.message || '', by: c.by || '', at: c.at });

async function allowed() {
  const session = await verifyAdmin();
  if (!session) return { no: bad('Jogosulatlan hozzáférés', 401) };
  if (!hasFeature(session, 'closures')) return { no: bad('Nincs jogod a nyitvatartást módosítani. A tulajdonos adhat hozzáférést.', 403) };
  return { session };
}

async function list(db) {
  return (await db.collection(CLOSURES).find({ to: { $gte: today() } }).sort({ from: 1, store: 1 }).limit(200).toArray()).map(view);
}

export async function GET() {
  const { session, no } = await allowed();
  if (no) return no;
  try {
    const db = await getTavernDb();
    return NextResponse.json({ closures: await list(db), stores: STORES.filter(id => canManageStore(session, id)), today: today() });
  } catch (error) {
    await logSystemError('admin-closures GET', error);
    return bad('Most nem tölthető be.', 500);
  }
}

export async function POST(request) {
  const { session, no } = await allowed();
  if (no) return no;
  try {
    const body = (await request.json().catch(() => null)) || {};
    const db = await getTavernDb();
    const who = session.displayName || session.username;
    if (body.action === 'add') {
      const { value, error } = cleanClosure(body, { stores: STORES, today: today() });
      if (error) return bad(error);
      if (value.stores.some(id => !canManageStore(session, id))) return bad('Ehhez a bolthoz nincs jogod.', 403);
      const at = new Date();
      await db.collection(CLOSURES).insertMany(value.stores.map(store => ({ store, from: value.from, to: value.to, message: value.message, by: who, byId: String(session.id), at })));
      await addLog(db, session.username, 'ZÁRVA NAP', `${value.stores.map(id => STORE_NAMES[id]).join(', ')}: ${closureRangeText(value)}${value.message ? ` (${value.message})` : ''}`);
      refreshPublic();
      return NextResponse.json({ success: true, closures: await list(db) });
    }
    if (body.action === 'delete') {
      if (!ObjectId.isValid(String(body.id || ''))) return bad('Ismeretlen bejegyzés.');
      const found = await db.collection(CLOSURES).findOne({ _id: new ObjectId(String(body.id)) });
      if (!found) return bad('Ez a bejegyzés már nincs meg.', 404);
      if (!canManageStore(session, found.store)) return bad('Ehhez a bolthoz nincs jogod.', 403);
      await db.collection(CLOSURES).deleteOne({ _id: found._id });
      await addLog(db, session.username, 'ZÁRVA NAP', `Kivéve: ${STORE_NAMES[found.store] || found.store}: ${closureRangeText(found)}`);
      refreshPublic();
      return NextResponse.json({ success: true, closures: await list(db) });
    }
    return bad('Ismeretlen művelet.');
  } catch (error) {
    await logSystemError('admin-closures POST', error);
    return bad('Szerverhiba', 500);
  }
}
