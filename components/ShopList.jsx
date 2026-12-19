"use client";
import { useMemo, useState } from 'react';
import { filterProducts } from '@/lib/shop/catalogView';
import { gameHref } from '@/lib/shop/slug';
import ShopProductCard from '@/components/ShopProductCard';
import { STORE_LABELS } from '@/components/ShopParts';
import s from './Shop.module.css';

const SORTS = [{ value: 'new', label: 'Legújabb elöl' }, { value: 'price-asc', label: 'Ár szerint növekvő' }, { value: 'price-desc', label: 'Ár szerint csökkenő' }];

const KINDS = [{ value: '', label: 'Mind' }, { value: 'stock', label: 'Készleten', id: 'keszleten' }, { value: 'preorder', label: 'Előrendelés', id: 'elorendeles' }];

export default function ShopList({ products, game: initialGame = '' }) {
  const [game, setGameState] = useState(initialGame);
  const setGame = (g) => {
    setGameState(g);
    if (typeof window !== 'undefined' && window.location.pathname !== gameHref(g)) window.history.pushState(null, '', gameHref(g));
  };
  const [store, setStore] = useState('');
  const [kind, setKind] = useState('');
  const [sort, setSort] = useState('new');
  const games = useMemo(() => [...new Set([...products.map(p => p.category), initialGame].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'hu')), [products, initialGame]);
  const shown = useMemo(() => filterProducts(products, { game, store, inStock: kind === 'stock', preorder: kind === 'preorder', sort }), [products, game, store, kind, sort]);
  const filtered = game || store || kind;
  const reset = () => { setGame(''); setStore(''); setKind(''); };

  return (
    <>
      <div className={s.head}>
        <h1 className={s.title} data-bolt-cim>{game || 'Webshop'}</h1>
        <p className={s.sub}>Fizess online, a terméket a boltban veszed át.</p>
      </div>
      {products.length === 0 ? (
        <div className={s.empty}><p>Most nincs online rendelhető termék. Nézz vissza később!</p><a className={s.linkBtn} href="/elorendeles">Előrendelések</a></div>
      ) : (
        <>
          <div className={s.filters} data-szurok>
            <div className={s.segment} role="radiogroup" aria-label="Készlet">
              {KINDS.map(k => (
                <button key={k.value || 'mind'} type="button" role="radio" aria-checked={kind === k.value} className={s.segBtn} onClick={() => setKind(k.value)} data-szuro={k.id || 'mind'}>{k.label}</button>
              ))}
            </div>
            <div className={s.selects}>
              {(games.length > 1 || game) && (
                <label className={s.selectField}>
                  <span>Játék</span>
                  <select className={s.select} value={game} onChange={(e) => setGame(e.target.value)} data-szuro-jatek>
                    <option value="">Minden játék</option>
                    {games.map(g => <option key={g} value={g}>{g}</option>)}
                  </select>
                </label>
              )}
              <label className={s.selectField}>
                <span>Átvétel</span>
                <select className={s.select} value={store} onChange={(e) => setStore(e.target.value)} data-szuro-bolt>
                  <option value="">Bármelyik bolt</option>
                  {Object.entries(STORE_LABELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                </select>
              </label>
            </div>
          </div>
          <div className={s.toolbar}>
            <span className={s.count}><b aria-live="polite" data-talalat>{shown.length} termék</b>{filtered && <button type="button" className={s.clear} onClick={reset} data-szurok-torlese>Szűrők törlése</button>}</span>
            <label className={s.sortField}>
              <span className={s.srOnly}>Rendezés</span>
              <select className={s.select} value={sort} onChange={(e) => setSort(e.target.value)} data-rendezes>
                {SORTS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </label>
          </div>
          {shown.length === 0 ? (
            <div className={s.empty}><p>Ezekkel a szűrőkkel nincs találat.</p><button type="button" className={s.linkBtn} onClick={reset}>Szűrők törlése</button></div>
          ) : (
            <ul className={s.grid} data-termeklista>
              {shown.map(p => <li key={p.id}><ShopProductCard product={p} /></li>)}
            </ul>
          )}
        </>
      )}
    </>
  );
}
