import { NextResponse } from 'next/server';
import { getTavernDb } from '@/lib/mongodb';
import { logSystemError } from '@/lib/systemLog';
import { consumeRateLimit } from '@/lib/rateLimit';
import { validSubscription, vapidKeys } from '@/lib/push';
import { cleanTopics, PUBLIC_SUBS } from '@/lib/broadcast';
import { getPlayerAccount } from '@/lib/playerAccount';
import { cleanPrefs } from '@/lib/playerPrefs';
import { addReminderDevice } from '@/lib/eventReminder';

export const dynamic = 'force-dynamic';

// A látogatók értesítései (lib/broadcast.js, components/Notifications.jsx). Belépés nincs: a készülék értesítési címe maga a
// titkos azonosító, csak az módosíthatja a választását, aki ismeri. POST: { action: 'read' | 'save' | 'remove' | 'remind', subscription, stores, games, account?, token? }
const bad = (error, status = 400) => NextResponse.json({ error }, { status });
const noStore = { headers: { 'Cache-Control': 'no-store' } };

export async function GET() {
  try {
    const { publicKey } = await vapidKeys(await getTavernDb());
    return NextResponse.json({ publicKey }, noStore);
  } catch (error) {
    await logSystemError('ertesitesek GET', error);
    return bad('Most nem elérhető.', 500);
  }
}

export async function POST(request) {
  try {
    const body = (await request.json().catch(() => null)) || {};
    const sub = validSubscription(body.subscription);
    if (!sub) return bad('Ezen a készüléken most nem kapcsolható be.');
    const db = await getTavernDb();
    const ip = (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown';
    if (!(await consumeRateLimit(db, `ertesites-ip:${ip}`, 60, 60 * 60 * 1000))) return bad('Túl sok próbálkozás. Próbáld újra később.', 429);
    const subs = db.collection(PUBLIC_SUBS);
    // emlékeztető egy jelentkezéshez (fiók nélkül; lib/eventReminder.js): a jelentkezés leiratkozó tokenje azonosít
    if (body.action === 'remind') {
      const r = await addReminderDevice(db, body.token, sub);
      return r.error ? bad(r.error, r.status || 400) : NextResponse.json({ success: true });
    }
    if (body.action === 'read') {
      const found = await subs.findOne({ _id: sub.endpoint }, { projection: { stores: 1, games: 1 } });
      return NextResponse.json({ on: !!found, stores: found?.stores || [], games: found?.games || [] }, noStore);
    }
    if (body.action === 'remove') {
      await subs.deleteOne({ _id: sub.endpoint });
      return NextResponse.json({ success: true });
    }
    if (body.action === 'save') {
      // a „Fiókom” oldalról (account: true): a készülék a játékosfiókhoz kötődik, a fiók boltjai, játékai és témái
      // érvényesek rá, és a fiók beállításainak változásakor vele együtt frissül (app/api/fiok PREFS)
      const acc = body.account === true ? await getPlayerAccount() : null;
      if (acc) {
        const prefs = cleanPrefs(acc.prefs || {});
        const linked = { stores: prefs.stores, games: prefs.games, topics: prefs.topics, accountId: String(acc._id) };
        await subs.updateOne({ _id: sub.endpoint }, { $set: { keys: sub.keys, ...linked, updatedAt: new Date() }, $setOnInsert: { createdAt: new Date() } }, { upsert: true });
        return NextResponse.json({ success: true, stores: linked.stores, games: linked.games });
      }
      const topics = cleanTopics(body);
      await subs.updateOne({ _id: sub.endpoint }, { $set: { keys: sub.keys, ...topics, updatedAt: new Date() }, $unset: { accountId: '', topics: '' }, $setOnInsert: { createdAt: new Date() } }, { upsert: true });
      return NextResponse.json({ success: true, ...topics });
    }
    return bad('Ismeretlen művelet.');
  } catch (error) {
    await logSystemError('ertesitesek POST', error);
    return bad('Most nem sikerült. Próbáld újra.', 500);
  }
}
