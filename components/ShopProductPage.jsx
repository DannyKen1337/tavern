"use client";
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useCart } from '@/lib/shop/cart';
import { formatHuf } from '@/lib/shop/money';
import { availability, maxForCart } from '@/lib/shop/catalogView';
import ShopImageGallery from '@/components/ShopImageGallery';
import { Stepper, storeList, STORE_LABELS, useClickGuard } from '@/components/ShopParts';
import s from './Shop.module.css';

export default function ShopProductPage({ product }) {
  const cart = useCart();
  const guard = useClickGuard(600);
  const inCart = cart.qtyOf(product.id);
  const max = maxForCart(product);
  const room = Math.max(0, max - inCart);
  const [qty, setQty] = useState(1);
  const [toast, setToast] = useState('');
  const state = availability(product);
  const pick = Math.min(Math.max(1, qty), Math.max(1, room));

  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(''), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  const add = guard(() => {
    if (!room) return;
    cart.add(product.id, pick, max);
    setToast(`Kosárba tettük: ${pick} db`);
    setQty(1);
  });

  return (
    <div className={s.detail}>
      <ShopImageGallery product={product} />
      <div className={s.info}>
        <div className={s.infoTags}>
          <span className={`${s.badge} ${product.kind === 'preorder' ? s.badgePre : ''}`} data-tipus>{product.kind === 'preorder' ? 'Előrendelés' : 'Készletről'}</span>
          <span className={s.game}>{product.category}</span>
        </div>
        <h1 className={s.detailName}>{product.name}</h1>
        <b className={s.detailPrice} data-ar>{formatHuf(product.price)}</b>
        <span className={s.avail} data-allapot={state.key}>{state.label}</span>
        {product.description && <p className={s.desc}>{product.description}</p>}
        <ul className={s.facts}>
          <li><span>Átvehető</span><b>{storeList(product.stores).map(id => STORE_LABELS[id] || id).join(', ')}</b></li>
          {product.free !== null && <li><span>Szabad készlet</span><b data-szabad>{product.free} db</b></li>}
          {product.perPersonLimit > 0 && <li><span>Vásárlási limit</span><b>{product.perPersonLimit} db / fő</b></li>}
          {product.releaseDate && <li><span>Megjelenés</span><b>{product.releaseDate}</b></li>}
        </ul>
        <div className={s.buy} data-vasarlas>
          <span className={s.buyPrice}><b>{formatHuf(product.price * pick)}</b><small>{pick} db</small></span>
          {room > 0
            ? <Stepper value={pick} max={room} min={1} name={product.name} onChange={(v) => setQty(Math.max(1, v))} />
            : <span />}
          <button type="button" className={`${s.cta} ${room === 0 && inCart ? s.ctaDone : ''}`} onClick={add} disabled={room === 0} data-kosarba-teszem>
            {max === 0 ? 'Elfogyott' : room === 0 ? `Kosárban ✓ (${inCart} db)` : 'Kosárba teszem'}
          </button>
          {inCart > 0 && <p className={s.buyMore}><Link href="/bolt/kosar" data-kosar-megnyitas>A kosárban: {inCart} db · Kosár megnyitása ›</Link></p>}
        </div>
      </div>
      {toast && <div className={s.toast} role="status" data-visszajelzes>{toast} ✓</div>}
    </div>
  );
}
