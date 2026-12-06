// A rendszer postafiókjának olvasása (lib/mailboxRead.js + lib/mailboxSync.js) ál-IMAP klienssel és memóriabeli MongoDB-vel:
// a szál „+” címére jött levél a szál válasza lesz (idézett előzmény nélkül, olvasatlan), minden levél bekerül a Beérkezett
// levelek közé, a második olvasás csak az újakat nézi, és ugyanaz a levél nem kerül be kétszer.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { existsSync, statSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
import { MongoClient } from 'mongodb';

// a lib fájlok „@/lib/…” importjai a projekt gyökeréhez (mint a Next.js-ben)
const ROOT = fileURLToPath(new URL('..', import.meta.url));
registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith('@/')) {
      const base = ROOT + spec.slice(2);
      const file = ['', '.js', '.jsx'].map(e => base + e).find(f => existsSync(f) && statSync(f).isFile()) || `${base}.js`;
      return next(pathToFileURL(file).href, ctx);
    }
    return next(spec, ctx);
  },
});

const TOKEN = '0123456789abcdef01234567';
let mongod; let client; let db; let sync;

const raw = ({ from, to, subject, body, id }) => Buffer.from([
  `From: ${from}`, `To: ${to}`, `Subject: ${subject}`, `Message-ID: <${id}>`, 'Date: Wed, 25 Nov 2026 10:20:00 +0100',
  'MIME-Version: 1.0', 'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: 8bit', '', body,
].join('\r\n'));

// Ál-IMAP kliens: a postafiók levelei UID szerint; a „N:*” keresés úgy viselkedik, mint az igazi (az utolsót mindig adja)
function fakeImap(mails) {
  return {
    mailbox: { uidValidity: 7n, uidNext: Math.max(0, ...mails.map(m => m.uid)) + 1 },
    getMailboxLock: async () => ({ release() {} }),
    async search(q) {
      const all = mails.map(m => m.uid);
      if (q.since) return all;
      const from = Number(String(q.uid).split(':')[0]);
      const hit = all.filter(u => u >= from);
      return hit.length ? hit : all.slice(-1);
    },
    async *fetch(uids) {
      for (const m of mails.filter(x => uids.includes(x.uid))) yield { uid: m.uid, size: m.source.length, envelope: m.envelope };
    },
    async fetchOne(uid) { const m = mails.find(x => String(x.uid) === uid); return { uid: m.uid, source: m.source }; },
    async logout() {},
  };
}
const mail = (uid, { from, fromName, to, subject, body }) => ({
  uid,
  envelope: { messageId: `<m${uid}@teszt>`, subject, date: new Date('2026-11-25T09:20:00Z'), from: [{ name: fromName, address: from }], to: [{ name: '', address: to }] },
  source: raw({ from: `${fromName} <${from}>`, to, subject, body, id: `m${uid}@teszt` }),
});

before(async () => {
  mongod = await MongoMemoryServer.create();
  Object.assign(process.env, {
    MONGODB_URI: mongod.getUri(), SMTP_HOST: 'smtp.gmail.com', SMTP_USER: 'tavern.naptar@gmail.com', SMTP_PASS: 'x',
    RESEND_API_KEY: '', MAIL_REPLY_DOMAIN: '',
  });
  client = await MongoClient.connect(mongod.getUri());
  db = client.db('teszt');
  sync = await import('./mailboxSync.js');
  // a szál írója nincs a felhasználók között: értesítő levél nem megy (a teszt nem küld levelet)
  await db.collection('message_threads').insertOne({ kind: 'preorder', refId: 'x', context: 'ETB előrendelés', toName: 'Kiss Anna', toEmail: 'anna@example.com', createdById: 'nincs', createdBy: 'Szervező', token: TOKEN, unread: false, messages: [], lastAt: new Date() });
});
after(async () => {
  await client?.close();
  await (await (await import('./mongodb.js')).default).close(); // a lib/mongodb.js saját kapcsolata
  await mongod?.stop();
});

