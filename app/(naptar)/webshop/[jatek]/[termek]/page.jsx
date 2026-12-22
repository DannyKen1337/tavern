import { notFound, permanentRedirect } from 'next/navigation';
import { getShopProductBySlug, getShopProducts } from '@/lib/shop/catalog';
import { relatedProducts } from '@/lib/shop/catalogView';
import ShopProductCard from '@/components/ShopProductCard';
import s from '@/components/Shop.module.css';
import { formatHuf } from '@/lib/shop/money';
import { gameHref } from '@/lib/shop/slug';
import ShopProductPage from '@/components/ShopProductPage';
import { ShopShell } from '@/components/ShopParts';

const short = (text, n = 160) => {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t;
};

const load = async (params) => {
  const { jatek, termek } = await params;
  return { product: await getShopProductBySlug(decodeURIComponent(jatek), decodeURIComponent(termek)).catch(() => null), path: `/webshop/${jatek}/${termek}` };
};

export async function generateMetadata({ params }) {
  const { product: p } = await load(params);
  if (!p) return { title: 'Webshop – Tavern' };
  const title = `${p.name} – ${formatHuf(p.price)} | Tavern`;
  const description = short(p.description) || `${p.category ? `${p.category} · ` : ''}${formatHuf(p.price)}. Rendeld meg online a Taverntől.`;
  const images = p.images?.[0] ? [{ url: p.images[0], alt: p.name }] : undefined;
  return {
    title,
    description,
    alternates: { canonical: p.href },
    openGraph: { title, description, type: 'website', url: p.href, ...(images ? { images } : {}) },
    twitter: { card: images ? 'summary_large_image' : 'summary', title, description },
  };
}

export default async function ShopProductRoute({ params }) {
  const { product, path } = await load(params);
  if (!product) notFound();
  if (decodeURIComponent(path) !== product.href) permanentRedirect(product.href);
  const related = relatedProducts(await getShopProducts().catch(() => []), product);
  return (
    <ShopShell back={{ href: gameHref(product.category), label: product.category || 'Webshop' }}>
      <ShopProductPage product={product} />
      {related.length > 0 && (
        <section className={s.related} aria-labelledby="tovabbi-termekek" data-tovabbi-termekek>
          <h2 id="tovabbi-termekek" className={s.relatedTitle}>További {product.category} termékek</h2>
          <ul className={s.grid}>{related.map(p => <li key={p.id}><ShopProductCard product={p} /></li>)}</ul>
        </section>
      )}
    </ShopShell>
  );
}
