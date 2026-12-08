"use client";
import { useState } from 'react';
import Link from 'next/link';
import { LoginButtons, GoogleIcon, DiscordIcon, loginHref, useOAuthStart } from '@/components/PlayerLogin';
import { Field, ICONS } from '@/components/FormKit';
import PlayerPrefs from '@/components/PlayerPrefs';
import { getGameConfig } from '@/lib/gameConfig';
import { topicLabel } from '@/lib/playerPrefs';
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

const TZ = 'Europe/Budapest';
const STORE_LABELS = { debrecen: 'Tavern Debrecen', jatekceh: 'JátékCéh', miskolc: 'Tavern Miskolc' };
const validDate = (value) => { const d = new Date(value); return isNaN(d.getTime()) ? null : d; };
function formatDate(value) {
  const d = validDate(value);
  return d ? d.toLocaleDateString('hu-HU', { timeZone: TZ, month: 'long', day: 'numeric', weekday: 'long', hour: '2-digit', minute: '2-digit' }) : '';
}
// a dátum lapja: nap, rövid hónap, a hét napja és az időpont külön (a listák és a következő esemény kártyája)
function dateParts(value) {
  const d = validDate(value);
  if (!d) return null;
  const f = (o) => d.toLocaleString('hu-HU', { timeZone: TZ, ...o });
  return { day: f({ day: 'numeric' }).replace('.', ''), month: f({ month: 'short' }).replace('.', ''), weekday: f({ weekday: 'long' }), time: f({ hour: '2-digit', minute: '2-digit' }) };
}
const money = (n) => `${n.toLocaleString('hu-HU')} Ft`;
const gameOf = (category) => getGameConfig(category || 'Egyéb');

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
          <LoginButtons providers={providers} back={back || '/fiok'} />
          <ul className={s.perks}>
            <li>Gyorsabb jelentkezés és előrendelés</li>
            <li>Minden foglalásod egy helyen</li>
          </ul>
          <p className={s.small}>Fiók nélkül is jelentkezhetsz. <a href={PRIVACY_URL} target="_blank" rel="noopener noreferrer">Adatkezelés</a></p>
        </>
      ) : <p className={s.p}>A belépés most nem érhető el. Fiók nélkül is jelentkezhetsz.</p>}
      {back && <p className={s.small}><a href={back}>‹ Vissza</a></p>}
    </section>
  );
}

function RegStatus({ r }) {
  if (!r.upcoming) return <span className={`${s.chip} ${s.done}`}>Lezajlott</span>;
  if (r.pending) return <span className={`${s.chip} ${s.wait}`}>Megerősítésre vár</span>;
  if (r.queue) return <span className={`${s.chip} ${s.wait}`}>Várólista{r.queuePosition ? `: ${r.queuePosition}.` : ''}</span>;
  return <span className={`${s.chip} ${s.ok}`}>Hely biztosítva</span>;
}

function DateTile({ value, color }) {
  const d = dateParts(value);
  if (!d) return <span className={s.tile} aria-hidden="true">–</span>;
  return (
    <span className={s.tile} style={{ '--game': color }} aria-hidden="true">
      <b>{d.day}</b><small>{d.month}</small>
    </span>
  );
}

