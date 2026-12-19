import { permanentRedirect, redirect } from 'next/navigation';
import ShopListPage, { gameFromSlug, shopListMetadata } from '@/components/ShopListPage';
import { gameHref, SHOP_BASE } from '@/lib/shop/slug';

export async function generateMetadata({ params }) {
  const { jatek } = await params;
  const game = gameFromSlug(jatek);
  return game ? shopListMetadata(game) : { title: 'Webshop – Tavern' };
}

export default async function ShopGamePage({ params }) {
  const { jatek } = await params;
  const game = gameFromSlug(jatek);
  if (!game) redirect(SHOP_BASE);
  if (jatek !== jatek.toLowerCase()) permanentRedirect(gameHref(game));
  return <ShopListPage game={game} />;
}
