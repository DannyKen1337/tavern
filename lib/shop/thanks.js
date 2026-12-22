import { timingSafeEqual } from 'node:crypto';
import { storeDetails } from './storeDetails.js';

export const ORDER_NUMBER_RE = /^T\d{6}-[2-9A-Z]{5}$/;
const SESSION_RE = /^cs_[A-Za-z0-9_]{8,250}$/;

export function parseThanksQuery(query = {}) {
  const pick = (v) => (typeof v === 'string' ? v : Array.isArray(v) ? String(v[0] ?? '') : '');
  const number = pick(query.rendeles);
  const sessionId = pick(query.session_id);
  return {
    number: ORDER_NUMBER_RE.test(number) ? number : null,
    sessionId: SESSION_RE.test(sessionId) ? sessionId : null,
    cancelled: pick(query.megszakitva) === '1',
  };
}

const sameText = (a, b) => {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
};

export function canViewOrder(order, { sessionId = null, accountId = null } = {}) {
  if (!order) return false;
  if (sessionId && typeof order.stripeSessionId === 'string' && sameText(sessionId, order.stripeSessionId)) return true;
  if (accountId && typeof order.accountId === 'string' && order.accountId && sameText(String(accountId), order.accountId)) return true;
  return false;
}

export function pickupNotes(items) {
  const notes = [];
  if (items.some(l => l.kind === 'stock')) notes.push({ kind: 'stock', text: 'Készleten lévő termék: már a következő nyitvatartási időben átveheted. Ha összekészítettük, e-mailben is szólunk.' });
  const pre = items.filter(l => l.kind === 'preorder');
  if (pre.length) {
    const dates = [...new Set(pre.map(l => l.releaseDate).filter(Boolean))];
    notes.push({ kind: 'preorder', text: `Előrendelt termék: a megjelenés után veheted át${dates.length ? ` (várható megjelenés: ${dates.join(', ')})` : ''}. Amikor megérkezett és összekészítettük, e-mailben szólunk.` });
  }
  return notes;
}

export function thanksSummary(order, products = []) {
  const byId = new Map(products.map(p => [String(p._id), p]));
  const items = (order.items || []).map(l => {
    const p = byId.get(String(l.productId));
    return {
      productId: String(l.productId),
      name: String(l.name || ''),
      quantity: l.quantity,
      unitPriceHuf: l.unitPriceHuf,
      lineHuf: l.unitPriceHuf * l.quantity,
      kind: p?.kind === 'stock' ? 'stock' : 'preorder',
      releaseDate: p?.releaseDate ? String(p.releaseDate) : '',
      image: Array.isArray(p?.images) && typeof p.images[0] === 'string' ? p.images[0] : null,
    };
  });
  const feeHuf = order.shipping?.feeHuf || 0;
  return {
    orderNumber: order.orderNumber,
    status: order.status,
    items,
    feeHuf,
    subtotalHuf: (order.totalHuf || 0) - feeHuf,
    totalHuf: order.totalHuf || 0,
    store: storeDetails(order.shipping?.store),
    pickup: pickupNotes(items),
  };
}
