// Tömeges üzenet egy esemény résztvevőinek (a felhasználó kérése, 2026-12-12): e-mail és / vagy telefonos értesítés a
// jelentkezőknek, a várólistásoknak és az eseményt mentő játékosfiókoknak (lib/savedEvents.js). A szövegek és a korlátok:
// lib/eventBulkText.js; a végpont: app/api/admin-event-bulk.
// Egy küldés (event_bulk_messages): { _id (a böngésző adja, a dupla koppintás ellen), eventId, eventName, context, at, by, byId,
//   byName, groups, channels, subject, text, pushTitle, pushBody, status: 'sending' | 'done', counts, recipients }
// A recipients csak a válaszhoz kell: { token, kind: 'registration' | 'saved', refId, name } (e-mail-cím nélkül). A levél
// válaszcíme címzettenként egyedi (…+valasz-<token>@…); ha valaki válaszol, a küldőnek egy szál nyílik az Üzenetek között
// (threadForToken), és a levél a Beérkezett levelek között is megjelenik.
import { ObjectId } from 'mongodb';
import { deliver } from './push.js';
import { PUBLIC_SUBS } from './broadcast.js';
import { isQueued, shortName } from './attendance.js';
import { saversOf } from './savedEvents.js';
import { newReplyToken } from './messageUtils.js';
import { whenText, DAILY_LIMIT } from './eventBulkText.js';
import { budapestDateTime } from './eventDates.js';
import { logNotifications } from './playerNotifications.js';

export const BULK = 'event_bulk_messages';
const REGS = 'registrations';
const THREADS = 'message_threads';

export const contextOf = (evt) => `${evt.name}${evt.date ? ` (${whenText(evt.date).long})` : ''}`;
const lower = (v) => String(v || '').trim().toLowerCase();

// A címzettek: a kiválasztott csoportok, egy ember egyszer (e-mail-cím és fiók szerint). A megerősítésre váró jelentkezés kimarad.
// Visszaad: [{ kind, refId, name, email, accountId, group, reg? }]
export async function buildAudience(db, evt, groups) {
  const eventId = String(evt._id);
  const ids = [eventId, ...(evt.id ? [String(evt.id)] : [])];
  const people = [];
  const seenMail = new Set();
  const seenAcc = new Set();
  const add = (p) => {
    const m = lower(p.email);
    if ((m && seenMail.has(m)) || (p.accountId && seenAcc.has(p.accountId))) return;
    if (m) seenMail.add(m);
    if (p.accountId) seenAcc.add(p.accountId);
    people.push(p);
  };
  const regs = await db.collection(REGS).find({ tournamentId: { $in: ids }, pending: { $ne: true } }).sort({ date: 1 }).toArray();
  // a jelentkezettek mindenképp kiesnek a „Mentették” csoportból (ők a saját csoportjukban vannak)
  const regMails = new Set(regs.map(r => lower(r.email)).filter(Boolean));
  const regAccs = new Set(regs.map(r => r.accountId && String(r.accountId)).filter(Boolean));
  for (const r of regs) {
    const group = isQueued(r) ? 'queue' : 'registered';
    if (!groups.includes(group)) continue;
    add({ kind: 'registration', refId: String(r._id), name: r.username || shortName(r.name) || 'Jelentkező', email: r.email || '', accountId: r.accountId ? String(r.accountId) : '', group, reg: r });
  }
  if (groups.includes('saved')) {
    for (const s of await saversOf(db, eventId)) {
      if (regAccs.has(s.accountId) || (s.email && regMails.has(lower(s.email)))) continue;
      add({ kind: 'saved', refId: `${eventId}:${s.accountId}`, name: s.nick || s.name || 'Játékos', email: s.email || '', accountId: s.accountId, group: 'saved' });
    }
  }
  return people;
}

// A készülékek: a fiókhoz kötöttek (public_push.accountId) és a jelentkezéskor megadottak (registrations.remindPush).
// Egy készülék egyszer. Visszaad: { linked: [sub], own: [{ regId, subs }], reached: Set(index), accounts: [accountId] }
export async function devicesFor(db, people) {
  const accIds = [...new Set(people.map(p => p.accountId).filter(Boolean))];
  const linkedAll = accIds.length ? await db.collection(PUBLIC_SUBS).find({ accountId: { $in: accIds } }, { projection: { keys: 1, accountId: 1 } }).toArray() : [];
  const seen = new Set();
  const linked = [];
  const own = [];
  const reached = new Set();
  const accounts = new Set(); // akiknek a fiókjához kötött készülékre megy (az értesítési előzményekbe)
  people.forEach((p, i) => {
    for (const d of linkedAll.filter(x => p.accountId && x.accountId === p.accountId)) {
      reached.add(i);
      accounts.add(String(p.accountId));
      if (!seen.has(d._id)) { seen.add(d._id); linked.push({ _id: d._id, keys: d.keys }); }
    }
    const mine = (p.reg?.remindPush || []).filter(d => d?.endpoint && !seen.has(d.endpoint)).map(d => ({ _id: d.endpoint, keys: d.keys }));
    if ((p.reg?.remindPush || []).length) reached.add(i);
    mine.forEach(d => seen.add(d._id));
    if (mine.length) own.push({ regId: p.reg._id, subs: mine });
  });
  return { linked, own, reached, accounts: [...accounts] };
}

