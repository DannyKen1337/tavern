"use client";
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { GAME_CONFIG } from '@/lib/gameConfig';
import { inApp, isBannerPage } from '@/lib/installApp';
import { canNotify, OPEN_EVENT, readNotifications, saveNotifications, stopNotifications } from '@/lib/publicPush';
import { toast } from '@/lib/toast';
import SwapText from './ui/SwapText';
import Tick from './ui/Tick';
import s from './Notifications.module.css';

const STORES = [['debrecen', 'Tavern Debrecen'], ['jatekceh', 'JátékCéh'], ['miskolc', 'Tavern Miskolc']];
const GAMES = Object.keys(GAME_CONFIG).filter(g => g !== 'Egyéb');
const LATER_KEY = 'tavern-ertesites-kesobb';
const LATER_MS = 60 * 24 * 60 * 60 * 1000;
const remember = () => { try { localStorage.setItem(LATER_KEY, String(Date.now())); } catch { /* nincs tárhely */ } };
const flip = (list, x) => (list.includes(x) ? list.filter(y => y !== x) : [...list, x]);

// Az értesítések ablaka és az alkalmazásban egyszer felajánló kártya. Az ablakot bármelyik „Értesítések” gomb nyitja (OPEN_EVENT).
export default function Notifications({ pathname }) {
  const dialog = useRef(null);
  const [on, setOn] = useState(false);
  const [stores, setStores] = useState(STORES.map(x => x[0]));
  const [games, setGames] = useState([]); // üres: minden játék
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState(null); // { text, error }
  const [offer, setOffer] = useState(false);
  const [done, setDone] = useState('');

  const later = () => { setOffer(false); remember(); };

  useEffect(() => {
    if (!canNotify()) return undefined;
    const open = () => {
      setNote(null);
      setOffer(false);
      dialog.current?.showModal();
      readNotifications().then((r) => { setOn(r.on); if (r.on) { setStores(r.stores); setGames(r.games); } }).catch(() => {});
    };
    window.addEventListener(OPEN_EVENT, open);
    return () => window.removeEventListener(OPEN_EVENT, open);
  }, []);

  useEffect(() => {
    if (!canNotify() || !inApp() || !isBannerPage(pathname) || Notification.permission !== 'default') return undefined;
    try { if (Date.now() - Number(localStorage.getItem(LATER_KEY) || 0) < LATER_MS) return undefined; } catch { /* nincs tárhely */ }
    const timer = setTimeout(() => setOffer(true), 6000);
    return () => clearTimeout(timer);
  }, [pathname]);

  useEffect(() => {
    if (!done) return undefined;
    const t = setTimeout(() => setDone(''), 2400);
    return () => clearTimeout(t);
  }, [done]);

  const act = (name, work) => async () => {
    setBusy(name);
    setNote(null);
    try { toast(await work()); } catch (e) { setNote({ text: e.message, error: true }); } finally { setBusy(''); }
  };
  const save = act('save', async () => { await saveNotifications({ stores, games }); const was = on; setOn(true); later(); setDone(was ? 'Elmentve' : 'Bekapcsolva'); return was ? 'Elmentettük a beállításaidat.' : 'Bekapcsolva. Szólunk, ha van valami érdekes.'; });
  const stop = act('stop', async () => { await stopNotifications(); setOn(false); setDone(''); return 'Kikapcsolva. Nem küldünk több értesítést.'; });
  const close = () => dialog.current?.close();

  return (
    <>
      {offer && (
        <aside className={s.offer} aria-label="Értesítések" data-ertesites-ajanlat>
          <p><b>Szóljunk a versenyekről?</b> Te választod ki, melyik bolt és játék érdekel.</p>
          <div><button type="button" onClick={() => window.dispatchEvent(new Event(OPEN_EVENT))}>Igen, kérem</button><button type="button" onClick={later}>Nem most</button></div>
        </aside>
      )}
      <dialog ref={dialog} className={s.dialog} aria-labelledby="ertesites-cim" onClick={(e) => { if (e.target === dialog.current) close(); }} data-ertesitesek={on ? 'be' : 'ki'}>
        <div className={s.body}>
          <header><h2 id="ertesites-cim">Értesítések</h2><button type="button" onClick={close} aria-label="Bezárás"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg></button></header>
          <p>Versenyekről, megjelenésekről és hírekről szólunk a telefonodon.</p>
          <fieldset><legend>Melyik bolt érdekel?</legend>
            {STORES.map(([id, name]) => <label key={id}><input type="checkbox" checked={stores.includes(id)} onChange={() => setStores(v => flip(v, id))} /><span><Tick />{name}</span></label>)}
          </fieldset>
          <fieldset><legend>Melyik játék?</legend>
            <label><input type="checkbox" checked={!games.length} onChange={() => setGames([])} /><span><Tick />Mindegyik</span></label>
            {GAMES.map(g => <label key={g}><input type="checkbox" checked={games.includes(g)} onChange={() => setGames(v => flip(v, g))} /><span><Tick />{g}</span></label>)}
          </fieldset>
          {note && <p className={s.error} role="alert">{note.text}</p>}
          <button type="button" className={s.save} onClick={save} disabled={!!busy || !stores.length} data-ertesites-be><SwapText text={busy === 'save' ? 'Egy pillanat…' : done || (on ? 'Mentés' : 'Bekapcsolom')} sizes={['Egy pillanat…', 'Bekapcsolva', 'Bekapcsolom']} /></button>
          {on && <button type="button" className={s.stop} onClick={stop} disabled={!!busy} data-ertesites-ki>{busy === 'stop' ? 'Egy pillanat…' : 'Kikapcsolom'}</button>}
          <small>Bármikor módosíthatod vagy kikapcsolhatod itt. Nevet és e-mail címet nem kérünk. <Link href="/adatkezeles" onClick={close}>Adatkezelés</Link></small>
        </div>
      </dialog>
    </>
  );
}
