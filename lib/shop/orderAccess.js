import { hasFeature, STORE_NAMES } from '../permissions.js';
import { ORDER_STATUSES } from './orders.js';

export const ORDER_STORES = Object.keys(STORE_NAMES);
export const INVOICE_FILTERS = ['missing', 'failed', 'issued'];
export const ORDER_VIEWS = ['todo', 'handed', 'waiting', 'closed'];
export const ORDERS_PAGE_SIZE = 25;

export const canSeeOrders = (user) => hasFeature(user, 'orders');

export function orderStoresFor(user) {
  if (!canSeeOrders(user)) return [];
  if (user.role === 'owner' || !Array.isArray(user.allowedStores)) return ORDER_STORES;
  return ORDER_STORES.filter(s => user.allowedStores.includes(s));
}

export const canManageOrder = (user, order) => !!order && orderStoresFor(user).includes(order.shipping?.store);

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function orderListFilter({ q = '', status = '', store = '', invoice = '', view = '' } = {}, stores) {
  const wanted = store ? (stores.includes(store) ? [store] : []) : stores;
  const filter = { 'shipping.store': { $in: wanted } };
  if (ORDER_STATUSES.includes(status)) filter.status = status;
  if (view === 'todo') Object.assign(filter, { status: 'paid', handedOverAt: { $in: [null] } });
  if (view === 'handed') Object.assign(filter, { status: 'paid', handedOverAt: { $type: 'date' } });
  if (view === 'waiting') filter.status = 'pending_payment';
  if (view === 'closed') filter.status = { $in: ['expired', 'cancelled', 'refunded'] };
  if (invoice === 'missing') Object.assign(filter, { status: 'paid', billingoInvoiceId: { $in: [null] } });
  if (invoice === 'failed') filter.invoiceState = 'failed';
  if (invoice === 'issued') filter.billingoInvoiceId = { $type: 'string' };
  const text = String(q).trim().slice(0, 100);
  if (text) {
    const rx = { $regex: escapeRegex(text), $options: 'i' };
    filter.$or = [{ orderNumber: rx }, { 'customer.name': rx }, { 'customer.email': rx }];
  }
  return filter;
}

export function parseListQuery(params) {
  const page = Math.max(1, Math.min(1000, Number.parseInt(params.get('page') || '1', 10) || 1));
  return {
    q: params.get('q') || '',
    status: params.get('status') || '',
    store: params.get('store') || '',
    invoice: INVOICE_FILTERS.includes(params.get('invoice')) ? params.get('invoice') : '',
    view: ORDER_VIEWS.includes(params.get('view')) ? params.get('view') : '',
    page,
  };
}

export const invoiceMissing = (o) => o?.status === 'paid' && !o.billingoInvoiceId;

export function adminOrder(o) {
  return {
    id: String(o._id),
    orderNumber: o.orderNumber,
    createdAt: o.createdAt,
    paidAt: o.paidAt || null,
    handedOverAt: o.handedOverAt || null,
    handedOverBy: o.handedOverBy || '',
    readyForPickupAt: o.readyForPickupAt || null,
    readyEmailSentAt: o.readyEmailSentAt || null,
    status: o.status,
    totalHuf: o.totalHuf,
    items: (o.items || []).map(l => ({ productId: l.productId, name: l.name, unitPriceHuf: l.unitPriceHuf, quantity: l.quantity })),
    shipping: { type: o.shipping?.type, store: o.shipping?.store, feeHuf: o.shipping?.feeHuf || 0, pointId: o.shipping?.pointId || null, address: o.shipping?.address || null },
    customer: { name: o.customer?.name || '', email: o.customer?.email || '', phone: o.customer?.phone || '', billingName: o.customer?.billingName || '', billingAddress: o.customer?.billingAddress || null },
    stripeSessionId: o.stripeSessionId || null,
    stripePaymentIntentId: o.stripePaymentIntentId || null,
    billingoInvoiceId: o.billingoInvoiceId || null,
    billingoInvoiceUrl: o.billingoInvoiceUrl || null,
    invoiceState: o.invoiceState || null,
    invoiceError: o.invoiceError || null,
    invoiceMissing: invoiceMissing(o),
  };
}
