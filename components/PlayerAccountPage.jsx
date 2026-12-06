"use client";
import { useState } from 'react';
import Link from 'next/link';
import { LoginButtons, GoogleIcon, DiscordIcon, loginHref } from '@/components/PlayerLogin';
import { Field, ICONS } from '@/components/FormKit';
import PlayerPrefs from '@/components/PlayerPrefs';
import s from './PlayerAccountPage.module.css';

// A játékos fiókja (/fiok, app/(naptar)/fiok/page.jsx). Belépés nélkül a belépés gombjai, belépve a jelentkezések,
// az előrendelések, az adatok, a belépési módok és a fiók kezelése. A lemondás a levelekben is kiküldött linkekkel megy
// (ugyanaz a megerősítő oldal: /leiratkozas, /elorendeles/lemondas).
const PRIVACY_URL = process.env.NEXT_PUBLIC_PRIVACY_URL || '/adatkezeles';
const LABEL = { google: 'Google', discord: 'Discord' };
const ICON = { google: <GoogleIcon />, discord: <DiscordIcon /> };
const PREORDER_STATUS = {
  varakozik: { text: 'Előrendelve', tone: 'wait' },
  megerkezett: { text: 'Megérkezett, átveheted', tone: 'ok' },
  fizetve: { text: 'Kifizetve', tone: 'ok' },
  atveve: { text: 'Átvéve', tone: 'done' },
};

function formatDate(value) {
  const d = new Date(value);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleDateString('hu-HU', { month: 'long', day: 'numeric', weekday: 'long', hour: '2-digit', minute: '2-digit' });
}

async function post(body) {
  const res = await fetch('/api/fiok', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data || data.error) throw Object.assign(new Error(data?.error || 'Most nem sikerült. Próbáld újra később.'), { field: data?.field });
  return data;
}

function SignedOut({ providers, error, back, notice }) {
  return (
    <section className={s.card} data-fiok-belepes aria-label="Belépés">
      {notice === 'deleted' && <p className={s.notice} role="status" data-fiok-torolve>A fiókodat töröltük.</p>}
      {error && <p className={s.error} role="alert" data-fiok-hiba>{error}</p>}
      {providers.length ? (
        <>
          <p className={s.p}>Új jelszót nem kell kitalálnod, és mi sem tárolunk jelszót: a belépésed biztonságára a Google, illetve a Discord vigyáz.</p>
          <LoginButtons providers={providers} back={back || '/fiok'} />
          <ul className={s.perks}>
            <li>A jelentkezésnél és az előrendelésnél kitöltjük helyetted az adataidat.</li>
            <li>Egy helyen látod a jelentkezéseidet és az előrendeléseidet, és le is mondhatod őket.</li>
          </ul>
          <p className={s.small}>Fiók nélkül is ugyanúgy jelentkezhetsz, mint eddig. Az első belépéskor a nevedet és az e-mail-címedet kapjuk meg a Google-től, illetve a Discordtól. <a href={PRIVACY_URL} target="_blank" rel="noopener noreferrer">Adatkezelési tájékoztató</a></p>
        </>
      ) : <p className={s.p}>A belépés most nem érhető el. Fiók nélkül is ugyanúgy jelentkezhetsz, mint eddig.</p>}
      {back && <p className={s.small}><a href={back}>‹ Vissza</a></p>}
    </section>
  );
}

