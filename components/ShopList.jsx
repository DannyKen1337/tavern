"use client";
import { useMemo, useState } from 'react';
import { filterProducts } from '@/lib/shop/catalogView';
import ShopProductCard from '@/components/ShopProductCard';
import { STORE_LABELS } from '@/components/ShopParts';
import s from './Shop.module.css';

const SORTS = [{ value: 'new', label: 'Legújabb elöl' }, { value: 'price-asc', label: 'Ár szerint növekvő' }, { value: 'price-desc', label: 'Ár szerint csökkenő' }];

export default function ShopList({ products }) {
  const [game, setGame] = useState('');
  const [store, setStore] = useState('');
  const [inStock, setInStock] = useState(false);
  const [preorder, setPreorder] = useState(false);
  const [sort, setSort] = useState('new');
  const games = useMemo(() => [...new Set(products.map(p => p.category))].sort((a, b) => a.localeCompare(b, 'hu')), [products]);
  const shown = useMemo(() => filterProducts(products, { game, store, inStock, preorder, sort }), [products, game, store, inStock, preorder, sort]);
  const filtered = game || store || inStock || preorder;
  const reset = () => { setGame(''); setStore(''); setInStock(false); setPreorder(false); };

  return (
    <>
      <div className={s.head}>
        <p className={s.kicker}>Tavern</p>
        <h1 className={s.title}>Bolt</h1>
        <p className={s.sub}>Fizess online, és vedd át a boltban.</p>
      </div>
      {products.length === 0 ? (
        <div className={s.empty}><p>Most nincs online rendelhető termék. Nézz vissza később!</p><a className={s.linkBtn} href="/elorendeles">Előrendelések</a></div>
      ) : (
        <>
          <div className={s.filters}>
            <div className={s.chips} role="group" aria-label="Szűrés játék és átvétel szerint" data-szurok>
              <button type="button" className={s.chip} aria-pressed={inStock} onClick={() => { setInStock(v => !v); setPreorder(false); }} data-szuro="keszleten">Csak készleten</button>
              <button type="button" className={s.chip} aria-pressed={preorder} onClick={() => { setPreorder(v => !v); setInStock(false); }} data-szuro="elorendeles">Előrendelések</button>
              {games.length > 1 && games.map(g => <button key={g} type="button" className={s.chip} aria-pressed={game === g} onClick={() => setGame(game === g ? '' : g)} data-szuro-jatek={g}>{g}</button>)}
              {Object.entries(STORE_LABELS).map(([id, label]) => <button key={id} type="button" className={s.chip} aria-pressed={store === id} onClick={() => setStore(store === id ? '' : id)} data-szuro-bolt={id}>{label}</button>)}
            </div>
            <div className={s.toolbar}>
              <span aria-live="polite" data-talalat>{shown.length} termék</span>
              <label><span className={s.hp}>Rendezés</span><select className={s.select} value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Rendezés">{SORTS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select></label>
            </div>
          </div>
          {shown.length === 0 ? (
            <div className={s.empty}><p>Ezekkel a szűrőkkel nincs találat.</p>{filtered && <button type="button" className={s.linkBtn} onClick={reset}>Szűrők törlése</button>}</div>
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
