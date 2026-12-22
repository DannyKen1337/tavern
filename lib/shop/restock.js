import { ObjectId } from 'mongodb';
import { escapeHtml, mailButton, mailLayout } from '../mailLayout.js';
import { ARRIVAL_DAILY_MAX } from '../arrivalMail.js';
import { freeStock, SHOP_FILTER } from './catalogView.js';
import { formatHuf } from './money.js';
import { productHref } from './slug.js';

export const RESTOCK = 'restock_requests';
export const RESTOCK_KEEP_DAYS = 180;
export const RESTOCK_IP_LIMIT = 20;
export const RESTOCK_EMAIL_LIMIT = 10;
const DAY = 24 * 3600 * 1000;

let ready = null;
export function ensureRestockIndexes(db) {
  if (!ready) {
    ready = Promise.all([
      db.collection(RESTOCK).createIndex({ productId: 1, email: 1 }, { unique: true }),
      db.collection(RESTOCK).createIndex({ createdAt: 1 }, { expireAfterSeconds: RESTOCK_KEEP_DAYS * 24 * 3600 }),
    ]).catch((err) => { ready = null; throw err; });
  }
  return ready;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function sanitizeRestock(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: 'Hiányzó adatok.' };
  const productId = String(body.productId ?? '');
  const email = String(body.email ?? '').trim().toLowerCase();
  if (!ObjectId.isValid(productId) || productId.length !== 24) return { error: 'Ismeretlen termék.', field: 'productId' };
  if (!email || email.length > 200 || !EMAIL_RE.test(email)) return { error: 'Érvényes e-mail-címet adj meg.', field: 'email' };
  return { productId, email };
}

export const isOutOfStock = (product, committed = 0) => freeStock(product, committed) === 0;

export async function saveRestockRequest(db, { productId, email, accountId = null, now = new Date() }) {
  await ensureRestockIndexes(db);
  const res = await db.collection(RESTOCK).updateOne(
    { productId, email },
    { $setOnInsert: { productId, email, accountId: accountId ? String(accountId) : null, createdAt: now } },
    { upsert: true },
  );
  return { created: res.upsertedCount === 1 };
}

export function restockMail(product, siteUrl) {
  const href = `${String(siteUrl || '').replace(/\/$/, '')}${productHref({ ...product, id: String(product._id) })}`;
  return {
    subject: `Újra kapható: ${product.name} – Tavern`,
    html: mailLayout('Újra kapható!', `
      <p>Szia!</p>
      <p>Újra rendelhető a termék, amire feliratkoztál: <b>${escapeHtml(product.name)}</b> (${formatHuf(product.price)}).</p>
      <p>Amíg van készlet, megrendelheted a webshopban, és átveheted a boltban.</p>
      ${mailButton(href, 'Megnézem a webshopban')}
      <p style="color:#9a8a8c;font-size:14px">Ezt a levelet egyszer küldjük, utána töröljük a feliratkozásod.</p>
    `),
  };
}

export async function notifyRestock(db, productId, { send, siteUrl, committed = 0, now = new Date() }) {
  const product = await db.collection('preorder_products').findOne({ _id: new ObjectId(String(productId)), ...SHOP_FILTER });
  if (!product || !(freeStock(product, committed) > 0)) return { sent: 0, reason: 'not_available' };
  const sentToday = await db.collection('rate_limits').countDocuments({ key: 'arrival-mail', at: { $gte: new Date(now.getTime() - DAY) } });
  const room = Math.max(0, ARRIVAL_DAILY_MAX - sentToday);
  if (!room) return { sent: 0, reason: 'daily_limit' };
  const waiting = await db.collection(RESTOCK).find({ productId: String(product._id) }).sort({ createdAt: 1 }).limit(room).toArray();
  const mail = restockMail(product, siteUrl);
  let sent = 0;
  for (const r of waiting) {
    const claimed = await db.collection(RESTOCK).findOneAndDelete({ _id: r._id });
    if (!claimed) continue;
    try {
      await send({ to: r.email, ...mail });
      await db.collection('rate_limits').insertOne({ key: 'arrival-mail', at: new Date() });
      sent++;
    } catch {
      await db.collection(RESTOCK).insertOne(claimed).catch(() => {});
    }
  }
  return { sent };
}
