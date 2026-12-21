import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { existsSync, statSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith('@/')) {
      const base = ROOT + spec.slice(2);
      const file = ['', '.js', '.jsx'].map(e => base + e).find(f => existsSync(f) && statSync(f).isFile()) || `${base}.js`;
      return next(pathToFileURL(file).href, ctx);
    }
    return next(spec, ctx);
  },
});

const { sanitizeShopFields, canUploadProductImages } = await import('./productInput.js');
const { isOwnProductImage, ownBlobHost, checkUpload, processProductImage, deleteProductImages, removedImages, PRODUCT_IMAGES_MAX } = await import('./productImages.js');
const { sanitizeProductInput, productStock } = await import('../preorders.js');
const sharp = (await import('sharp')).default;

const TOKEN = 'vercel_blob_rw_AbC123xyz_titok';
const HOST = 'abc123xyz.public.blob.vercel-storage.com';
const img = (n) => `https://${HOST}/products/termek-${n}.webp`;

test('saját Blob-kép: csak a mi tárhelyünk products/ mappája', () => {
  assert.equal(ownBlobHost(TOKEN), HOST);
  assert.equal(ownBlobHost(''), null);
  assert.equal(isOwnProductImage(img('a1'), TOKEN), true);
  for (const bad of [
    `https://masik.public.blob.vercel-storage.com/products/x.webp`,
    `https://${HOST}/weblap/x.webp`,
    `http://${HOST}/products/x.webp`,
    `https://${HOST}/products/x.webp?y=1`,
    `https://${HOST}/products/../weblap/x.webp`,
    'javascript:alert(1)',
    null,
  ]) assert.equal(isOwnProductImage(bad, TOKEN), false, String(bad));
  assert.equal(isOwnProductImage(img('a1'), ''), false);
});

test('feltöltés ellenőrzése: típus és méret', () => {
  assert.equal(checkUpload({ type: 'image/webp', size: 1000 }), null);
  assert.match(checkUpload({ type: 'image/gif', size: 1000 }), /JPG, PNG vagy WebP/);
  assert.match(checkUpload({ type: 'image/svg+xml', size: 1000 }), /JPG, PNG vagy WebP/);
  assert.match(checkUpload({ type: 'image/png', size: 8 * 1024 * 1024 + 1 }), /8 MB/);
  assert.match(checkUpload({ type: 'image/png', size: 0 }), /Üres/);
  assert.match(checkUpload(null), /Nincs kép/);
  assert.match(checkUpload('szöveg'), /Nincs kép/);
});

test('képfeldolgozás: legfeljebb 1200 px, WebP, metaadat nélkül', async () => {
  const big = await sharp({ create: { width: 3000, height: 1500, channels: 3, background: '#E5B15D' } }).jpeg().withMetadata({ exif: { IFD0: { Artist: 'Titkos Név' } } }).toBuffer();
  assert.ok((await sharp(big).metadata()).exif, 'a bemeneten van EXIF');
  const out = await processProductImage(big, sharp);
  const meta = await sharp(out).metadata();
  assert.deepEqual([meta.format, meta.width, meta.height], ['webp', 1200, 600]);
  assert.equal(meta.exif, undefined);
  const small = await sharp({ create: { width: 300, height: 400, channels: 4, background: '#000' } }).png().toBuffer();
  const m2 = await sharp(await processProductImage(small, sharp)).metadata();
  assert.deepEqual([m2.width, m2.height], [300, 400], 'kisebbet nem nagyít');
  const gif = await sharp({ create: { width: 10, height: 10, channels: 3, background: '#fff' } }).gif().toBuffer();
  await assert.rejects(processProductImage(gif, sharp), /JPG, PNG vagy WebP/);
  await assert.rejects(processProductImage(Buffer.from('nem kép'), sharp), /JPG, PNG vagy WebP/);
});

test('kép törlése: csak a saját, products/ mappás képek, egyszer', async () => {
  const calls = [];
  const del = async (urls) => { calls.push(urls); };
  const n = await deleteProductImages([img('a'), img('a'), 'https://masik.public.blob.vercel-storage.com/products/x.webp', `https://${HOST}/weblap/y.webp`], { token: TOKEN, del });
  assert.equal(n, 1);
  assert.deepEqual(calls, [[img('a')]]);
  assert.equal(await deleteProductImages(['https://i.ibb.co/x.png'], { token: TOKEN, del }), 0);
  assert.equal(calls.length, 1);
  assert.deepEqual(removedImages([img('a'), img('b'), img('c')], [img('c'), img('a')]), [img('b')]);
  assert.deepEqual(removedImages(undefined, [img('a')]), []);
});

