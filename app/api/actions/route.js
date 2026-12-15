// Admin és nyilvános műveletek (POST { actionType, payload }). 2026-12-01 óta a műveletek témánként a handlers/
// mappában vannak (events, registrations, users, bookings, system), a közös segédfüggvények a common.js-ben.
import { NextResponse } from 'next/server';
import { logSystemError } from '@/lib/systemLog';
import { getTavernDb } from '@/lib/mongodb';
import { ObjectId } from 'mongodb';
import { verifyAdmin } from '@/lib/auth';
import { refreshPublic, TAG } from '@/lib/publicCache';
import { handle as eventsHandler } from './handlers/events';
import { handle as registrationsHandler } from './handlers/registrations';
import { handle as usersHandler } from './handlers/users';
import { handle as bookingsHandler } from './handlers/bookings';
import { handle as systemHandler } from './handlers/system';

const HANDLERS = [eventsHandler, registrationsHandler, usersHandler, bookingsHandler, systemHandler];

async function handlePOST(request) {
  try {
    // hibás JSON: a kérés hibája, nem szerverhiba (különben bárki teleírhatná a hibanaplót, és riasztást küldene)
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') return NextResponse.json({ error: 'Hibás kérés.' }, { status: 400 });
    const { actionType, payload } = body;
    
    // 1. Publikus akciók (Jelentkezés, Leiratkozás) - Ezekhez nem kell belépni
    const isPublicAction = actionType === 'JOIN_TOURNAMENT' || actionType === 'UNSUBSCRIBE_BY_EMAIL' || actionType === 'UNSUBSCRIBE_BY_TOKEN';
    if (!payload || typeof payload !== 'object') {
      return NextResponse.json({ error: 'Hiányzó adatok.' }, { status: 400 });
    }
    
    // BIZTONSÁG: Ha nem publikus akció, akkor ellenőrizzük, hogy be van-e lépve az admin!
    let session = null;
    if (!isPublicAction) {
      session = await verifyAdmin();
      if (!session) {
        return NextResponse.json({ error: 'Nincs jogosultságod a művelethez!' }, { status: 401 });
      }
    }

    const db = await getTavernDb();

    const getQuery = (id) => {
      try { return { $or: [{ id: String(id) }, { _id: new ObjectId(id) }] }; }
      catch { return { id: String(id) }; }
    };

    const noPermission = () => NextResponse.json({ error: 'Ennek a játéknak vagy boltnak az eseményeit nem kezelheted.' }, { status: 403 });

    // a műveletek témánként a handlers/ mappában (az első, amelyik ismeri, válaszol)
    const ctx = { request, actionType, payload, session, db, getQuery, noPermission };
    for (const handle of HANDLERS) {
      const res = await handle(ctx);
      if (res) return res;
    }

    return NextResponse.json({ error: 'Ismeretlen művelet.' }, { status: 400 });
  } catch (error) {
    console.error('actions error:', error);
    await logSystemError('actions', error);
    return NextResponse.json({ error: 'Szerverhiba történt.' }, { status: 500 });
  }
}

// Minden sikeres művelet után a nyilvános naptár (eseményoldal, jelentkezés, weboldal heti programja) azonnal frissül;
// a takarítás után minden nyilvános adat (lib/publicCache.js)
export async function POST(request) {
  const actionType = await request.clone().json().then(b => b?.actionType).catch(() => null);
  const res = await handlePOST(request);
  if (res.status < 400) {
    if (actionType === 'CLEANUP_OLD_EVENTS') refreshPublic();
    else refreshPublic(TAG.naptar);
  }
  return res;
}
