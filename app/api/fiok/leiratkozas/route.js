import { NextResponse } from 'next/server';
import { getTavernDb } from '@/lib/mongodb';
import { consumeRateLimit } from '@/lib/rateLimit';
import { logSystemError } from '@/lib/systemLog';
import { validMailToken } from '@/lib/playerMail';

export const dynamic = 'force-dynamic';

// Leiratkozás a játékosfiók e-mailes értesítéseiről a levélben kapott linkkel, belépés nélkül (lib/playerMail.js).
// A link megnyitása még nem iratkoztat le (a levelezők linkellenőrzői előre megnyithatják), csak a gomb: POST { t }.
export async function POST(request) {
  try {
    const body = await request.json().catch(() => null);
    const t = body?.t;
    if (!validMailToken(t)) return NextResponse.json({ error: 'Érvénytelen link.' }, { status: 400 });
    const db = await getTavernDb();
    const ip = (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown';
    if (!(await consumeRateLimit(db, `fiok-leiratkozas-ip:${ip}`, 30, 60 * 60 * 1000))) return NextResponse.json({ error: 'Túl sok próbálkozás. Próbáld újra később.' }, { status: 429 });
    const r = await db.collection('player_accounts').updateOne({ mailToken: t }, { $set: { 'prefs.email': false, emailOffAt: new Date() } });
    if (!r.matchedCount) return NextResponse.json({ error: 'Ez a link már nem érvényes (lehet, hogy a fiókot törölték).' }, { status: 404 });
    return NextResponse.json({ success: true });
  } catch (error) {
    await logSystemError('játékosfiók: leiratkozás', error);
    return NextResponse.json({ error: 'Most nem sikerült. Próbáld újra később.' }, { status: 500 });
  }
}
