import { NextResponse } from 'next/server';
import { getTavernDb } from '@/lib/mongodb';
import { logSystemError } from '@/lib/systemLog';
import { getPlayerAccount } from '@/lib/playerAccount';
import { savedIdsOf, setSaved } from '@/lib/savedEvents';
import { consumeRateLimit } from '@/lib/rateLimit';
import { enabledProviders } from '@/lib/playerOAuth';

export const dynamic = 'force-dynamic';

// Mentett események (lib/savedEvents.js). GET: be van-e lépve, és mely eseményeket mentette (a „Mentés” gombokhoz); belépés nélkül a belépési módok.
// POST { eventId, saved }: mentés vagy a mentés törlése; fiókonként óránként legfeljebb 120-szor.
const noStore = { 'Cache-Control': 'private, no-store' };

export async function GET() {
  const acc = await getPlayerAccount();
  if (!acc) return NextResponse.json({ loggedIn: false, saved: [], providers: enabledProviders() }, { headers: noStore });
  const db = await getTavernDb();
  return NextResponse.json({ loggedIn: true, saved: await savedIdsOf(db, acc) }, { headers: noStore });
}

export async function POST(request) {
  try {
    const body = await request.json().catch(() => null);
    const eventId = String(body?.eventId || '').slice(0, 64);
    if (!eventId) return NextResponse.json({ error: 'Hiányzik az esemény.' }, { status: 400 });
    const acc = await getPlayerAccount();
    if (!acc) return NextResponse.json({ error: 'A mentéshez lépj be.', code: 'LOGIN' }, { status: 401 });
    const db = await getTavernDb();
    if (!(await consumeRateLimit(db, `mentes:${acc._id}`, 120, 60 * 60 * 1000))) {
      return NextResponse.json({ error: 'Túl sok mentés rövid idő alatt. Próbáld újra később.' }, { status: 429 });
    }
    const r = await setSaved(db, acc, eventId, body.saved !== false);
    if (r.error) return NextResponse.json({ error: r.error }, { status: r.status });
    return NextResponse.json({ success: true, saved: r.saved, eventId: r.eventId, ids: await savedIdsOf(db, acc) }, { headers: noStore });
  } catch (error) {
    console.error('saved event error:', error);
    await logSystemError('esemény mentése', error);
    return NextResponse.json({ error: 'Most nem sikerült. Próbáld újra később.' }, { status: 500 });
  }
}
