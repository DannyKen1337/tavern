"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { LoginButtons } from '@/components/PlayerLogin';
import s from './SaveEventButton.module.css';

// „Mentés” gomb az eseményoldalon és a naptár esemény-ablakában (lib/savedEvents.js, a felhasználó kérése, 2026-12-12).
// Belépve egy koppintással menti a fiókba (újra koppintva kiveszi); belépés nélkül felajánlja a Google- / Discord-belépést,
// és utána az eseményoldalra tér vissza, ahol magától elmenti (?mentes=1). A mentett események a Fiókom › Eseményeim alatt.
// A mentések egy közös tárban vannak, így az oldal több gombja (pl. a naptár és az ablak) együtt vált.

const SERVER = { status: 'idle', loggedIn: false, saved: new Set(), providers: [] };
let snap = SERVER;
const subs = new Set();
const emit = (next) => { snap = { ...snap, ...next }; subs.forEach(f => f()); };

function load() {
  if (snap.status !== 'idle') return;
  emit({ status: 'loading' });
  fetch('/api/fiok/mentes', { cache: 'no-store' })
    .then(r => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
    .then(d => emit({ status: 'ready', loggedIn: !!d.loggedIn, saved: new Set(d.saved || []), providers: d.providers || [] }))
    .catch(() => emit({ status: 'error' }));
}
const subscribe = (f) => { subs.add(f); load(); return () => subs.delete(f); };

export function useSavedEvents() {
  return useSyncExternalStore(subscribe, () => snap, () => SERVER);
}

// Mentés / kivétel: azonnal vált, hiba esetén visszaáll. A kérések egymás után mennek (gyors egymás utáni koppintásnál se
// érjen a szerverre fordított sorrendben), és a szerver listáját csak az utolsó kérés után vesszük át.
let chain = Promise.resolve();
let seq = 0;
export function setEventSaved(eventId, want) {
  const my = ++seq;
  const before = snap.saved;
  const next = new Set(before);
  if (want) next.add(eventId); else next.delete(eventId);
  emit({ saved: next });
  const run = chain.then(async () => {
    try {
      const res = await fetch('/api/fiok/mentes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ eventId, saved: want }), cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (my === seq) emit({ saved: before, ...(res.status === 401 ? { loggedIn: false } : {}) });
        return { ok: false, error: data.error || 'Most nem sikerült. Próbáld újra.' };
      }
      if (my === seq) emit({ saved: new Set(data.ids || [...next]) });
      return { ok: true };
    } catch {
      if (my === seq) emit({ saved: before });
      return { ok: false, error: 'Nincs kapcsolat. Próbáld újra.' };
    }
  });
  chain = run;
  return run;
}

const BOOKMARK = 'M7 3.5h10a1.5 1.5 0 0 1 1.5 1.5v15.2a.5.5 0 0 1-.8.4L12 16.4l-5.7 4.2a.5.5 0 0 1-.8-.4V5A1.5 1.5 0 0 1 7 3.5z';

const idOf = (evt) => String(evt?._id || evt?.id || '');
const inFrame = () => { try { return window.self !== window.top; } catch { return true; } };
const noSubscribe = () => () => {};
// a beágyazott naptárból (weboldal, webshop) a fiók és a belépés a teljes lapon nyílik
const useInFrame = () => useSyncExternalStore(noSubscribe, inFrame, () => false);

// autoSave: az eseményoldalon a belépés után (?mentes=1) magától elmenti
// compact: kisebb gomb a magyarázó szöveg nélkül (a naptár lista nézetének kártyáján, a külső jelentkezésű eseményeknél)
export default function SaveEventButton({ evt, autoSave = false, compact = false, className = '' }) {
  const store = useSavedEvents();
  const frame = useInFrame();
  const eventId = idOf(evt);
  const [askLogin, setAskLogin] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const [past] = useState(() => (evt?.date ? new Date(evt.date).getTime() < Date.now() : false));
  const autoDone = useRef(false);
  const saved = store.saved.has(eventId);

  useEffect(() => {
    if (!autoSave || autoDone.current || store.status !== 'ready' || !eventId) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get('mentes') !== '1') return;
    autoDone.current = true;
    url.searchParams.delete('mentes');
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
    if (!store.loggedIn || store.saved.has(eventId)) return;
    setEventSaved(eventId, true).then(r => { if (r.ok) setMsg('Elmentve a fiókodba.'); else setError(r.error); });
  }, [autoSave, store.status, store.loggedIn, store.saved, eventId]);

  if (!eventId || past) return null;
  // a belépés gombjai nélkül (nincs beállítva belépési mód) a gomb sem jelenik meg
  if (store.status === 'ready' && !store.loggedIn && !store.providers.length) return null;

  const toggle = async () => {
    setError(''); setMsg('');
    if (store.status !== 'ready') return;
    if (!store.loggedIn) { setAskLogin(v => !v); return; }
    if (busy) return;
    setBusy(true);
    const want = !saved;
    const r = await setEventSaved(eventId, want);
    setBusy(false);
    if (!r.ok) { setError(r.error); return; }
    setMsg(want ? 'Elmentve a fiókodba.' : 'Kivetted a mentettek közül.');
  };

  const label = store.status !== 'ready' ? 'Mentés' : saved ? 'Mentve' : 'Mentés';
  return (
    <div className={`${s.wrap} ${compact ? s.compact : ''} ${className}`} data-mentes>
      <div className={s.row}>
        <button
          type="button"
          className={s.btn}
          aria-pressed={store.loggedIn ? saved : undefined}
          aria-expanded={!store.loggedIn && store.status === 'ready' ? askLogin : undefined}
          aria-busy={busy || store.status === 'loading' ? 'true' : undefined}
          disabled={store.status === 'error'}
          onClick={toggle}
          data-mentes-gomb
        >
          <svg viewBox="0 0 24 24" aria-hidden="true" className={saved ? s.filled : undefined}><path d={BOOKMARK} /></svg>
          <span>{label}</span>
        </button>
        {!compact && <p className={s.note}>
          {saved
            ? <>Megtalálod a <a href="/fiok" target={frame ? '_top' : undefined}>Fiókom</a> oldalon, az eseményeid között.</>
            : 'A szervezők látják, hogy elmentetted, és üzenhetnek az eseményről.'}
        </p>}
        {compact && saved && <a className={s.compactLink} href="/fiok" target={frame ? '_top' : undefined}>Fiókom</a>}
      </div>
      <p className={s.live} role="status" aria-live="polite">{msg}</p>
      {error && <p className={s.error} role="alert">{error}</p>}
      {askLogin && !store.loggedIn && (
        <div className={s.login} data-mentes-belepes>
          <p className={s.loginText}>A mentéshez lépj be. Utána visszahozunk ide, és elmentjük az eseményt.</p>
          <LoginButtons providers={store.providers} back={`/esemeny/${encodeURIComponent(eventId)}?mentes=1`} embed={frame} />
        </div>
      )}
    </div>
  );
}
