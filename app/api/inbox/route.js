import { NextResponse, after } from 'next/server';
import { logSystemError } from '@/lib/systemLog';
import { getTavernDb } from '@/lib/mongodb';
import { verifyAdmin } from '@/lib/auth';
import { hasFeature } from '@/lib/permissions';
import { consumeRateLimit } from '@/lib/rateLimit';
import { appUrl, isMailConfigured, sendMail, mailAccount, mailAccounts, isOwnMailbox } from '@/lib/mailer';
import { contactRecipient } from '@/lib/contactMail';
import { replyRecipient, buildReply, fromNameFor, REPLY_MAX } from '@/lib/inboxReply';
import { INBOX, syncMailbox, mailboxStatus } from '@/lib/mailboxSync';
import { isUnreadInbox } from '@/lib/inboxUnread';
import { SENT } from '@/lib/sentMail';
import { ObjectId } from 'mongodb';

export const dynamic = 'force-dynamic';

// Beérkezett levelek: a rendszer postafiókjába érkezett összes levél (lib/mailboxSync.js tölti).
// Csak a „Beérkezett levelek” joggal (és a tulajdonosnak). GET: a legutóbbi 200 levél fejadatai és egy rövid kivonat;
// ?id=<Message-ID>: egy levél teljes szövege. A háttérben megnézi a postafiókot az új levelekért (legfeljebb percenként).
// ?elkuldott=1 (2026-12-06): a rendszer elküldött levelei (lib/sentMail.js), a legutóbbi 200; ?elkuldott=1&id=<azonosító>: egy levél.
export async function GET(request) {
  try {
    const session = await verifyAdmin();
    if (!session) return NextResponse.json({ error: 'Jogosulatlan hozzáférés' }, { status: 401 });
    if (!hasFeature(session, 'mailbox')) return NextResponse.json({ error: 'Nincs jogosultságod a beérkezett levelekhez. A tulajdonos adhat hozzáférést.' }, { status: 403 });
    const db = await getTavernDb();
    const col = db.collection(INBOX);
    const sp = new URL(request.url).searchParams;
    const id = sp.get('id');
    if (sp.get('elkuldott')) {
      const sent = db.collection(SENT);
      if (id) {
        const m = ObjectId.isValid(id) ? await sent.findOne({ _id: new ObjectId(id) }) : null;
        if (!m) return NextResponse.json({ error: 'A levél nem található.' }, { status: 404 });
        return NextResponse.json({ mail: publicSent(m, true) });
      }
      const list = await sent.find({}, { projection: { text: { $substrCP: ['$text', 0, 160] }, to: 1, subject: 1, at: 1, from: 1, fromName: 1, account: 1 } }).sort({ at: -1 }).limit(250).toArray();
      // a saját postafiókba küldött levél (pl. az „Írj nekünk” kérdése) a Beérkezett levelek között van; a 2026-12-06 előtt
      // így elmentettek se látszódjanak (az újak már nem kerülnek ide, lib/mailer.js isOwnMailbox)
      return NextResponse.json({ mails: list.filter(m => !isOwnMailbox(m.to)).slice(0, 200).map(m => publicSent(m, false)), me: session.displayName || session.username });
    }
    if (id) {
      const m = await col.findOne({ _id: id });
      if (!m) return NextResponse.json({ error: 'A levél nem található.' }, { status: 404 });
      // megnyitva: ennek a felhasználónak már nem új (lib/inboxUnread.js)
      await col.updateOne({ _id: id }, { $addToSet: { readBy: String(session.id) } });
      return NextResponse.json({ mail: { ...publicMail(m, true), replyTo: m.replyTo || null, replyToAddress: replyRecipient(m, ownAddresses())?.address || null, canSend: isMailConfigured(), replies: (m.replies || []).map(r => ({ at: r.at, by: r.byName || r.by, to: r.to, text: r.text })) } });
    }
    after(() => syncMailbox(db, appUrl(request), { minGapMs: 30000 }).catch(() => {}));
    const mails = await col.find({}, { projection: { text: { $substrCP: ['$text', 0, 160] }, box: 1, spam: 1, from: 1, to: 1, subject: 1, date: 1, attachments: 1, tooBig: 1, threadId: 1, storedAt: 1, readBy: 1, replies: { $size: { $ifNull: ['$replies', []] } } } }).sort({ date: -1 }).limit(200).toArray();
    return NextResponse.json({ mails: mails.map(m => ({ ...publicMail(m, false), unread: isUnreadInbox(m, session.id) })), status: await mailboxStatus(db), me: session.displayName || session.username });
  } catch (error) {
    console.error('inbox GET error:', error);
    await logSystemError('inbox GET', error);
    return NextResponse.json({ error: 'Adatbázis hiba' }, { status: 500 });
  }
}