test('a postafiók olvasása: válasz a szálba, minden levél a Beérkezett levelek közé', async () => {
  assert.equal(sync.mailboxOn(), true, 'Gmail SMTP mellett magától él (imap.gmail.com)');
  const box = [
    mail(5, { from: 'anna@example.com', fromName: 'Kiss Anna', to: `tavern.naptar+valasz-${TOKEN}@gmail.com`, subject: 'Re: ETB', body: 'Köszi, holnap megyek érte!\n\n2026. nov. 25., Sze 10:15 dátummal Tavern Naptár <\ntavern.naptar+valasz-x@gmail.com> ezt írta:\n\n> Megjött az ETB.' }),
    mail(6, { from: 'bolt@example.com', fromName: 'Nagyker', to: 'tavern.naptar@gmail.com', subject: 'Szállítás', body: 'Holnap jön a csomag.' }),
  ];
  const res = await sync.syncMailbox(db, 'http://x', { minGapMs: 0, connect: async () => fakeImap(box) });
  assert.deepEqual(res, { stored: 2, replies: 1 });

  const th = await db.collection('message_threads').findOne({ token: TOKEN });
  assert.equal(th.messages.length, 1);
  assert.equal(th.messages[0].dir, 'in');
  assert.equal(th.messages[0].text, 'Köszi, holnap megyek érte!', 'az idézett előzmény levágva');
  assert.equal(th.unread, true);

  const inbox = await db.collection('inbox_mails').find().sort({ uid: 1 }).toArray();
  assert.equal(inbox.length, 2);
  assert.equal(inbox[0].threadId, String(th._id), 'a válasz meg van jelölve');
  assert.match(inbox[0].text, /ezt írta/, 'a Beérkezett levelekben a teljes levél látszik');
  assert.equal(inbox[1].from.address, 'bolt@example.com');
  assert.equal(inbox[1].subject, 'Szállítás');
  assert.equal(inbox[1].threadId, undefined);

  // második olvasás: semmi új (az „N:*” a régi utolsót is visszaadja, de az nem kerül be újra)
  const again = await sync.syncMailbox(db, 'http://x', { minGapMs: 0, connect: async () => fakeImap(box) });
  assert.deepEqual(again, { stored: 0, replies: 0 });
  assert.equal((await db.collection('message_threads').findOne({ token: TOKEN })).messages.length, 1);

  // új levél jön: csak az kerül be
  box.push(mail(7, { from: 'anna@example.com', fromName: 'Kiss Anna', to: `tavern.naptar+valasz-${TOKEN}@gmail.com`, subject: 'Re: ETB', body: 'Mégis csak pénteken.' }));
  const third = await sync.syncMailbox(db, 'http://x', { minGapMs: 0, connect: async () => fakeImap(box) });
  assert.deepEqual(third, { stored: 1, replies: 1 });
  assert.equal((await db.collection('message_threads').findOne({ token: TOKEN })).messages.at(-1).text, 'Mégis csak pénteken.');

  // percenként legfeljebb egyszer
  assert.ok((await sync.syncMailbox(db, 'http://x', { connect: async () => fakeImap(box) })).skipped);
  const st = await sync.mailboxStatus(db);
  assert.equal(st.on, true); assert.equal(st.error, null); assert.ok(st.at);
});

test('hibás belépés: a hiba látszik az állapotban, és nem akad be a zár', async () => {
  const bad = await sync.syncMailbox(db, 'http://x', { minGapMs: 0, authBackoffMs: 0, log: async () => {}, connect: async () => { throw Object.assign(new Error('Invalid credentials'), { responseText: 'Invalid credentials (Failure)' }); } });
  assert.match(bad.error, /Invalid credentials/);
  assert.match((await sync.mailboxStatus(db)).error, /Invalid credentials/);
  const ok = await sync.syncMailbox(db, 'http://x', { minGapMs: 0, connect: async () => fakeImap([]) });
  assert.deepEqual(ok, { stored: 0, replies: 0 });
  assert.equal((await sync.mailboxStatus(db)).error, null);
});

