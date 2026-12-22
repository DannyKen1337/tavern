"use client";
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useCart } from '@/lib/shop/cart';
import { formatHuf } from '@/lib/shop/money';
import { maxForCart, suggestedProducts } from '@/lib/shop/catalogView';
import { firstError, pickStore, readSavedStore, saveStore } from '@/lib/shop/checkoutStore';
import { gameHref } from '@/lib/shop/slug';
import { ProductImage, Stepper, STORE_LABELS, storeList, useClickGuard } from '@/components/ShopParts';
import ShopProductCard from '@/components/ShopProductCard';
import Tick from '@/components/ui/Tick';
import { productHref } from '@/lib/shop/slug';
import s from './Shop.module.css';

const noop = () => () => {};
const savedStore = () => readSavedStore(window.localStorage);
const FIELD_IDS = { store: 'kosar-bolt', name: 'kosar-nev', email: 'kosar-email', phone: 'kosar-tel', terms: 'kosar-aszf', form: 'kosar-hiba' };

function TextField({ id, label, error, hint, ...input }) {
  const describedBy = [hint && `${id}-tipp`, error && `${id}-hiba`].filter(Boolean).join(' ') || undefined;
  return (
    <div className={s.field} data-mezo={id}>
      <label htmlFor={id} className={s.fieldLabel}>{label}</label>
      <input id={id} className={s.input} aria-invalid={error ? true : undefined} aria-describedby={describedBy} {...input} />
      {hint && <p id={`${id}-tipp`} className={s.fieldHint}>{hint}</p>}
      {error && <p id={`${id}-hiba`} className={s.err}>{error}</p>}
    </div>
  );
}

