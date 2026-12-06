// E-mail küldés. Két mód (Vercel környezeti változók):
// 1) SMTP – a domainhez járó postafiókból (DTank, mail.dtank.hu):
//   SMTP_HOST  – pl. mail.dtank.hu
//   SMTP_PORT  – 465 (SSL, alapértelmezett) vagy 587
//   SMTP_INFO_USER / SMTP_INFO_PASS – a postafiók címe (info@tavern.hu) és jelszava (régi nevük: SMTP_USER / SMTP_PASS, az is megy)
//   IMAP_HOST  – a postafiók olvasásához (IMAP_PORT, alapból 993)
//   MAIL_FROM  – nem kötelező; alapból "Tavern Naptár <a postafiók címe>"
// 2) Resend (https://resend.com): RESEND_API_KEY + MAIL_FROM (a domaint a Resendben hitelesíteni kell). Ha mindkettő be
//    van állítva, a Resend megy. A szervezői üzenetekre jövő válaszok csak a Resend fogadó domainjével jutnak vissza a
//    rendszerbe a webhookon (lib/messages.js); SMTP módban a postafiók „+” címére (organized.play+valasz-<token>@tavern.hu),
//    és a rendszer IMAP-pal olvassa vissza (imapConfig, lib/mailboxSync.js).
// Két postafiók (2026-12-05, a felhasználó kérése): az alap („info”, pl. info@tavern.hu: előrendelés, „Írj nekünk”, asztalfoglalás,
// fiókügyek) a fenti SMTP_INFO_USER / SMTP_INFO_PASS / MAIL_FROM; a versenyeké („op”, pl. organized.play@tavern.hu: jelentkezés, várólista,
// prerelease, a jelentkezőknek írt üzenetek) SMTP_OP_USER / SMTP_OP_PASS / MAIL_FROM_OP, ugyanazon a szerveren (SMTP_HOST,
// IMAP_HOST). Ha az „op” nincs beállítva, minden az alapról megy. sendMail({ account: 'op' }); mindkettő olvasva (lib/mailboxSync.js).
//   APP_URL – az oldal címe a levelekben lévő linkekhez, pl. https://www.tavern.hu (beállítás nélkül a kérés címe)
// Élesben (2026-12-05 óta): a DTank (mail.dtank.hu) postafiókjai, SMTP_INFO_USER / SMTP_INFO_PASS (info@tavern.hu) és
// SMTP_OP_USER / SMTP_OP_PASS (organized.play@tavern.hu). A korábbi Gmail-fiók 2026-12-06-án kikerült (a felhasználó kérése):
// a régi levelei (box: 'gmail') megmaradnak a Beérkezett levelek között, a válasz rájuk az info@-ról megy.
// Ha egyik sincs beállítva, a rendszer e-mail nélkül működik tovább (a leiratkozás ilyenkor megerősítés nélküli).

import { isTestEnv, testMailTarget } from './testEnv.js';
import { htmlToText } from './mailText.js';

const resendOn = () => !!(process.env.RESEND_API_KEY && process.env.MAIL_FROM);
// Az alap (info) postafiók belépési adatai: SMTP_INFO_USER + SMTP_INFO_PASS, ha mindkettő be van állítva, különben a régi
// nevű SMTP_USER / SMTP_PASS.
export function infoLogin(env = process.env) {
  if (env.SMTP_INFO_USER && env.SMTP_INFO_PASS) return { user: env.SMTP_INFO_USER, pass: env.SMTP_INFO_PASS };
  return { user: env.SMTP_USER, pass: env.SMTP_PASS };
}
const smtpOn = () => { const { user, pass } = infoLogin(); return !!(process.env.SMTP_HOST && user && pass); };
// a tesztkörnyezetben mindig „van” levelezés: a levelek a teszt postafiókba kerülnek (lib/testMailbox.js)
export const isMailConfigured = () => isTestEnv() || resendOn() || smtpOn();

const opOn = () => !!(process.env.SMTP_OP_USER && process.env.SMTP_OP_PASS);
// A postafiók adatai: { key, user, pass, from }. Ismeretlen vagy be nem állított fióknál az alap.
export function mailAccount(key = 'info') {
  const env = process.env;
  if (key === 'op' && opOn()) return { key: 'op', user: env.SMTP_OP_USER, pass: env.SMTP_OP_PASS, from: env.MAIL_FROM_OP || `"Tavern Organized Play" <${env.SMTP_OP_USER}>` };
  const { user, pass } = infoLogin(env);
  return { key: 'info', user, pass, from: env.MAIL_FROM || `"Tavern Naptár" <${user}>` };
}
// A beállított postafiókok (az olvasáshoz)
export const mailAccounts = () => (opOn() ? ['info', 'op'] : ['info']);

// A postafiók olvasása (IMAP) a válaszokhoz és a Beérkezett levelekhez (lib/mailboxSync.js): SMTP-s küldésnél ugyanazzal
// a fiókkal: IMAP_HOST (és IMAP_PORT, alapból 993). Ismeretlen fióknál (pl. a régi 'gmail' levelei) az alap postafiók.
export function imapConfig(key = 'info') {
  // a tesztkörnyezet nem olvassa a valódi postafiókot
  if (isTestEnv() || resendOn() || !smtpOn()) return null;
  const host = process.env.IMAP_HOST;
  if (!host || (key === 'op' && !opOn())) return null;
  const { user, pass } = mailAccount(key);
  return { host, port: Number(process.env.IMAP_PORT) || 993, user, pass };
}

export const appUrl = (request) => (process.env.APP_URL || new URL(request.url).origin).replace(/\/$/, '');

// A levélsablon a lib/mailLayout.js-ben (a böngészőben is használható, pl. a levél előnézetéhez)
export { escapeHtml, mailLayout, mailButton } from './mailLayout.js';

