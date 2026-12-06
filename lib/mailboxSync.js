// A rendszer postafiókjának (IMAP, pl. Gmail) olvasása. Akkor él, ha a küldés SMTP-vel megy és van IMAP (lib/mailer.js
// imapConfig: Gmailnél magától imap.gmail.com, ugyanazzal az alkalmazásjelszóval), és nincs beállítva a Resend fogadó
// domainje (MAIL_REPLY_DOMAIN – akkor a webhook hozza a válaszokat).
// 1) Minden beérkezett levél bekerül az inbox_mails gyűjteménybe: ezt látja a „Beérkezett levelek” joggal rendelkező
//    (/admin/levelek, app/api/inbox). { _id: Message-ID, uid, from, to, subject, date, text, attachments (lib/mailAttachments.js), tooBig, threadId? }
// 2) A szervezői üzenetek „+” címére jött levél a szál válasza is: bekerül a szálba, olvasatlan lesz, az írója értesítést
//    kap (mint a Resend webhooknál) – ezt továbbra is csak a szál írója és a tulajdonos látja az Üzeneteknél.
// Nincs időzítve: az admin oldalak betöltésekor / frissítésekor fut a háttérben (after), legfeljebb percenként egyszer,
// zárolással (egyszerre csak egy).
import { mailboxOn, connectImap } from '@/lib/imapClient';
import { readMailbox } from '@/lib/mailboxRead';
import { THREADS, appendIncoming, notifyWriter } from '@/lib/messages';
import { logSystemError } from '@/lib/systemLog';
import { pushToStaff } from '@/lib/staffPush';
import { attachmentStore } from '@/lib/attachmentStore';
import { saveMissing } from '@/lib/mailAttachments';
import { mailAccounts, imapConfig } from '@/lib/mailer';
import { createHash } from 'node:crypto';

// A beállított belépési adatok ujjlenyomata (2026-12-06, a felhasználó kérése: jelszócsere után ne kelljen 30 percet várni):
// a hibás jelszó utáni szünet csak addig tart, amíg a belépési adatok ugyanazok; ha a Vercelben új jelszót írnak be
// (újratelepítés után), azonnal újra próbál. Csak a kivonat kerül az adatbázisba, a jelszó nem.
export const credentialKey = () => createHash('sha256').update(JSON.stringify(mailAccounts().map(b => { const c = imapConfig(b); return c ? [c.user, c.pass, c.host] : null; }))).digest('hex').slice(0, 16);

export const INBOX = 'inbox_mails';
const STATE = 'mailbox_sync';

export { mailboxOn, connectImap };

// A legutóbbi olvasás állapota (a Beérkezett levelek oldalnak): { on, at, error }
export async function mailboxStatus(db) {
  const st = await db.collection('settings').findOne({ _id: STATE });
  return { on: mailboxOn(), at: st?.at && st.at.getTime() > 0 ? st.at : null, error: st?.error || null };
}

// Hibák (2026-11-30): az átmeneti hálózati hiba (időtúllépés, megszakadt kapcsolat) a következő futással magától
// rendeződik, ezért csak akkor kerül a szerverhibák közé és a Beérkezett levelek oldalra, ha legalább 3-szor jön
// egymás után (failCount). Hibás jelszónál (a Gmail elutasítja a belépést) azonnal látszik, és 30 percig nem próbálkozik
// újra (retryAfter), hogy a sok hibás belépés miatt a Google ne jelölje gyanúsnak a fiókot.
const TRANSIENT = /timeout|timed out|ETIMEDOUT|ECONNRESET|ECONNREFUSED|EPIPE|ENOTFOUND|EAI_AGAIN|socket|Connection not available|closed/i;
const AUTH = /AUTHENTICATIONFAILED|Invalid credentials|authentication failed|Username and Password not accepted|\bLOGIN\b.*fail/i;
export const isTransientMailError = (e) => !AUTH.test(`${e?.responseText || ''} ${e?.serverResponseCode || ''} ${e?.message || ''}`) && TRANSIENT.test(`${e?.code || ''} ${e?.message || ''} ${e?.responseText || ''}`);
export const isAuthMailError = (e) => e?.authenticationFailed === true || AUTH.test(`${e?.responseText || ''} ${e?.serverResponseCode || ''} ${e?.message || ''}`);
const SHOW_AFTER = 3;

// Melyik postafiók olvasása tart ott, ahol az állapot mondja (2026-12-05, átállás a Gmailről a tavern.hu postafiókjaira):
// más fióknál az előző fiók UID-jai nem érvényesek (azonos UIDVALIDITY mellett levelek maradnának ki), ezért elölről
// (az utolsó 14 nap) olvas. Az állapot: { uidValidity, lastUid, account }.
const accountOf = (cfg) => (cfg ? `${cfg.user}@${cfg.host}`.toLowerCase() : null);

