import { randomBytes } from 'node:crypto';
import { ObjectId } from 'mongodb';
import { commitStock, releaseStock } from './stock.js';

export const ORDERS = 'orders';
export const ORDER_STATUSES = ['pending_payment', 'paid', 'expired', 'cancelled', 'refunded'];
export const RESERVATION_MINUTES = 30;
export const EXPIRY_GRACE_MINUTES = 10;
const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

let indexesReady = null;
export function ensureShopIndexes(db) {
  if (!indexesReady) {
    indexesReady = Promise.all([
      db.collection(ORDERS).createIndex({ orderNumber: 1 }, { unique: true, partialFilterExpression: { orderNumber: { $type: 'string' } } }),
      db.collection(ORDERS).createIndex({ stripeSessionId: 1 }, { unique: true, partialFilterExpression: { stripeSessionId: { $type: 'string' } } }),
      db.collection(ORDERS).createIndex({ status: 1, reservedUntil: 1 }),
      db.collection(ORDERS).createIndex({ 'shipping.store': 1, createdAt: -1 }),
      db.collection(ORDERS).createIndex({ accountId: 1, createdAt: -1 }, { partialFilterExpression: { accountId: { $type: 'string' } } }),
    ]).catch((err) => { indexesReady = null; throw err; });
  }
  return indexesReady;
}

