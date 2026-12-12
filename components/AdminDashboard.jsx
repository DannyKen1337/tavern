"use client";
import Link from 'next/link';
import { checkinPageUrl } from '@/components/calendar/shared';
import { getGameConfig } from '@/lib/gameConfig';
import { STORE_NAMES } from '@/lib/permissions';
import { eventDay } from '@/lib/occupancy';
import { capacity } from '@/lib/adminCapacity';
import s from './AdminDashboard.module.css';

// Az admin kezdőoldalának áttekintő részei (2026-12-09, a felhasználó kérése, a látványterv szerint:
// https://claude.ai/artifact/GNe84edhTG5JGChbLy8kdz): összefoglaló mondat, három szám (ma szabad hely boltonként, várólistán, a következő
// 7 nap), a mai események sorai (gépen), a hét a boltokban (gépen), oldalt a mai várólista és a ma dolgozó szervezők.
// Mind a szűrt eseménylistából (bolt, játék, „általam tartott”) számol, mint az alatta lévő lista.

const MONTHS = ['január', 'február', 'március', 'április', 'május', 'június', 'július', 'augusztus', 'szeptember', 'október', 'november', 'december'];
const WEEKDAYS = ['vasárnap', 'hétfő', 'kedd', 'szerda', 'csütörtök', 'péntek', 'szombat'];
const WD_SHORT = ['V', 'H', 'K', 'Sze', 'Cs', 'P', 'Szo'];
export const SHORT_STORES = { debrecen: 'Debrecen', miskolc: 'Miskolc', jatekceh: 'JátékCéh' };

const pad = (n) => String(n).padStart(2, '0');
const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dateOf = (key) => new Date(`${key}T12:00:00`);
const shiftKey = (key, n) => { const d = dateOf(key); d.setDate(d.getDate() + n); return keyOf(d); };
const timeOf = (e) => String(e.date || '').slice(11, 16);
const eid = (e) => String(e._id || e.id);
const storeOf = (e) => e.store || 'debrecen';
// névelő: „az” magánhangzó (és az 1, 5 kezdetű számok) előtt
const article = (w) => (/^([aáeéiíoóöőuúüű]|1|5)/i.test(String(w).trim()) ? 'az' : 'a');
const initials = (name) => String(name || '').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?';

export const todayLabel = (todayKey) => { const d = dateOf(todayKey); return `${WEEKDAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}.`; };
const todaysEvents = (events, todayKey) => events.filter(e => eventDay(e) === todayKey);

// „Ma, kedd, december 8.: 2 esemény. A Pokémon Liga betelt, 3 fő várólistán.”
export function daySummary(events, todayKey) {
  const today = todaysEvents(events, todayKey);
  const head = `Ma, ${todayLabel(todayKey)}`;
  if (today.length === 0) {
    const next = events.find(e => eventDay(e) > todayKey);
    if (!next) return `${head}: nincs esemény.`;
    const d = dateOf(eventDay(next));
    return `${head}: nincs esemény. A következő: ${next.name}, ${WEEKDAYS[d.getDay()]} ${timeOf(next)}.`;
  }
  const full = today.filter(e => capacity(e).full);
  const notes = full.slice(0, 2).map(e => `${article(e.name)} ${e.name} betelt${e.queue_count > 0 ? `, ${e.queue_count} fő várólistán` : ''}`);
  const rest = notes.length ? ` ${notes.map(n => n.charAt(0).toUpperCase() + n.slice(1)).join('. ')}.` : '';
  return `${head}: ${today.length} esemény.${rest}`;
}

// A mai helyek boltonként (2026-12-12, a felhasználó kérése: a három bolt összesített „ma jelentkezett / férőhely”
// száma félrevezető volt, a boltokat egymás telítettsége nem érdekli). Egy bolt (szűrve, vagy ma csak egyben van
// jelentkezős esemény): nagy szám a szabad helyekkel; több bolt: boltonként egy sor (szabad hely, sáv, jelentkezett / hely).
function storesToday(today) {
  const rows = [];
  for (const id of Object.keys(SHORT_STORES)) {
    const list = today.filter(e => storeOf(e) === id).map(e => ({ e, c: capacity(e) })).filter(x => x.c.counted && x.c.max);
    if (!list.length) continue;
    const cur = list.reduce((n, x) => n + Math.min(x.c.cur, x.c.max), 0);
    const max = list.reduce((n, x) => n + x.c.max, 0);
    const wait = list.reduce((n, x) => n + (x.e.queue_count || 0), 0);
    rows.push({ id, name: SHORT_STORES[id], cur, max, wait, free: Math.max(0, max - cur), events: list.length });
  }
  return rows;
}

