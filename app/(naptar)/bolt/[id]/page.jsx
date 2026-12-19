import { permanentRedirect } from 'next/navigation';
import { getShopProduct } from '@/lib/shop/catalog';
import { SHOP_BASE } from '@/lib/shop/slug';

export default async function OldShopProductRoute({ params }) {
  const { id } = await params;
  const product = await getShopProduct(id).catch(() => null);
  permanentRedirect(product?.href || SHOP_BASE);
}