test('webshop mezők: típus, képek, súly, méret, online fizetés ára', () => {
  const ok = sanitizeShopFields({ kind: 'stock', shopEnabled: true, price: 12990, images: [img(1), img(2), img(1)], weightGrams: '850', dimensions: { lengthCm: 30, widthCm: '20', heightCm: 10 }, isOpen: false, evil: 'x', reservedStock: 99 }, { token: TOKEN });
  assert.deepEqual(ok.fields, { kind: 'stock', shopEnabled: true, images: [img(1), img(2)], weightGrams: 850, dimensions: { lengthCm: 30, widthCm: 20, heightCm: 10 }, isOpen: false });
  assert.deepEqual(sanitizeShopFields({}, { token: TOKEN }).fields, { kind: 'preorder', shopEnabled: false, images: [], weightGrams: null, dimensions: null });
  const bad = [
    { kind: 'barmi' },
    { images: 'nem-lista' },
    { images: ['https://gonosz.hu/x.webp'] },
    { images: Array.from({ length: PRODUCT_IMAGES_MAX + 1 }, (_, i) => img(i)) },
    { weightGrams: 0 },
    { weightGrams: 12.5 },
    { weightGrams: 'sok' },
    { dimensions: { lengthCm: 10, widthCm: 10 } },
    { dimensions: { lengthCm: 10, widthCm: 10, heightCm: 0 } },
    { dimensions: { lengthCm: 10, widthCm: 10, heightCm: 1000 } },
    { shopEnabled: true, price: null },
    { shopEnabled: true, price: 0 },
    { shopEnabled: true, price: 12.5 },
    { shopEnabled: true, price: -5 },
  ];
  for (const input of bad) assert.ok(sanitizeShopFields(input, { token: TOKEN }).error, JSON.stringify(input));
  assert.equal(sanitizeShopFields({ shopEnabled: false, price: null }, { token: TOKEN }).error, undefined, 'előrendelésnél az ár elhagyható');
});

test('termék alapmezők: készlet 0 is lehet (elfogyott), az ár egész forint, csak ismert mezők', () => {
  const base = { name: '  Prismatic   ETB ', category: 'Pokémon TCG', perPersonLimit: 2, stock: 0, price: 21990, stores: ['miskolc', 'debrecen'], hack: true, isAdmin: true };
  const { product } = sanitizeProductInput(base);
  assert.equal(product.name, 'Prismatic ETB');
  assert.equal(product.stock, 0);
  assert.deepEqual(product.stores, ['debrecen', 'miskolc']);
  assert.equal('hack' in product || 'isAdmin' in product, false);
  assert.equal(productStock({ stock: 0 }), 0, 'a 0 elfogyottat jelent, nem korlátlant');
  assert.equal(productStock({ stock: null }), null);
  for (const p of [{ stock: -1 }, { stock: 1.5 }, { price: -1 }, { price: 9.99 }, { perPersonLimit: '' }, { category: 'Nincs ilyen' }, { name: '' }, { stores: ['budapest'] }]) assert.ok(sanitizeProductInput({ ...base, ...p }).error, JSON.stringify(p));
});

test('termékkép feltöltése: előrendelés vagy rendelések joggal, a tulajdonosnak mindig', () => {
  assert.equal(canUploadProductImages({ role: 'owner' }), true);
  assert.equal(canUploadProductImages({ role: 'admin', features: ['preorders'] }), true);
  assert.equal(canUploadProductImages({ role: 'admin', features: ['orders'] }), true);
  assert.equal(canUploadProductImages({ role: 'admin', features: ['leagues', 'personalData'] }), false);
  assert.equal(canUploadProductImages({ role: 'admin' }), false);
  assert.equal(canUploadProductImages({ role: 'user', features: ['preorders'] }), false);
  assert.equal(canUploadProductImages(null), false);
});

test('helyi tesztkörnyezet: a /bolt-demo képek sajátnak számítanak, de csak ott, és nem törlődnek a Blobból', async () => {
  const env = { TEST_ENV: '1', TEST_LOCAL: '1' };
  assert.equal(isOwnProductImage('/bolt-demo/termek-ab12.webp', '', env), true);
  assert.equal(isOwnProductImage('/bolt-demo/termek-ab12.webp', '', { TEST_ENV: '1' }), false);
  assert.equal(isOwnProductImage('/bolt-demo/termek-ab12.webp', '', {}), false);
  for (const bad of ['/bolt-demo/../x.webp', '/bolt-demo/a/b.webp', '/bolt-demo/x.svg', 'https://x.hu/bolt-demo/a.webp']) assert.equal(isOwnProductImage(bad, '', env), false, bad);
  let removed = null;
  await deleteProductImages(['/bolt-demo/termek-ab12.webp'], { token: '', del: async (u) => { removed = u; } });
  assert.equal(removed, null);
});