function Registrations({ list }) {
  if (!list.length) return <p className={s.muted}>Még nincs jelentkezésed. <a href="/naptar">Nézd meg a naptárat ›</a></p>;
  return (
    <ul className={s.list} data-fiok-jelentkezesek>
      {list.map(r => (
        <li key={r.eventId} className={`${s.row} ${r.upcoming ? '' : s.past}`} data-jelentkezes={r.eventId}>
          <div className={s.rowMain}>
            <a className={s.rowTitle} href={`/esemeny/${encodeURIComponent(r.eventId)}`}>{r.name}</a>
            <span className={s.rowSub}>{formatDate(r.date)}{r.store ? ` · ${r.store}` : ''}{r.username ? ` · ${r.username} néven` : ''}</span>
          </div>
          <div className={s.rowSide}>
            {!r.upcoming ? <span className={`${s.chip} ${s.done}`}>Lezajlott</span>
              : r.pending ? <span className={`${s.chip} ${s.wait}`}>Megerősítésre vár</span>
              : r.queue ? <span className={`${s.chip} ${s.wait}`}>Várólista{r.queuePosition ? `: ${r.queuePosition}.` : ''}</span>
              : <span className={`${s.chip} ${s.ok}`}>Hely biztosítva</span>}
            {r.cancelUrl && <a className={s.cancel} href={r.cancelUrl} data-lemondas>Lemondás</a>}
          </div>
        </li>
      ))}
    </ul>
  );
}

