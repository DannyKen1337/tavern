export const freeStock = (p, committed = 0) => (Number.isInteger(p?.stock) ? Math.max(0, p.stock - (p.reservedStock || 0) - committed) : null);

export const SHOP_FILTER = { isOpen: true, shopEnabled: true, price: { $gt: 0 } };
export const LOW_STOCK = 3;
export const CART_MAX_QTY = 10;

export function publicShopProduct(p, committed = 0) {
  return {
    id: String(p._id),
    name: String(p.name || ''),
    category: String(p.category || ''),
    description: String(p.description || ''),
    releaseDate: String(p.releaseDate || ''),
    price: p.price,
    kind: p.kind === 'stock' ? 'stock' : 'preorder',
    images: Array.isArray(p.images) ? p.images.filter(u => typeof u === 'string') : [],
    stores: Array.isArray(p.stores) ? p.stores : [],
    perPersonLimit: Number.isInteger(p.perPersonLimit) && p.perPersonLimit > 0 ? p.perPersonLimit : 0,
    free: freeStock(p, committed),
  };
}

export const maxForCart = (p) => Math.max(0, Math.min(CART_MAX_QTY, p.perPersonLimit || CART_MAX_QTY, p.free ?? CART_MAX_QTY));

export function availability(p) {
  if (p.free === 0) return { key: 'out', label: 'Elfogyott' };
  if (p.free !== null && p.free <= LOW_STOCK) return { key: 'low', label: `Már csak ${p.free} db` };
  return { key: 'ok', label: p.kind === 'stock' ? 'Készleten' : 'Előrendelhető' };
}

export function filterProducts(list, { game = '', store = '', inStock = false, preorder = false, sort = 'new' } = {}) {
  const out = list.filter(p => (!game || p.category === game)
    && (!store || !p.stores.length || p.stores.includes(store))
    && (!inStock || (p.kind === 'stock' && p.free !== 0))
    && (!preorder || p.kind === 'preorder'));
  if (sort === 'price-asc') out.sort((a, b) => a.price - b.price);
  if (sort === 'price-desc') out.sort((a, b) => b.price - a.price);
  return soldOutLast(out);
}

export const isSoldOut = (p) => p.free === 0;

export const soldOutLast = (list) => [...list].sort((a, b) => Number(isSoldOut(a)) - Number(isSoldOut(b)));

export function relatedProducts(list, product, limit = 4) {
  return soldOutLast(list.filter(p => p.id !== product.id && p.category && p.category === product.category)).slice(0, limit);
}

export function suggestedProducts(list, limit = 4) {
  return list.filter(p => !isSoldOut(p)).slice(0, limit);
}