// A rendszer saját címei: ezekre nem megy válasz (pl. az előrendelő oldal kérdéseit a rendszer küldi magának, ott a Reply-To a kérdezőé)
const ownAddresses = () => [process.env.SMTP_USER, process.env.SMTP_INFO_USER, process.env.SMTP_OP_USER, contactRecipient(), (String(process.env.MAIL_FROM || '').match(/<([^<>]+)>/) || [])[1] || process.env.MAIL_FROM];

// A régi (2026-12-06-án kivett) Gmail-fiók leveleinél a címzett is a rendszer saját címe volt: arra se menjen válasz
const legacyOwn = (m) => (m.box === 'gmail' ? (m.to || []).map(t => t?.address).filter(Boolean) : []);

// Válasz egy levélre: a rendszer postafiókjából, a belépett felhasználó aláírásával; a levélnél megjegyezzük (replies)
export async function POST(request) {
  try {
    const session = await verifyAdmin();
    if (!session) return NextResponse.json({ error: 'Jogosulatlan hozzáférés' }, { status: 401 });
    if (!hasFeature(session, 'mailbox')) return NextResponse.json({ error: 'Nincs jogosultságod a beérkezett levelekhez. A tulajdonos adhat hozzáférést.' }, { status: 403 });
    const body = await request.json().catch(() => null);
    if (body?.actionType !== 'REPLY') return NextResponse.json({ error: 'Ismeretlen művelet.' }, { status: 400 });
    const text = String(body.text ?? '').replace(/\r\n?/g, '\n').trim();
    if (!text) return NextResponse.json({ error: 'Írd meg a választ.' }, { status: 400 });
    if (text.length > REPLY_MAX) return NextResponse.json({ error: `A válasz legfeljebb ${REPLY_MAX} karakter lehet.` }, { status: 400 });
    if (!isMailConfigured()) return NextResponse.json({ error: 'Az e-mail küldés nincs beállítva, ezért a válasz most nem küldhető el.' }, { status: 400 });

    const db = await getTavernDb();
    // közös keret az Üzenetekkel (lib/messages.js): óránként legfeljebb 40 kimenő levél felhasználónként
    if (!(await consumeRateLimit(db, `message:${session.id}`, 40, 60 * 60 * 1000))) return NextResponse.json({ error: 'Túl sok levél egy órán belül. Próbáld újra később.' }, { status: 429 });
    const col = db.collection(INBOX);
    const m = await col.findOne({ _id: String(body.id ?? '') });
    if (!m) return NextResponse.json({ error: 'A levél nem található.' }, { status: 404 });
    const to = replyRecipient(m, [...ownAddresses(), ...legacyOwn(m)]);
    if (!to) return NextResponse.json({ error: 'Erre a levélre nem lehet válaszolni (nincs külső feladója).' }, { status: 400 });

    const signer = session.displayName || session.username; // a teljes név, ha meg van adva
    const reply = buildReply({ text, username: signer, original: m });
    await sendMail({ to: to.address, subject: reply.subject, html: reply.html, text: reply.text, fromName: fromNameFor(signer), account: m.box || 'info', ...(m.messageId && { inReplyTo: m.messageId, references: m.messageId }) });
    const entry = { at: new Date(), by: session.username, byName: signer, to: to.address, text };
    await col.updateOne({ _id: m._id }, { $push: { replies: entry } });
    await db.collection('audit_logs').insertOne({ adminName: session.username, action: 'LEVÉL VÁLASZ', details: `Válasz: ${to.address} – ${reply.subject}`, date: new Date() });
    return NextResponse.json({ success: true, reply: { ...entry, by: signer } });
  } catch (error) {
    console.error('inbox POST error:', error);
    await logSystemError('inbox POST', error);
    return NextResponse.json({ error: 'A válasz most nem ment el. Próbáld újra később.' }, { status: 500 });
  }
}

// box: melyik postafiókba jött (csak ha több van), a címe
const publicMail = (m, full) => ({
  id: m._id, ...(mailAccounts().length > 1 && { box: m.box === 'gmail' ? 'régi Gmail' : mailAccount(m.box || 'info').user }), from: m.from || {}, to: m.to || [], subject: m.subject || '', date: m.date,
  attachments: (m.attachments || []).map(({ filename, size }) => ({ filename, size })), tooBig: !!m.tooBig, reply: !!m.threadId, spam: !!m.spam, ...(!full && { answered: (m.replies || 0) > 0 }),
  ...(full ? { text: m.text || '' } : { snippet: String(m.text || '').replace(/\s+/g, ' ').trim().slice(0, 140) }),
});

// elküldött levél: ki küldte (a szervező neve, ha ő írta; különben a rendszer), melyik címről, kinek
const publicSent = (m, full) => ({
  id: String(m._id), to: m.to || '', subject: m.subject || '', date: m.at, from: m.from || '', by: m.fromName ? String(m.fromName).replace(/\s+–\s+Tavern$/, '') : null,
  ...(full ? { text: m.text || '' } : { snippet: String(m.text || '').replace(/\s+/g, ' ').trim().slice(0, 140) }),
});
