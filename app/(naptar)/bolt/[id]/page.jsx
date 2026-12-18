import { notFound } from 'next/navigation';
import { getShopProduct } from '@/lib/shop/catalog';
import { formatHuf } from '@/lib/shop/money';
import ShopProductPage from '@/components/ShopProductPage';
import { ShopShell } from '@/components/ShopParts';

const short = (text, n = 160) => {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t;
};

export async function generateMetadata({ params }) {
  const { id } = await params;
  const p = await getShopProduct(id).catch(() => null);
  if (!p) return { title: 'Bolt – Tavern' };
  const title = `${p.name} – ${formatHuf(p.price)} | Tavern`;
  const description = short(p.description) || `${p.category ? `${p.category} · ` : ''}${formatHuf(p.price)}. Rendeld meg online a Taverntől.`;
  const images = p.images?.[0] ? [{ url: p.images[0], alt: p.name }] : undefined;
  return {
    title,
    description,
    alternates: { canonical: `/bolt/${p.id}` },
    openGraph: { title, description, type: 'website', ...(images ? { images } : {}) },
    twitter: { card: images ? 'summary_large_image' : 'summary', title, description },
  };
}

export default async function ShopProductRoute({ params }) {
  const { id } = await params;
  const product = await getShopProduct(id).catch(() => null);
  if (!product) notFound();
  return (
    <ShopShell back={{ href: '/bolt', label: 'Bolt' }}>
      <ShopProductPage product={product} />
    </ShopShell>
  );
}