const tick = () => new Promise(r => setTimeout(r, 5)); // két futás ne essen ugyanarra az ezredmásodpercre (minGapMs: 0)

test('hibás jelszó: azonnal látszik és naplózza, utána 30 percig nem próbálkozik újra', async () => {
  await tick();
  const logs = [];
  const log = async (...a) => { logs.push(a); };
  const authErr = async () => { throw Object.assign(new Error('Command failed'), { responseText: 'Invalid credentials (Failure)', authenticationFailed: true }); };
  const bad = await sync.syncMailbox(db, 'http://x', { minGapMs: 0, log, connect: authErr });
  assert.match(bad.error, /Invalid credentials/);
  assert.equal(logs.length, 1);
  let tried = false;
  await tick();
  const skipped = await sync.syncMailbox(db, 'http://x', { minGapMs: 0, log, connect: async () => { tried = true; return fakeImap([]); } });
  assert.ok(skipped.skipped, 'a szünet alatt nem csatlakozik');
  assert.equal(tried, false);
  // új jelszó (a Vercelben átírva): a szünet ellenére azonnal újra próbál
  const oldPass = process.env.SMTP_PASS;
  process.env.SMTP_PASS = 'uj-jelszo';
  await tick();
  try {
    assert.deepEqual(await sync.syncMailbox(db, 'http://x', { minGapMs: 0, log, connect: async () => fakeImap([]) }), { stored: 0, replies: 0 }, 'jelszócsere után nem vár');
  } finally { process.env.SMTP_PASS = oldPass; }
  const st = await db.collection('settings').findOne({ _id: 'mailbox_sync' });
  assert.equal(st.retryAfter, undefined); assert.equal(st.failCount, 0); assert.equal(st.error, null);
});

test('átmeneti hiba (időtúllépés): csak a 3. egymás utáni látszik és kerül a naplóba', async () => {
  const logs = [];
  const log = async (...a) => { logs.push(a); };
  const timeout = async () => { throw Object.assign(new Error('Socket timeout'), { code: 'ETIMEOUT' }); };
  for (let i = 1; i <= 2; i++) {
    await tick();
    const r = await sync.syncMailbox(db, 'http://x', { minGapMs: 0, log, connect: timeout });
    assert.equal(r.failCount, i);
    assert.equal((await sync.mailboxStatus(db)).error, null, 'az első két időtúllépés nem látszik');
  }
  assert.equal(logs.length, 0);
  await tick();
  await sync.syncMailbox(db, 'http://x', { minGapMs: 0, log, connect: timeout });
  assert.equal(logs.length, 1, 'a harmadik már a naplóba kerül');
  assert.match((await sync.mailboxStatus(db)).error, /Socket timeout/);
  await tick();
  await sync.syncMailbox(db, 'http://x', { minGapMs: 0, log, connect: timeout });
  assert.equal(logs.length, 1, 'utána nem minden alkalommal');
  await tick();
  await sync.syncMailbox(db, 'http://x', { minGapMs: 0, log, connect: async () => fakeImap([]) });
  assert.equal((await db.collection('settings').findOne({ _id: 'mailbox_sync' })).failCount, 0);
});

test('új levélnél telefonos értesítés (a szál válaszánál és a már tárolt levélnél nem)', async () => {
  await tick();
  const calls = [];
  const notify = async (_db, q) => { calls.push(q); return 1; };
  await db.collection('settings').deleteOne({ _id: 'mailbox_sync' });
  const box = [
    mail(20, { from: 'anna@example.com', fromName: 'Kiss Anna', to: `tavern.naptar+valasz-${TOKEN}@gmail.com`, subject: 'Re: ETB', body: 'Még egy kérdés.' }),
    mail(21, { from: 'vevo@example.com', fromName: 'Vevő Vera', to: 'tavern.naptar@gmail.com', subject: 'Kérdés', body: 'Szia!' }),
    mail(22, { from: 'vevo2@example.com', fromName: 'Vevő Vince', to: 'tavern.naptar@gmail.com', subject: 'Kérdés 2', body: 'Szia!' }),
  ];
  await sync.syncMailbox(db, 'http://x', { minGapMs: 0, connect: async () => fakeImap(box), notify, log: async () => {} });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].feature, 'mailbox');
  assert.match(calls[0].payload.title, /^2 új levél érkezett$/, 'a szál válasza nem számít');
  assert.equal(calls[0].payload.url, '/admin/levelek');
  await tick();
  await sync.syncMailbox(db, 'http://x', { minGapMs: 0, connect: async () => fakeImap(box), notify, log: async () => {} });
  assert.equal(calls.length, 1, 'ugyanazokra a levelekre nem szól újra');
});

