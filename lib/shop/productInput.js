import { hasFeature } from '../permissions.js';
import { isOwnProductImage, PRODUCT_IMAGES_MAX } from './productImages.js';

export const PRODUCT_KINDS = ['preorder', 'stock'];
export const WEIGHT_MAX_GRAMS = 100000;
export const DIMENSION_MAX_CM = 300;

export const canUploadProductImages = (user) => hasFeature(user, 'preorders') || hasFeature(user, 'orders');

const blank = (v) => v === null || v === undefined || String(v).trim() === '';
const intIn = (v, min, max) => { const n = Number(v); return Number.isInteger(n) && n >= min && n <= max ? n : null; };

export function sanitizeShopFields(input, { token } = {}) {
  const kind = input?.kind == null || input.kind === '' ? 'preorder' : String(input.kind);
  if (!PRODUCT_KINDS.includes(kind)) return { error: 'A termék típusa előrendelés vagy készletről lehet.' };
  const shopEnabled = input?.shopEnabled === true;
  const isOpen = input?.isOpen === undefined ? undefined : input.isOpen === true;

  const rawImages = input?.images == null ? [] : input.images;
  if (!Array.isArray(rawImages)) return { error: 'Hibás képlista.' };
  const images = [...new Set(rawImages.map(String))];
  if (images.length > PRODUCT_IMAGES_MAX) return { error: `Legfeljebb ${PRODUCT_IMAGES_MAX} képet adhatsz meg.` };
  if (images.some(u => !isOwnProductImage(u, token))) return { error: 'Csak az itt feltöltött képek menthetők.' };

  let weightGrams = null;
  if (!blank(input?.weightGrams)) {
    weightGrams = intIn(input.weightGrams, 1, WEIGHT_MAX_GRAMS);
    if (weightGrams === null) return { error: `A súly 1 és ${WEIGHT_MAX_GRAMS} gramm közötti egész szám lehet, vagy hagyd üresen.` };
  }

  const d = input?.dimensions || {};
  const keys = ['lengthCm', 'widthCm', 'heightCm'];
  const given = keys.filter(k => !blank(d[k]));
  let dimensions = null;
  if (given.length && given.length < 3) return { error: 'A méretnél mindhárom értéket add meg (hossz, szélesség, magasság), vagy hagyd üresen.' };
  if (given.length === 3) {
    dimensions = {};
    for (const k of keys) {
      const n = intIn(d[k], 1, DIMENSION_MAX_CM);
      if (n === null) return { error: `A méretek 1 és ${DIMENSION_MAX_CM} cm közötti egész számok lehetnek.` };
      dimensions[k] = n;
    }
  }

  if (shopEnabled && !(Number.isInteger(input?.price) || /^\d+$/.test(String(input?.price ?? '').trim())) ) return { error: 'Online fizetéshez add meg az árat (egész forint, 0-nál nagyobb).', field: 'price' };
  if (shopEnabled && Number(input.price) <= 0) return { error: 'Online fizetéshez az ár 0-nál nagyobb egész szám legyen.', field: 'price' };

  return { fields: { kind, shopEnabled, images, weightGrams, dimensions, ...(isOpen === undefined ? {} : { isOpen }) } };
}
