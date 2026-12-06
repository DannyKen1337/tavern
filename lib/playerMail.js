// A szervező értesítése e-mailben azoknak a játékosoknak, akik a fiókjukban e-mailes értesítést kértek (lib/playerPrefs.js).
// A push mellett fut (app/api/admin-broadcast: a push után). Minden levélben a leiratkozó link (/fiok/leiratkozas?t=…:
// belépés nélkül, egy gombbal kikapcsolja az e-maileket) és a beállítások linkje. A levelek nem kerülnek az „Elküldött”
// levelek közé (record: false). A tesztkörnyezetben a teszt postafiókba mennek (lib/mailer.js).
import { randomBytes } from 'node:crypto';
import { mailAudience } from './playerPrefs.js';
import { mailLayout, mailButton, escapeHtml } from './mailLayout.js';

export const MAIL_TOKEN_BYTES = 24;
export const newMailToken = () => randomBytes(MAIL_TOKEN_BYTES).toString('base64url');
export const validMailToken = (t) => typeof t === 'string' && /^[\w-]{20,100}$/.test(t);
export const BROADCAST_MAIL_MAX = 500; // egy értesítésből legfeljebb ennyi levél (a levelezés napi kerete miatt)

export function broadcastMail({ title, body, url }, { base, token }) {
  const link = `${base}${url || '/'}`;
  const off = `${base}/fiok/leiratkozas?t=${encodeURIComponent(token)}`;
  const html = mailLayout(title, `<p style="font-size:16px;line-height:1.6;white-space:pre-line">${escapeHtml(body)}</p>
${mailButton(link, 'Megnézem')}
<p style="font-size:12px;color:#9a9186;line-height:1.6;margin-bottom:0">Ezt a levelet azért kaptad, mert a Tavern-fiókodban e-mailes értesítést kértél.
<a href="${escapeHtml(`${base}/fiok`)}" style="color:#E5B15D">Beállítások</a> · <a href="${escapeHtml(off)}" style="color:#E5B15D">Leiratkozás az e-mailekről</a></p>`);
  return { subject: title, html, off };
}

// Kiküldés: a bolt, a játék és a téma szerint. send: a levélküldő (lib/mailer.js sendMail, a teszthez cserélhető).
// Visszaad: { sent, failed, skipped }
export async function sendBroadcastMails(db, item, { base, send, max = BROADCAST_MAIL_MAX } = {}) {
  let sent = 0, failed = 0, skipped = 0;
  const cursor = db.collection('player_accounts').find(mailAudience(item), { projection: { email: 1, mailToken: 1 } }).sort({ _id: 1 });
  for await (const acc of cursor) {
    if (sent + failed >= max) { skipped++; continue; }
    let token = acc.mailToken;
    if (!validMailToken(token)) {
      token = newMailToken();
      await db.collection('player_accounts').updateOne({ _id: acc._id }, { $set: { mailToken: token } });
    }
    const { subject, html } = broadcastMail(item, { base, token });
    try {
      await send({ to: acc.email, subject, html, record: false });
      sent++;
    } catch {
      failed++;
    }
  }
  return { sent, failed, skipped };
}
