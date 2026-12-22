import { getShopProducts } from '@/lib/shop/catalog';
import { getTavernDb } from '@/lib/mongodb';
import { getPlayerAccount, publicAccount } from '@/lib/playerAccount';
import { paymentMode } from '@/lib/stripe';
import ShopCart from '@/components/ShopCart';
import { ShopShell } from '@/components/ShopParts';
import s from '@/components/Shop.module.css';

export const metadata = { title: 'Kosár – Tavern', robots: { index: false } };

async function lastPhone(accountId) {
  try {
    const db = await getTavernDb();
    const [order, preorder] = await Promise.all([
      db.collection('orders').find({ accountId, 'customer.phone': { $type: 'string' } }, { projection: { 'customer.phone': 1, createdAt: 1 } }).sort({ createdAt: -1 }).limit(1).next(),
      db.collection('preorders').find({ accountId, phone: { $type: 'string' } }, { projection: { phone: 1, date: 1 } }).sort({ date: -1 }).limit(1).next(),
    ]);
    const a = order ? { phone: order.customer.phone, at: new Date(order.createdAt || 0) } : null;
    const b = preorder ? { phone: preorder.phone, at: new Date(preorder.date || 0) } : null;
    return (a && b ? (a.at >= b.at ? a : b) : a || b)?.phone || '';
  } catch {
    return '';
  }
}

export default async function CartPage() {
  const products = await getShopProducts().catch((err) => { console.error('cart page error:', err); return null; });
  const raw = await getPlayerAccount();
  const acc = publicAccount(raw);
  const account = acc ? { name: acc.name, email: acc.email, phone: await lastPhone(String(raw._id)) } : null;
  return (
    <ShopShell back={{ href: '/webshop', label: 'Webshop' }}>
      {products ? <ShopCart products={products} account={account} paymentsOn={paymentMode() !== 'off'} /> : <p className={s.empty}>A kosarat most nem sikerült betölteni. Frissítsd az oldalt.</p>}
    </ShopShell>
  );
}