// A legközelebbi esemény: a képernyő első kérdése („mikor és hova megyek legközelebb?”)
function NextEvent({ r }) {
  if (!r) {
    return (
      <section className={`${s.card} ${s.next} ${s.nextEmpty}`} aria-labelledby="fiok-kov" data-fiok-kovetkezo="">
        <p id="fiok-kov" className={s.emptyTitle}>Nincs közelgő eseményed.</p>
        <p className={s.muted}>Nézd meg, mi lesz a héten a boltokban.</p>
        <div className={s.actions}><a className={s.primary} href="/naptar">Naptár</a></div>
      </section>
    );
  }
  const g = gameOf(r.category);
  const d = dateParts(r.date);
  return (
    <section className={`${s.card} ${s.next}`} style={{ '--game': g.color }} aria-labelledby="fiok-kov" data-fiok-kovetkezo={r.eventId} data-jelentkezes={r.eventId}>
      <div className={s.nextBody}>
        {d && (
          <div className={s.nextDate} aria-hidden="true">
            <b>{d.day}</b><span>{d.month}</span>
          </div>
        )}
        <div className={s.nextMain}>
          <span className={s.label}>Következő eseményed</span>
          <h2 id="fiok-kov" className={s.nextTitle}><a href={`/esemeny/${encodeURIComponent(r.eventId)}`}>{r.name}</a></h2>
          <span className={s.nextMeta}>{d ? `${d.weekday}, ${d.time}` : formatDate(r.date)}{r.store ? ` · ${r.store}` : ''}</span>
          {r.username && <span className={s.rowSub}>{r.username} néven</span>}
        </div>
        <img className={s.nextLogo} src={g.logo} alt={r.category || 'Esemény'} width="96" height="96" loading="eager" />
      </div>
      <div className={s.nextFoot}>
        <RegStatus r={r} />
        <span className={s.grow} />
        <a className={s.ghost} href={`/esemeny/${encodeURIComponent(r.eventId)}`}>Részletek</a>
        {r.cancelUrl && <a className={s.cancel} href={r.cancelUrl} data-lemondas>Lemondás</a>}
      </div>
    </section>
  );
}

function RegRow({ r }) {
  const g = gameOf(r.category);
  const d = dateParts(r.date);
  return (
    <li className={`${s.row} ${r.upcoming ? '' : s.past}`} data-jelentkezes={r.eventId}>
      <DateTile value={r.date} color={g.color} />
      <div className={s.rowMain}>
        <a className={s.rowTitle} href={`/esemeny/${encodeURIComponent(r.eventId)}`}>{r.name}</a>
        <span className={s.rowSub}>{d ? `${d.weekday}, ${d.time}` : formatDate(r.date)}{r.store ? ` · ${r.store}` : ''}{r.username ? ` · ${r.username} néven` : ''}</span>
      </div>
      <div className={s.rowSide}>
        <RegStatus r={r} />
        {r.cancelUrl && <a className={s.cancel} href={r.cancelUrl} data-lemondas>Lemondás</a>}
      </div>
    </li>
  );
}

function Registrations({ upcoming, past }) {
  return (
    <>
      {upcoming.length ? <ul className={s.list} data-fiok-jelentkezesek>{upcoming.map(r => <RegRow key={r.eventId} r={r} />)}</ul>
        : <p className={s.muted}>Más közelgő jelentkezésed nincs. <a href="/naptar">Naptár ›</a></p>}
      {past.length > 0 && (
        <details className={s.more}>
          <summary>Korábbi események ({past.length})</summary>
          <ul className={s.list}>{past.map(r => <RegRow key={r.eventId} r={r} />)}</ul>
        </details>
      )}
    </>
  );
}

