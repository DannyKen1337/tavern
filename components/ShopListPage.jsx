import { isMaintenanceOn } from '@/lib/events';
import { getShopProducts } from '@/lib/shop/catalog';
import { gameHref, gameSlug, SHOP_BASE } from '@/lib/shop/slug';
import { GAME_CONFIG } from '@/lib/gameConfig';
import ShopList from '@/components/ShopList';
import { ShopShell } from '@/components/ShopParts';
import s from '@/components/Shop.module.css';

export function gameFromSlug(slug) {
  const want = decodeURIComponent(String(slug || '')).toLowerCase();
  return Object.keys(GAME_CONFIG).find(g => gameSlug(g) === want) || null;
}

export function shopListMetadata(game) {
  if (!game) {
    return {
      title: 'Webshop – Tavern',
      description: 'Kártyajátékok, boosterek és kiegészítők a Taverntől. Rendeld meg online, és vedd át Debrecenben vagy Miskolcon.',
      alternates: { canonical: SHOP_BASE },
    };
  }
  return {
    title: `${game} – Webshop – Tavern`,
    description: `${game} termékek a Taverntől: boosterek, dobozok és előrendelések. Rendeld meg online, és vedd át Debrecenben vagy Miskolcon.`,
    alternates: { canonical: gameHref(game) },
  };
}

export default async function ShopListPage({ game }) {
  if (await isMaintenanceOn().catch(() => false)) {
    return <ShopShell><p className={s.empty}>A webshop most karbantartás miatt nem érhető el. Nézz vissza később.</p></ShopShell>;
  }
  const products = await getShopProducts().catch((err) => { console.error('shop page error:', err); return null; });
  return (
    <ShopShell>
      {products ? <ShopList products={products} game={game} /> : <p className={s.empty} data-bolt-hiba>A termékeket most nem sikerült betölteni. Frissítsd az oldalt.</p>}
    </ShopShell>
  );
}
