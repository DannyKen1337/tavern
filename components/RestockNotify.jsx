"use client";
import { useId, useRef, useState } from 'react';
import Link from 'next/link';
import s from './Shop.module.css';

export default function RestockNotify({ product, className = '' }) {
  const dialog = useRef(null);
  const input = useRef(null);
  const uid = useId();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState('');
  const [error, setError] = useState('');

  const open = async () => {
    setError('');
    dialog.current?.showModal();
    if (done || email) return;
    try {
      const res = await fetch('/api/fiok', { cache: 'no-store' });
      const data = await res.json().catch(() => null);
      if (data?.account?.email) setEmail(prev => prev || data.account.email);
    } catch {
      setError('');
    }
  };
  const close = () => dialog.current?.close();

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    const value = email.trim();
    if (!/^\S+@\S+\.\S+$/.test(value)) {
      setError('Érvényes e-mail-címet adj meg.');
      input.current?.focus();
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/shop/restock', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ productId: product.id, email: value, website: e.target.website?.value || '' }) });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.suggestion ? `${data.error} Erre gondoltál: ${data.suggestion}?` : data?.error || 'Most nem sikerült. Próbáld újra.');
        input.current?.focus();
        return;
      }
      setDone(value);
    } catch {
      setError('Nincs internetkapcsolat. Próbáld újra.');
    } finally {
      setBusy(false);
    }
  };

  const errId = `${uid}-hiba`;
  const hintId = `${uid}-tipp`;
  return (
    <>
      <button type="button" className={`${s.notifyBtn} ${className}`} onClick={open} data-ujra-van={product.id}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8" /><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0" /></svg>
        {done ? 'Szólunk, ha újra van' : 'Szólj, ha újra van'}
      </button>
      <dialog ref={dialog} className={s.dialog} aria-labelledby={`${uid}-cim`} onClick={(e) => { if (e.target === dialog.current) close(); }} data-ujra-van-ablak>
        <div className={s.dialogIn}>
          <h2 id={`${uid}-cim`} className={s.h2}>{done ? 'Kész, szólunk!' : 'Szólunk, ha újra van'}</h2>
          <p className={s.dialogProduct}>{product.name}</p>
          {done ? (
            <>
              <p className={s.dialogText} role="status" data-ujra-van-kesz>Amint újra kapható, írunk a(z) <b>{done}</b> címre. Egy levelet küldünk, utána töröljük a feliratkozásod.</p>
              <button type="button" className={`${s.cta} ${s.ctaBig}`} onClick={close}>Rendben</button>
            </>
          ) : (
            <form onSubmit={submit} noValidate className={s.dialogForm}>
              <div className={s.field}>
                <label htmlFor={`${uid}-email`} className={s.fieldLabel}>E-mail-cím</label>
                <input ref={input} id={`${uid}-email`} className={s.input} type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={error ? true : undefined} aria-describedby={[hintId, error && errId].filter(Boolean).join(' ')} maxLength={200} data-ujra-van-email />
                {error && <p id={errId} className={s.err} role="alert" data-ujra-van-hiba>{error}</p>}
              </div>
              <input className={s.hp} type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" />
              <p id={hintId} className={s.note}>Csak erről a termékről küldünk egy levelet, amikor újra kapható. Utána töröljük a címed, legkésőbb 180 nap múlva akkor is. Részletek: <Link href="/adatkezeles" target="_blank" className={s.inlineLink}>adatkezelési tájékoztató</Link>.</p>
              <div className={s.dialogActions}>
                <button type="button" className={s.linkBtn} onClick={close}>Mégse</button>
                <button type="submit" className={s.cta} disabled={busy} data-ujra-van-kuld>{busy ? 'Mentés…' : 'Kérem az értesítést'}</button>
              </div>
            </form>
          )}
        </div>
      </dialog>
    </>
  );
}