function Preorders({ list }) {
  if (!list.length) return <p className={s.muted}>Még nincs előrendelésed. <a href="/elorendeles">Előrendelés ›</a></p>;
  return (
    <ul className={s.list} data-fiok-elorendelesek>
      {list.map(o => {
        const st = PREORDER_STATUS[o.status] || PREORDER_STATUS.varakozik;
        const g = gameOf(o.category);
        return (
          <li key={o.productId} className={`${s.row} ${o.status === 'atveve' ? s.past : ''} ${o.status === 'megerkezett' ? s.ready : ''}`} data-elorendeles={o.productId}>
            <img className={s.thumb} src={g.logo} alt="" width="44" height="44" loading="lazy" />
            <div className={s.rowMain}>
              <span className={s.rowTitle}>{o.name}</span>
              <span className={s.rowSub}>{o.quantity} db{o.releaseDate ? ` · megjelenés: ${o.releaseDate}` : ''}{o.pickupStore ? ` · átvétel: ${o.pickupStore}` : ''}</span>
            </div>
            <div className={s.rowSide}>
              {o.price !== null && <span className={s.price}>{money(o.price * o.quantity)}</span>}
              <span className={`${s.chip} ${s[st.tone]}`}>{st.text}</span>
              {o.cancelUrl && <a className={s.cancel} href={o.cancelUrl} data-lemondas>Lemondás</a>}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

// Az értesítések röviden; a szerkesztő egy kattintásra nyílik (a mentés után is itt marad)
function PrefsSummary({ account, onSaved }) {
  const p = account.prefs;
  const stores = (p.stores || []).map(id => STORE_LABELS[id]).filter(Boolean);
  const games = p.games?.length ? p.games.join(', ') : 'Mindegyik';
  const topics = (p.topics || []).map(topicLabel).filter(Boolean);
  const channels = [p.email && 'e-mail', p.push && 'telefon'].filter(Boolean);
  return (
    <>
      <dl className={s.facts}>
        <div><dt>Boltok</dt><dd>{stores.length ? stores.join(', ') : '–'}</dd></div>
        <div><dt>Játékok</dt><dd>{games}</dd></div>
        <div><dt>Miről</dt><dd>{topics.length ? topics.join(', ') : '–'}</dd></div>
        <div><dt>Hogyan</dt><dd className={channels.length ? s.on : s.off}>{channels.length ? channels.join(' és ') : 'nem kérsz értesítést'}</dd></div>
      </dl>
      <details className={s.edit}>
        <summary>Módosítás</summary>
        <PlayerPrefs key={JSON.stringify(p)} account={account} onSaved={onSaved} />
      </details>
    </>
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
    <>
    <dl className={s.facts}>
      <div><dt>Felhasználónév</dt><dd>{account.nick || '–'}</dd></div>
      <div><dt>Teljes név</dt><dd>{account.name || '–'}</dd></div>
      <div><dt>E-mail</dt><dd data-fiok-email>{account.email || 'nincs'}</dd></div>
    </dl>
    <details className={s.edit}>
    <summary>Szerkesztés</summary>
    <form className={s.form} onSubmit={save} noValidate data-fiok-adatok>
      <Field id="fiok-nick" label="Felhasználónév" icon={ICONS.badge} hint="Ez jelenik meg nyilvánosan a jelentkezők között." value={values.nick} onChange={set('nick')} error={errors.nick} maxLength={24} autoComplete="nickname" autoCapitalize="none" />
      <Field id="fiok-name" label="Teljes név" icon={ICONS.user} hint="Csak a szervezők látják." value={values.name} onChange={set('name')} error={errors.name} maxLength={120} autoComplete="name" />
      <p className={s.small}>{account.email ? 'A visszaigazolásokat az e-mail-címedre küldjük.' : 'Nincs e-mail-címed: jelentkezéskor add meg.'}</p>
      {state && state !== 'busy' && state !== 'saved' && <p className={s.error} role="alert">{state}</p>}
      <div className={s.actions}>
        <button type="submit" className={s.primary} disabled={!dirty || state === 'busy'}>{state === 'busy' ? 'Mentés…' : 'Mentés'}</button>
        {state === 'saved' && <span className={s.saved} role="status">Elmentve.</span>}
      </div>
    </form>
    </details>
    </>
  );
}

function Logins({ account, providers, onChange }) {
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState('');
  const [leaving, start] = useOAuthStart();
  const linked = Object.keys(account.providers || {});
  const shown = [...new Set([...linked, ...providers])];
  const unlink = async (p) => {
    if (busy || !window.confirm(`Leválasztod a ${LABEL[p]}-fiókodat? Utána azzal nem tudsz belépni ide.`)) return;
    setMsg(''); setBusy(p);
    try { onChange((await post({ action: 'UNLINK', provider: p })).account); } catch (err) { setMsg(err.message); } finally { setBusy(''); }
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
                ? linked.length > 1 && <button type="button" className={s.ghost} disabled={!!busy} onClick={() => unlink(p)}>{busy === p ? 'Leválasztás…' : 'Leválasztás'}</button>
                : providers.includes(p) && (
                  <a className={s.ghost} href={loginHref(p, '/fiok', { link: true })} data-osszekotes={p} aria-disabled={leaving ? 'true' : undefined} aria-busy={leaving === p ? 'true' : undefined} onClick={(e) => start(e, p)}>
                    {leaving === p ? 'Átirányítás…' : 'Összekötés'}
                  </a>
                )}
            </li>
          );
        })}
      </ul>
      {msg && <p className={s.error} role="alert">{msg}</p>}
      <p className={s.small}>Bármelyikkel beléphetsz ugyanebbe a fiókba.</p>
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
          <p className={s.small}>A fiók azonnal törlődik. A leadott jelentkezéseid és előrendeléseid megmaradnak, a levélben kapott linkkel lemondhatod őket.</p>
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

// A fejléc sora: a legfontosabb tudnivaló (átvehető előrendelés, különben a következő esemény)
function headline(data) {
  if (!data) return '';
  const ready = data.preorders.filter(o => o.status === 'megerkezett');
  if (ready.length) return ready.length === 1 ? `Átveheted: ${ready[0].name}${ready[0].pickupStore ? `, ${ready[0].pickupStore}` : ''}.` : `${ready.length} előrendelésed megérkezett, átveheted őket.`;
  const next = data.registrations.find(r => r.upcoming);
  if (!next) return '';
  const d = dateParts(next.date);
  return `Következő: ${d ? `${d.weekday} ${d.time}` : formatDate(next.date)}${next.store ? `, ${next.store}` : ''}.`;
}

function Stats({ data }) {
  const up = data.registrations.filter(r => r.upcoming);
  const active = data.preorders.filter(o => o.status !== 'atveve');
  const ready = data.preorders.filter(o => o.status === 'megerkezett').length;
  const items = [
    ['Esemény', up.filter(r => !r.queue && !r.pending).length, ''],
    ['Várólista', up.filter(r => r.queue).length, ''],
    ['Előrendelés', active.length, ready ? `${ready} átvehető` : ''],
  ];
  return (
    <dl className={s.stats} data-fiok-szamok>
      {items.map(([label, n, note]) => (
        <div key={label} className={note ? s.statHot : ''}>
          <dt>{label}</dt>
          <dd><b>{n}</b>{note && <small>{note}</small>}</dd>
        </div>
      ))}
    </dl>
  );
}

export default function PlayerAccountPage({ account: initial, providers = [], data, error = '', back = '', notice = '' }) {
  const [account, setAccount] = useState(initial);
  const signedIn = !!account;
  if (!signedIn) {
    return (
      <main className={s.page}>
        <div className={s.wrap}>
          <header className={s.head}>
            <h1 className={s.title}>Belépés</h1>
            <p className={s.sub}>Google- vagy Discord-fiókkal.</p>
          </header>
          <SignedOut providers={providers} error={error} back={back} notice={notice} />
          <BackNav />
        </div>
      </main>
    );
  }
  const upcoming = data ? data.registrations.filter(r => r.upcoming) : [];
  const past = data ? data.registrations.filter(r => !r.upcoming) : [];
  const via = Object.keys(account.providers || {}).map(p => LABEL[p]).join(' és ');
  const shownName = account.nick || account.name || 'Játékos';
  return (
    <main className={s.page}>
      <div className={`${s.wrap} ${s.wide}`}>
        <header className={s.profile}>
          <span className={s.monogram} aria-hidden="true">{shownName.trim().charAt(0).toUpperCase()}</span>
          <div className={s.profileMain}>
            <h1 className={s.hello}>Szia, {shownName}!</h1>
            <p className={s.lead} data-fiok-fo>{headline(data) || (via ? `Belépve ${via}-fiókkal.` : '')}</p>
          </div>
          {data && <Stats data={data} />}
        </header>

        {notice && <p className={s.notice} role="status" data-fiok-uzenet>{notice === 'new' ? 'Kész a fiókod!' : `A ${LABEL[notice]}-fiókodat összekötöttük: mostantól azzal is beléphetsz.`}</p>}
        {error && <p className={s.error} role="alert" data-fiok-hiba>{error}</p>}
        {!account.email && (
          <p className={s.hint} role="note" data-fiok-nincs-email>
            Nincs megerősített e-mail-címed, ezért e-mailes értesítést nem kaphatsz. Erősítsd meg a címed a Discordban, és lépj be újra, vagy köss be Google-fiókot.
          </p>
        )}
        {/* az első belépés után: mi érdekli, és hogyan értesítsünk (lib/playerPrefs.js) */}
        {!account.prefs && (
          <section className={`${s.card} ${s.first}`} aria-labelledby="fiok-elso" data-fiok-elso>
            <h2 id="fiok-elso" className={s.h2}>Mi érdekel?</h2>
            <p className={s.p}>Jelöld be, és szólunk, ha van újdonság.</p>
            <PlayerPrefs account={account} onSaved={setAccount} onboarding back={back} />
          </section>
        )}
        {back && account.prefs && <p className={s.small}><a href={back} data-vissza>‹ Vissza oda, ahol jártál</a></p>}

        <div className={s.grid}>
          <div className={s.col}>
            {data ? <NextEvent r={upcoming[0]} /> : <p className={s.error}>A jelentkezéseidet most nem sikerült betölteni.</p>}
            {data && (
              <section className={s.card} aria-labelledby="fiok-jel">
                <h2 id="fiok-jel" className={s.h2}>Jelentkezéseid</h2>
                <Registrations upcoming={upcoming.slice(1)} past={past} />
              </section>
            )}
            <section className={s.card} aria-labelledby="fiok-elo">
              <div className={s.cardHead}>
                <h2 id="fiok-elo" className={s.h2}>Előrendeléseid</h2>
                <a className={s.headLink} href="/elorendeles">Új előrendelés ›</a>
              </div>
              {data ? <Preorders list={data.preorders} /> : <p className={s.error}>Az előrendeléseidet most nem sikerült betölteni.</p>}
            </section>
          </div>

          <aside className={s.col} aria-label="Beállítások">
            {account.prefs && (
              <section className={`${s.card} ${s.side}`} aria-labelledby="fiok-ert">
                <h2 id="fiok-ert" className={s.h3}>Értesítések</h2>
                <PrefsSummary account={account} onSaved={setAccount} />
              </section>
            )}
            <section className={`${s.card} ${s.side}`} aria-labelledby="fiok-adat">
              <h2 id="fiok-adat" className={s.h3}>Adataid</h2>
              <Profile account={account} onSaved={setAccount} />
            </section>
            <section className={`${s.card} ${s.side}`} aria-labelledby="fiok-mod">
              <h2 id="fiok-mod" className={s.h3}>Belépési módok</h2>
              <Logins account={account} providers={providers} onChange={setAccount} />
            </section>
            <section className={`${s.card} ${s.side}`} aria-labelledby="fiok-kezeles">
              <h2 id="fiok-kezeles" className={s.h3}>Fiók</h2>
              <Danger account={account} />
              <p className={s.small}><a href={PRIVACY_URL} target="_blank" rel="noopener noreferrer">Adatkezelési tájékoztató</a></p>
            </section>
          </aside>
        </div>
        <BackNav />
      </div>
    </main>
  );
}

function BackNav() {
  return (
    <nav className={s.back} aria-label="Tovább">
      <Link href="/naptar">‹ Naptár</Link>
      <Link href="/elorendeles">Előrendelés</Link>
      <Link href="/">Főoldal</Link>
    </nav>
  );
}