export function newOrderNumber(now = new Date(), random = randomBytes) {
  const pad = (n) => String(n).padStart(2, '0');
  const day = `${String(now.getFullYear()).slice(2)}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
  const tail = [...random(5)].map(b => ALPHABET[b % ALPHABET.length]).join('');
  return `T${day}-${tail}`;
}

export async function createPendingOrder(db, { lines, shipping, customer, totalHuf, accountId = null, now = new Date(), random }) {
  const base = {
    items: lines.map(l => ({ productId: l.productId, name: l.name, unitPriceHuf: l.unitPriceHuf, quantity: l.quantity })),
    shipping: { type: shipping.type, store: shipping.store, feeHuf: shipping.feeHuf, pointId: shipping.pointId ?? null, address: shipping.address ?? null },
    customer: { name: customer.name, email: customer.email, phone: customer.phone ?? null, billingAddress: null },
    totalHuf,
    status: 'pending_payment',
    stripeSessionId: null,
    stripePaymentIntentId: null,
    billingoInvoiceId: null,
    billingoInvoiceUrl: null,
    invoiceState: 'waiting',
    reservedUntil: new Date(now.getTime() + RESERVATION_MINUTES * 60000),
    createdAt: now,
    paidAt: null,
    accountId: accountId ? String(accountId) : null,
  };
  for (let attempt = 0; attempt < 5; attempt++) {
    const doc = { ...base, orderNumber: newOrderNumber(now, random) };
    try {
      const { insertedId } = await db.collection(ORDERS).insertOne(doc);
      return { ...doc, _id: insertedId };
    } catch (err) {
      if (err?.code !== 11000 || attempt === 4) throw err;
    }
  }
  throw new Error('Nem sikerült rendelésszámot adni.');
}

export async function attachStripeSession(db, orderId, sessionId) {
  await db.collection(ORDERS).updateOne({ _id: new ObjectId(String(orderId)) }, { $set: { stripeSessionId: sessionId } });
}

export async function cancelPendingOrder(db, orderId, reason, now = new Date()) {
  const prev = await db.collection(ORDERS).findOneAndUpdate(
    { _id: new ObjectId(String(orderId)), status: 'pending_payment' },
    { $set: { status: 'cancelled', cancelledAt: now, cancelReason: reason } },
    { returnDocument: 'before' },
  );
  if (prev) await releaseStock(db, prev.items);
  return !!prev;
}

async function expireOrder(db, filter, now) {
  const prev = await db.collection(ORDERS).findOneAndUpdate(
    { ...filter, status: 'pending_payment' },
    { $set: { status: 'expired', expiredAt: now } },
    { returnDocument: 'before' },
  );
  if (prev) await releaseStock(db, prev.items);
  return prev;
}

export async function releaseExpiredReservations(db, { now = new Date(), graceMinutes = EXPIRY_GRACE_MINUTES } = {}) {
  const cutoff = new Date(now.getTime() - graceMinutes * 60000);
  const stale = await db.collection(ORDERS).find({ status: 'pending_payment', reservedUntil: { $lt: cutoff } }, { projection: { _id: 1 } }).limit(200).toArray();
  let released = 0;
  for (const { _id } of stale) if (await expireOrder(db, { _id }, now)) released++;
  return released;
}

const PAID_EVENTS = new Set(['checkout.session.completed', 'checkout.session.async_payment_succeeded']);

function findFilter(session) {
  const ids = [session?.metadata?.orderId, session?.client_reference_id].filter(id => ObjectId.isValid(String(id || '')) && String(id).length === 24);
  if (ids.length) return { _id: new ObjectId(String(ids[0])) };
  if (session?.id) return { stripeSessionId: String(session.id) };
  return null;
}

const addressOf = (a) => (a && typeof a === 'object'
  ? { country: String(a.country || ''), postalCode: String(a.postal_code || ''), city: String(a.city || ''), line1: String(a.line1 || ''), line2: String(a.line2 || '') }
  : null);

const safely = async (fn, logError, source, order) => {
  try { await fn(); } catch (err) { await logError?.(source, err, { orderNumber: order?.orderNumber }); }
};

export async function handleStripeEvent(db, event, deps = {}) {
  const { now = new Date(), logError, afterPaid, afterChange } = deps;
  const session = event?.data?.object;
  const filter = findFilter(session);
  if (!filter) return { action: 'ignored' };

  if (PAID_EVENTS.has(event.type)) {
    if (session.payment_status && session.payment_status !== 'paid' && session.payment_status !== 'no_payment_required') return { action: 'awaiting_payment' };
    const billing = addressOf(session.customer_details?.address);
    const shippingAddress = addressOf(session.collected_information?.shipping_details?.address || session.shipping_details?.address);
    const set = {
      status: 'paid',
      paidAt: now,
      invoiceState: 'pending',
      ...(session.id ? { stripeSessionId: String(session.id) } : {}),
      ...(session.payment_intent ? { stripePaymentIntentId: String(typeof session.payment_intent === 'object' ? session.payment_intent.id : session.payment_intent) } : {}),
      ...(billing ? { 'customer.billingAddress': billing } : {}),
      ...(session.customer_details?.name ? { 'customer.billingName': String(session.customer_details.name).slice(0, 200) } : {}),
    };
    const prev = await db.collection(ORDERS).findOneAndUpdate({ ...filter, status: { $in: ['pending_payment', 'expired'] } }, { $set: set }, { returnDocument: 'before' });
    if (!prev) return { action: 'already_processed' };
    if (shippingAddress && prev.shipping?.type === 'home_delivery') await db.collection(ORDERS).updateOne({ _id: prev._id }, { $set: { 'shipping.address': shippingAddress } });
    await commitStock(db, prev.items, { fromReservation: prev.status === 'pending_payment' });
    if (prev.status === 'expired') await logError?.('shop: fizetés lejárt foglalás után', new Error(`A(z) ${prev.orderNumber} rendelést a foglalás lejárta után fizették ki, a készletet ellenőrizni kell.`), { orderNumber: prev.orderNumber });
    const order = await db.collection(ORDERS).findOne({ _id: prev._id });
    await safely(() => afterChange?.(order), logError, 'shop: frissítés', order);
    await safely(() => afterPaid?.(order), logError, 'shop: fizetés utáni teendők', order);
    return { action: 'paid', orderId: String(prev._id) };
  }

  if (event.type === 'checkout.session.expired') {
    const prev = await expireOrder(db, filter, now);
    if (!prev) return { action: 'already_processed' };
    await safely(() => afterChange?.(prev), logError, 'shop: frissítés', prev);
    return { action: 'expired', orderId: String(prev._id) };
  }

  return { action: 'ignored' };
}