test('két postafiók: mindkettő beolvasva, saját állapottal; a versenyek postafiókjába jött válasz is a szálba kerül', async () => {
  await tick();
  await db.collection('settings').deleteOne({ _id: 'mailbox_sync' });
  await db.collection('inbox_mails').deleteMany({});
  Object.assign(process.env, { SMTP_OP_USER: 'op@example.com', SMTP_OP_PASS: 'y' });
  try {
    const OP = '89abcdef0123456789abcdef';
    await db.collection('message_threads').insertOne({ kind: 'registration', refId: 'r', context: 'Verseny', toName: 'Béla', toEmail: 'bela@example.com', createdById: 'nincs', createdBy: 'Sz', token: OP, unread: false, messages: [], lastAt: new Date() });
    const boxes = {
      info: [mail(1, { from: 'bolt@example.com', fromName: 'Nagyker', to: 'tavern.naptar@gmail.com', subject: 'Csomag', body: 'Jön.' })],
      op: [mail(1, { from: 'bela@example.com', fromName: 'Béla', to: `op+valasz-${OP}@example.com`, subject: 'Re: Verseny', body: 'Ott leszek.' }), mail(2, { from: 'liga@example.com', fromName: 'Liga', to: 'op@example.com', subject: 'Eredmények', body: 'Csatolva.' })],
    };
    // ugyanaz a UID a két postafiókban: a Message-ID különbözik, mindkettő bekerül
    boxes.op[0].envelope.messageId = '<op1@teszt>'; boxes.op[1].envelope.messageId = '<op2@teszt>';
    const used = [];
    const res = await sync.syncMailbox(db, 'http://x', { minGapMs: 0, notify: null, connect: async (box) => { used.push(box); return fakeImap(boxes[box]); } });
    assert.deepEqual(used, ['info', 'op']);
    assert.deepEqual(res, { stored: 3, replies: 1 });
    const inbox = await db.collection('inbox_mails').find().toArray();
    assert.deepEqual(inbox.map(m => m.box || 'info').sort(), ['info', 'op', 'op']);
    assert.equal((await db.collection('message_threads').findOne({ token: OP })).messages[0].text, 'Ott leszek.');
    const st = await db.collection('settings').findOne({ _id: 'mailbox_sync' });
    assert.ok(st.imap && st.imapBoxes?.op, 'mindkét postafiók állapota megvan');
    await tick();
    assert.deepEqual(await sync.syncMailbox(db, 'http://x', { minGapMs: 0, notify: null, connect: async (box) => fakeImap(boxes[box]) }), { stored: 0, replies: 0 }, 'másodszorra semmi új');
  } finally { delete process.env.SMTP_OP_USER; delete process.env.SMTP_OP_PASS; }
});

test('két postafióknál a hibaüzenet megmondja, melyik fiók belépése hibás', async () => {
  await tick();
  await db.collection('settings').deleteOne({ _id: 'mailbox_sync' });
  Object.assign(process.env, { SMTP_OP_USER: 'op@example.com', SMTP_OP_PASS: 'y' });
  try {
    const authErr = Object.assign(new Error('Authentication failed.'), { authenticationFailed: true });
    const res = await sync.syncMailbox(db, 'http://x', { minGapMs: 0, notify: null, log: async () => {}, connect: async (box) => { if (box === 'op') throw authErr; return fakeImap([]); } });
    assert.equal(res.error, 'op@example.com: Authentication failed.');
    assert.equal((await db.collection('settings').findOne({ _id: 'mailbox_sync' })).error, 'op@example.com: Authentication failed.');
  } finally { delete process.env.SMTP_OP_USER; delete process.env.SMTP_OP_PASS; await db.collection('settings').deleteOne({ _id: 'mailbox_sync' }); }
});

