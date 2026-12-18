import { isMaintenanceOn } from '@/lib/events';
import { getShopProducts } from '@/lib/shop/catalog';
import ShopList from '@/components/ShopList';
import { ShopShell } from '@/components/ShopParts';
import s from '@/components/Shop.module.css';

export const metadata = {
  title: 'Bolt – Tavern',
  description: 'Kártyajátékok, boosterek és kiegészítők a Taverntől. Rendeld meg online, és vedd át Debrecenben vagy Miskolcon.',
};

export default async function ShopPage() {
  if (await isMaintenanceOn().catch(() => false)) {
    return <ShopShell><p className={s.empty}>A bolt most karbantartás miatt nem érhető el. Nézz vissza később.</p></ShopShell>;
  }
  const products = await getShopProducts().catch((err) => { console.error('shop page error:', err); return null; });
  return (
    <ShopShell>
      {products ? <ShopList products={products} /> : <p className={s.empty} data-bolt-hiba>A termékeket most nem sikerült betölteni. Frissítsd az oldalt.</p>}
    </ShopShell>
  );
}
