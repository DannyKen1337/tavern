"use client";
import { useEffect, useRef, useState } from 'react';
import { ProductImage } from '@/components/ShopParts';
import s from './Shop.module.css';

export default function ShopImageGallery({ product }) {
  const images = product.images || [];
  const track = useRef(null);
  const [index, setIndex] = useState(0);
  const [zoom, setZoom] = useState(null);

  const go = (i) => {
    const el = track.current;
    if (!el) return;
    el.scrollTo({ left: i * el.clientWidth, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };
  const onScroll = () => {
    const el = track.current;
    if (el && el.clientWidth) setIndex(Math.round(el.scrollLeft / el.clientWidth));
  };

  useEffect(() => {
    if (zoom === null) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setZoom(null);
      if (e.key === 'ArrowRight') setZoom(z => Math.min(images.length - 1, z + 1));
      if (e.key === 'ArrowLeft') setZoom(z => Math.max(0, z - 1));
    };
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', onKey); };
  }, [zoom, images.length]);

  if (!images.length) return <div className={s.gallery}><div className={`${s.stage}`}><div className={s.slide} style={{ cursor: 'default' }}><ProductImage product={product} sizes="hero" /></div></div></div>;

  return (
    <div className={s.gallery} data-galeria>
      <div className={s.stage}>
        <div className={s.track} ref={track} onScroll={onScroll}>
          {images.map((src, i) => (
            <button key={src} type="button" className={s.slide} onClick={() => setZoom(i)} aria-label={`${i + 1}. kép nagyítása`} data-galeria-kep>
              <img src={src} alt={i === 0 ? product.name : `${product.name}, ${i + 1}. kép`} loading={i === 0 ? 'eager' : 'lazy'} decoding="async" draggable="false" width="1200" height="1200" />
            </button>
          ))}
        </div>
        {images.length > 1 && <span className={s.counter} aria-live="polite" data-galeria-szam>{index + 1} / {images.length}</span>}
      </div>
      {images.length > 1 && (
        <>
          <div className={s.dots}>
            {images.map((src, i) => <button key={src} type="button" className={s.dot} aria-label={`${i + 1}. kép`} aria-current={i === index} onClick={() => go(i)} />)}
          </div>
          <div className={s.thumbs}>
            {images.map((src, i) => (
              <button key={src} type="button" className={s.thumb} aria-label={`${i + 1}. kép megnyitása`} aria-current={i === index} onClick={() => go(i)} data-galeria-belyeg>
                <img src={src} alt="" loading="lazy" decoding="async" draggable="false" />
              </button>
            ))}
          </div>
        </>
      )}
      {zoom !== null && (
        <div className={s.lightbox} role="dialog" aria-modal="true" aria-label="Kép nagyítva" onClick={(e) => { if (e.target === e.currentTarget) setZoom(null); }} data-nagyitas>
          <img src={images[zoom]} alt={product.name} />
          <button type="button" className={s.close} onClick={() => setZoom(null)} aria-label="Bezárás" autoFocus data-nagyitas-bezar>×</button>
          {zoom > 0 && <button type="button" className={`${s.lbNav} ${s.lbPrev}`} onClick={() => setZoom(zoom - 1)} aria-label="Előző kép">‹</button>}
          {zoom < images.length - 1 && <button type="button" className={`${s.lbNav} ${s.lbNext}`} onClick={() => setZoom(zoom + 1)} aria-label="Következő kép">›</button>}
        </div>
      )}
    </div>
  );
}