// Hányan kapják meg csatornánként (a „ennyien kapják meg” kijelzéshez)
// total: hány ember kapja meg a választott csatornák (channels) valamelyikén
export async function countAudience(db, evt, groups, channels = [], { mail = true, push = true } = {}) {
  const people = await buildAudience(db, evt, groups);
  const { reached } = await devicesFor(db, people);
  const hasMail = (p) => mail && !!p.email;
  const hasPush = (i) => push && reached.has(i);
  return {
    people: people.length,
    email: people.filter(hasMail).length,
    push: people.filter((p, i) => hasPush(i)).length,
    byGroup: Object.fromEntries(['registered', 'queue', 'saved'].map(g => [g, people.filter(p => p.group === g).length])),
    total: people.filter((p, i) => (channels.includes('email') && hasMail(p)) || (channels.includes('push') && hasPush(i))).length,
  };
}

// A budapesti nap kezdete (UTC időbélyegként), a napi korláthoz
function dayStart(now) {
  const local = budapestDateTime(now.getTime());
  const offsetMin = Math.round((Date.parse(`${local}:00Z`) - Math.floor(now.getTime() / 60000) * 60000) / 60000);
  return new Date(Date.parse(`${local.slice(0, 10)}T00:00:00Z`) - offsetMin * 60000);
}

export async function sentToday(db, eventId, now = new Date(), { exceptId = null } = {}) {
  return db.collection(BULK).countDocuments({ eventId: String(eventId), at: { $gte: dayStart(now) }, ...(exceptId && { _id: { $ne: exceptId } }) });
}
export const limitReached = async (db, eventId, now, opts) => (await sentToday(db, eventId, now, opts)) >= DAILY_LIMIT;

// A levél (HTML és szöveg). A jelentkező a saját lemondó linkjét is megkapja; a mentő a Fiókom linkjét.
export function bulkMail({ subject, text, signature, fromName, context, person, appUrl, escapeHtml, canReply }) {
  const cancel = person.kind === 'registration' && person.reg?.cancelToken ? `${appUrl}/leiratkozas?token=${encodeURIComponent(person.reg.cancelToken)}` : null;
  const why = person.kind === 'saved'
    ? 'Azért kaptad, mert elmentetted ezt az eseményt a Tavern-fiókodba.'
    : person.group === 'queue' ? 'Azért kaptad, mert a várólistán vagy erre az eseményre.' : 'Azért kaptad, mert jelentkeztél erre az eseményre.';
  const replyLine = canReply ? ' Ha válaszolsz erre a levélre, a válaszod a szervezőhöz érkezik.' : '';
  const footLinks = [
    cancel && `<a href="${escapeHtml(cancel)}" style="color:#E5B15D">Leiratkozom az eseményről</a>`,
    person.kind === 'saved' && `<a href="${escapeHtml(`${appUrl}/fiok`)}" style="color:#E5B15D">Fiókom</a>`,
  ].filter(Boolean).join(' · ');
  const html = `<p style="white-space:pre-line;line-height:1.5">${escapeHtml(text)}</p>
    <p style="white-space:pre-line;line-height:1.5;margin-top:18px">${escapeHtml(signature)}</p>
    <p style="color:#9a8a8c;font-size:13px;margin-top:24px">${escapeHtml(fromName)} írt a Tavern szervezői felületéről (${escapeHtml(context)}). ${escapeHtml(why)}${escapeHtml(replyLine)}</p>
    ${footLinks ? `<p style="font-size:13px">${footLinks}</p>` : ''}`;
  const plain = `${text}\n\n${signature}\n\n—\n${fromName} írt a Tavern szervezői felületéről (${context}). ${why}${replyLine}${cancel ? `\nLeiratkozás az eseményről: ${cancel}` : ''}${person.kind === 'saved' ? `\nFiókom: ${appUrl}/fiok` : ''}`;
  return { subject, html, text: plain };
}