function EmptyCart({ gone, products }) {
  const picks = suggestedProducts(products, 4);
  const games = [...new Set(products.map(p => p.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'hu'));
  return (
    <div className={s.emptyCart} data-kosar-ures>
      <div className={s.empty}>
        <h1 className={s.h2}>{gone ? 'A kosaradban lévő termékek már nem rendelhetők' : 'A kosarad üres'}</h1>
        <p>Nézz körül, mit tehetnél bele.</p>
        <Link href="/webshop" className={s.linkBtn}>Vissza a webshopba</Link>
      </div>
      {games.length > 0 && (
        <nav className={s.gameLinks} aria-label="Játékok" data-jatek-linkek>
          {games.map(g => <Link key={g} href={gameHref(g)} className={s.gameChip}>{g}</Link>)}
        </nav>
      )}
      {picks.length > 0 && (
        <section aria-labelledby="ajanlott-cim" data-ajanlott>
          <h2 id="ajanlott-cim" className={s.relatedTitle}>Ajánljuk</h2>
          <ul className={s.grid}>{picks.map(p => <li key={p.id}><ShopProductCard product={p} /></li>)}</ul>
        </section>
      )}
    </div>
  );
}

const commonStores = (lines) => lines.reduce((acc, l) => acc.filter(id => storeList(l.product.stores).includes(id)), Object.keys(STORE_LABELS));

export default function ShopCart({ products, account = null, paymentsOn = true }) {
  const cart = useCart();
  const guard = useClickGuard(1500);
  const byId = useMemo(() => new Map(products.map(p => [p.id, p])), [products]);
  const lines = cart.items.map(i => ({ ...i, product: byId.get(i.productId) })).filter(l => l.product);
  const gone = cart.items.length - lines.length;
  const stores = commonStores(lines);
  const [store, setStore] = useState('');
  const saved = useSyncExternalStore(noop, savedStore, () => '');
  const chosen = pickStore(stores, store, saved);
  const choose = (id) => { setStore(id); saveStore(window.localStorage, id); };
  const [name, setName] = useState(account?.name || '');
  const [email, setEmail] = useState(account?.email || '');
  const [phone, setPhone] = useState(account?.phone || '');
  const [attempt, setAttempt] = useState(0);
  const [terms, setTerms] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState({});
  const total = lines.reduce((sum, l) => sum + l.product.price * l.quantity, 0);

  const submit = guard(async (e) => {
    e.preventDefault();
    const next = {};
    if (!name.trim()) next.name = 'Add meg a teljes neved.';
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) next.email = 'Érvényes e-mail-címet adj meg.';
    if (phone.replace(/\D/g, '').length < 8) next.phone = 'Add meg a telefonszámod.';
    if (!chosen) next.store = 'Válaszd ki, hol veszed át.';
    if (!terms) next.terms = 'A rendeléshez fogadd el az ÁSZF-et.';
    setErrors(next);
    setAttempt(n => n + 1);
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      const res = await fetch('/api/shop/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: lines.map(l => ({ productId: l.productId, quantity: l.quantity })), shipping: { type: 'pickup', store: chosen }, customer: { name, email, phone }, acceptTerms: true, website: e.target.website?.value || '' }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.checkoutUrl) {
        setErrors({ [data?.field && ['name', 'email', 'phone', 'store', 'terms'].includes(data.field) ? data.field : 'form']: data?.error || 'A rendelés most nem sikerült. Próbáld újra.' });
        setAttempt(n => n + 1);
        setBusy(false);
        return;
      }
      window.location.assign(data.checkoutUrl);
    } catch {
      setErrors({ form: 'Nincs internetkapcsolat. Próbáld újra.' });
      setAttempt(n => n + 1);
      setBusy(false);
    }
  });

  useEffect(() => {
    const key = firstError(errors);
    if (!attempt || !key) return;
    const el = document.getElementById(FIELD_IDS[key]);
    if (!el) return;
    const target = key === 'store' ? el.querySelector('input') || el : el;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    target.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
    target.focus({ preventScroll: true });
  }, [attempt]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!lines.length) return <EmptyCart gone={gone > 0} products={products} />;

  return (
    <div className={s.cartLayout}>
      <section className={s.panel} aria-labelledby="kosar-cim">
        <h1 id="kosar-cim" className={s.h2}>Kosár</h1>
        {gone > 0 && <p className={s.note}>Néhány termék időközben elfogyott vagy lekerült, ezeket kivettük.</p>}
        <ul className={s.lines} data-kosar-sorok>
          {lines.map(({ product: p, quantity }) => {
            const max = maxForCart(p);
            return (
              <li key={p.id} className={s.line} data-kosar-sor={p.id}>
                <Link href={productHref(p)} className={s.lineImg} tabIndex={-1} aria-hidden="true"><ProductImage product={p} /></Link>
                <div className={s.lineMain}>
                  <div className={s.lineTop}><Link href={productHref(p)} className={s.lineName}>{p.name}</Link><b className={s.lineSum}>{formatHuf(p.price * quantity)}</b></div>
                  <span className={`${s.note} ${s.num}`}>{formatHuf(p.price)} / db{quantity > max ? ` · most csak ${max} db rendelhető` : ''}</span>
                  <div className={s.lineCtl}>
                    <Stepper value={quantity} max={max} name={p.name} onChange={(v) => cart.setQty(p.id, v, max)} />
                    <button type="button" className={s.remove} onClick={() => cart.remove(p.id)}>Törlés</button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
        <div className={s.total}><span>Végösszeg</span><span data-vegosszeg>{formatHuf(total)}</span></div>
        <p className={s.note} data-fizetes-szoveg>Kártyával fizetsz a Stripe biztonságos oldalán.</p>
      </section>

      <form className={s.panel} onSubmit={submit} noValidate data-penztar>
        <h2 className={s.h2}>Átvétel és adatok</h2>
        {!paymentsOn && <p className={s.err} data-fizetes-ki>Az online fizetés hamarosan indul. Addig a termékeket előrendelheted.</p>}
        <fieldset className={s.group} id={FIELD_IDS.store} aria-describedby={errors.store ? 'kosar-bolt-hiba' : undefined} data-bolt-valaszto>
          <legend className={s.legend}>Hol veszed át?</legend>
          {stores.length === 0
            ? <p className={s.err}>Ezeket a termékeket nem lehet ugyanabban a boltban átvenni. Rendeld meg őket külön.</p>
            : <div className={s.storeOpts}>{stores.map(id => <label key={id} className={s.storeOpt}><input type="radio" name="store" value={id} checked={chosen === id} onChange={() => choose(id)} aria-invalid={errors.store ? true : undefined} data-bolt={id} />{STORE_LABELS[id]}</label>)}</div>}
          {stores.length === 1 && <p className={s.fieldHint}>Ezeket a termékeket csak itt lehet átvenni.</p>}
          {errors.store && <p id="kosar-bolt-hiba" className={s.err}>{errors.store}</p>}
        </fieldset>
        <div className={s.group}>
          <p className={s.legend}>Elérhetőségeid</p>
          <TextField id={FIELD_IDS.name} label="Teljes név" value={name} onChange={(e) => setName(e.target.value)} error={errors.name} autoComplete="name" maxLength={120} enterKeyHint="next" />
          <TextField id={FIELD_IDS.email} label="E-mail-cím" type="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} error={errors.email} autoComplete="email" autoCapitalize="none" spellCheck={false} enterKeyHint="next" hint="Ide küldjük a visszaigazolást és a számlát." />
          <TextField id={FIELD_IDS.phone} label="Telefonszám" type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} error={errors.phone} autoComplete="tel" maxLength={25} enterKeyHint="done" />
        </div>
        <input className={s.hp} type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" />
        <label className={s.terms}><span className="tv-check"><input type="checkbox" id={FIELD_IDS.terms} className="tv-check-input" checked={terms} onChange={(e) => setTerms(e.target.checked)} aria-invalid={errors.terms ? true : undefined} aria-describedby={errors.terms ? 'kosar-aszf-hiba' : undefined} data-aszf /><Tick /></span><span>Elfogadom az <a href="/aszf" target="_blank" rel="noopener">ÁSZF-et</a> és az <a href="/adatkezeles" target="_blank" rel="noopener">adatkezelési tájékoztatót</a>.</span></label>
        {errors.terms && <p id="kosar-aszf-hiba" className={s.err}>{errors.terms}</p>}
        {errors.form && <p id={FIELD_IDS.form} className={s.err} role="alert" tabIndex={-1} data-penztar-hiba>{errors.form}</p>}
        <button type="submit" className={`${s.cta} ${s.ctaBig}`} disabled={busy || !paymentsOn || stores.length === 0} data-fizetes>{busy ? 'Átirányítás a fizetéshez…' : `Tovább a fizetéshez · ${formatHuf(total)}`}</button>
      </form>
    </div>
  );
}