function TodayStores({ rows }) {
  return (
    <ul className={s.kpiStores} data-bolt-sorok>
      {rows.map(r => (
        <li key={r.id} className={s.kpiStore} data-bolt-sor={r.id}>
          <b className={s.kpiStoreName}>{r.name}</b>
          <span className={s.kpiStoreBar}><Bar cur={r.cur} max={r.max} wait={r.wait} /></span>
          <span className={`${s.kpiStoreText} ${s.num}`}>
            <span className={s.desk}>{r.free ? <b>{r.free} szabad</b> : <b className={s.full}>betelt</b>}<span className={s.faint}> · {r.cur} / {r.max}</span></span>
            <span className={s.phone}>{r.free ? <b>{r.free}</b> : <b className={s.full}>tele</b>}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

// Három szám: ma szabad hely (boltonként) / várólistán / a következő 7 napban
export function KpiStrip({ events, todayKey }) {
  const today = todaysEvents(events, todayKey);
  const stores = storesToday(today);
  const one = stores.length === 1 ? stores[0] : null;
  const queued = today.filter(e => e.queue_count > 0);
  const queue = queued.reduce((n, e) => n + e.queue_count, 0);
  const end = shiftKey(todayKey, 6);
  const week = events.filter(e => { const k = eventDay(e); return k >= todayKey && k <= end; });
  const perStore = Object.keys(SHORT_STORES).map(id => [id, week.filter(e => storeOf(e) === id).length]).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  const ma = !stores.length
    ? { label: 'Ma szabad hely', short: 'Szabad ma', value: '–', unit: '', shortUnit: '', note: 'ma nincs jelentkezős esemény' }
    : one
      ? { label: `Ma szabad hely, ${one.name}`, short: 'Szabad ma', value: one.free || 'Betelt', unit: one.free ? 'hely' : '', shortUnit: one.free ? 'hely' : '',
          note: `${one.cur} / ${one.max} jelentkezett, ${one.events} eseményen${one.wait ? `, ${one.wait} várólistán` : ''}` }
      : { label: 'Ma szabad hely boltonként', short: 'Szabad ma', rows: stores };
  const kpis = [
    { key: 'ma', ...ma },
    { key: 'varo', label: 'Várólistán', short: 'Várólistán', value: queue, unit: 'fő', shortUnit: 'fő',
      note: queued.length ? queued.slice(0, 2).map(e => `${e.name}, ${timeOf(e)}`).join(' · ') : 'ma senki' },
    { key: 'het', label: 'A következő 7 napban', short: '7 napban', value: week.length, unit: 'esemény', shortUnit: 'esemény',
      note: perStore.length ? perStore.map(([id, n]) => `${SHORT_STORES[id]} ${n}`).join(', ') : 'nincs esemény' },
  ];
  return (
    <div className={s.kpis} data-szamsor>
      {kpis.map(k => (
        <div key={k.key} className={s.kpi} data-szam={k.key}>
          <span className={s.kpiLabel}><span className={s.desk}>{k.label}</span><span className={s.phone}>{k.short}</span></span>
          {k.rows ? <TodayStores rows={k.rows} /> : <>
            <span className={`${s.kpiValue} ${s.num}`}>{k.value} <small><span className={s.desk}>{k.unit}</span><span className={s.phone}>{k.shortUnit}</span></small></span>
            <span className={`${s.kpiNote} ${s.desk}`}>{k.note}</span>
          </>}
        </div>
      ))}
    </div>
  );
}

function Logo({ e, className }) {
  const logo = getGameConfig(e.category).logo;
  // eslint-disable-next-line @next/next/no-img-element
  return logo ? <img className={className} src={logo.replace('/jatekok/', '/jatekok/kicsi/')} alt="" title={e.category || 'Egyéb'} loading="lazy" data-jatek-ikon /> : <span className={className} />;
}

function Bar({ cur, max, wait = 0, thin }) {
  if (!max) return null;
  const used = Math.min(100, (cur / max) * 100);
  return (
    <span className={`${s.bar} ${thin ? s.barThin : ''}`} aria-hidden="true">
      <span style={{ width: `${used}%` }} /><span className={s.barWait} style={{ width: `${Math.min(100 - used, (wait / max) * 100)}%` }} />
    </span>
  );
}

// A létszám alatti rövid sor: „betelt, 3 várólistán” / „5 szabad hely” / „Lezárva”
function capNote(e, c) {
  if (!c.counted) return c.text === 'külső' ? 'külső jelentkezés' : c.text === 'kötetlen' ? 'kötetlen létszám' : `${c.reserved} hely lefoglalva`;
  if (c.full) return `betelt${e.queue_count > 0 ? `, ${e.queue_count} várólistán` : ''}`;
  if (!e.is_open) return 'jelentkezés lezárva';
  return c.max ? `${Math.max(0, c.max - c.cur)} szabad hely` : `${c.cur} jelentkező`;
}

// Gépen: a mai események sorai (idő, logó, név, bolt és szervező, létszám sávval, Check-in, Jelentkezők, további teendők)
export function TodayRows({ app, events, bookings, todayKey, onOpen, onAttendees }) {
  const today = todaysEvents(events, todayKey);
  const todayBookings = bookings.filter(b => b.date === todayKey);
  return (
    <section className={s.box} aria-labelledby="ma-cim" data-ma-sorok>
      <h2 id="ma-cim" className={s.boxTitle}><span className={s.gold}>Ma</span> · {todayLabel(todayKey)}</h2>
      {today.length === 0 && todayBookings.length === 0 && <p className={s.empty}>Ma nincs esemény.</p>}
      {today.map(e => {
        const c = capacity(e);
        const manage = app.canManage(e);
        const hasRegs = !e.external_url && !e.isOpenAttendance;
        const hosts = app.hostNames(e);
        return (
          <div key={eid(e)} className={s.todayRow} data-ma-sor>
            <b className={`${s.todayTime} ${s.num}`}>{timeOf(e)}</b>
            <Logo e={e} className={s.todayLogo} />
            <span className={s.todayName}>
              <button type="button" className={s.nameBtn} onClick={() => onOpen(eid(e))}><b>{e.name}</b></button>
              <span className={s.muted}>{STORE_NAMES[storeOf(e)]}{hosts.length ? ` · ${hosts.join(', ')}` : ''}</span>
            </span>
            <span className={s.todayCap}>
              <b className={s.num}>{c.counted ? c.text : c.text === 'külső' ? '–' : c.text}</b>
              {c.counted && <Bar cur={c.cur} max={c.max} wait={e.queue_count || 0} />}
              <span className={c.full ? s.warm : s.faint} data-ma-allapot>{capNote(e, c)}</span>
            </span>
            <span className={s.todayActs}>
              {manage && hasRegs && <Link className={s.pillOutline} href={checkinPageUrl(e)}>Check-in</Link>}
              {manage && hasRegs && <button type="button" className={s.textBtn} onClick={() => onAttendees(e)}>Jelentkezők</button>}
              {!manage && <span className={s.faint}>Csak megtekintés</span>}
              <button type="button" className={s.moreBtn} onClick={() => onOpen(eid(e))} aria-label={`${e.name}: további teendők`}>⋯</button>
            </span>
          </div>
        );
      })}
      {todayBookings.map(b => (
        <div key={b._id} className={s.todayRow}>
          <b className={`${s.todayTime} ${s.num}`}>{b.from}</b>
          <span className={s.todayLogo} />
          <span className={s.todayName}><b>{b.label}</b><span className={s.muted}>{STORE_NAMES[b.store]} · {b.tableBookingId ? 'asztalfoglalás' : 'kézi foglalás'}, {b.from}–{b.to}</span></span>
          <span className={s.todayCap}><b className={s.num}>{b.seats} hely</b></span>
          <span className={s.todayActs} />
        </div>
      ))}
    </section>
  );
}

// Gépen: a hét a boltokban (ma és a következő 6 nap, boltonként), minden esemény megnyitható
export function WeekGrid({ events, todayKey, storeIds, onOpen }) {
  const days = Array.from({ length: 7 }, (_, i) => shiftKey(todayKey, i));
  return (
    <section className={s.box} aria-labelledby="het-cim" data-het>
      <h2 id="het-cim" className={s.boxTitle}>A hét a boltokban</h2>
      <div className={`${s.week} ${s.num}`} style={{ gridTemplateColumns: '84px repeat(7, minmax(0, 1fr))' }} role="table" aria-label="A hét a boltokban">
        <div className={s.weekRow} role="row">
          <span role="columnheader" />
          {days.map((k, i) => { const d = dateOf(k); return <span key={k} role="columnheader" className={i === 0 ? s.weekToday : s.weekHead}>{i === 0 ? 'Ma, ' : ''}{WD_SHORT[d.getDay()]} {d.getDate()}.</span>; })}
        </div>
        {storeIds.map(id => (
          <div key={id} className={s.weekRow} role="row">
            <b role="rowheader" className={s.weekStore}>{SHORT_STORES[id]}</b>
            {days.map((k, i) => {
              const list = events.filter(e => storeOf(e) === id && eventDay(e) === k);
              if (!list.length) return <span key={k} role="cell" className={s.weekEmpty}>–</span>;
              return (
                <span key={k} role="cell" className={`${s.weekCell} ${i === 0 ? s.weekCellToday : ''}`}>
                  {list.map(e => {
                    const c = capacity(e);
                    return (
                      <button key={eid(e)} type="button" className={s.weekEv} onClick={() => onOpen(eid(e))} title={e.name} aria-label={`${e.name}, ${timeOf(e)}, ${c.text}`} data-het-esemeny>
                        <span>{timeOf(e)} {c.counted && c.max ? `${c.cur}/${c.max}` : c.text}</span>
                        {c.counted && <Bar cur={c.cur} max={c.max} thin />}
                      </button>
                    );
                  })}
                </span>
              );
            })}
          </div>
        ))}
      </div>
    </section>
  );
}

// Gépen oldalt: a mai várólisták (névvel) és a ma dolgozó szervezők; ha egyik sincs, nem jelenik meg
export function TodayAside({ app, events, todayKey }) {
  const today = todaysEvents(events, todayKey);
  const queues = today.map(e => ({ e, names: (e.attendees || []).filter(a => a.queue).map(a => a.name) })).filter(q => q.names.length).slice(0, 2);
  const hosts = [];
  for (const e of today) for (const name of app.hostNames(e)) {
    const h = hosts.find(x => x.name === name);
    if (h) h.events.push(e); else hosts.push({ name, events: [e] });
  }
  if (!queues.length && !hosts.length) return null;
  return (
    <aside className={s.aside} aria-label="Ma" data-ma-oldalt>
      {queues.map(({ e, names }) => (
        <section key={eid(e)} className={s.asideSection} data-varolista>
          <h2 className={s.asideTitle}>Várólista · {e.name}</h2>
          <div className={s.asideBox}>
            <ol className={s.queue}>
              {names.slice(0, 8).map((n, i) => <li key={`${n}${i}`}><span className={`${s.faint} ${s.num}`}>{i + 1}.</span><span className={s.avatar} aria-hidden="true">{initials(n)}</span>{n}</li>)}
            </ol>
            {names.length > 8 && <p className={s.faintSmall}>és még {names.length - 8} fő</p>}
            <p className={s.faintSmall}>Ha valaki lemond, az első automatikusan bekerül, és levelet kap.</p>
          </div>
        </section>
      ))}
      {hosts.length > 0 && (
        <section className={s.asideSection} data-ma-dolgozik>
          <h2 className={s.asideTitle}>Ma dolgozik</h2>
          <div className={s.asideBox}>
            {hosts.map(h => (
              <div key={h.name} className={s.host}>
                <span className={s.avatarBig} aria-hidden="true">{initials(h.name)}</span>
                <span className={s.hostText}><b>{h.name}</b><span className={`${s.faint} ${s.num}`}>{[...new Set(h.events.map(e => SHORT_STORES[storeOf(e)]))].join(', ')} · {h.events.map(e => `${e.name} ${timeOf(e)}`).join(', ')}</span></span>
              </div>
            ))}
          </div>
        </section>
      )}
    </aside>
  );
}
