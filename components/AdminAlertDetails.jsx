"use client";
import Link from 'next/link';
import { STORES } from '@/components/calendar/shared';
import { useBookingDecision, DEFAULT_SEATS } from '@/components/TableBookingAdmin';
import s from './AdminAlerts.module.css';
import { ArrowLabel } from '@/components/ui/LinkText';

// A felhívás kártyáinak részletei gépen (components/AdminAlerts.jsx, 2026-12-08 a látványterv szerint): az
// asztalfoglalási kérések helyben elfogadhatók / elutasíthatók (ugyanaz a szerkeszthető levél nyílik, mint a Foglalások
// fülön; a helyek száma a megadott létszám, más számhoz a Foglalások fül léptetője kell), és a legfrissebb új levelek.
const SHOW = 3;
const TZ = 'Europe/Budapest';
export const bookingDay = (date) => {
  const d = new Date(`${date}T12:00:00`);
  return `${d.toLocaleDateString('hu-HU', { weekday: 'long' })}, ${d.toLocaleDateString('hu-HU', { month: 'short', day: 'numeric' })}`;
};
const mailTime = (date) => {
  const d = new Date(date);
  const day = (x) => x.toLocaleDateString('hu-HU', { timeZone: TZ });
  const time = d.toLocaleTimeString('hu-HU', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
  return day(d) === day(new Date()) ? time : `${d.toLocaleDateString('hu-HU', { timeZone: TZ, month: 'short', day: 'numeric' })} ${time}`;
};

function BookingItem({ b, app, todayKey }) {
  const { busy, setMailFor, modal } = useBookingDecision(b, app, b.maxPeople || DEFAULT_SEATS);
  const past = b.date < todayKey;
  const canDecide = app.canManageStore ? app.canManageStore(b.store) : true;
  return (
    <div className={s.item} data-felhivas-foglalas={b.id}>
      <span className={s.itemMain}>
        <span><b>{b.name}</b>{b.maxPeople ? <span className={`${s.meta} ${s.num}`}> · {b.maxPeople} fő</span> : null}</span>
        <span className={`${s.meta} ${s.num}`}>{STORES[b.store]?.name} · {bookingDay(b.date)}, {b.from}–{b.to}{past ? ' · már elmúlt' : ''}</span>
        {b.note && <span className={s.note}>„{b.note}”</span>}
      </span>
      {canDecide && (
        <span className={s.buttons}>
          {!past && <button type="button" className={s.accept} disabled={busy} onClick={() => setMailFor('accept')} data-felhivas-elfogad>Elfogadom</button>}
          <button type="button" className={s.reject} disabled={busy} onClick={() => setMailFor('reject')} data-felhivas-elutasit>Elutasítom</button>
        </span>
      )}
      {modal}
    </div>
  );
}

export function BookingAlertDetails({ app, bookings, todayKey, moreHref, onMore }) {
  const rest = bookings.length - SHOW;
  return (
    <>
      {bookings.slice(0, SHOW).map(b => <BookingItem key={b.id} b={b} app={app} todayKey={todayKey} />)}
      {rest > 0 && <Link href={moreHref} className={s.more} onClick={(ev) => { if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.button !== 0) return; ev.preventDefault(); onMore(); }}><ArrowLabel text={`És még ${rest} kérés ›`} /></Link>}
    </>
  );
}

export function MailAlertDetails({ mails, total }) {
  const rest = total - mails.length;
  return (
    <>
      {mails.map(m => (
        <Link key={m.id} href={`/admin/levelek?level=${encodeURIComponent(m.id)}`} className={s.mail} data-felhivas-level={m.id}>
          <span className={s.unreadDot} aria-hidden="true" />
          <span className={s.itemMain}><b>{m.from || 'Ismeretlen feladó'}</b><span className={s.subject}>{m.subject || '(nincs tárgy)'}</span></span>
          <span className={`${s.when} ${s.num}`}><span>{m.date ? mailTime(m.date) : ''}</span>{m.box && <span>{m.box}</span>}</span>
        </Link>
      ))}
      {rest > 0 && <Link href="/admin/levelek" className={s.more}><ArrowLabel text={`És még ${rest} új levél ›`} /></Link>}
    </>
  );
}
