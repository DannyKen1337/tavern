export const PRODUCT_IMAGE_MAX_BYTES = 8 * 1024 * 1024;
export const PRODUCT_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const PRODUCT_IMAGE_SIZE = 1200;
export const PRODUCT_IMAGE_QUALITY = 82;
export const PRODUCT_IMAGES_MAX = 8;
const SHARP_FORMATS = new Set(['jpeg', 'png', 'webp']);

export function ownBlobHost(token = process.env.BLOB_READ_WRITE_TOKEN) {
  const m = /^vercel_blob_rw_([A-Za-z0-9]+)_/.exec(String(token || ''));
  return m ? `${m[1].toLowerCase()}.public.blob.vercel-storage.com` : null;
}

export const LOCAL_TEST_IMAGE_DIR = 'public/bolt-demo';
const LOCAL_TEST_IMAGE = /^\/bolt-demo\/[\w.-]+\.(png|jpe?g|webp)$/;
export const localTestImages = (env = process.env) => env.TEST_ENV === '1' && env.TEST_LOCAL === '1';
export const isLocalTestImage = (url, env = process.env) => localTestImages(env) && typeof url === 'string' && LOCAL_TEST_IMAGE.test(url);

export function isOwnProductImage(url, token = process.env.BLOB_READ_WRITE_TOKEN, env = process.env) {
  return isBlobProductImage(url, token) || isLocalTestImage(url, env);
}

function isBlobProductImage(url, token) {
  const host = ownBlobHost(token);
  if (!host || typeof url !== 'string') return false;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && u.host === host && u.pathname.startsWith('/products/') && !u.search && !u.hash && /^\/products\/[\w.-]+$/.test(u.pathname);
  } catch {
    return false;
  }
}

export function checkUpload(file) {
  if (!file || typeof file === 'string') return 'Nincs kép kiválasztva.';
  if (!PRODUCT_IMAGE_TYPES.includes(file.type)) return 'Csak JPG, PNG vagy WebP képet tölthetsz fel.';
  if (!file.size) return 'Üres fájl.';
  if (file.size > PRODUCT_IMAGE_MAX_BYTES) return 'A kép legfeljebb 8 MB lehet.';
  return null;
}

export async function processProductImage(buf, sharpImpl) {
  const sharp = sharpImpl || (await import('sharp')).default;
  const meta = await sharp(buf).metadata().catch(() => null);
  if (!meta || !SHARP_FORMATS.has(meta.format)) throw new Error('Csak JPG, PNG vagy WebP képet tölthetsz fel.');
  return sharp(buf).rotate().resize({ width: PRODUCT_IMAGE_SIZE, height: PRODUCT_IMAGE_SIZE, fit: 'inside', withoutEnlargement: true }).webp({ quality: PRODUCT_IMAGE_QUALITY }).toBuffer();
}

export const removedImages = (before, after) => (Array.isArray(before) ? before : []).filter(u => !(after || []).includes(u));

export async function deleteProductImages(urls, { token = process.env.BLOB_READ_WRITE_TOKEN, del } = {}) {
  const own = [...new Set(urls || [])].filter(u => isBlobProductImage(u, token));
  if (!own.length) return 0;
  const remove = del || (await import('@vercel/blob')).del;
  await remove(own);
  return own.length;
}
