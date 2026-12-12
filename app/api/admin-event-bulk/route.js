import { NextResponse, after } from 'next/server';
import { getTavernDb } from '@/lib/mongodb';
import { verifyAdmin } from '@/lib/auth';
import { appUrl, sendMail, mailLayout, escapeHtml, isMailConfigured } from '@/lib/mailer';
import { logSystemError } from '@/lib/systemLog';
import { canManageEvent, canMessage, seesPersonalData } from '@/lib/permissions';
import { replyToFor, messagingStatus } from '@/lib/messages';
import { signatureText } from '@/lib/mailSignature';
import { eventQuery, saversOf } from '@/lib/savedEvents';
import { testBlocksPush } from '@/lib/testEnv';
import { BULK, buildAudience, contextOf, countAudience, publicBulk, runBulk, sentToday } from '@/lib/eventBulk';
import { checkBulk, DAILY_LIMIT, GROUP_IDS, CHANNELS } from '@/lib/eventBulkText';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

// Tömeges üzenet egy esemény résztvevőinek (lib/eventBulk.js). Aki kezelheti az eseményt és üzenhet a jelentkezőknek (canMessage).
// GET ?event=: az eseményt mentők (a Jelentkezők ablakhoz: a név az 1. szinttől, az e-mail-cím csak a 2. szinten),
// csoportonként a létszám, a mai küldések és az előzmény.
// POST { action: 'count' | 'send', event, … }: hányan kapják meg; a küldés (id: a böngésző adja, a dupla koppintás ellen).
const bad = (error, status = 400, extra = {}) => NextResponse.json({ error, ...extra }, { status });

async function load(eventId) {
  const session = await verifyAdmin();
  if (!session) return { no: bad('Nincs jogosultság.', 401) };
  const db = await getTavernDb();
  const evt = eventId ? await db.collection('tournaments').findOne(eventQuery(eventId)) : null;
  if (!evt) return { no: bad('Az esemény nem található.', 404) };
  if (!canManageEvent(session, evt)) return { no: bad('Ezt az eseményt nem kezelheted.', 403) };
  return { session, db, evt };
}

export async function GET(request) {
  const { no, session, db, evt } = await load(new URL(request.url).searchParams.get('event'));
  if (no) return no;
  try {
    const eventId = String(evt._id);
    const full = seesPersonalData(session);
    const [savers, history, today, counts] = await Promise.all([
      saversOf(db, eventId),
      db.collection(BULK).find({ eventId }).sort({ at: -1 }).limit(20).toArray(),
      sentToday(db, eventId),
      countAudience(db, evt, GROUP_IDS, [], { mail: isMailConfigured(), push: !testBlocksPush() }),
    ]);
    return NextResponse.json({
      event: { id: eventId, name: evt.name, date: evt.date, store: evt.store || 'debrecen' },
      canSend: canMessage(session),
      // a név a jelentkezők nevéhez hasonlóan látszik; az e-mail-cím csak a 2. szinten
      savers: canMessage(session) || full ? savers.map(s => ({ name: s.nick || s.name || 'Játékos', fullName: s.name && s.name !== s.nick ? s.name : '', at: s.at, ...(full && { email: s.email }) })) : [],
      saverCount: savers.length,
      groups: counts.byGroup,
      mail: isMailConfigured(),
      replies: messagingStatus().replies,
      today, limit: DAILY_LIMIT,
      history: history.map(publicBulk),
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    await logSystemError('admin-event-bulk GET', error);
    return bad('Most nem tölthető be.', 500);
  }
}

export async function POST(request) {
  const body = (await request.json().catch(() => null)) || {};
  const { no, session, db, evt } = await load(body.event);
  if (no) return no;
  if (!canMessage(session)) return bad('Nincs jogod üzenni a résztvevőknek. A tulajdonos adhat hozzáférést.', 403);
  try {
    const eventId = String(evt._id);
    const mail = isMailConfigured();
    const push = !testBlocksPush();
    if (body.action === 'count') {
      const groups = GROUP_IDS.filter(g => Array.isArray(body.groups) && body.groups.includes(g));
      const channels = CHANNELS.filter(c => Array.isArray(body.channels) && body.channels.includes(c));
      const c = await countAudience(db, evt, groups, channels, { mail, push });
      return NextResponse.json({ total: c.total, email: c.email, push: c.push, people: c.people });
    }
    if (body.action !== 'send') return bad('Ismeretlen művelet.');
    const id = String(body.id || '');
    if (!/^[0-9a-f-]{36}$/.test(id)) return bad('Hibás kérés. Frissítsd az oldalt.');
    const { error, field, value } = checkBulk(body);
    if (error) return bad(error, 400, field ? { field } : {});
    if (await db.collection(BULK).findOne({ _id: id }, { projection: { _id: 1 } })) return NextResponse.json({ success: true, again: true });
    if ((await sentToday(db, eventId, new Date(), { exceptId: id })) >= DAILY_LIMIT) return bad(`Egy eseményről naponta legfeljebb ${DAILY_LIMIT} tömeges üzenetet küldhetsz.`, 429);
    const people = await buildAudience(db, evt, value.groups);
    const c = await countAudience(db, evt, value.groups, value.channels, { mail, push });
    if (!c.total) return bad('Ezzel a választással most senki nem kapná meg.', 409);
    const byName = session.displayName || session.username;
    try {
      await db.collection(BULK).insertOne({ _id: id, eventId, eventName: evt.name, context: contextOf(evt), at: new Date(), by: session.username, byId: String(session.id), byName, ...value, status: 'sending', target: c.total });
    } catch (err) {
      if (err?.code === 11000) return NextResponse.json({ success: true, again: true }); // dupla koppintás: már megy
      throw err;
    }
    const how = value.channels.map(ch => (ch === 'email' ? 'e-mail' : 'telefonos értesítés')).join(' és ');
    await db.collection('audit_logs').insertOne({ adminName: session.username, action: 'TÖMEGES ÜZENET', details: `${evt.name}: „${value.channels.includes('email') ? value.subject : value.pushTitle}”, ${c.total} főnek (${how})`, date: new Date() });
    const base = appUrl(request);
    after(async () => {
      try {
        const r = await runBulk(db, id, evt, {
          people, appUrl: base, blockPush: !push,
          mail: { configured: mail, send: sendMail, layout: mailLayout, escapeHtml, replyTo: (token) => replyToFor(token, 'op'), signature: signatureText(byName) },
          push: { subject: base },
        });
        if (r?.emailFailed) await logSystemError('tömeges üzenet', new Error(`${r.emailFailed} levél nem ment ki (${evt.name})`));
      } catch (err) {
        await db.collection(BULK).updateOne({ _id: id }, { $set: { status: 'done', error: String(err?.message || err).slice(0, 200) } }).catch(() => {});
        await logSystemError('tömeges üzenet', err);
      }
    });
    return NextResponse.json({ success: true, target: c.total });
  } catch (error) {
    await logSystemError('admin-event-bulk POST', error);
    return bad('Most nem sikerült. Próbáld újra.', 500);
  }
}
