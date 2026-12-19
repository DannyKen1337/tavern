"use client";
import { useEffect, useRef } from 'react';
import { formatPrice } from '@/lib/preorders';
import s from '@/weblap/fooldal.module.css';

const TILT = 4;

export default function PreorderCards({ products, allHref }) {
  const box = useRef(null);

  // a sáv beúszása után (a töltőképernyővel később): a készletsávok fogynak, az „Utolsó darabok!” megrázkódik
  useEffect(() => {
    const el = box.current;
    if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    el.dataset.keszletAnim = '';
    const wait = document.documentElement.dataset.tolto === 'fut' ? 3000 : 1600;
    const t = setTimeout(() => { el.dataset.keszletFut = ''; }, wait);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    const el = box.current;
    if (!el || !matchMedia('(hover: hover) and (pointer: fine)').matches || matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    let card = null;
    const reset = (c) => { delete c.dataset.billen; c.style.removeProperty('--rx'); c.style.removeProperty('--ry'); };
    const move = (e) => {
      const c = e.target.closest?.('[data-elorendeles]');
      if (card && card !== c) reset(card);
      card = c;
      if (!c || e.pointerType !== 'mouse') return;
      const r = c.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
      c.style.setProperty('--ry', `${(x * 2 * TILT).toFixed(2)}deg`);
      c.style.setProperty('--rx', `${(-y * 2 * TILT).toFixed(2)}deg`);
      c.dataset.billen = '';
    };
    const leave = () => { if (card) reset(card); card = null; };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerleave', leave);
    return () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerleave', leave); };
  }, [products.length]);

  if (!products.length) {
    return (
      <div className={s.heroPre} data-elorendeles-sav data-count="0">
        <a className={s.preorderSolo} href={allHref} data-cal="" data-title="Előrendelés">
          <span className={s.live}>Előrendelés</span>
          <span>Foglald le az új kiadást a megjelenés előtt</span>
          <span className={s.preorderGo} aria-hidden="true"><span className="tv-arrow">›</span></span>
        </a>
      </div>
    );
  }

  return (
    <div ref={box} className={s.heroPre} data-elorendeles-sav data-count={products.length}>
      <div className={s.heroPreHead}>
        <span className={s.live}><i data-elo aria-hidden="true" />Élő előrendelés</span>
        <a className={s.preorderAll} href={allHref} data-cal="" data-title="Előrendelés" data-osszes-elorendeles aria-haspopup="dialog">Összes előrendelés<span aria-hidden="true"><i className="tv-arrow">›</i></span></a>
      </div>
      <div className={s.preorders} data-elorendelesek data-count={products.length}>
        {products.map(p => {
          return (
            <a key={p.id} href={p.href} className={s.preorder} data-cal="" data-title={p.name} data-elorendeles>
              <img className={s.preorderLogo} src={p.logo} alt="" width={44} height={44} />
              <span className={s.preorderText}>
                <b>{p.name}</b>
                <span className={s.preorderMeta}>
                  {p.price !== null && <b>{formatPrice(p.price)}</b>}
                  {p.releaseDate && <span>Megjelenés: {p.releaseDate}</span>}
                  {p.remaining !== null && p.remaining <= 5 && <em className={s.preorderHot} data-utolso>{p.remaining === 0 ? 'Elfogyott' : 'Utolsó darabok!'}</em>}
                </span>
                {p.stock > 0 && p.remaining !== null && (
                  <span className={s.preorderStock} role="img" aria-label={`Még ${p.remaining} darab a ${p.stock}-ból`} data-keszlet>
                    <i className={p.remaining / p.stock <= 0.2 ? s.preorderStockLow : ''} style={{ '--v': Math.max(0, Math.min(1, p.remaining / p.stock)).toFixed(3) }} />
                  </span>
                )}
              </span>
              <span className={s.preorderGo} aria-hidden="true"><span className="tv-arrow">›</span></span>
            </a>
          );
        })}
      </div>
    </div>
  );
}