function Preorders({ list }) {
  if (!list.length) return <p className={s.muted}>Még nincs előrendelésed. <a href="/elorendeles">Nézd meg az előrendeléseket ›</a></p>;
  return (
    <ul className={s.list} data-fiok-elorendelesek>
      {list.map(o => {
        const st = PREORDER_STATUS[o.status] || PREORDER_STATUS.varakozik;
        return (
          <li key={o.productId} className={`${s.row} ${o.status === 'atveve' ? s.past : ''}`} data-elorendeles={o.productId}>
            <div className={s.rowMain}>
              <span className={s.rowTitle}>{o.name}</span>
              <span className={s.rowSub}>{o.quantity} db{o.category ? ` · ${o.category}` : ''}{o.releaseDate ? ` · megjelenés: ${o.releaseDate}` : ''}{o.pickupStore ? ` · átvétel: ${o.pickupStore}` : ''}</span>
            </div>
            <div className={s.rowSide}>
              <span className={`${s.chip} ${s[st.tone]}`}>{st.text}</span>
              {o.cancelUrl && <a className={s.cancel} href={o.cancelUrl} data-lemondas>Lemondás</a>}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function Profile({ account, onSaved }) {
  const [values, setValues] = useState({ nick: account.nick, name: account.name });
  const [errors, setErrors] = useState({});
  const [state, setState] = useState(''); // '' | busy | saved | error szöveg
  const dirty = values.nick !== account.nick || values.name !== account.name;
  const save = async (e) => {
    e.preventDefault();
    setState('busy'); setErrors({});
    try {
      const data = await post({ action: 'SAVE', nick: values.nick, name: values.name });
      onSaved(data.account);
      setState('saved');
    } catch (err) {
      if (err.field) { setErrors({ [err.field]: err.message }); setState(''); } else setState(err.message);
    }
  };
  const set = (f) => (e) => { setValues(v => ({ ...v, [f]: e.target.value })); if (state === 'saved') setState(''); };
  return (
    <form className={s.form} onSubmit={save} noValidate data-fiok-adatok>
      <Field id="fiok-nick" label="Felhasználónév" icon={ICONS.badge} hint="Ez jelenik meg nyilvánosan a jelentkezők között." value={values.nick} onChange={set('nick')} error={errors.nick} maxLength={24} autoComplete="nickname" autoCapitalize="none" />
      <Field id="fiok-name" label="Teljes név" icon={ICONS.user} hint="Csak a szervezők látják." value={values.name} onChange={set('name')} error={errors.name} maxLength={120} autoComplete="name" />
      <p className={s.small}>E-mail-cím: <b data-fiok-email>{account.email || 'nincs'}</b>. {account.email ? 'A Google- vagy a Discord-fiókodból jön, ide kapod a visszaigazolásokat.' : 'A Discord-fiókodban nincs megerősített e-mail-cím, ezért jelentkezéskor add meg.'}</p>
      {state && state !== 'busy' && state !== 'saved' && <p className={s.error} role="alert">{state}</p>}
      <div className={s.actions}>
        <button type="submit" className={s.primary} disabled={!dirty || state === 'busy'}>{state === 'busy' ? 'Mentés…' : 'Mentés'}</button>
        {state === 'saved' && <span className={s.saved} role="status">Elmentve.</span>}
      </div>
    </form>
  );
}

function Logins({ account, providers, onChange }) {
  const [msg, setMsg] = useState('');
  const linked = Object.keys(account.providers || {});
  const shown = [...new Set([...linked, ...providers])];
  const unlink = async (p) => {
    if (!window.confirm(`Leválasztod a ${LABEL[p]}-fiókodat? Utána azzal nem tudsz belépni ide.`)) return;
    setMsg('');
    try { onChange((await post({ action: 'UNLINK', provider: p })).account); } catch (err) { setMsg(err.message); }
  };
  return (
    <>
      <ul className={s.logins} data-fiok-modok>
        {shown.map(p => {
          const info = account.providers?.[p];
          return (
            <li key={p} className={s.login} data-mod={p} data-osszekotve={info ? '' : undefined}>
              <span className={`${s.loginIcon} ${s[p]}`}>{ICON[p]}</span>
              <span className={s.rowMain}>
                <b>{LABEL[p]}</b>
                <span className={s.rowSub}>{info ? (p === 'google' ? info.email || info.name : info.nick || info.username) || 'Összekötve' : 'Nincs összekötve'}</span>
              </span>
              {info
                ? linked.length > 1 && <button type="button" className={s.ghost} onClick={() => unlink(p)}>Leválasztás</button>
                : providers.includes(p) && <a className={s.ghost} href={loginHref(p, '/fiok', { link: true })} data-osszekotes={p}>Összekötés</a>}
            </li>
          );
        })}
      </ul>
      {msg && <p className={s.error} role="alert">{msg}</p>}
      <p className={s.small}>Ha mindkettőt összekötöd, bármelyikkel beléphetsz ugyanebbe a fiókba.</p>
    </>
  );
}

function Danger({ account }) {
  const [step, setStep] = useState(''); // '' | confirm | busy
  const [msg, setMsg] = useState('');
  const go = async (action) => {
    setStep('busy'); setMsg('');
    try { await post({ action }); window.location.href = action === 'DELETE' ? '/fiok?torolve=1' : '/fiok'; } catch (err) { setMsg(err.message); setStep(''); }
  };
  return (
    <div className={s.danger}>
      <div className={s.actions}>
        <button type="button" className={s.ghost} disabled={step === 'busy'} onClick={() => go('LOGOUT')} data-kilepes>Kilépés</button>
        <button type="button" className={s.ghost} disabled={step === 'busy'} onClick={() => go('LOGOUT_ALL')}>Kilépés minden eszközről</button>
        {step !== 'confirm' && <button type="button" className={s.ghostDanger} disabled={step === 'busy'} onClick={() => setStep('confirm')} data-fiok-torles>Fiók törlése</button>}
      </div>
      {step === 'confirm' && (
        <div className={s.confirm} role="alertdialog" aria-labelledby="torles-cim">
          <p id="torles-cim" className={s.p}><b>Biztosan törlöd a fiókodat{account.nick ? ` (${account.nick})` : ''}?</b></p>
          <p className={s.small}>A fiókod adatai azonnal törlődnek. A már leadott jelentkezéseid és előrendeléseid megmaradnak (azokat a levélben kapott linkkel tudod lemondani), és a megszokott idő után törlődnek.</p>
          <div className={s.actions}>
            <button type="button" className={s.dangerBtn} onClick={() => go('DELETE')} data-torles-igen>Igen, törlöm</button>
            <button type="button" className={s.ghost} onClick={() => setStep('')}>Mégse</button>
          </div>
        </div>
      )}
      {msg && <p className={s.error} role="alert">{msg}</p>}
    </div>
  );
}

export default function PlayerAccountPage({ account: initial, providers = [], data, error = '', back = '', notice = '' }) {
  const [account, setAccount] = useState(initial);
  const signedIn = !!account;
  return (
    <main className={s.page}>
      <div className={s.wrap}>
        <header className={s.head}>
          <h1 className={s.title}>{signedIn ? (account.nick ? `Szia, ${account.nick}!` : 'Szia!') : 'Belépés a Tavernbe'}</h1>
          <p className={s.sub}>{signedIn ? 'Itt látod a jelentkezéseidet és az előrendeléseidet.' : 'Google- vagy Discord-fiókkal, jelszó nélkül.'}</p>
        </header>

        {!signedIn ? <SignedOut providers={providers} error={error} back={back} notice={notice} /> : (
          <>
            {notice && <p className={s.notice} role="status" data-fiok-uzenet>{notice === 'new' ? 'Kész a fiókod! Mostantól a jelentkezésnél és az előrendelésnél kitöltjük helyetted az adataidat.' : `A ${LABEL[notice]}-fiókodat összekötöttük: mostantól azzal is beléphetsz.`}</p>}
            {error && <p className={s.error} role="alert" data-fiok-hiba>{error}</p>}
            {/* az első belépés után: mi érdekli, és hogyan értesítsünk (lib/playerPrefs.js) */}
            {!account.prefs && (
              <section className={`${s.card} ${s.first}`} aria-labelledby="fiok-elso" data-fiok-elso>
                <h2 id="fiok-elso" className={s.h2}>Mi érdekel?</h2>
                <p className={s.p}>Válaszd ki, melyik boltok és játékok érdekelnek, és szóljunk-e a versenyekről, az előrendelésekről és a hírekről.</p>
                <PlayerPrefs account={account} onSaved={setAccount} onboarding back={back} />
              </section>
            )}
            {back && account.prefs && <p className={s.small}><a href={back} data-vissza>‹ Vissza oda, ahol jártál</a></p>}
            <section className={s.card} aria-labelledby="fiok-jel">
              <h2 id="fiok-jel" className={s.h2}>Jelentkezéseid</h2>
              {data ? <Registrations list={data.registrations} /> : <p className={s.error}>A jelentkezéseidet most nem sikerült betölteni.</p>}
            </section>
            <section className={s.card} aria-labelledby="fiok-elo">
              <h2 id="fiok-elo" className={s.h2}>Előrendeléseid</h2>
              {data ? <Preorders list={data.preorders} /> : <p className={s.error}>Az előrendeléseidet most nem sikerült betölteni.</p>}
            </section>
            {account.prefs && (
              <section className={s.card} aria-labelledby="fiok-ert">
                <h2 id="fiok-ert" className={s.h2}>Értesítések</h2>
                <PlayerPrefs key={JSON.stringify(account.prefs)} account={account} onSaved={setAccount} />
              </section>
            )}
            <section className={s.card} aria-labelledby="fiok-adat">
              <h2 id="fiok-adat" className={s.h2}>Adataid</h2>
              <Profile account={account} onSaved={setAccount} />
            </section>
            <section className={s.card} aria-labelledby="fiok-mod">
              <h2 id="fiok-mod" className={s.h2}>Belépési módok</h2>
              <Logins account={account} providers={providers} onChange={setAccount} />
            </section>
            <section className={s.card} aria-labelledby="fiok-kezeles">
              <h2 id="fiok-kezeles" className={s.h2}>Fiók</h2>
              <Danger account={account} />
              <p className={s.small}><a href={PRIVACY_URL} target="_blank" rel="noopener noreferrer">Adatkezelési tájékoztató</a></p>
            </section>
          </>
        )}

        <nav className={s.back} aria-label="Tovább">
          <Link href="/naptar">‹ Naptár</Link>
          <Link href="/elorendeles">Előrendelés</Link>
          <Link href="/">Főoldal</Link>
        </nav>
      </div>
    </main>
  );
}
