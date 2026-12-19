import { logSystemError } from '@/lib/systemLog';
import { isMailConfigured, sendMail } from '@/lib/mailer';
import { pushToStaff } from '@/lib/staffPush';
import { refreshPublic, TAG } from '@/lib/publicCache';
import { billingoAdapter } from '@/lib/billingo';
import { issueInvoiceForOrder } from './invoice.js';
import { orderPaidMail, formatHuf } from './orderMail.js';

const STORE_LABELS = { debrecen: 'Tavern Debrecen', miskolc: 'Tavern Miskolc', jatekceh: 'JátékCéh' };

export function shopEffects(db, { subject } = {}) {
  return {
    logError: logSystemError,
    afterChange: async () => { refreshPublic(TAG.elorendeles); },
    afterPaid: async (order) => {
      if (isMailConfigured() && order.customer?.email) {
        try { await sendMail({ to: order.customer.email, ...orderPaidMail(order) }); } catch (err) { await logSystemError('shop: visszaigazoló levél', err, { orderNumber: order.orderNumber }); }
      }
      await pushToStaff(db, {
        feature: 'orders',
        store: order.shipping?.store,
        subject,
        payload: { title: 'Új online rendelés', body: `${STORE_LABELS[order.shipping?.store] || ''}: ${order.orderNumber}, ${formatHuf(order.totalHuf)}`, url: '/admin/webshop?nezet=rendelesek', tag: `rendeles-${order.orderNumber}` },
      });
      await issueInvoiceForOrder(db, order._id, { billingo: billingoAdapter(), logError: logSystemError });
    },
  };
}
