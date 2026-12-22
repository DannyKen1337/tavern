"use client";
import { useState } from 'react';
import Link from 'next/link';
import { toast } from '@/lib/toast';
import { productHref } from '@/lib/shop/slug';
import { useCart } from '@/lib/shop/cart';
import { formatHuf } from '@/lib/shop/money';
import { availability, maxForCart } from '@/lib/shop/catalogView';
import { ProductImage, Stepper, useClickGuard } from '@/components/ShopParts';
import RestockNotify from '@/components/RestockNotify';
import s from './Shop.module.css';

export default function ShopProductCard({ product }) {
  const cart = useCart();
  const guard = useClickGuard();
  const qty = cart.qtyOf(product.id);
  const max = maxForCart(product);
  const state = availability(product);
  const href = productHref(product);
  const atMax = qty > 0 && qty >= max && max > 0;
  const limitText = product.perPersonLimit && max === product.perPersonLimit ? `Legfeljebb ${max} db/fő` : `Most legfeljebb ${max} db`;
  const [anim, setAnim] = useState(false);
  const addOne = () => { cart.add(product.id, 1, max); setAnim(true); toast(`Kosárba tettük: ${product.name}`); };
  const change = (v) => { if (v === 0) setAnim(true); cart.setQty(product.id, v, max); };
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
        <span className={s.avail} data-allapot={atMax ? 'max' : state.key}>{atMax ? limitText : state.label}</span>
      </div>
      <div className={s.actions}>
        <div className="tv-swap-cell" key={qty > 0 ? 'van' : 'nincs'} data-anim={anim ? '' : undefined}>
          {qty > 0
            ? <Stepper value={qty} max={max} name={product.name} onChange={change} />
            : max === 0
              ? <RestockNotify product={product} />
              : <button type="button" className={s.add} onClick={guard(addOne)} data-kosarba>Kosárba</button>}
        </div>
      </div>
    </article>
  );
}
