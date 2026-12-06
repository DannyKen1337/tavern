// E-mail küldés. Két mód (Vercel környezeti változók):
// 1) SMTP – egy meglévő postafiókból (átmenetileg egy Gmail-fiókból, vagy a domainhez járó postafiókból):
//   SMTP_HOST  – pl. smtp.gmail.com
//   SMTP_PORT  – 465 (SSL, alapértelmezett) vagy 587
//   SMTP_USER  – a postafiók címe, pl. info@tavern.hu
//   SMTP_PASS  – a jelszava (Gmailnél alkalmazásjelszó: kétlépcsős azonosítás után a Google-fiókban hozható létre)
//   MAIL_FROM  – nem kötelező; alapból "Tavern Naptár <SMTP_USER>". Gmailnél a cím maradjon az SMTP_USER.
// 2) Resend (https://resend.com): RESEND_API_KEY + MAIL_FROM (a domaint a Resendben hitelesíteni kell). Ha mindkettő be
//    van állítva, a Resend megy. A szervezői üzenetekre jövő válaszok csak a Resend fogadó domainjével jutnak vissza a
//    rendszerbe a webhookon (lib/messages.js); SMTP módban a postafiók „+” címére (organized.play+valasz-<token>@tavern.hu),
//    és a rendszer IMAP-pal olvassa vissza (imapConfig, lib/mailboxSync.js).
// Két postafiók (2026-12-05, a felhasználó kérése): az alap („info”, pl. info@tavern.hu: előrendelés, „Írj nekünk”, asztalfoglalás,
// fiókügyek) a fenti SMTP_USER / SMTP_PASS / MAIL_FROM; a versenyeké („op”, pl. organized.play@tavern.hu: jelentkezés, várólista,
// prerelease, a jelentkezőknek írt üzenetek) SMTP_OP_USER / SMTP_OP_PASS / MAIL_FROM_OP, ugyanazon a szerveren (SMTP_HOST,
// IMAP_HOST). Ha az „op” nincs beállítva, minden az alapról megy. sendMail({ account: 'op' }); mindkettő olvasva (lib/mailboxSync.js).
//   APP_URL – az oldal címe a levelekben lévő linkekhez, pl. https://www.tavern.hu (beállítás nélkül a kérés címe)
// Élesben (2026-12-05 óta): a DTank (mail.dtank.hu) postafiókjai, SMTP_INFO_USER / SMTP_INFO_PASS (info@tavern.hu) és
// SMTP_OP_USER / SMTP_OP_PASS (organized.play@tavern.hu). A korábbi Gmail-fiók (SMTP_USER / SMTP_PASS) az átállás után
// még 30 napig (2027-01-04-ig, a felhasználó kérése) olvasva marad („gmail”, csak olvasás: a régi „+” címekre jövő válaszok
// és levelek miatt); utána az SMTP_USER / SMTP_PASS törlendő, és ez a rész is.
// Ha egyik sincs beállítva, a rendszer e-mail nélkül működik tovább (a leiratkozás ilyenkor megerősítés nélküli).

import { isTestEnv, testMailTarget } from './testEnv.js';
import { htmlToText } from './mailText.js';

const resendOn = () => !!(process.env.RESEND_API_KEY && process.env.MAIL_FROM);
// Az alap (info) postafiók belépési adatai. SMTP_INFO_USER + SMTP_INFO_PASS (2026-12-05, a felhasználó kérése): az
// info@tavern.hu jelszava előre beírható a Vercelbe, amíg élesben még a Gmail (SMTP_USER / SMTP_PASS) megy; csak akkor
// lép életbe, ha mindkettő be van állítva (az átálláskor: SMTP_INFO_USER, SMTP_HOST, IMAP_HOST).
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
  if (key === 'gmail' && legacyOn(env)) return { key: 'gmail', user: env.SMTP_USER, pass: env.SMTP_PASS, from: `"Tavern Naptár" <${env.SMTP_USER}>` };
  const { user, pass } = infoLogin(env);
  return { key: 'info', user, pass, from: env.MAIL_FROM || `"Tavern Naptár" <${user}>` };
}
// A korábbi Gmail-fiók csak olvasásra, amíg az info@ a saját változópárjával megy és a régi adatok még be vannak állítva
export const legacyOn = (env = process.env) => !!(env.SMTP_INFO_USER && env.SMTP_INFO_PASS && env.SMTP_USER && env.SMTP_PASS
  && env.SMTP_USER.trim().toLowerCase() !== env.SMTP_INFO_USER.trim().toLowerCase());
// A beállított postafiókok (az olvasáshoz)
export const mailAccounts = () => [...(opOn() ? ['info', 'op'] : ['info']), ...(legacyOn() ? ['gmail'] : [])];

// A postafiók olvasása (IMAP) a válaszokhoz és a Beérkezett levelekhez (lib/mailboxSync.js): SMTP-s küldésnél ugyanazzal
// a fiókkal. Gmailnél magától imap.gmail.com:993; más postafióknál IMAP_HOST (és IMAP_PORT, alapból 993) kell.
export function imapConfig(key = 'info') {
  // a tesztkörnyezet nem olvassa a valódi postafiókot
  if (isTestEnv() || resendOn() || !smtpOn()) return null;
  if (key === 'gmail') {
    if (!legacyOn()) return null;
    const { user, pass } = mailAccount('gmail');
    return { host: /@gmail\.com$/i.test(user) ? 'imap.gmail.com' : process.env.IMAP_HOST, port: 993, user, pass };
  }
  const host = process.env.IMAP_HOST || (/(^|\.)gmail\.com$/i.test(process.env.SMTP_HOST) ? 'imap.gmail.com' : '');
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
// a csak olvasott régi Gmail-fiókból nem megy levél: annak a leveleire az info@ válaszol)
// record: false – nem kerül az elküldött levelek közé (lib/sentMail.js; pl. a lemondó kódot tartalmazó levél);
// eventDate: az esemény időpontja a visszaigazolásoknál – a másolat az esemény után 2 héttel törlődik
export async function sendMail({ record = true, eventDate = null, ...mail }) {
  if (mail.account === 'gmail' || !mail.account) mail.account = 'info';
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

