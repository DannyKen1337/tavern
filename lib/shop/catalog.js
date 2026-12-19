import { ObjectId } from 'mongodb';
import { getTavernDb } from '@/lib/mongodb';
import { cachedPublic, TAG } from '@/lib/publicCache';
import { reservedByProduct } from '@/lib/preorderData';
import { publicShopProduct, SHOP_FILTER } from './catalogView.js';
import { findBySlug, withSlugs } from './slug.js';

async function loadShopProducts() {
  const db = await getTavernDb();
  const rows = await db.collection('preorder_products').find(SHOP_FILTER).sort({ createdAt: -1 }).toArray();
  const committed = await reservedByProduct(db, rows.map(p => String(p._id)));
  return withSlugs(rows.map(p => publicShopProduct(p, committed.get(String(p._id)) || 0)));
}

export const getShopProducts = cachedPublic(loadShopProducts, 'bolt', [TAG.elorendeles]);

export async function getShopProduct(id) {
  if (!ObjectId.isValid(String(id || '')) || String(id).length !== 24) return null;
  const all = await getShopProducts();
  return all.find(p => p.id === String(id).toLowerCase()) || null;
}

export async function getShopProductBySlug(game, slug) {
  return findBySlug(await getShopProducts(), game, slug);
}