// connect(fiók): a teszthez cserélhető (alapból ImapFlow a beállított postafiókkal); log: a szerverhibák naplója.
// Két postafióknál (lib/mailer.js mailAccounts) egymás után mindkettő; az alapé az imap, a többié az imapBoxes.<fiók> állapot.
export async function syncMailbox(db, appUrl, { minGapMs = 60000, connect = connectImap, authBackoffMs = 30 * 60 * 1000, log = logSystemError, notify = pushToStaff, store = attachmentStore() } = {}) {
  if (!mailboxOn()) return { skipped: 'nincs beállítva' };
  const settings = db.collection('settings');
  const now = new Date();
  await settings.updateOne({ _id: STATE }, { $setOnInsert: { at: new Date(0), lockUntil: new Date(0) } }, { upsert: true });
  const st = await settings.findOneAndUpdate(
    { _id: STATE, lockUntil: { $lt: now }, at: { $lt: new Date(now.getTime() - minGapMs) }, $or: [{ retryAfter: { $exists: false } }, { retryAfter: { $lt: now } }, { authKey: { $ne: credentialKey() } }] },
    { $set: { lockUntil: new Date(now.getTime() + 90000) } },
  );
  if (!st) return { skipped: 'nemrég futott / épp fut' };

  let client = null;
  let stored = 0; let replies = 0; let newMails = 0;
  let current = null; // a hibaüzenetben a fiók címe (2026-12-06: több postafióknál látszódjon, melyiknél a hiba)
  try {
    const boxes = mailAccounts();
    // Átállás a Gmailről (2026-12-05): az első futáskor az addig beolvasott levelek (mind a Gmail-fiókból jöttek, box nélkül)
    // „gmail” jelölést kapnak, hogy a mellékleteiket és a válaszadást a régi fiókhoz kössük, ne az info@ postafiókhoz
    if (boxes.includes('gmail') && !st.legacyTagged) {
      await db.collection(INBOX).updateMany({ box: { $exists: false } }, { $set: { box: 'gmail' } });
      await settings.updateOne({ _id: STATE }, { $set: { legacyTagged: true } });
    }
    for (const box of boxes) {
      current = box;
      client = await connect(box);
      const key = box === 'info' ? 'imap' : `imapBoxes.${box}`;
      const account = accountOf(imapConfig(box));
      const saved = box === 'info' ? st.imap : st.imapBoxes?.[box];
      const { mails, state: read } = await readMailbox(client, saved && saved.account === account ? saved : null);
      const state = { ...read, account };
      for (const m of mails) {
        const thread = m.token ? await db.collection(THREADS).findOne({ token: m.token }) : null;
        const { id, replyText, ...rest } = m;
        delete rest.token;
        const res = await db.collection(INBOX).updateOne({ _id: id }, { $setOnInsert: { ...rest, ...(box !== 'info' && { box }), ...(thread && { threadId: String(thread._id) }), storedAt: new Date() } }, { upsert: true });
        if (res.upsertedCount) { stored += 1; if (!thread && !rest.spam) newMails += 1; } // a spamről nem szól (lib/mailboxRead.js)
        if (thread && await appendIncoming(db, thread, { text: replyText, emailId: id })) {
          replies += 1;
          await notifyWriter(db, thread, appUrl);
        }
      }
      await settings.updateOne({ _id: STATE }, { $set: { [key]: state } });
      // a mellékletek mentése a zárt tárhelyre, kis adagokban; ha nem sikerül, a következő futás vagy a megnyitás pótolja
      if (store) await saveMissing(db, INBOX, client, store, { box }).catch((err) => (isTransientMailError(err) ? null : log('levél mellékletének mentése', err)));
      await client.logout().catch(() => {});
      client = null;
    }
    await settings.updateOne({ _id: STATE }, { $set: { at: now, lockUntil: new Date(0), error: null, failCount: 0 }, $unset: { retryAfter: '' } });
    // telefonos értesítés a „Beérkezett levelek” joggal rendelkezőknek (lib/staffPush.js; a szál válaszai külön: notifyWriter)
    if (newMails && notify) await notify(db, { feature: 'mailbox', subject: appUrl, payload: { title: newMails === 1 ? 'Új levél érkezett' : `${newMails} új levél érkezett`, body: 'Nyisd meg a Beérkezett leveleket.', url: '/admin/levelek', tag: 'level' } }).catch(() => {});
    return { stored, replies };
  } catch (error) {
    const raw = String(error?.responseText || error?.message || error).slice(0, 300);
    const who = current && mailAccounts().length > 1 ? imapConfig(current)?.user : null;
    const msg = who ? `${who}: ${raw}` : raw;
    const failCount = (st.failCount || 0) + 1;
    const auth = isAuthMailError(error);
    const show = auth || !isTransientMailError(error) || failCount >= SHOW_AFTER;
    await settings.updateOne({ _id: STATE }, { $set: {
      at: now, lockUntil: new Date(0), failCount,
      ...(show ? { error: msg } : {}),
      ...(auth && authBackoffMs > 0 ? { retryAfter: new Date(now.getTime() + authBackoffMs), authKey: credentialKey() } : {}),
    } });
    // az átmeneti hibából csak a 3. egymás utáni kerül a naplóba (utána minden 30.), hogy ne töltse tele
    if (show && (auth || !isTransientMailError(error) || failCount === SHOW_AFTER || failCount % 30 === 0)) {
      await log('postafiók olvasása', error, { failCount, ...(auth && { szunet: `${Math.round(authBackoffMs / 60000)} perc` }) });
    }
    return { error: msg, failCount, ...(auth && { retryAfter: authBackoffMs }) };
  } finally {
    if (client) await client.logout().catch(() => {});
  }
}