test('postafiókcsere (Gmail → info@tavern.hu): az új fiókot elölről olvassa, a régi UID-ok nem számítanak', async () => {
  await tick();
  // a Gmail-fiók olvasása a 100-as UID-ig tartott, ugyanazzal az UIDVALIDITY-vel, mint az új fiók
  await db.collection('settings').updateOne({ _id: 'mailbox_sync' }, { $set: { imap: { uidValidity: '7', lastUid: 100, account: 'tavern.naptar@gmail.com@imap.gmail.com' }, at: new Date(0), lockUntil: new Date(0) }, $unset: { retryAfter: '' } });
  const old = { SMTP_HOST: process.env.SMTP_HOST, SMTP_USER: process.env.SMTP_USER, IMAP_HOST: process.env.IMAP_HOST };
  Object.assign(process.env, { SMTP_HOST: 'mail.dtank.hu', SMTP_USER: 'info@tavern.hu', IMAP_HOST: 'mail.dtank.hu' });
  try {
    const box = [
      mail(1, { from: 'vevo@example.com', fromName: 'Vevő', to: 'info@tavern.hu', subject: 'Első levél az új címre', body: 'Szia!' }),
      mail(2, { from: 'anna@example.com', fromName: 'Kiss Anna', to: `info+valasz-${TOKEN}@tavern.hu`, subject: 'Re: ETB', body: 'Az új címről is megjön.' }),
    ];
    box[0].envelope.messageId = '<csere1@teszt>'; box[1].envelope.messageId = '<csere2@teszt>';
    const res = await sync.syncMailbox(db, 'http://x', { minGapMs: 0, connect: async () => fakeImap(box), notify: null, log: async () => {} });
    assert.deepEqual(res, { stored: 2, replies: 1 }, 'a régi fiók 100-as UID-ja miatt nem marad ki semmi');
    assert.equal((await db.collection('message_threads').findOne({ token: TOKEN })).messages.at(-1).text, 'Az új címről is megjön.', 'a „+” cím a tavern.hu-n is a szálhoz talál');
    const st = await db.collection('settings').findOne({ _id: 'mailbox_sync' });
    assert.equal(st.imap.account, 'info@tavern.hu@mail.dtank.hu');
    assert.equal(st.imap.lastUid, 2);
    // a következő olvasás már folytatja (nem olvas újra mindent)
    await tick();
    box.push(mail(3, { from: 'vevo@example.com', fromName: 'Vevő', to: 'info@tavern.hu', subject: 'Második', body: 'Még egy.' }));
    box[2].envelope.messageId = '<csere3@teszt>';
    assert.deepEqual(await sync.syncMailbox(db, 'http://x', { minGapMs: 0, connect: async () => fakeImap(box), notify: null, log: async () => {} }), { stored: 1, replies: 0 });
  } finally {
    for (const [k, v] of Object.entries(old)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
});

test('átállás: a régi Gmail-fiók is olvasva; az addigi levelek „gmail” jelölést kapnak, a régi „+” címre jött válasz is a szálba kerül', async () => {
  await tick();
  await db.collection('settings').deleteOne({ _id: 'mailbox_sync' });
  await db.collection('inbox_mails').deleteMany({});
  // az átállás előtt beolvasott (Gmailes) levél, box nélkül
  await db.collection('inbox_mails').insertOne({ _id: '<regi@teszt>', uid: 50, subject: 'Régi levél', from: { address: 'x@example.com' }, date: new Date() });
  const keys = ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'SMTP_INFO_USER', 'SMTP_INFO_PASS', 'SMTP_OP_USER', 'SMTP_OP_PASS', 'IMAP_HOST'];
  const old = Object.fromEntries(keys.map(k => [k, process.env[k]]));
  Object.assign(process.env, { SMTP_HOST: 'mail.dtank.hu', IMAP_HOST: 'mail.dtank.hu', SMTP_USER: 'tavern.naptar@gmail.com', SMTP_PASS: 'gmail',
    SMTP_INFO_USER: 'info@tavern.hu', SMTP_INFO_PASS: 'info', SMTP_OP_USER: 'organized.play@tavern.hu', SMTP_OP_PASS: 'op' });
  try {
    const boxes = {
      info: [mail(1, { from: 'vevo@example.com', fromName: 'Vevő', to: 'info@tavern.hu', subject: 'Új címre', body: 'Szia!' })],
      op: [],
      gmail: [mail(60, { from: 'anna@example.com', fromName: 'Kiss Anna', to: `tavern.naptar+valasz-${TOKEN}@gmail.com`, subject: 'Re: ETB', body: 'A régi címre válaszoltam.' })],
    };
    boxes.info[0].envelope.messageId = '<uj-info@teszt>'; boxes.gmail[0].envelope.messageId = '<regi-valasz@teszt>';
    const used = [];
    const res = await sync.syncMailbox(db, 'http://x', { minGapMs: 0, notify: null, log: async () => {}, connect: async (box) => { used.push(box); return fakeImap(boxes[box]); } });
    assert.deepEqual(used, ['info', 'op', 'gmail']);
    assert.deepEqual(res, { stored: 2, replies: 1 });
    const byId = Object.fromEntries((await db.collection('inbox_mails').find().toArray()).map(m => [m._id, m]));
    assert.equal(byId['<regi@teszt>'].box, 'gmail', 'az átállás előtti levél a régi fiókhoz kötve');
    assert.equal(byId['<uj-info@teszt>'].box, undefined, 'az info@ levelei az alap fiókéi');
    assert.equal(byId['<regi-valasz@teszt>'].box, 'gmail');
    assert.equal((await db.collection('message_threads').findOne({ token: TOKEN })).messages.at(-1).text, 'A régi címre válaszoltam.');
    // a jelölés egyszeri: a később box nélkül tárolt (info@) levelek nem kapnak „gmail” jelölést
    await tick();
    boxes.info.push(mail(2, { from: 'vevo@example.com', fromName: 'Vevő', to: 'info@tavern.hu', subject: 'Még egy', body: '…' }));
    boxes.info[1].envelope.messageId = '<uj-info2@teszt>';
    await sync.syncMailbox(db, 'http://x', { minGapMs: 0, notify: null, log: async () => {}, connect: async (box) => fakeImap(boxes[box]) });
    const after = await db.collection('inbox_mails').find({ _id: { $in: ['<uj-info@teszt>', '<uj-info2@teszt>'] } }).toArray();
    assert.deepEqual(after.map(m => m.box), [undefined, undefined]);
  } finally {
    for (const [k, v] of Object.entries(old)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
});

test('a „***SPAM***” jelölésű levél bekerül „spam” jelöléssel, de nem megy róla értesítés', async () => {
  await tick();
  await db.collection('settings').deleteOne({ _id: 'mailbox_sync' });
  await db.collection('inbox_mails').deleteMany({});
  const box = [
    mail(1, { from: 'nyer@spam.example', fromName: 'Nyeremény', to: 'tavern.naptar@gmail.com', subject: '***SPAM*** Ön nyert!', body: 'Kattintson.' }),
  ];
  box[0].envelope.subject = '***SPAM*** Ön nyert!';
  const calls = [];
  const res = await sync.syncMailbox(db, 'http://x', { minGapMs: 0, connect: async () => fakeImap(box), notify: async (_db, x) => { calls.push(x); }, log: async () => {} });
  assert.deepEqual(res, { stored: 1, replies: 0 });
  const m = await db.collection('inbox_mails').findOne({});
  assert.equal(m.spam, true);
  assert.equal(calls.length, 0, 'a spamről nem szól a telefon');
});
