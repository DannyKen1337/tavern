"use client";
import { useState } from 'react';
import Link from 'next/link';
import { useCart } from '@/lib/shop/cart';
import { formatHuf } from '@/lib/shop/money';
import { availability, maxForCart } from '@/lib/shop/catalogView';
import ShopImageGallery from '@/components/ShopImageGallery';
import SwapText from '@/components/ui/SwapText';
import { toast } from '@/lib/toast';
import { Stepper, storeList, STORE_LABELS, useClickGuard } from '@/components/ShopParts';
import s from './Shop.module.css';
import { ArrowLabel } from '@/components/ui/LinkText';
import RestockNotify from '@/components/RestockNotify';

export default function ShopProductPage({ product }) {
  const cart = useCart();
  const guard = useClickGuard(600);
  const inCart = cart.qtyOf(product.id);
  const max = maxForCart(product);
  const room = Math.max(0, max - inCart);
  const [qty, setQty] = useState(1);
  const state = availability(product);
  const pick = Math.min(Math.max(1, qty), Math.max(1, room));

  const add = guard(() => {
    if (!room) return;
    cart.add(product.id, pick, max);
    toast(`Kosárba tettük: ${pick} db`);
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
        {max === 0 && !inCart ? (
          <div className={`${s.buy} ${s.buyOut}`} data-vasarlas>
            <span className={s.buyPrice}><b>{formatHuf(product.price)}</b><small>Elfogyott</small></span>
            <RestockNotify product={product} className={s.notifyBig} />
          </div>
        ) : (
          <div className={s.buy} data-vasarlas>
            <span className={s.buyPrice}><b>{formatHuf(product.price * pick)}</b><small>{pick} db</small></span>
            {room > 0
              ? <Stepper value={pick} max={room} min={1} name={product.name} onChange={(v) => setQty(Math.max(1, v))} />
              : <span />}
            <button type="button" className={`${s.cta} ${room === 0 && inCart ? s.ctaDone : ''}`} onClick={add} disabled={room === 0} data-kosarba-teszem>
              <SwapText text={max === 0 ? 'Elfogyott' : room === 0 ? `Kosárban (${inCart} db)` : 'Kosárba teszem'} sizes={['Kosárba teszem', `Kosárban (${max} db)`]} />
            </button>
            {inCart > 0 && <p className={s.buyMore}><Link href="/webshop/kosar" data-kosar-megnyitas>A kosárban: {inCart} db ·{' '}<ArrowLabel text="Kosár megnyitása ›" /></Link></p>}
          </div>
        )}
      </div>
    </div>
  );
}
