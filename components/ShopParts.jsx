"use client";
import { useRef } from 'react';
import Link from 'next/link';
import { getGameConfig } from '@/lib/gameConfig';
import { useCart } from '@/lib/shop/cart';
import s from './Shop.module.css';

export const STORE_LABELS = { debrecen: 'Tavern Debrecen', jatekceh: 'JátékCéh', miskolc: 'Tavern Miskolc' };
export const storeList = (stores) => (stores?.length ? stores : Object.keys(STORE_LABELS));

export function useClickGuard(ms = 450) {
  const last = useRef(0);
  return (fn) => (...args) => {
    const now = Date.now();
    if (now - last.current < ms) return;
    last.current = now;
    fn(...args);
  };
}

export function CartIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h2l2.4 11.2a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 2-1.5L21 8H6.2" /><circle cx="10" cy="20" r="1.4" /><circle cx="17" cy="20" r="1.4" /></svg>;
}

export function ShopShell({ children, back = null }) {
  const { count } = useCart();
  return (
    <div className={s.page}>
      <header className={s.top}>
        <div className={s.topIn}>
          {back ? <Link href={back.href} className={s.back}><span aria-hidden="true">‹</span> {back.label}</Link> : <Link href="/webshop" className={s.brand}>Tavern webshop</Link>}
          <Link href="/webshop/kosar" className={s.cartBtn} aria-label={count ? `Kosár, ${count} termék` : 'Kosár, üres'} data-kosar-gomb>
            <CartIcon />
            <span>Kosár</span>
            {count > 0 && <span className={s.cartCount} data-kosar-szam>{count}</span>}
          </Link>
        </div>
      </header>
      <main className={s.wrap}>{children}</main>
    </div>
  );
}

export function ProductImage({ product, sizes = 'card' }) {
  const src = product.images?.[0];
  if (src) return <img src={src} alt={product.name} loading={sizes === 'card' ? 'lazy' : 'eager'} decoding="async" width="600" height="600" />;
  const logo = getGameConfig(product.category)?.logo;
  return (
    <span className={s.fallback} aria-hidden="true">
      {logo ? <img src={logo} alt="" /> : <svg viewBox="0 0 24 24"><rect x="4" y="3" width="16" height="18" rx="2.5" /><path d="M8 8h8M8 12h8M8 16h5" /></svg>}
    </span>
  );
}

export function Stepper({ value, max, onChange, name, min = 0 }) {
  const guard = useClickGuard(150);
  return (
    <div className={s.stepper} role="group" aria-label={`${name} darabszáma`}>
      <button type="button" className={s.step} onClick={guard(() => onChange(value - 1))} disabled={value <= min} aria-label={value <= 1 && min === 0 ? 'Kivétel a kosárból' : 'Eggyel kevesebb'} data-leptet="-">−</button>
      <span className={s.stepVal} aria-live="polite" data-darab>{value} db</span>
      <button type="button" className={s.step} onClick={guard(() => onChange(value + 1))} disabled={value >= max} aria-label="Eggyel több" data-leptet="+">+</button>
    </div>
  );
}
