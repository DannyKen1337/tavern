import { ObjectId } from 'mongodb';

const PRODUCTS = 'preorder_products';
const oid = (id) => new ObjectId(String(id));

const enoughStock = (needed) => ({
  $or: [
    { $eq: [{ $type: '$stock' }, 'missing'] },
    { $eq: ['$stock', null] },
    { $gte: ['$stock', { $add: [{ $ifNull: ['$reservedStock', 0] }, needed] }] },
  ],
});

export async function releaseStock(db, items) {
  for (const { productId, quantity } of items) {
    await db.collection(PRODUCTS).updateOne({ _id: oid(productId), reservedStock: { $gte: quantity } }, { $inc: { reservedStock: -quantity } });
  }
}

export async function reserveStock(db, items, { committed = new Map() } = {}) {
  const done = [];
  for (const item of items) {
    const needed = item.quantity + (committed.get(item.productId) || 0);
    const res = await db.collection(PRODUCTS).updateOne(
      { _id: oid(item.productId), $expr: enoughStock(needed) },
      { $inc: { reservedStock: item.quantity } },
    );
    if (res.modifiedCount !== 1) {
      await releaseStock(db, done);
      return { ok: false, productId: item.productId };
    }
    done.push(item);
  }
  return { ok: true };
}

export async function commitStock(db, items, { fromReservation = true } = {}) {
  for (const { productId, quantity } of items) {
    await db.collection(PRODUCTS).updateOne({ _id: oid(productId), stock: { $type: 'number' } }, { $inc: { stock: -quantity } });
    if (fromReservation) await db.collection(PRODUCTS).updateOne({ _id: oid(productId), reservedStock: { $gte: quantity } }, { $inc: { reservedStock: -quantity } });
  }
}

export const freeStock = (p, committed = 0) => (Number.isInteger(p?.stock) ? Math.max(0, p.stock - (p.reservedStock || 0) - committed) : null);
