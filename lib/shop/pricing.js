import { isHuf, STRIPE_MIN_HUF } from './money.js';

export const SHOP_MAX_ITEMS = 20;
export const SHOP_MAX_QUANTITY = 10;
const OBJECT_ID = /^[a-f0-9]{24}$/i;

export function normalizeCartItems(raw) {
  if (!Array.isArray(raw) || raw.length === 0) return { error: 'A kosár üres.', field: 'items' };
  if (raw.length > SHOP_MAX_ITEMS) return { error: `Egyszerre legfeljebb ${SHOP_MAX_ITEMS} féle terméket rendelhetsz.`, field: 'items' };
  const merged = new Map();
  for (const item of raw) {
    const productId = String(item?.productId ?? '').toLowerCase();
    const quantity = Number(item?.quantity);
    if (!OBJECT_ID.test(productId) || !Number.isInteger(quantity) || quantity < 1 || quantity > SHOP_MAX_QUANTITY) return { error: 'Hibás termék vagy darabszám.', field: 'items' };
    merged.set(productId, (merged.get(productId) || 0) + quantity);
  }
  for (const qty of merged.values()) if (qty > SHOP_MAX_QUANTITY) return { error: `Egy termékből legfeljebb ${SHOP_MAX_QUANTITY} darabot rendelhetsz.`, field: 'items' };
  return { items: [...merged].map(([productId, quantity]) => ({ productId, quantity })) };
}

export const purchasable = (p) => !!p && p.isOpen === true && p.shopEnabled === true && isHuf(p.price) && p.price > 0;

export function priceOrder(products, items, shipping) {
  const byId = new Map(products.map(p => [String(p._id), p]));
  const lines = [];
  for (const { productId, quantity } of items) {
    const p = byId.get(productId);
    if (!purchasable(p)) return { error: 'Valamelyik termék most nem rendelhető meg online. Frissítsd az oldalt, és próbáld újra.', field: 'items', productId };
    const limit = Number.isInteger(p.perPersonLimit) && p.perPersonLimit > 0 ? p.perPersonLimit : 0;
    if (limit && quantity > limit) return { error: `A(z) „${p.name}” termékből legfeljebb ${limit} darab rendelhető.`, field: 'items', productId };
    lines.push({ productId, name: String(p.name), unitPriceHuf: p.price, quantity });
  }
  const itemsTotalHuf = lines.reduce((sum, l) => sum + l.unitPriceHuf * l.quantity, 0);
  const feeHuf = shipping?.feeHuf ?? 0;
  const totalHuf = itemsTotalHuf + feeHuf;
  if (!isHuf(totalHuf)) return { error: 'A rendelés végösszege túl nagy.', field: 'items' };
  if (totalHuf < STRIPE_MIN_HUF) return { error: `Online legalább ${STRIPE_MIN_HUF} Ft értékben lehet fizetni.`, field: 'items' };
  return { lines, itemsTotalHuf, totalHuf };
}
