'use client';
import { useSyncExternalStore } from 'react';
import s from './TestBadge.module.css';

const KEY = 'tavern-teszt-jelzes-rejtve';

const listeners = new Set();
const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const readHidden = () => { try { return sessionStorage.getItem(KEY) === '1'; } catch { return false; } };

export default function TestBadgeView() {
  const hidden = useSyncExternalStore(subscribe, readHidden, () => false);
  if (hidden) return null;
  const hide = () => {
    try { sessionStorage.setItem(KEY, '1'); } catch {}
    listeners.forEach(fn => fn());
  };
  return (
    <div className={s.badge} data-teszt-jelveny>
      <span className={s.label} data-tesztkornyezet role="note"><span className={s.long}>Tesztkörnyezet</span><span className={s.short}>Teszt</span></span>
      <a className={s.mail} href="/teszt-posta" target="tavern-teszt-posta" data-teszt-posta-link><span className={s.long}>Teszt postafiók</span><span className={s.short}>Posta</span></a>
      <button type="button" className={s.close} onClick={hide} data-teszt-jelzes-rejt aria-label="Tesztkörnyezet jelzés elrejtése" title="Elrejtés (a böngésző újranyitásakor visszajön)">×</button>
    </div>
  );
}
