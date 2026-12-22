import { escapeHtml, mailLayout } from '../mailLayout.js';
import { formatHuf } from './money.js';
import { storeDetails } from './storeDetails.js';
import { canManageOrder } from './orderAccess.js';
import { ORDERS } from './orders.js';

export function orderReadyMail(order) {
  const store = storeDetails(order.shipping?.store);
  const rows = (order.items || []).map(l => `<li><b>${escapeHtml(l.name)}</b> – ${l.quantity} db</li>`).join('');
  const where = store
    ? `<p style="margin:0 0 6px"><b>${escapeHtml(store.name)}</b><br>${escapeHtml(store.address)}</p><p style="margin:0 0 14px;color:#9a8a8c">Nyitvatartás: ${escapeHtml(store.hours)}</p>`
    : '';
  return {
    subject: `Átveheted a rendelésed (${order.orderNumber}) – Tavern`,
    html: mailLayout('Átveheted a rendelésed!', `
      <p>Kedves ${escapeHtml(order.customer?.name || 'Vásárlónk')}!</p>
      <p>Összekészítettük a rendelésed, nyitvatartási időben átveheted.</p>
      <ul>${rows}</ul>
      <p style="font-size:18px;color:#E5B15D"><b>Végösszeg: ${formatHuf(order.totalHuf)}</b> (már kifizetted)</p>
      ${where}
      <p>Átvételkor mondd be a rendelésszámot: <b>${escapeHtml(order.orderNumber)}</b>, vagy mutasd meg ezt a levelet.</p>
      <p style="color:#9a8a8c;font-size:14px">Ha kérdésed van, válaszolj erre a levélre.</p>
    `),
  };
}

export function readyProblem(user, order) {
  if (!order || !canManageOrder(user, order)) return { status: 404, error: 'Ismeretlen rendelés.' };
  if (order.status !== 'paid') return { status: 409, error: 'Csak kifizetett rendelésről lehet szólni, hogy átvehető.' };
  if (order.shipping?.type && order.shipping.type !== 'pickup') return { status: 409, error: 'Ez a rendelés nem személyes átvételre szól.' };
  if (order.handedOverAt) return { status: 409, error: 'Ezt a rendelést már átadtad.' };
  if (!order.customer?.email) return { status: 409, error: 'A rendeléshez nincs e-mail-cím.' };
  return null;
}

export async function markReadyForPickup(db, order, { send, now = new Date() }) {
  const orders = db.collection(ORDERS);
  const claimed = await orders.findOneAndUpdate(
    { _id: order._id, status: 'paid', readyEmailSentAt: { $in: [null] } },
    { $set: { readyEmailSentAt: now, readyForPickupAt: order.readyForPickupAt || now } },
    { returnDocument: 'before' },
  );
  if (!claimed) return { sent: false, already: true };
  try {
    await send(orderReadyMail(claimed));
  } catch (err) {
    await orders.updateOne({ _id: order._id, readyEmailSentAt: now }, { $set: { readyEmailSentAt: null } });
    return { sent: false, error: err };
  }
  return { sent: true };
}