// replyTo: a válaszcím (a szervezői üzeneteknél a rendszer saját fogadó címe, lib/messages.js); text: a sima szöveges változat
// fromName: a feladó megjelenő neve (a cím marad a rendszeré, pl. "Kata – Tavern" <info@tavern.hu>);
// A rendszer saját postafiókjai (2026-12-06, a felhasználó jelezte: az „Írj nekünk” üzenete az Elküldöttek között látszott):
// az ide küldött levél (pl. a weboldal kérdései, amiket a rendszer magának küld) a Beérkezett levelek között jelenik meg,
// ezért nem kerül az elküldöttek közé. A „+” címek (info+valami@) is a saját postafiókba mennek.
export function isOwnMailbox(to, env = process.env) {
  const base = (a) => String(a || '').trim().toLowerCase().replace(/^.*<([^<>]+)>.*$/, '$1').replace(/\+[^@]*@/, '@');
  const own = [env.SMTP_USER, env.SMTP_INFO_USER, env.SMTP_OP_USER, env.CONTACT_EMAIL, env.MAIL_FROM, env.MAIL_FROM_OP].filter(Boolean).map(base);
  const target = base(to);
  return !!target && own.includes(target);
}

// inReplyTo / references: a válaszlevél a postafiókokban az eredeti levél szálába kerül; account: melyik postafiókból ('info' | 'op';
// a régi, már kivett Gmail-fiók leveleire, box: 'gmail', az info@ válaszol)
// record: false – nem kerül az elküldött levelek közé (lib/sentMail.js; pl. a lemondó kódot tartalmazó levél);
// eventDate: az esemény időpontja a visszaigazolásoknál – a másolat az esemény után 2 héttel törlődik
export async function sendMail({ record = true, eventDate = null, ...mail }) {
  if (mail.account !== 'op') mail.account = 'info';
  // sima szöveges változat is mindig megy (a csak HTML-es levél könnyebben kerül a Spam mappába: lib/mailText.js)
  if (!mail.text && mail.html) mail.text = htmlToText(mail.html);
  const result = await deliverMail(mail);
  if (record && !isOwnMailbox(mail.to)) {
    const { recordSent } = await import('./sentMail.js');
    const from = resendOn() ? ((String(process.env.MAIL_FROM).match(/<([^<>]+)>/) || [])[1] || process.env.MAIL_FROM) : mailAccount(mail.account).user;
    await recordSent({ to: mail.to, subject: mail.subject, text: mail.text, from, fromName: mail.fromName, account: mailAccount(mail.account).key, eventDate });
  }
  return result;
}

async function deliverMail({ to, subject, html, text, replyTo, fromName, inReplyTo, references, account }) {
  // tesztkörnyezet: a teszt postafiókba (/teszt-posta); ha van TEST_MAIL_TO és levelezés, oda is (az eredeti címzett a tárgyban)
  if (isTestEnv()) {
    const { storeTestMail } = await import('./testMailbox.js');
    await storeTestMail({ to, subject, html, text });
    const t = testMailTarget(to, subject);
    if (!t || !(resendOn() || smtpOn())) return { skipped: true };
    ({ to, subject } = t);
  }
  if (!resendOn() && smtpOn()) return sendSmtp({ to, subject, html, text, replyTo, fromName, inReplyTo, references, account });
  const threadHeaders = { ...(inReplyTo && { 'In-Reply-To': inReplyTo }), ...(references && { References: references }) };
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: withName((account === 'op' && process.env.MAIL_FROM_OP) || process.env.MAIL_FROM, fromName), to: [to], subject, html, ...(text && { text }), ...(replyTo && { reply_to: replyTo }), ...(Object.keys(threadHeaders).length && { headers: threadHeaders }) }),
  });
  if (!res.ok) throw new Error(`E-mail küldés sikertelen (${res.status})`);
}

// A feladó címe megjelenő névvel: a cím a beállított feladóé marad, csak a név cserélődik
export function withName(from, name) {
  const clean = String(name || '').replace(/["<>\r\n\\]/g, '').trim().slice(0, 80);
  if (!clean) return from;
  const m = String(from || '').match(/<([^<>]+)>/);
  const address = m ? m[1] : String(from || '').trim();
  return `"${clean}" <${address}>`;
}

const transports = new Map(); // postafiókonként egy kapcsolat
async function sendSmtp({ to, subject, html, text, replyTo, fromName, inReplyTo, references, account }) {
  const acc = mailAccount(account);
  let transport = transports.get(acc.key);
  if (!transport) {
    const { default: nodemailer } = await import('nodemailer');
    const port = Number(process.env.SMTP_PORT) || 465;
    transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST, port, secure: port === 465,
      auth: { user: acc.user, pass: acc.pass },
      connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 20000,
      // csak a teszthez (helyi hamis SMTP-szerver): élesben akkor sem kapcsolja ki a tanúsítvány-ellenőrzést, ha véletlenül be van állítva
      ...(process.env.SMTP_INSECURE_TEST && process.env.NODE_ENV !== 'production' && { tls: { rejectUnauthorized: false }, ignoreTLS: true }),
    });
    transports.set(acc.key, transport);
  }
  const from = withName(acc.from, fromName);
  try {
    await transport.sendMail({ from, to, subject, html, ...(text && { text }), ...(replyTo && { replyTo }), ...(inReplyTo && { inReplyTo }), ...(references && { references }) });
  } catch (e) {
    transports.delete(acc.key); // a következő küldés új kapcsolattal próbálkozik
    throw new Error(`E-mail küldés sikertelen (${e.responseCode || e.code || 'SMTP'})`);
  }
}

