import { NextResponse, after } from 'next/server';
import { getTavernDb } from '@/lib/mongodb';
import { verifyAdmin } from '@/lib/auth';
import { appUrl, sendMail, isMailConfigured } from '@/lib/mailer';
import { mailAudience, TOPIC_IDS, topicOfUrl } from '@/lib/playerPrefs';
import { sendBroadcastMails } from '@/lib/playerMail';
import { logSystemError } from '@/lib/systemLog';
import { canManageCategory, canManageStore, hasFeature } from '@/lib/permissions';
import { pushToUser } from '@/lib/push';
import { audience, BROADCASTS, checkBroadcast, DAILY_LIMIT, GAMES, PUBLIC_SUBS, sendBroadcast, STORE_IDS } from '@/lib/broadcast';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

// Értesítés a látogatóknak (/admin/ertesitesek, „Értesítés küldése” jog; a kezelt boltok és játékok látogatóinak).
// GET: mit választhat, hányan vannak, és a korábbi küldések. POST: { action: 'count' | 'test' | 'send', … }
const bad = (error, status = 400) => NextResponse.json({ error }, { status });

async function allowed() {
  const session = await verifyAdmin();
  if (!session) return { no: bad('Nincs jogosultság.', 401) };
  if (!hasFeature(session, 'broadcast')) return { no: bad('Nincs jogod értesítést küldeni. A tulajdonos adhat hozzáférést.', 403) };
  return { session, rights: { canStore: (id) => canManageStore(session, id), canGame: (g) => canManageCategory(session, g) } };
}

// kik kapják meg: a készülékek (push) és a játékosfiókok, amelyek e-mailt kértek (lib/playerPrefs.js; csak ha van levelezés)
const count = (db, target) => db.collection(PUBLIC_SUBS).countDocuments(audience(target));
const mailCount = (db, target) => (isMailConfigured() && target.topic ? db.collection('player_accounts').countDocuments(mailAudience(target)) : 0);
const view = (b) => ({ id: b._id, title: b.title, body: b.body, url: b.url, stores: b.stores, game: b.game, topic: b.topic || null, by: b.by, at: b.at, status: b.status, sent: b.sent || 0, mailSent: b.mailSent || 0 });

export async function GET() {
  const { no, session, rights } = await allowed();
  if (no) return no;
  try {
    const db = await getTavernDb();
    const stores = STORE_IDS.filter(rights.canStore);
    const [total, mails, history, devices] = await Promise.all([
      stores.length ? count(db, { stores }) : 0,
      stores.length && isMailConfigured() ? db.collection('player_accounts').countDocuments({ 'prefs.email': true, email: { $type: 'string' }, 'prefs.stores': { $in: stores } }) : 0,
      db.collection(BROADCASTS).find({}).sort({ at: -1 }).limit(20).toArray(),
      db.collection('push_subscriptions').countDocuments({ userId: String(session.id) }),
    ]);
    return NextResponse.json({ stores, games: GAMES.filter(rights.canGame), total: total + mails, devices, history: history.map(view) });
  } catch (error) {
    await logSystemError('admin-broadcast GET', error);
    return bad('Most nem tölthető be.', 500);
  }
}

export async function POST(request) {
  const { no, session, rights } = await allowed();
  if (no) return no;
  try {
    const body = (await request.json().catch(() => null)) || {};
    const db = await getTavernDb();
    const subject = appUrl(request);
    if (body.action === 'count') {
      const stores = STORE_IDS.filter(id => Array.isArray(body.stores) && body.stores.includes(id) && rights.canStore(id));
      const game = GAMES.includes(body.game) && rights.canGame(body.game) ? body.game : null;
      const topic = TOPIC_IDS.includes(body.topic) ? body.topic : topicOfUrl(body.url);
      if (!stores.length) return NextResponse.json({ count: 0, devices: 0, mails: 0 });
      const [devices, mails] = await Promise.all([count(db, { stores, game, topic }), mailCount(db, { stores, game, topic })]);
      return NextResponse.json({ count: devices + mails, devices, mails });
    }
    const { error, value } = checkBroadcast(body, rights);
    if (error) return bad(error);
    if (body.action === 'test') {
      const sent = await pushToUser(db, session.id, { title: value.title, body: value.body, url: value.url, tag: 'ertesites-proba' }, { subject });
      return sent ? NextResponse.json({ success: true, sent }) : bad('Nincs olyan készüléked, amelyen be vannak kapcsolva az admin értesítései (Továbbiak › Fiók).', 409);
    }
    if (body.action !== 'send') return bad('Ismeretlen művelet.');
    const id = String(body.id || '');
    if (!/^[0-9a-f-]{36}$/.test(id)) return bad('Hibás kérés. Frissítsd az oldalt.');
    const log = db.collection(BROADCASTS);
    const today = await log.countDocuments({ byId: String(session.id), at: { $gte: new Date(Date.now() - 24 * 3600 * 1000) }, _id: { $ne: id } });
    if (today >= DAILY_LIMIT) return bad(`Egy nap legfeljebb ${DAILY_LIMIT} értesítést küldhetsz.`, 429);
    const devices = await count(db, value);
    const mails = await mailCount(db, value);
    const target = devices + mails;
    if (!target) return bad('Ezzel a választással most senki nem kapná meg.', 409);
    try {
      await log.insertOne({ _id: id, ...value, by: session.username, byId: String(session.id), at: new Date(), target, devices, mails, status: 'new' });
    } catch (err) {
      if (err?.code === 11000) return NextResponse.json({ success: true, target, again: true }); // dupla koppintás: már megy
      throw err;
    }
    await db.collection('audit_logs').insertOne({ adminName: session.username, action: 'ÉRTESÍTÉS', details: `„${value.title}”, ${devices} készülékre${mails ? ` és ${mails} e-mail-címre` : ''} (${value.stores.join(', ')}${value.game ? `, ${value.game}` : ''})`, date: new Date() });
    after(async () => {
      await sendBroadcast(db, id, { subject }).catch((err) => logSystemError('értesítés kiküldése', err));
      // e-mailben a játékosfiókoknak, akik ezt kérték (lib/playerMail.js)
      if (mails) {
        try {
          const r = await sendBroadcastMails(db, value, { base: subject, send: sendMail });
          await log.updateOne({ _id: id }, { $set: { mailSent: r.sent, mailFailed: r.failed, mailSkipped: r.skipped } });
          if (r.failed) await logSystemError('értesítés e-mailben', new Error(`${r.failed} levél nem ment ki (${value.title})`));
        } catch (err) { await logSystemError('értesítés e-mailben', err); }
      }
    });
    return NextResponse.json({ success: true, target });
  } catch (error) {
    await logSystemError('admin-broadcast POST', error);
    return bad('Most nem sikerült. Próbáld újra.', 500);
  }
}
