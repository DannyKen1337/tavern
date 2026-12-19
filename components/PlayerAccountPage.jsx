"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { LoginButtons, GoogleIcon, DiscordIcon, loginHref, useOAuthStart } from '@/components/PlayerLogin';
import PlayerPrefs from '@/components/PlayerPrefs';
import { getGameConfig } from '@/lib/gameConfig';
import { topicLabel } from '@/lib/playerPrefs';
import { markFromAccount } from '@/lib/fromAccount';
import { setEventSaved } from '@/components/SaveEventButton';
import s from './PlayerAccountPage.module.css';
import { ArrowLabel } from '@/components/ui/LinkText';

// A játékos fiókja (/fiok, app/(naptar)/fiok/page.jsx). Belépés nélkül a belépés gombjai. Belépve (2026-12-08, a felhasználó
// kérése: gépen ne legyen lineáris) három nézet: Áttekintés (a következő esemény, a négy hét naptára, a jelentkezések és az
// előrendelések), Értesítések, Fiók és belépés. Gépen bal oldali menü, telefonon fülek; a nézet a címben (#ertesitesek, #fiok).
// A lemondás a levelekben is kiküldött linkekkel megy (ugyanaz a megerősítő oldal: /leiratkozas, /elorendeles/lemondas).
const PRIVACY_URL = process.env.NEXT_PUBLIC_PRIVACY_URL || '/adatkezeles';
const LABEL = { google: 'Google', discord: 'Discord' };
const ICON = { google: <GoogleIcon />, discord: <DiscordIcon /> };
const PREORDER_STATUS = {
  varakozik: { text: 'Előrendelve', tone: 'wait' },
  megerkezett: { text: 'Megérkezett, átveheted', tone: 'ok' },
  fizetve: { text: 'Kifizetve', tone: 'ok' },
  atveve: { text: 'Átvéve', tone: 'done' },
};
const VIEWS = [
  ['attekintes', 'Áttekintés'],
  ['ertesitesek', 'Értesítések'],
  ['fiok', 'Fiók és belépés'],
];
const VIEW_IDS = VIEWS.map(([id]) => id);

const TZ = 'Europe/Budapest';
const STORE_LABELS = { debrecen: 'Tavern Debrecen', jatekceh: 'JátékCéh', miskolc: 'Tavern Miskolc' };
const validDate = (value) => { const d = new Date(value); return isNaN(d.getTime()) ? null : d; };
// Az esemény időpontja időzóna nélküli magyar idő ("2026-12-10T17:00"): falióraként kezeljük (UTC-ként beolvasva és
// kiírva), így a szerveren (a Vercelen UTC) és a böngészőben ugyanaz; a valódi időbélyegek (Z-vel) Budapest szerint
const NAIVE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/;
function when(value) {
  const naive = typeof value === 'string' && NAIVE.test(value);
  const d = validDate(naive ? `${value}Z` : value);
  return d && { d, timeZone: naive ? 'UTC' : TZ };
}
function formatDate(value) {
  const w = when(value);
  return w ? w.d.toLocaleDateString('hu-HU', { timeZone: w.timeZone, month: 'long', day: 'numeric', weekday: 'long', hour: '2-digit', minute: '2-digit' }) : '';
}
function dateParts(value) {
  const w = when(value);
  if (!w) return null;
  const f = (o) => w.d.toLocaleString('hu-HU', { timeZone: w.timeZone, ...o });
  return { day: f({ day: 'numeric' }).replace('.', ''), month: f({ month: 'short' }).replace('.', ''), weekday: f({ weekday: 'long' }), time: f({ hour: '2-digit', minute: '2-digit' }) };
}
const dayKey = (value) => { const w = when(value); return w ? w.d.toLocaleDateString('sv-SE', { timeZone: w.timeZone }) : ''; };
const money = (n) => `${n.toLocaleString('hu-HU')} Ft`;
const gameOf = (category) => getGameConfig(category || 'Egyéb');
const eventHref = (r) => `/esemeny/${encodeURIComponent(r.eventId)}`;

async function post(body) {
  const res = await fetch('/api/fiok', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data || data.error) throw Object.assign(new Error(data?.error || 'Most nem sikerült. Próbáld újra később.'), { field: data?.field });
  return data;
}

