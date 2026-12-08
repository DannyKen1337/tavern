"use client";
import { useCallback, useEffect, useRef, useState } from 'react';
import s from './PlayerLogin.module.css';

// Játékosfiók a nyilvános oldalakon (lib/playerAccount.js): belépés Google- vagy Discord-fiókkal, jelszó nélkül.
// LoginButtons: a gombok (csak az elérhető belépési módok); AccountStrip: az űrlapok tetején „Belépve: …” vagy a
// gombok; usePlayerAccount: a belépett játékos a böngészőben (GET /api/fiok).
// A belépés a teljes lapon fut (beágyazva is: target=_top), mert a Google és a Discord nem nyílik meg keretben.

// a Discord jele (Simple Icons, CC0), mint a weboldal fejlécében
const DISCORD_PATH = 'M20.317 4.37a19.79 19.79 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.865-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.74 19.74 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.058a.082.082 0 0 0 .031.056 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.1 13.1 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.3 12.3 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.84 19.84 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z';

export const GoogleIcon = () => (
  <svg viewBox="0 0 48 48" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
  </svg>
);
export const DiscordIcon = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d={DISCORD_PATH} /></svg>;

export const loginHref = (provider, back, { link = false } = {}) => `/api/fiok/belepes/${provider}?vissza=${encodeURIComponent(back || '/fiok')}${link ? '&osszekotes=1' : ''}`;

// A jelenlegi oldal címe (a belépés után ide tér vissza; a beágyazott nézet ?embed=1 nélkül)
export function currentPath() {
  if (typeof window === 'undefined') return '/fiok';
  const u = new URL(window.location.href);
  u.searchParams.delete('embed');
  return `${u.pathname}${u.search}`;
}

// back nélkül a jelenlegi oldalra tér vissza (a kattintáskor számolva)
export function useOAuthStart() {
  const [leaving, setLeaving] = useState('');
  const lock = useRef('');
  useEffect(() => {
    const reset = (e) => { if (e.persisted) { lock.current = ''; setLeaving(''); } };
    window.addEventListener('pageshow', reset);
    return () => window.removeEventListener('pageshow', reset);
  }, []);
  const start = useCallback((e, provider, freshHref = '') => {
    if (lock.current) { e.preventDefault(); return; }
    if (freshHref) e.currentTarget.href = freshHref;
    lock.current = provider;
    setLeaving(provider);
  }, []);
  return [leaving, start];
}

const BUTTONS = [
  { p: 'google', cls: 'google', icon: <GoogleIcon />, label: 'Google-lel' },
  { p: 'discord', cls: 'discord', icon: <DiscordIcon />, label: 'Discorddal' },
];

export function LoginButtons({ providers = [], back, embed = false, verb = 'Belépés' }) {
  const [leaving, start] = useOAuthStart();
  if (!providers.length) return null;
  return (
    <div className={s.buttons} data-belepes-gombok>
      {BUTTONS.filter(b => providers.includes(b.p)).map(b => (
        <a
          key={b.p}
          className={`${s.btn} ${s[b.cls]}`}
          href={loginHref(b.p, back)}
          {...(embed ? { target: '_top' } : {})}
          data-belepes={b.p}
          aria-disabled={leaving ? 'true' : undefined}
          aria-busy={leaving === b.p ? 'true' : undefined}
          onClick={(e) => start(e, b.p, back ? '' : loginHref(b.p, currentPath()))}
        >
          {b.icon}<span>{leaving === b.p ? 'Átirányítás…' : `${verb} ${b.label}`}</span>
        </a>
      ))}
    </div>
  );
}

export async function logoutPlayer() {
  try {
    const res = await fetch('/api/fiok', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'LOGOUT' }), cache: 'no-store' });
    return res.ok;
  } catch {
    return false;
  }
}

// Az űrlapok teteje: belépve a név és a Fiókom / Kilépés, különben a belépés gombjai egy rövid mondattal.
// back: hová térjen vissza a belépés után (alapból a jelenlegi oldal)
export function AccountStrip({ account, providers = [], back, embed = false, text = 'Lépj be, és legközelebb nem kell kitöltened az adataidat.' }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const logout = async () => {
    if (busy) return;
    setBusy(true); setFailed(false);
    if (await logoutPlayer()) { window.location.reload(); return; }
    setBusy(false); setFailed(true);
  };
  if (account) {
    const shown = account.nick || account.name || account.email || 'játékos';
    const via = Object.keys(account.providers || {}).map(p => (p === 'google' ? 'Google' : 'Discord')).join(', ');
    return (
      <div className={s.strip} data-belepve>
        <span className={s.who}>Belépve: <b>{shown}</b>{via ? <span className={s.via}> ({via})</span> : null}</span>
        <span className={s.links}>
          <a href="/fiok" {...(embed ? { target: '_top' } : {})}>Fiókom</a>
          <button type="button" disabled={busy} onClick={logout} data-sav-kilepes>{busy ? 'Kilépés…' : 'Kilépés'}</button>
        </span>
        {failed && <span className={s.stripError} role="alert">Nem sikerült kilépni. Próbáld újra.</span>}
      </div>
    );
  }
  if (!providers.length) return null;
  return (
    <div className={`${s.strip} ${s.stripLogin}`} data-belepes-sav>
      <p className={s.text}>{text}</p>
      <LoginButtons providers={providers} back={back} embed={embed} />
    </div>
  );
}

// A belépett játékos a böngészőben (pl. a naptár fejlécéhez): { loaded, account, providers, refresh }
export function usePlayerAccount() {
  const [state, setState] = useState({ loaded: false, account: null, providers: [] });
  const load = useCallback(() => fetch('/api/fiok', { cache: 'no-store' })
    .then(res => (res.ok ? res.json() : null))
    .then(data => ({ loaded: true, account: data?.account || null, providers: data?.providers || [] }))
    .catch(() => ({ loaded: true, account: null, providers: [] })), []);
  const refresh = useCallback(() => load().then(setState), [load]);
  useEffect(() => {
    let alive = true;
    load().then(st => { if (alive) setState(st); });
    return () => { alive = false; };
  }, [load]);
  return { ...state, refresh };
}
