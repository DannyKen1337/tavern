export const QUICK_FIELDS = ['stock', 'isOpen', 'shopEnabled'];
export const QUICK_STOCK_MAX = 100000;

const ALL_STORES = ['debrecen', 'jatekceh', 'miskolc'];

export function sanitizeQuickEdit(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { error: 'Hiányzó adatok.' };
  const keys = Object.keys(input);
  const extra = keys.filter(k => !QUICK_FIELDS.includes(k));
  if (extra.length) return { error: 'Itt csak a készlet, a láthatóság és az online fizetés módosítható.', status: 400 };
  if (!keys.length) return { error: 'Nincs mit menteni.', status: 400 };
  const fields = {};
  if ('stock' in input) {
    const raw = input.stock;
    if (raw === null || raw === '') fields.stock = null;
    else {
      const n = Number(raw);
      if (!Number.isInteger(n) || n < 0 || n > QUICK_STOCK_MAX || typeof raw === 'boolean') return { error: `A készlet 0 és ${QUICK_STOCK_MAX} közötti egész szám lehet, vagy hagyd üresen.`, field: 'stock', status: 400 };
      fields.stock = n;
    }
  }
  for (const k of ['isOpen', 'shopEnabled']) {
    if (!(k in input)) continue;
    if (typeof input[k] !== 'boolean') return { error: 'Hibás kapcsolóérték.', field: k, status: 400 };
    fields[k] = input[k];
  }
  return { fields };
}

export function quickEditProblem(product, fields, { held = 0 } = {}) {
  if (fields.shopEnabled === true && !(Number.isInteger(product.price) && product.price > 0)) return { error: 'Online fizetéshez előbb add meg az árat a termék szerkesztésében.', field: 'shopEnabled', status: 409 };
  if (Number.isInteger(fields.stock) && fields.stock < held) return { error: `A készlet nem lehet kevesebb ${held} darabnál, mert ennyi már foglalva vagy előrendelve van.`, field: 'stock', status: 409 };
  return null;
}

export function canQuickEditStores(user, product) {
  if (!user) return false;
  if (user.role === 'owner') return true;
  if (user.role !== 'admin') return false;
  if (!Array.isArray(user.allowedStores)) return true;
  const sold = Array.isArray(product?.stores) && product.stores.length ? product.stores : ALL_STORES;
  return sold.some(s => user.allowedStores.includes(s));
}

const onOff = (v) => (v ? 'be' : 'ki');

export function quickEditLog(product, fields) {
  const parts = [];
  if ('stock' in fields) parts.push(`készlet: ${product.stock ?? 'korlátlan'} → ${fields.stock ?? 'korlátlan'}`);
  if ('isOpen' in fields) parts.push(`látszik: ${onOff(product.isOpen)} → ${onOff(fields.isOpen)}`);
  if ('shopEnabled' in fields) parts.push(`online fizetés: ${onOff(product.shopEnabled)} → ${onOff(fields.shopEnabled)}`);
  return `${product.name}: ${parts.join(', ')}`;
}