// a nézet a cím # része: a vissza gomb és a könyvjelző is működik; a szerveren mindig az alapnézet
function useView(initial) {
  const [view, setView] = useState(initial);
  useEffect(() => {
    const read = () => {
      const id = window.location.hash.slice(1);
      if (VIEW_IDS.includes(id)) setView(id);
      else if (!id) setView(initial);
    };
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, [initial]);
  return view;
}

// a naptárba és az eseményekhez vezető linkekre kattintva megjegyezzük, honnan jött (a naptár „Vissza a fiókomba” gombja: lib/fromAccount.js)
function useMarkCalendarLinks(view) {
  useEffect(() => {
    const onClick = (e) => {
      const a = e.target instanceof Element ? e.target.closest('a[href]') : null;
      if (!a) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin === window.location.origin && (url.pathname.startsWith('/naptar') || url.pathname.startsWith('/esemeny/'))) markFromAccount(view);
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [view]);
}

function SignedOut({ providers, error, back, notice }) {
  return (
    <section className={s.signin} data-fiok-belepes aria-label="Belépés">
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

// a mentett (nem jelentkezett) esemény: miért nincs jelentkezés (lib/playerData.js mode)
const SAVED_MODE = {
  open: 'Nincs jelentkezés, gyere el nyugodtan',
  external: 'A jelentkezés a szervező oldalán van',
  prerelease: 'A jelentkezés linkjét a helyi közösségben osztjuk meg',
  closed: 'A jelentkezés lezárult',
  register: 'Még nem jelentkeztél',
};

function RegStatus({ r }) {
  if (!r.upcoming) return <span className={`${s.chip} ${s.done}`}>Lezajlott</span>;
  if (r.savedOnly) return <span className={`${s.chip} ${s.keep}`} data-mentve>Mentve</span>;
  if (r.pending) return <span className={`${s.chip} ${s.wait}`}>Megerősítésre vár</span>;
  if (r.queue) return <span className={`${s.chip} ${s.wait}`}>Várólista{r.queuePosition ? `: ${r.queuePosition}.` : ''}</span>;
  return <span className={`${s.chip} ${s.ok}`}>Hely biztosítva</span>;
}

function untilText(r, today) {
  const k = dayKey(r.date);
  if (!k || !today) return '';
  const n = Math.round((Date.parse(`${k}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 864e5);
  return n <= 0 ? 'ma' : n === 1 ? 'holnap' : `${n} nap múlva`;
}

function NextEvent({ r, today, onRemoved }) {
  if (!r) {
    return (
      <section className={`${s.ticket} ${s.ticketEmpty}`} aria-labelledby="fiok-kov" data-fiok-kovetkezo="">
        <h2 id="fiok-kov" className={s.ticketTitle}>Nincs közelgő eseményed</h2>
        <p className={s.muted}>Nézd meg, mi lesz a héten a boltokban, és jelentkezz egy kattintással.</p>
        <div className={s.actions}><a className={s.primary} href="/naptar">Naptár megnyitása</a></div>
      </section>
    );
  }
  const g = gameOf(r.category);
  const d = dateParts(r.date);
  return (
    <section className={s.ticket} style={{ '--game': g.color }} aria-labelledby="fiok-kov" data-fiok-kovetkezo={r.eventId} data-jelentkezes={r.eventId}>
      <p className={s.ticketKicker}>Következő eseményed{untilText(r, today) && <b> · {untilText(r, today)}</b>}</p>
      <div className={s.ticketBody}>
        {d && (
          <div className={s.ticketDate} aria-hidden="true">
            <b>{d.day}</b><span>{d.month}</span>
          </div>
        )}
        <div className={s.ticketMain}>
          <h2 id="fiok-kov" className={s.ticketTitle}><a href={eventHref(r)}>{r.name}</a></h2>
          <p className={s.ticketMeta}>{d ? `${d.weekday}, ${d.time}` : formatDate(r.date)}{r.store ? ` · ${r.store}` : ''}</p>
          {r.username && <p className={s.meta}>{r.username} néven jelentkeztél</p>}
          {r.savedOnly && <p className={s.meta}>{SAVED_MODE[r.mode] || ''}</p>}
        </div>
        <img className={s.ticketLogo} src={g.logo} alt={r.category || 'Esemény'} width="112" height="112" loading="eager" />
      </div>
      <div className={s.ticketFoot}>
        <RegStatus r={r} />
        <span className={s.grow} />
        <span className={s.actions}>
          {r.canRegister && <a className={s.primary} href={eventHref(r)} data-jelentkezem>Jelentkezem</a>}
          <a className={s.secondary} href={eventHref(r)}>Részletek</a>
          {r.cancelUrl && <a className={s.cancel} href={r.cancelUrl} data-lemondas>Lemondás</a>}
          {r.savedOnly && <Unsave r={r} onRemoved={onRemoved} />}
        </span>
      </div>
    </section>
  );
}

// A négy hét naptára: a hétfőtől induló négy hét napjai, a jelentkezések napján a játék színével (várólistán üres karika)
function FourWeeks({ registrations, today }) {
  const byDay = new Map();
  for (const r of registrations) {
    const k = dayKey(r.date);
    if (k) byDay.set(k, [...(byDay.get(k) || []), r]);
  }
  const start = new Date(`${today}T12:00:00Z`);
  start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
  const days = Array.from({ length: 28 }, (_, i) => {
    const d = new Date(start);
    d.setUTCDate(start.getUTCDate() + i);
    return d.toISOString().slice(0, 10);
  });
  const monthName = (k) => new Date(`${k}T12:00:00Z`).toLocaleDateString('hu-HU', { month: 'long', timeZone: 'UTC' });
  const months = [...new Set(days.map(monthName))].join(' – ');
  const count = days.reduce((n, k) => n + (k >= today ? (byDay.get(k) || []).length : 0), 0);
  return (
    <section className={s.weeks} aria-labelledby="fiok-negyhet" data-fiok-negyhet>
      <div className={s.blockHead}>
        <h2 id="fiok-negyhet" className={s.h2}>A következő négy hét</h2>
        <span className={s.meta}>{months}</span>
      </div>
      <ol className={s.cal}>
        {['H', 'K', 'Sze', 'Cs', 'P', 'Szo', 'V'].map(w => <li key={w} className={s.calHead} aria-hidden="true">{w}</li>)}
        {days.map(k => {
          const regs = byDay.get(k) || [];
          const n = Number(k.slice(8));
          const past = k < today;
          const cls = [s.calDay, past && s.calPast, k === today && s.calToday, regs.length && s.calHas].filter(Boolean).join(' ');
          const label = `${monthName(k)} ${n}.${k === today ? ' (ma)' : ''}${regs.length ? `: ${regs.map(r => `${r.name}${r.savedOnly ? ' (mentve)' : r.queue ? ' (várólista)' : ''}`).join(', ')}` : ''}`;
          const marks = regs.slice(0, 3).map(r => <i key={r.eventId} className={r.savedOnly ? s.markSaved : r.queue || r.pending ? s.markOpen : s.mark} style={{ '--game': gameOf(r.category).color }} />);
          return (
            <li key={k} className={cls}>
              {regs.length && !past
                ? <a href={eventHref(regs[0])} aria-label={label}><span>{n}</span><span className={s.marks}>{marks}</span></a>
                : <span className={s.calCell} aria-label={label}><span>{n}</span><span className={s.marks}>{marks}</span></span>}
            </li>
          );
        })}
      </ol>
      <p className={s.calKey}>
        <span><i className={s.mark} /> hely biztosítva</span>
        <span><i className={s.markOpen} /> várólista</span>
        <span><i className={s.markSaved} /> mentve</span>
        <span className={s.grow} />
        <span>{count ? `${count} esemény` : 'Nincs eseményed'}</span>
      </p>
    </section>
  );
}

// Kivétel a mentettek közül (a lista azonnal frissül; hiba esetén üzenet)
function Unsave({ r, onRemoved }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const click = async () => {
    if (busy) return;
    setBusy(true); setError('');
    const res = await setEventSaved(r.eventId, false);
    setBusy(false);
    if (res.ok) onRemoved?.(r.eventId); else setError(res.error);
  };
  return (
    <>
      <button type="button" className={`${s.cancel} ${s.unsave}`} onClick={click} disabled={busy} aria-label={`${r.name}: kiveszem a mentettek közül`} data-kiveszem>{busy ? 'Kiveszem…' : 'Kiveszem'}</button>
      {error && <span className={s.rowError} role="alert">{error}</span>}
    </>
  );
}

function RegRow({ r, onRemoved }) {
  const g = gameOf(r.category);
  const d = dateParts(r.date);
  return (
    <li className={`${s.row} ${r.upcoming ? '' : s.past}`} data-jelentkezes={r.eventId}>
      <img className={s.thumb} src={g.logo} alt="" width="40" height="40" loading="lazy" />
      <div className={s.rowMain}>
        <a className={s.rowTitle} href={eventHref(r)}>{r.name}</a>
        <span className={s.rowSub}>{d ? `${d.month} ${d.day}., ${d.weekday}, ${d.time}` : formatDate(r.date)}{r.store ? ` · ${r.store}` : ''}</span>
        {r.savedOnly && r.upcoming && <span className={s.rowSub}>{SAVED_MODE[r.mode] || ''}</span>}
      </div>
      <div className={s.rowSide}>
        <RegStatus r={r} />
        {r.canRegister && <a className={s.secondary} href={eventHref(r)} data-jelentkezem>Jelentkezem</a>}
        {r.cancelUrl && <a className={s.cancel} href={r.cancelUrl} data-lemondas>Lemondás</a>}
        {r.savedOnly && <Unsave r={r} onRemoved={onRemoved} />}
      </div>
    </li>
  );
}

// Az eseményeim rendezése (a böngésző megjegyzi): időrendben (a legközelebbi elöl) vagy a legutóbb hozzáadott elöl
// (a jelentkezés, illetve a mentés ideje szerint)
const SORT_KEY = 'tavern-fiok-rendezes';
const SORTS = [['ido', 'Időrendben'], ['uj', 'Legutóbb hozzáadott']];
// new Date(): a Date-objektum (szerverről) és a szöveg is ezredmásodpercre pontos (a Date.parse a Date-et szöveggé alakítva másodpercre kerekítené)
const addedMs = (x) => (x.addedAt ? new Date(x.addedAt).getTime() || 0 : 0);
const byAdded = (a, b) => addedMs(b) - addedMs(a);

// a választás a böngészőben (localStorage); ha az nem érhető el (privát mód), csak erre a látogatásra
let memSort = 'ido';
const sortListeners = new Set();
const readSort = () => { try { const v = window.localStorage.getItem(SORT_KEY); return v === 'uj' || v === 'ido' ? v : memSort; } catch { return memSort; } };
const subscribeSort = (f) => { sortListeners.add(f); return () => sortListeners.delete(f); };
function useSort() {
  const sort = useSyncExternalStore(subscribeSort, readSort, () => 'ido');
  const choose = (v) => { memSort = v; try { window.localStorage.setItem(SORT_KEY, v); } catch { /* privát mód */ } sortListeners.forEach(f => f()); };
  return [sort, choose];
}

function Registrations({ upcoming, past, others, onRemoved }) {
  const [sort, setSort] = useSort();
  const list = sort === 'uj' ? [...upcoming].sort(byAdded) : upcoming;
  return (
    <section className={s.block} aria-labelledby="fiok-jel">
      <div className={s.blockHead}>
        <h2 id="fiok-jel" className={s.h2}>{others ? 'Többi eseményed' : 'Eseményeim'}</h2>
        <a className={s.headLink} href="/naptar"><ArrowLabel text="Naptár ›" /></a>
      </div>
      {upcoming.length > 1 && (
        <div className={s.sort} role="group" aria-label="Rendezés" data-fiok-rendezes>
          {SORTS.map(([id, label]) => (
            <button key={id} type="button" aria-pressed={sort === id} onClick={() => setSort(id)} data-rendezes={id}>{label}</button>
          ))}
        </div>
      )}
      {list.length ? <ul className={s.list} data-fiok-jelentkezesek>{list.map(r => <RegRow key={r.eventId} r={r} onRemoved={onRemoved} />)}</ul>
        : <p className={s.empty}>{others ? 'Más közelgő eseményed nincs.' : 'Nincs közelgő eseményed. Jelentkezz, vagy ments el egy eseményt a naptárban.'}</p>}
      {past.length > 0 && (
        <details className={s.more}>
          <summary>Korábbi események ({past.length})</summary>
          <ul className={s.list}>{past.map(r => <RegRow key={r.eventId} r={r} onRemoved={onRemoved} />)}</ul>
        </details>
      )}
    </section>
  );
}

function Preorders({ list }) {
  return (
    <section className={s.block} aria-labelledby="fiok-elo">
      <div className={s.blockHead}>
        <h2 id="fiok-elo" className={s.h2}>Előrendeléseid</h2>
        <a className={s.headLink} href="/elorendeles"><ArrowLabel text="Új előrendelés ›" /></a>
      </div>
      {!list ? <p className={s.error}>Az előrendeléseidet most nem sikerült betölteni.</p>
        : !list.length ? <p className={s.empty}>Még nincs előrendelésed.</p>
          : (
            <ul className={s.list} data-fiok-elorendelesek>
              {list.map(o => {
                const st = PREORDER_STATUS[o.status] || PREORDER_STATUS.varakozik;
                const g = gameOf(o.category);
                return (
                  <li key={o.productId} className={`${s.row} ${o.status === 'atveve' ? s.past : ''}`} data-elorendeles={o.productId}>
                    <img className={s.thumb} src={g.logo} alt="" width="40" height="40" loading="lazy" />
                    <div className={s.rowMain}>
                      <span className={s.rowTitle}>{o.name}</span>
                      <span className={s.rowSub}>{o.quantity} db{o.price !== null ? ` · ${money(o.price * o.quantity)}` : ''}{o.pickupStore ? ` · ${o.pickupStore}` : ''}{o.releaseDate ? ` · megjelenés: ${o.releaseDate}` : ''}</span>
                    </div>
                    <div className={s.rowSide}>
                      <span className={`${s.chip} ${s[st.tone]}`}>{st.text}</span>
                      {o.cancelUrl && <a className={s.cancel} href={o.cancelUrl} data-lemondas>Lemondás</a>}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
    </section>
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
    ['Esemény', up.filter(r => !r.savedOnly && !r.queue && !r.pending).length, ''],
    ['Várólista', up.filter(r => !r.savedOnly && r.queue).length, ''],
    ['Előrendelés', active.length, ready ? `${ready} átvehető` : ''],
  ];
  return (
    <dl className={s.stats} data-fiok-szamok>
      {items.map(([label, n, note]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd><b>{n}</b>{note && <small>{note}</small>}</dd>
        </div>
      ))}
    </dl>
  );
}

function Overview({ account, data, setAccount, back, today }) {
  // a „Kiveszem” után a sor azonnal eltűnik (újratöltés nélkül)
  const [removed, setRemoved] = useState(() => new Set());
  const onRemoved = (id) => setRemoved(prev => new Set(prev).add(id));
  const regs = data ? data.registrations.filter(r => !(r.savedOnly && removed.has(r.eventId))) : [];
  const upcoming = regs.filter(r => r.upcoming);
  const past = regs.filter(r => !r.upcoming);
  const shownName = account.nick || account.name || 'Játékos';
  const via = Object.keys(account.providers || {}).map(p => LABEL[p]).join(' és ');
  return (
    <>
      <div className={s.titleRow}>
        <div className={s.titleMain}>
          <h1 className={s.h1}>Szia, {shownName}!</h1>
          <p className={s.lead} data-fiok-fo>{headline(data) || (via ? `Belépve ${via}-fiókkal.` : '')}</p>
        </div>
        {data && <Stats data={data} />}
      </div>
      {!account.prefs && (
        <section className={s.first} aria-labelledby="fiok-elso" data-fiok-elso>
          <h2 id="fiok-elso" className={s.h2}>Mi érdekel?</h2>
          <p className={s.p}>Jelöld be, és szólunk, ha van újdonság.</p>
          <PlayerPrefs account={account} onSaved={setAccount} onboarding back={back} />
        </section>
      )}
      {data ? (
        <>
          <div className={s.lead2}>
            <NextEvent r={upcoming[0]} today={today} onRemoved={onRemoved} />
            <FourWeeks registrations={upcoming} today={today} />
          </div>
          <div className={s.split}>
            <Registrations upcoming={upcoming.slice(1)} past={past} others={upcoming.length > 0} onRemoved={onRemoved} />
            <Preorders list={data.preorders} />
          </div>
        </>
      ) : <p className={s.error}>A jelentkezéseidet és az előrendeléseidet most nem sikerült betölteni. Frissítsd az oldalt.</p>}
    </>
  );
}

// Beállítások két oszlopban: balra a rész címe, leírása és a mostani állapota, jobbra a szerkesztő
function SettingRow({ id, title, desc, aside, children, danger = false }) {
  return (
    <section className={`${s.setting} ${danger ? s.settingDanger : ''}`} aria-labelledby={id}>
      <div className={s.settingLabel}>
        <h2 id={id} className={s.h2}>{title}</h2>
        {desc && <p className={s.muted}>{desc}</p>}
        {aside}
      </div>
      <div className={s.panel}>{children}</div>
    </section>
  );
}

function PrefsAside({ prefs }) {
  if (!prefs) return <p className={s.meta}>Még nem állítottad be.</p>;
  const stores = (prefs.stores || []).map(id => STORE_LABELS[id]).filter(Boolean);
  const topics = (prefs.topics || []).map(topicLabel).filter(Boolean);
  const channels = [prefs.email && 'e-mailben', prefs.push && 'a telefonodon'].filter(Boolean);
  return (
    <dl className={s.facts}>
      <div><dt>Boltok</dt><dd>{stores.length === 3 ? 'Mindegyik' : stores.join(', ') || '–'}</dd></div>
      <div><dt>Játékok</dt><dd>{prefs.games?.length ? prefs.games.join(', ') : 'Mindegyik (az újak is)'}</dd></div>
      <div><dt>Miről</dt><dd>{topics.join(', ') || '–'}</dd></div>
      <div><dt>Hogyan</dt><dd className={channels.length ? s.on : ''}>{channels.length ? channels.join(' és ') : 'nem kérsz értesítést'}</dd></div>
    </dl>
  );
}

// Értesítési előzmények (2026-12-16, a felhasználó kérése: a telefonos értesítés koppintás után eltűnik; lib/playerNotifications.js).
// Napok szerint, a legújabb elöl; az egész sor oda visz, ahová az értesítés vitt. Az „Új” felirattal is látszik, nem csak színnel.
const NOTIF_KIND = {
  emlekezteto: { label: 'Emlékeztető', tone: 'nWait', icon: <path d="M12 3a6 6 0 0 0-6 6v3.6L4.5 16h15L18 12.6V9a6 6 0 0 0-6-6Zm-2 15a2 2 0 0 0 4 0" /> },
  bejutott: { label: 'Bejutottál', tone: 'nOk', icon: <><circle cx="12" cy="12" r="8.5" /><path d="m8.5 12.2 2.4 2.4 4.6-4.9" /></> },
  mentett: { label: 'Mentett esemény', tone: 'nKeep', icon: <path d="M7 3.5h10v17l-5-3.6-5 3.6z" /> },
  uzenet: { label: 'Üzenet a szervezőtől', tone: 'nPlain', icon: <path d="M4.5 5.5h15v10h-8l-4.5 3.5v-3.5h-2.5z" /> },
  hir: { label: 'Hír a Taverntől', tone: 'nNews', icon: <path d="M4 10v4h3l6 4V6l-6 4H4Zm13.5-1.5a5 5 0 0 1 0 7" /> },
};
const NOTIF_FIRST = 8;
function notifDay(iso, today) {
  const key = dayKey(iso);
  const d = new Date(`${today}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  if (key === today) return 'Ma';
  if (key === d.toISOString().slice(0, 10)) return 'Tegnap';
  const w = when(iso);
  return w ? w.d.toLocaleDateString('hu-HU', { timeZone: TZ, month: 'long', day: 'numeric', weekday: 'long', ...(key.slice(0, 4) !== today.slice(0, 4) && { year: 'numeric' }) }) : '';
}
const notifTime = (iso) => { const w = when(iso); return w ? w.d.toLocaleTimeString('hu-HU', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }) : ''; };

function NotificationHistory({ list = [], pushOn, today, onSettings }) {
  const [all, setAll] = useState(false);
  const shown = all ? list : list.slice(0, NOTIF_FIRST);
  const fresh = list.filter(n => n.isNew).length;
  const days = [];
  for (const n of shown) {
    const label = notifDay(n.at, today);
    if (days.at(-1)?.label !== label) days.push({ label, items: [] });
    days.at(-1).items.push(n);
  }
  return (
    <section className={s.block} aria-labelledby="fiok-elozmeny" data-fiok-elozmenyek>
      <div className={s.blockHead}>
        <h2 id="fiok-elozmeny" className={s.h2}>Előzmények</h2>
        {fresh > 0 && <span className={`${s.chip} ${s.keep}`} data-fiok-elozmeny-uj>{fresh} új</span>}
      </div>
      {list.length === 0 ? (
        <div className={s.notifEmpty} data-fiok-elozmeny-ures>
          <span className={s.notifEmptyIcon} aria-hidden="true"><svg viewBox="0 0 24 24">{NOTIF_KIND.emlekezteto.icon}</svg></span>
          <p className={s.muted}>{pushOn
            ? 'Még nem kaptál telefonos értesítést. Amit küldünk, azt itt is visszanézheted.'
            : 'Itt nézheted vissza a telefonos értesítéseidet. Ehhez kapcsold be őket a telefonodon.'}</p>
          {!pushOn && <button type="button" className={s.secondary} onClick={onSettings} data-fiok-elozmeny-beallitas>Bekapcsolom</button>}
        </div>
      ) : (
        <>
          <p className={s.meta}>Az elmúlt 30 nap telefonos értesítései. Koppints rá, és ott folytathatod, ahová az értesítés vitt.</p>
          {days.map(day => (
            <div key={day.label} className={s.notifDay}>
              <h3 className={s.notifDayLabel}>{day.label}</h3>
              <ol className={s.notifList}>
                {day.items.map(n => {
                  const k = NOTIF_KIND[n.kind] || NOTIF_KIND.hir;
                  return (
                    <li key={n.id}>
                      <a href={n.url} className={`${s.notif} ${n.isNew ? s.notifNew : ''}`} data-ertesites={n.kind} data-uj={n.isNew ? '' : undefined}>
                        <span className={`${s.notifIcon} ${s[k.tone]}`} aria-hidden="true"><svg viewBox="0 0 24 24">{k.icon}</svg></span>
                        <span className={s.notifMain}>
                          <span className={s.notifKind}>
                            {n.isNew && <b className={s.notifBadge}>Új</b>}
                            {k.label} · <time dateTime={n.at}>{notifTime(n.at)}</time>
                          </span>
                          <span className={s.notifTitle}>{n.title}</span>
                          {n.body && <span className={s.notifBody}>{n.body}</span>}
                        </span>
                        <span className={s.notifGo} aria-hidden="true" />
                      </a>
                    </li>
                  );
                })}
              </ol>
            </div>
          ))}
          {list.length > NOTIF_FIRST && !all && (
            <button type="button" className={`${s.secondary} ${s.notifMore}`} onClick={() => setAll(true)} data-fiok-elozmeny-tobb>Korábbiak ({list.length - NOTIF_FIRST})</button>
          )}
        </>
      )}
    </section>
  );
}

function NotificationsView({ account, setAccount, notifications, today }) {
  const toSettings = () => document.getElementById('fiok-ert')?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  return (
    <>
      <div className={s.titleRow}>
        <div className={s.titleMain}>
          <h1 className={s.h1}>Értesítések</h1>
          <p className={s.lead}>Szólunk az új versenyekről és termékekről, de csak arról, ami érdekel.</p>
        </div>
      </div>
      <NotificationHistory list={notifications} pushOn={!!account.prefs?.push} today={today} onSettings={toSettings} />
      <SettingRow id="fiok-ert" title="Mi érdekel, és hogyan szóljunk" desc="Most ez van beállítva:" aside={<PrefsAside prefs={account.prefs} />}>
        <PlayerPrefs key={JSON.stringify(account.prefs)} account={account} onSaved={setAccount} />
      </SettingRow>
    </>
  );
}

const shownFallback = (account) => account.name || 'a jelentkezéskor megadott név';

function Profile({ account, onSaved }) {
  const [values, setValues] = useState({ nick: account.nick, name: account.name });
  const [errors, setErrors] = useState({});
  const [state, setState] = useState('');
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
  const field = (id, key, label, hint, rest) => (
    <div className={s.field}>
      <label htmlFor={id}>{label}</label>
      <input id={id} className={s.input} value={values[key]} onChange={set(key)} aria-invalid={errors[key] ? 'true' : undefined} aria-describedby={`${id}-sugo`} {...rest} />
      <span id={`${id}-sugo`} className={errors[key] ? s.fieldError : s.meta}>{errors[key] || hint}</span>
    </div>
  );
  return (
    <form className={s.form} onSubmit={save} noValidate data-fiok-adatok>
      {field('fiok-nick', 'nick', 'Felhasználónév', '2–24 karakter: betű, szám, szóköz, pont, aláhúzás vagy kötőjel.', { maxLength: 24, autoComplete: 'nickname', autoCapitalize: 'none' })}
      <p className={s.namePreview} aria-live="polite" data-nev-elonezet>Így látszol a jelentkezők között: <b>{values.nick.trim().replace(/\s+/g, ' ') || shownFallback(account)}</b></p>
      {field('fiok-name', 'name', 'Teljes név', 'Csak a szervezők látják.', { maxLength: 120, autoComplete: 'name' })}
      <div className={s.field}>
        <span className={s.fieldLabel}>E-mail-cím</span>
        <span className={s.readonly} data-fiok-email>{account.email || 'nincs'}</span>
        <span className={s.meta}>{account.email ? 'Ide küldjük a visszaigazolásokat. A belépési módod adja, itt nem írható át.' : 'Nincs e-mail-címed: jelentkezéskor add meg.'}</span>
      </div>
      {state && state !== 'busy' && state !== 'saved' && <p className={s.error} role="alert">{state}</p>}
      <div className={s.formFoot}>
        {state === 'saved' && <span className={s.saved} role="status">Elmentve.</span>}
        <button type="submit" className={s.primary} disabled={!dirty || state === 'busy'}>{state === 'busy' ? 'Mentés…' : 'Mentés'}</button>
      </div>
    </form>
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
                ? linked.length > 1 && <button type="button" className={s.secondary} disabled={!!busy} onClick={() => unlink(p)}>{busy === p ? 'Leválasztás…' : 'Leválasztás'}</button>
                : providers.includes(p) && (
                  <a className={s.secondary} href={loginHref(p, '/fiok', { link: true })} data-osszekotes={p} aria-disabled={leaving ? 'true' : undefined} aria-busy={leaving === p ? 'true' : undefined} onClick={(e) => start(e, p)}>
                    {leaving === p ? 'Átirányítás…' : 'Összekötés'}
                  </a>
                )}
            </li>
          );
        })}
      </ul>
      {msg && <p className={s.error} role="alert">{msg}</p>}
    </>
  );
}

async function leave(action, setMsg) {
  try { await post({ action }); window.location.href = action === 'DELETE' ? '/fiok?torolve=1' : '/fiok'; return true; } catch (err) { setMsg(err.message); return false; }
}

function Sessions() {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const go = async (action) => { setBusy(true); setMsg(''); if (!(await leave(action, setMsg))) setBusy(false); };
  return (
    <>
      <div className={s.actions}>
        <button type="button" className={s.secondary} disabled={busy} onClick={() => go('LOGOUT')} data-kilepes-itt>Kilépés</button>
        <button type="button" className={s.secondary} disabled={busy} onClick={() => go('LOGOUT_ALL')} data-kilepes-mind>Kilépés minden eszközről</button>
      </div>
      {msg && <p className={s.error} role="alert">{msg}</p>}
    </>
  );
}

function DeleteAccount({ account }) {
  const [step, setStep] = useState('');
  const [msg, setMsg] = useState('');
  const go = async () => { setStep('busy'); setMsg(''); if (!(await leave('DELETE', setMsg))) setStep(''); };
  return (
    <>
      {step !== 'confirm' && <div className={s.actions}><button type="button" className={s.ghostDanger} disabled={step === 'busy'} onClick={() => setStep('confirm')} data-fiok-torles>Fiók törlése</button></div>}
      {step === 'confirm' && (
        <div className={s.confirm} role="alertdialog" aria-labelledby="torles-cim">
          <p id="torles-cim" className={s.p}><b>Biztosan törlöd a fiókodat{account.nick ? ` (${account.nick})` : ''}?</b></p>
          <p className={s.muted}>Ez nem vonható vissza.</p>
          <div className={s.actions}>
            <button type="button" className={s.dangerBtn} onClick={go} data-torles-igen>Igen, törlöm</button>
            <button type="button" className={s.secondary} onClick={() => setStep('')}>Mégse</button>
          </div>
        </div>
      )}
      {msg && <p className={s.error} role="alert">{msg}</p>}
    </>
  );
}

function AccountView({ account, providers, setAccount }) {
  const created = validDate(account.createdAt);
  return (
    <>
      <div className={s.titleRow}>
        <div className={s.titleMain}>
          <h1 className={s.h1}>Fiók és belépés</h1>
          <p className={s.lead}>{created ? `A fiókod ${created.toLocaleDateString('hu-HU', { timeZone: TZ, year: 'numeric', month: 'long', day: 'numeric' })} óta van meg.` : 'Az adataid és a belépési módjaid.'}</p>
        </div>
      </div>
      <SettingRow id="fiok-adat" title="Adataid" desc="A felhasználóneved minden jelentkezésednél ugyanígy jelenik meg a naptárban.">
        <Profile account={account} onSaved={setAccount} />
      </SettingRow>
      <SettingRow id="fiok-mod" title="Belépési módok" desc="Bármelyikkel beléphetsz ugyanebbe a fiókba. Legalább egynek maradnia kell.">
        <Logins account={account} providers={providers} onChange={setAccount} />
      </SettingRow>
      <SettingRow id="fiok-kilep" title="Kilépés" desc="Ha egy közös gépen vagy idegen telefonon léptél be, lépj ki minden eszközről.">
        <Sessions />
      </SettingRow>
      <SettingRow id="fiok-torles-cim" title="Fiók törlése" danger
        desc="A fiók azonnal törlődik. A leadott jelentkezéseid és előrendeléseid megmaradnak, a levélben kapott linkkel lemondhatod őket."
        aside={<p className={s.meta}><a href={PRIVACY_URL} target="_blank" rel="noopener noreferrer">Adatkezelési tájékoztató</a></p>}>
        <DeleteAccount account={account} />
      </SettingRow>
    </>
  );
}

function SideLogout() {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  return (
    <>
      <button type="button" className={s.navItem} disabled={busy} onClick={async () => { setBusy(true); setMsg(''); if (!(await leave('LOGOUT', setMsg))) setBusy(false); }} data-kilepes>{busy ? 'Kilépés…' : 'Kilépés'}</button>
      {msg && <p className={s.fieldError} role="alert">{msg}</p>}
    </>
  );
}

export default function PlayerAccountPage({ account: initial, providers = [], data, error = '', back = '', notice = '' }) {
  const [account, setAccount] = useState(initial);
  const [today] = useState(() => dayKey(Date.now()));
  const view = useView(isProviderNotice(notice) ? 'fiok' : 'attekintes');
  useMarkCalendarLinks(account ? view : '');
  // az új értesítések száma a fülön; az Értesítések nézet megnyitásakor a szerver megjegyzi, hogy látta (a jelölés most még marad)
  const [fresh] = useState(() => (data?.notifications || []).filter(n => n.isNew).length);
  const [seen, setSeen] = useState(false);
  const seenSent = useRef(false);
  useEffect(() => {
    if (view !== 'ertesitesek' || !fresh || !account || seenSent.current) return;
    seenSent.current = true;
    post({ action: 'NOTIFS_SEEN' }).then(() => setSeen(true), () => { seenSent.current = false; });
  }, [view, fresh, account]);
  const unseen = seen || view === 'ertesitesek' ? 0 : fresh;
  if (!account) {
    return (
      <main className={s.page}>
        <div className={s.signinWrap}>
          <header className={s.signinHead}>
            <h1 className={s.signinTitle}>Belépés</h1>
            <p className={s.muted}>Google- vagy Discord-fiókkal.</p>
          </header>
          <SignedOut providers={providers} error={error} back={back} notice={notice} />
          <nav className={s.back} aria-label="Tovább">
            <Link href="/naptar">‹ Naptár</Link>
            <Link href="/elorendeles">Előrendelés</Link>
            <Link href="/">Főoldal</Link>
          </nav>
        </div>
      </main>
    );
  }
  const shownName = account.nick || account.name || 'Játékos';
  const nav = VIEWS.map(([id, label]) => (
    <a key={id} href={`#${id}`} className={s.navItem} aria-current={view === id ? 'page' : undefined} data-nezet={id}>
      {label}
      {id === 'ertesitesek' && unseen > 0 && <span className={s.navCount} data-fiok-uj-ertesites>{unseen}<span className={s.srOnly}> új</span></span>}
    </a>
  ));
  return (
    <div className={s.app}>
      <header className={s.top}>
        <Link className={s.brand} href="/">Tavern</Link>
        <span className={s.crumb}>Fiókom</span>
        <span className={s.grow} />
        <nav className={s.topLinks} aria-label="Tavern">
          <Link href="/naptar">Naptár</Link>
          <Link href="/elorendeles">Előrendelés</Link>
          <Link href="/">Főoldal</Link>
        </nav>
        <span className={s.who}>
          <span className={s.monogram} aria-hidden="true">{shownName.trim().charAt(0).toUpperCase()}</span>
          <span className={s.whoName}>{shownName}</span>
        </span>
      </header>
      <aside className={s.side}>
        <nav className={s.nav} aria-label="Fiókom">{nav}</nav>
        <div className={s.sideFoot}>
          <SideLogout />
          <a className={s.navItem} href={PRIVACY_URL} target="_blank" rel="noopener noreferrer">Adatkezelés</a>
        </div>
      </aside>
      <main className={s.main}>
        {notice && notice !== 'deleted' && <p className={s.notice} role="status" data-fiok-uzenet>{notice === 'new' ? 'Kész a fiókod!' : `A ${LABEL[notice]}-fiókodat összekötöttük: mostantól azzal is beléphetsz.`}</p>}
        {error && <p className={s.error} role="alert" data-fiok-hiba>{error}</p>}
        {!account.email && (
          <p className={s.hint} role="note" data-fiok-nincs-email>
            Nincs megerősített e-mail-címed, ezért e-mailes értesítést nem kaphatsz. Erősítsd meg a címed a Discordban, és lépj be újra, vagy köss be Google-fiókot.
          </p>
        )}
        {back && account.prefs && <p className={s.meta}><a href={back} data-vissza>‹ Vissza oda, ahol jártál</a></p>}
        {view === 'attekintes' && <Overview account={account} data={data} setAccount={setAccount} back={back} today={today} />}
        {view === 'ertesitesek' && <NotificationsView account={account} setAccount={setAccount} notifications={data?.notifications || []} today={today} />}
        {view === 'fiok' && <AccountView account={account} providers={providers} setAccount={setAccount} />}
        <nav className={s.back} aria-label="Tovább">
          <Link href="/naptar">‹ Naptár</Link>
          <Link href="/elorendeles">Előrendelés</Link>
          <Link href="/">Főoldal</Link>
        </nav>
      </main>
    </div>
  );
}

function isProviderNotice(notice) { return notice === 'google' || notice === 'discord'; }