// A kiküldés (a végpont after() részében fut). mail: { send, layout, escapeHtml, replyTo(token), signature, configured }
// push: { subject, send } a web-push-hoz. Visszaad: a számokat.
export async function runBulk(db, id, evt, { people, appUrl, mail, push, blockPush = false }) {
  const doc = await db.collection(BULK).findOne({ _id: id });
  if (!doc || doc.status !== 'sending') return null;
  const counts = { people: people.length, email: 0, emailFailed: 0, push: 0, pushFailed: 0 };
  // a válaszcímek előre: a válasz már az első levél után megérkezhet
  const withMail = doc.channels.includes('email') && mail.configured ? people.filter(p => p.email) : [];
  const recipients = withMail.map(p => ({ token: newReplyToken(), kind: p.kind, refId: p.refId, name: p.name }));
  if (recipients.length) await db.collection(BULK).updateOne({ _id: id }, { $set: { recipients } });
  for (let i = 0; i < withMail.length; i++) {
    const p = withMail[i];
    const replyTo = mail.replyTo(recipients[i].token);
    const m = bulkMail({ subject: doc.subject, text: doc.text, signature: mail.signature, fromName: doc.byName, context: doc.context, person: p, appUrl, escapeHtml: mail.escapeHtml, canReply: !!replyTo });
    try {
      await mail.send({ to: p.email, subject: m.subject, html: mail.layout(m.subject, m.html), text: m.text, fromName: `${doc.byName} – Tavern`, ...(replyTo && { replyTo }), account: 'op', eventDate: evt.date });
      counts.email += 1;
    } catch (err) {
      counts.emailFailed += 1;
      console.error('tömeges üzenet levél:', err?.message || err);
    }
  }
  if (doc.channels.includes('push') && !blockPush) {
    const { linked, own, accounts } = await devicesFor(db, people);
    const payload = { title: doc.pushTitle, body: doc.pushBody, url: `/esemeny/${encodeURIComponent(String(evt._id))}`, tag: `uzenet-${id}` };
    const a = await deliver(db, PUBLIC_SUBS, linked, payload, push);
    counts.push += a.sent; counts.pushFailed += a.failed;
    await logNotifications(db, accounts, payload).catch((err) => console.error('értesítési előzmény:', err?.message || err)); // a Fiókom értesítési előzményei
    for (const o of own) {
      const b = await deliver(db, REGS, o.subs, payload, { ...push, onGone: (endpoint) => db.collection(REGS).updateOne({ _id: o.regId }, { $pull: { remindPush: { endpoint } } }) });
      counts.push += b.sent; counts.pushFailed += b.failed;
    }
  }
  await db.collection(BULK).updateOne({ _id: id }, { $set: { status: 'done', counts, doneAt: new Date() } });
  return counts;
}

// A szál a beérkező válaszhoz: a meglévő szál (token vagy korábbi tömeges token szerint), vagy a tömeges üzenet címzettjéből
// most nyíló szál. Ha a küldőnek már van szála ezzel a címzettel, abba kerül (a token aliasként). null, ha ismeretlen.
export async function threadForToken(db, token, { resolveEmail } = {}) {
  if (!token) return null;
  const col = db.collection(THREADS);
  const found = await col.findOne({ $or: [{ token }, { aliases: token }] });
  if (found) return found;
  const bulk = await db.collection(BULK).findOne({ 'recipients.token': token });
  const r = bulk?.recipients?.find(x => x.token === token);
  if (!r) return null;
  const original = { id: newReplyToken(), dir: 'out', text: bulk.text, subject: bulk.subject, at: bulk.at, by: bulk.by, byName: bulk.byName, status: 'sent', bulk: true };
  const existing = await col.findOne({ kind: r.kind, refId: r.refId, createdById: bulk.byId });
  if (existing) {
    await col.updateOne({ _id: existing._id }, { $addToSet: { aliases: token }, $push: { messages: { $each: [original], $sort: { at: 1 } } } });
    return col.findOne({ _id: existing._id });
  }
  const toEmail = resolveEmail ? await resolveEmail(db, r) : '';
  const thread = { kind: r.kind, refId: r.refId, context: bulk.context, toName: r.name, toEmail: toEmail || '', createdById: bulk.byId, createdBy: bulk.by, createdAt: bulk.at, lastAt: bulk.at, token, unread: false, messages: [original], fromBulk: String(bulk._id) };
  try {
    const ins = await col.insertOne(thread);
    return { ...thread, _id: ins.insertedId };
  } catch (err) {
    if (err?.code === 11000) return col.findOne({ token }); // egyszerre érkezett két válasz
    throw err;
  }
}

// A címzett e-mail-címe a szálhoz (a jelentkezésből vagy a fiókból)
export async function recipientEmail(db, r) {
  if (r.kind === 'registration') {
    if (!ObjectId.isValid(r.refId)) return '';
    return (await db.collection(REGS).findOne({ _id: new ObjectId(r.refId) }, { projection: { email: 1 } }))?.email || '';
  }
  if (r.kind === 'saved') {
    const accountId = String(r.refId).split(':')[1];
    if (!accountId || !ObjectId.isValid(accountId)) return '';
    return (await db.collection('player_accounts').findOne({ _id: new ObjectId(accountId) }, { projection: { email: 1 } }))?.email || '';
  }
  return '';
}

// Az előzmény a felületre (e-mail-címek és tokenek nélkül)
export const publicBulk = (b) => ({ id: b._id, at: b.at, by: b.byName || b.by, groups: b.groups, channels: b.channels, subject: b.subject, text: b.text, pushTitle: b.pushTitle, pushBody: b.pushBody, status: b.status, counts: b.counts || null });
