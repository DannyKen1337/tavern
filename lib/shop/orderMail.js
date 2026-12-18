import { escapeHtml, mailLayout } from '../mailLayout.js';
import { SHIPPING_LABELS } from './shipping.js';

const STORE_LABELS = { debrecen: 'Tavern Debrecen', miskolc: 'Tavern Miskolc', jatekceh: 'JátékCéh' };
export const formatHuf = (n) => `${String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} Ft`;

export function orderPaidMail(order) {
  const rows = order.items.map(l => `<li><b>${escapeHtml(l.name)}</b> – ${l.quantity} db × ${formatHuf(l.unitPriceHuf)}</li>`).join('');
  const s = order.shipping || {};
  const where = s.type === 'pickup'
    ? `Átvétel: ${escapeHtml(STORE_LABELS[s.store] || s.store)}, személyesen. Ha megérkezett és átvehető, szólunk.`
    : `${escapeHtml(SHIPPING_LABELS[s.type] || 'Szállítás')}${s.feeHuf > 0 ? ` (${formatHuf(s.feeHuf)})` : ''}. Ha feladtuk, szólunk.`;
  return {
    subject: `Köszönjük a rendelésed! (${order.orderNumber}) – Tavern`,
    html: mailLayout('Köszönjük a rendelésed!', `
      <p>Kedves ${escapeHtml(order.customer?.name || '')}!</p>
      <p>Megkaptuk a fizetésed. A rendelésed száma: <b>${escapeHtml(order.orderNumber)}</b></p>
      <ul>${rows}</ul>
      <p style="font-size:18px;color:#E5B15D"><b>Végösszeg: ${formatHuf(order.totalHuf)}</b></p>
      <p>${where}</p>
      <p style="color:#9a8a8c;font-size:14px">A számlát külön levélben küldjük.</p>
    `),
  };
}
