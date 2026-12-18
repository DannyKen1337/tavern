import { isHuf } from './money.js';

export const SHIPPING_TYPES = ['pickup', 'parcel_locker', 'home_delivery'];
export const SHOP_STORES = ['debrecen', 'jatekceh', 'miskolc'];
export const SHIPPING_LABELS = { pickup: 'Személyes átvétel a boltban', parcel_locker: 'Csomagautomata', home_delivery: 'Házhoz szállítás' };
const POINT_ID = /^[A-Za-z0-9_-]{1,40}$/;

const feeOf = (value) => {
  if (value == null || value === '') return null;
  const n = Number(value);
  return isHuf(n) ? n : null;
};

export function shippingMethods(env = process.env) {
  const lockerFee = feeOf(env.SHOP_PARCEL_LOCKER_FEE_HUF);
  const homeFee = feeOf(env.SHOP_HOME_DELIVERY_FEE_HUF);
  return {
    pickup: { type: 'pickup', label: SHIPPING_LABELS.pickup, feeHuf: 0, enabled: true },
    parcel_locker: { type: 'parcel_locker', label: SHIPPING_LABELS.parcel_locker, feeHuf: lockerFee ?? 0, enabled: env.SHOP_PARCEL_LOCKER === 'true' && lockerFee !== null },
    home_delivery: { type: 'home_delivery', label: SHIPPING_LABELS.home_delivery, feeHuf: homeFee ?? 0, enabled: env.SHOP_HOME_DELIVERY === 'true' && homeFee !== null },
  };
}

const productStoreList = (p) => (Array.isArray(p?.stores) ? p.stores.filter(s => SHOP_STORES.includes(s)) : []);
export const sellsInStore = (p, store) => { const list = productStoreList(p); return !list.length || list.includes(store); };

export function resolveShipping(input, products, env = process.env) {
  const type = String(input?.type ?? 'pickup');
  const method = shippingMethods(env)[type];
  if (!SHIPPING_TYPES.includes(type) || !method) return { error: 'Ismeretlen átvételi mód.', field: 'shipping' };
  if (!method.enabled) return { error: 'Ez az átvételi mód most nem választható.', field: 'shipping' };
  const store = String(input?.store ?? '');
  if (!SHOP_STORES.includes(store)) return { error: 'Válaszd ki, melyik boltban veszed át.', field: 'store' };
  const missing = products.find(p => !sellsInStore(p, store));
  if (missing) return { error: `A(z) „${missing.name}” ebben a boltban nem vehető át.`, field: 'store' };
  let pointId = null;
  if (type === 'parcel_locker') {
    pointId = String(input?.pointId ?? '').trim();
    if (!POINT_ID.test(pointId)) return { error: 'Válaszd ki a csomagautomatát.', field: 'pointId' };
  }
  return { shipping: { type, store, feeHuf: method.feeHuf, pointId, address: null } };
}
