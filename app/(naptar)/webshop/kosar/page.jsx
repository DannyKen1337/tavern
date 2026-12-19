import { getShopProducts } from '@/lib/shop/catalog';
import { getPlayerAccount, publicAccount } from '@/lib/playerAccount';
import { paymentMode } from '@/lib/stripe';
import ShopCart from '@/components/ShopCart';
import { ShopShell } from '@/components/ShopParts';
import s from '@/components/Shop.module.css';

export const metadata = { title: 'Kosár – Tavern', robots: { index: false } };

export default async function CartPage() {
  const products = await getShopProducts().catch((err) => { console.error('cart page error:', err); return null; });
  const acc = publicAccount(await getPlayerAccount());
  const account = acc ? { name: acc.name, email: acc.email } : null;
  return (
    <ShopShell back={{ href: '/webshop', label: 'Webshop' }}>
      {products ? <ShopCart products={products} account={account} paymentsOn={paymentMode() !== 'off'} /> : <p className={s.empty}>A kosarat most nem sikerült betölteni. Frissítsd az oldalt.</p>}
    </ShopShell>
  );
}
