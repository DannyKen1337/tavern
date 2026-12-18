import { issueInvoiceForOrder } from './invoice.js';

const MESSAGES = {
  not_configured: [503, 'A Billingo kulcs még nincs beállítva, ezért most nem lehet számlát kiállítani.'],
  not_paid: [409, 'Csak kifizetett rendeléshez lehet számlát kiállítani.'],
  already_issued: [409, 'Ehhez a rendeléshez már van számla.'],
  in_progress: [409, 'A számla kiállítása éppen folyamatban van. Várj egy kicsit, és frissítsd az oldalt.'],
  not_found: [404, 'Ismeretlen rendelés.'],
};

export async function retryInvoice(db, order, { billingo, logError, adminName, now = new Date() }) {
  if (order.status !== 'paid') return { ok: false, code: 'not_paid', status: MESSAGES.not_paid[0], error: MESSAGES.not_paid[1] };
  if (order.billingoInvoiceId) return { ok: false, code: 'already_issued', status: MESSAGES.already_issued[0], error: MESSAGES.already_issued[1] };
  if (!billingo.isConfigured()) return { ok: false, code: 'not_configured', status: MESSAGES.not_configured[0], error: MESSAGES.not_configured[1] };
  const result = await issueInvoiceForOrder(db, order._id, { billingo, logError, now });
  if (result.ok) {
    await db.collection('audit_logs').insertOne({ adminName: adminName || 'Rendszer', action: 'Számla újrapróbálása', details: `${order.orderNumber}: a Billingo kiállította a számlát (${result.invoiceId}).`, date: now });
    return result;
  }
  if (result.code === 'failed') return { ok: false, code: 'failed', status: 502, error: `A Billingo nem állította ki a számlát: ${result.error}` };
  const [status, error] = MESSAGES[result.code] || [500, 'A számla újrapróbálása most nem sikerült.'];
  return { ok: false, code: result.code, status, error };
}
