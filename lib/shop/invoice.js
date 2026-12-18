import { ObjectId } from 'mongodb';
import { ORDERS } from './orders.js';

export const INVOICE_LOCK_MINUTES = 5;

export async function issueInvoiceForOrder(db, orderId, { billingo, logError, now = new Date() }) {
  const _id = new ObjectId(String(orderId));
  const orders = db.collection(ORDERS);
  const current = await orders.findOne({ _id });
  if (!current) return { ok: false, code: 'not_found' };
  if (current.status !== 'paid') return { ok: false, code: 'not_paid' };
  if (current.billingoInvoiceId) return { ok: false, code: 'already_issued', invoiceId: current.billingoInvoiceId };
  if (!billingo.isConfigured()) {
    await orders.updateOne({ _id, billingoInvoiceId: { $in: [null] }, invoiceState: { $ne: 'issuing' } }, { $set: { invoiceState: 'not_configured' } });
    console.warn(`Billingo: a számlázás nincs beállítva, a(z) ${current.orderNumber} rendelés számla nélkül maradt.`);
    return { ok: false, code: 'not_configured' };
  }
  const stale = new Date(now.getTime() - INVOICE_LOCK_MINUTES * 60000);
  const order = await orders.findOneAndUpdate(
    { _id, status: 'paid', billingoInvoiceId: { $in: [null] }, $or: [{ invoiceState: { $ne: 'issuing' } }, { invoiceLockAt: { $lt: stale } }] },
    { $set: { invoiceState: 'issuing', invoiceLockAt: now } },
    { returnDocument: 'after' },
  );
  if (!order) return { ok: false, code: 'in_progress' };
  try {
    const invoice = await billingo.createPaidInvoice(order);
    await orders.updateOne({ _id }, { $set: { billingoInvoiceId: invoice.id, billingoInvoiceUrl: invoice.url || null, invoiceState: 'issued', invoicedAt: new Date() }, $unset: { invoiceLockAt: '', invoiceError: '' } });
    return { ok: true, invoiceId: invoice.id, invoiceUrl: invoice.url || null };
  } catch (err) {
    const message = String(err?.message || err).slice(0, 300);
    await orders.updateOne({ _id }, { $set: { invoiceState: 'failed', invoiceError: message, invoiceFailedAt: new Date() }, $unset: { invoiceLockAt: '' } });
    await logError?.('billingo', err, { orderNumber: order.orderNumber });
    return { ok: false, code: 'failed', error: message };
  }
}
