"use client";
import Link from 'next/link';
import { useCart } from '@/lib/shop/cart';
import { formatHuf } from '@/lib/shop/money';
import { availability, maxForCart } from '@/lib/shop/catalogView';
import { ProductImage, Stepper, useClickGuard } from '@/components/ShopParts';
import s from './Shop.module.css';

export default function ShopProductCard({ product }) {
  const cart = useCart();
  const guard = useClickGuard();
  const qty = cart.qtyOf(product.id);
  const max = maxForCart(product);
  const state = availability(product);
  const href = `/bolt/${product.id}`;
  return (
    <article className={s.card} data-termekkartya={product.id}>
      <Link href={href} className={s.media} aria-label={product.name} tabIndex={-1}>
        <ProductImage product={product} />
        <span className={s.badges}>
          <span className={`${s.badge} ${product.kind === 'preorder' ? s.badgePre : ''}`} data-tipus>{product.kind === 'preorder' ? 'Előrendelés' : 'Készletről'}</span>
          {state.key === 'low' && <span className={`${s.badge} ${s.badgeLow}`}>{state.label}</span>}
          {state.key === 'out' && <span className={`${s.badge} ${s.badgeOut}`} data-elfogyott>Elfogyott</span>}
        </span>
      </Link>
      <div className={s.body}>
        <span className={s.game}>{product.category}</span>
        <Link href={href} className={s.name}>{product.name}</Link>
        <b className={s.price} data-ar>{formatHuf(product.price)}</b>
        <span className={s.avail} data-allapot={state.key}>{state.label}</span>
      </div>
      <div className={s.actions}>
        {qty > 0
          ? <Stepper value={qty} max={max} name={product.name} onChange={(v) => cart.setQty(product.id, v, max)} />
          : <button type="button" className={s.add} disabled={max === 0} onClick={guard(() => cart.add(product.id, 1, max))} data-kosarba>{max === 0 ? 'Elfogyott' : 'Kosárba'}</button>}
        {qty > 0 && qty >= max && max > 0 && <p className={s.hint}>{product.perPersonLimit && max === product.perPersonLimit ? `Legfeljebb ${max} db/fő` : `Ennyi rendelhető most`}</p>}
      </div>
    </article>
  );
}
