"use client";
import { useEffect, useState } from 'react';
import { storeStatus } from '@/weblap/lib/stores';
import s from '@/weblap/fooldal.module.css';

// Egy bolt "nyitva / zárva" állapota: a szerver kiszámolja (JavaScript nélkül is látszik), a böngésző percenként frissíti.
// Nyitva: lüktető pont, és a böngészőben a zárásig hátralévő idő („még 3 óra 12 perc”).
// hours: a bolt nyitvatartása a tartalomból ({ 0: ['11:00', '20:00'], 1: null, ... }); closures: a zárva napjai
// (az admin Zárva napok oldaláról: { from, to, message }). Zárva napon „Ma zárva”, alatta az admin üzenete (showNote).
export default function StoreStatus({ hours, closures, initial, className = '', noteClassName = '', showNote = true, dotOpen = '#8fd3a5', dotClosed = '#8a8079' }) {
  const [status, setStatus] = useState(initial);
  useEffect(() => {
    const tick = () => setStatus(storeStatus({ hours, closures }));
    const first = setTimeout(tick, 0);
    const t = setInterval(tick, 60 * 1000);
    return () => { clearTimeout(first); clearInterval(t); };
  }, [hours, closures]);
  if (!status) return <span className={className}>Nyitvatartás hamarosan</span>;
  const dot = <span aria-hidden="true" className={status.open ? s.openDot : undefined} style={{ width: 9, height: 9, borderRadius: '50%', background: status.open ? dotOpen : status.closed ? '#e07a5f' : dotClosed, flex: 'none' }} />;
  if (status.closed) return (
    <span className={className} aria-live="polite" data-zarva-nap style={{ display: 'inline-flex', flexDirection: 'column', gap: 2 }}>
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>{dot}{status.text}{status.next && <span className={s.closesIn}>· {status.next[0].toLowerCase()}{status.next.slice(1)}</span>}</span>
      {showNote && status.note && <span className={`${s.closedNote} ${noteClassName}`} data-zarva-uzenet>{status.note}</span>}
    </span>
  );
  return (
    <span className={className} aria-live="polite" style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
      {dot}
      {status.text}
      {status.open && Number.isInteger(status.closesIn) && <span className={s.closesIn} data-zarasig aria-hidden="true">· még {status.closesIn >= 60 ? `${Math.floor(status.closesIn / 60)} óra${status.closesIn % 60 ? ` ${status.closesIn % 60} perc` : ''}` : `${status.closesIn} perc`}</span>}
    </span>
  );
}
