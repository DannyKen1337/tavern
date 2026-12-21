"use client";
import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import Link from 'next/link';
import { ConfigProvider, Modal, Popconfirm, Switch } from 'antd';
import {
  SyncOutlined, RightOutlined, LeftOutlined, MobileOutlined, UnorderedListOutlined, EditOutlined, CopyOutlined, LockOutlined,
  UnlockOutlined, DeleteOutlined, LinkOutlined, ShareAltOutlined, FormOutlined, SearchOutlined, CloseOutlined, HistoryOutlined,
  CalendarOutlined, PieChartOutlined, AppstoreOutlined, ScheduleOutlined, PlusOutlined, BarChartOutlined, GlobalOutlined,
  ShoppingOutlined, ShopOutlined, TrophyOutlined, ReadOutlined, TeamOutlined, ProfileOutlined, StopOutlined, ToolOutlined, DownloadOutlined,
  NotificationOutlined, StarOutlined, LogoutOutlined, MailOutlined, InboxOutlined, IdcardOutlined } from '@ant-design/icons';
import { AdminModals } from '@/components/calendar/AdminModals';
import { STORES, AttendeeNames, checkinPageUrl, registrationPageUrl, eventShareUrl } from '@/components/calendar/shared';
import { adminTheme } from '@/components/AdminPage';
import { GAME_CONFIG, getGameColor, getGameConfig } from '@/lib/gameConfig';
import { STORE_NAMES } from '@/lib/permissions';
import { eventMatchesQuery, eventExtraSearchText } from '@/lib/eventSearch';
import { rgnEventId } from '@/lib/rgn';
import { getEventTypeConfig } from '@/lib/eventTypes';
import { STORE_INFO } from '@/lib/storeInfo';
import { dayOccupancy, eventDay, STORE_IDS } from '@/lib/occupancy';
import OccupancyManager from '@/components/OccupancyManager';
import TableBookingAdmin from '@/components/TableBookingAdmin';
import QuickActions, { quickActionsFor } from '@/components/QuickActions';
import { Fab, PullToRefresh } from '@/components/PhoneApp';
import s from './AdminApp.module.css';
import PushToggle from './PushToggle';
import StaffMailModal from './StaffMailModal';
import AdminAlerts from './AdminAlerts';
import { BookingAlertDetails, MailAlertDetails, bookingDay } from './AdminAlertDetails';
import { capacity } from '@/lib/adminCapacity';
import { daySummary, KpiStrip, TodayRows, WeekGrid, TodayAside } from './AdminDashboard';
import { toast } from '@/lib/toast';
import { ArrowLabel } from '@/components/ui/LinkText';

// Az admin felület (tulajdonos és szervezők): egyszerű és gyors, telefonra (iPhone, Safari web app) és gépre.
// Fülek: Események (hónaponként, ez a kezdőoldal), Telítettség (napi telítettség, kézi helyfoglalás; a tulajdonosnak a modul
// kapcsolója és a boltok férőhelye is), Továbbiak (eszközök és fiók). Telefonon kártyák nagy gombokkal, gépen táblázat
// soronkénti műveletekkel; egy eseményre koppintva alulról felcsúszó lapon minden teendője.
// A szervező minden eseményt lát, de csak azt kezelheti, amihez joga van (app.canManage); a többi „csak megtekintés”.
// A Telítettség fület szervező csak bekapcsolt modulnál látja. A jogokat a szerver is ellenőrzi.

// Kezdőoldal: Események (a „Ma” fül a tulajdonos kérésére kikerült)
const TABS = [['esemenyek', 'Események', CalendarOutlined], ['foglalasok', 'Foglalások', ScheduleOutlined], ['telitettseg', 'Telítettség', PieChartOutlined], ['tovabbiak', 'Továbbiak', AppstoreOutlined]];
const TAB_STORAGE = 'tavern-owner-tab';
const MONTHS = ['január', 'február', 'március', 'április', 'május', 'június', 'július', 'augusztus', 'szeptember', 'október', 'november', 'december'];
const WEEKDAYS = ['vasárnap', 'hétfő', 'kedd', 'szerda', 'csütörtök', 'péntek', 'szombat'];
const SHORT_STORES = { debrecen: 'Debrecen', miskolc: 'Miskolc', jatekceh: 'JátékCéh' };
const PAST_DAYS_STEP = 5; // az Előző események ennyi eseményes napot tölt be egyszerre
const WEBSITE_ADMIN = `${process.env.NEXT_PUBLIC_WEBSITE_URL || '/weblapteszt'}/admin`;

const eid = (e) => String(e._id || e.id);
const pad = (n) => String(n).padStart(2, '0');
const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const shiftKey = (key, n) => { const d = new Date(`${key}T12:00:00`); d.setDate(d.getDate() + n); return keyOf(d); };
const timeOf = (e) => String(e.date || '').slice(11, 16);
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const dayTitle = (key, todayKey) => {
  const d = new Date(`${key}T12:00:00`);
  const label = `${WEEKDAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}.`;
  return key === todayKey ? `Ma · ${label}` : key === shiftKey(todayKey, 1) ? `Holnap · ${label}` : cap(label);
};

const initials = (name) => String(name || '').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?';

// Boltválasztó a felső sávban (2026-12-09, a látványterv szerint: „Mindhárom bolt ▾”): több bolt is választható,
// ha mind ki van jelölve, az ugyanaz, mint a Mindhárom bolt. Kívülre kattintva vagy Esc-re bezárul.
function StoreMenu({ stores, setStores }) {
  const [open, setOpen] = useState(false);
  const boxRef = useRef(null);
  const btnRef = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const away = (ev) => { if (!boxRef.current?.contains(ev.target)) setOpen(false); };
    const esc = (ev) => { if (ev.key === 'Escape') { setOpen(false); btnRef.current?.focus(); } };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  const toggle = (id) => setStores(list => {
    const next = list.includes(id) ? list.filter(x => x !== id) : [...list, id];
    return next.length === STORE_IDS.length ? [] : next;
  });
  const label = stores.length === 0 ? null : stores.length === 1 ? SHORT_STORES[stores[0]] : `${stores.length} bolt`;
  return (
    <div className={s.storeMenu} ref={boxRef}>
      <button ref={btnRef} type="button" className={s.storeBtn} aria-haspopup="true" aria-expanded={open} onClick={() => setOpen(o => !o)} data-bolt-valaszto>
        {label || <><span className={s.deskOnlyInline}>Mindhárom bolt</span><span className={s.phoneOnlyInline}>3 bolt</span></>} <span aria-hidden="true">▾</span>
      </button>
      <div className={s.storePop} role="group" aria-label="Bolt" hidden={!open} data-morph>
          <button type="button" className={s.storeOpt} aria-pressed={stores.length === 0} onClick={() => { setStores([]); setOpen(false); }}>Mindhárom bolt</button>
          {STORE_IDS.map(id => <button key={id} type="button" className={s.storeOpt} aria-pressed={stores.includes(id)} onClick={() => toggle(id)}>{STORE_NAMES[id]}</button>)}
      </div>
    </div>
  );
}

// Telítettségsáv: arany a jelentkezők, szürke a várólista (a létszámhoz képest)
function CapBar({ e, c, big = false }) {
  if (!c.counted || !c.max) return null;
  const used = Math.min(100, (c.cur / c.max) * 100);
  const wait = Math.min(100 - used, ((e.queue_count || 0) / c.max) * 100);
  return (
    <span className={`${s.capBar} ${big ? s.capBarBig : ''}`} data-sav aria-hidden="true">
      <span style={{ width: `${used}%` }} /><span className={s.capWait} style={{ width: `${wait}%` }} />
    </span>
  );
}
// A felirat mellett ott a „Ma ·” is, ezért a felolvasónak rejtve
// A játék logója az időpont és az esemény neve között (telefonon a kártyán, gépen a táblázatban). A szélein levágott
// kis változat (public/jatekok/kicsi/, a logók többsége széles felirat), a logó arányait megtartva.
function GameIcon({ e }) {
  const logo = getGameConfig(e.category).logo;
  // eslint-disable-next-line @next/next/no-img-element
  return logo ? <img className={s.gameIcon} src={logo.replace('/jatekok/', '/jatekok/kicsi/')} alt="" title={e.category || 'Egyéb'} loading="lazy" data-jatek-ikon /> : null;
}

const MaBadge = () => <span className={s.maBadge} data-ma aria-hidden="true">MA</span>;

export default function AdminApp({ app, onShowChangelog, unseenCount }) {
  const isOwner = app.userRole === 'owner';
  const has = (feature) => isOwner || app.hasFeature(feature);
  const occ = app.occupancy || { enabled: false, capacity: {} };
  const tabs = TABS.filter(t => (t[0] !== 'telitettseg' || isOwner || occ.enabled) && (t[0] !== 'foglalasok' || has('tableBookings')));
  const pendingList = (app.tableBookings || []).filter(b => b.status === 'pending').sort((a, b) => `${a.date}${a.from}`.localeCompare(`${b.date}${b.from}`));
  const pendingTables = pendingList.length;
  const unreadMessages = app.messaging?.unread || 0; // olvasatlan válaszok a saját üzeneteimre
  const unreadInbox = app.inbox?.unread || 0; // új levelek a postafiókban (a „Beérkezett levelek” joggal)
  // A fülnek saját címe van (/admin?lap=foglalasok), így linkként is megnyitható; cím nélkül az utoljára nézett fül
  const [savedTab, setTab] = useState(() => {
    if (typeof window === 'undefined') return 'esemenyek';
    return new URLSearchParams(window.location.search).get('lap') || window.sessionStorage.getItem(TAB_STORAGE) || 'esemenyek';
  });
  const tab = tabs.some(t => t[0] === savedTab) ? savedTab : 'esemenyek';
  const [selected, setSelected] = useState(null); // a megnyitott esemény azonosítója (teendőlap)
  const [staffMailOpen, setStaffMailOpen] = useState(false); // levél a szervezőknek (tulajdonos)
  const [stores, setStores] = useState([]); // üres = minden bolt, több is választható
  const [games, setGames] = useState([]); // üres = minden játék (szervezői szűrő)
  const [onlyMine, setOnlyMine] = useState(false); // csak az általa tartott események (szervezői szűrő)
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false); // telefonon a felső sáv gombja nyitja a keresőt
  const searchRef = useRef(null);
  const [refreshing, setRefreshing] = useState(false);
  const [month, setMonth] = useState(null); // a kiválasztott hónap; amíg nincs, a legközelebbi esemény hónapja látszik
  const [showPast, setShowPast] = useState(false);
  const [pastDays, setPastDays] = useState(PAST_DAYS_STEP);
  const [updatedAt, setUpdatedAt] = useState(() => new Date());
  const [standalone, setStandalone] = useState(true);

  useEffect(() => { window.sessionStorage.setItem(TAB_STORAGE, tab); }, [tab]);
  // Web appként (főképernyőről) indítva nem kell a telepítési tipp
  useEffect(() => {
    const t = setTimeout(() => setStandalone(window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches), 0);
    return () => clearTimeout(t);
  }, []);

  const tabHref = (key) => (key === 'esemenyek' ? '/admin' : `/admin?lap=${key}`);
  const goTab = (key) => { setTab(key); window.history.replaceState(window.history.state, '', tabHref(key)); window.scrollTo({ top: 0 }); };
  // A fül link: sima kattintásra helyben vált, Ctrl / Cmd / középső gombbal új lapon nyílik
  const onTabClick = (ev, key) => { if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || ev.button !== 0) return; ev.preventDefault(); goTab(key); };
  const toggleSearch = () => {
    if (searchOpen) { setSearchOpen(false); setQuery(''); return; }
    // A billentyűzet csak a koppintáson belül kért fókuszra nyílik meg iPhone-on
    flushSync(() => setSearchOpen(true));
    searchRef.current?.focus();
  };
  const refresh = async () => {
    setRefreshing(true);
    try { await app.fetchData(true); setUpdatedAt(new Date()); } finally { setRefreshing(false); }
  };

  const todayKey = keyOf(new Date());
  const allEvents = (app.tournaments || [])
    .filter(e => stores.length === 0 || stores.includes(e.store || 'debrecen'))
    .filter(e => games.length === 0 || games.includes(e.category || 'Egyéb'))
    .filter(e => !onlyMine || (e.hosts || []).map(String).includes(String(app.userId)))
    .filter(e => eventMatchesQuery(e, query, `${eventExtraSearchText(e, STORES[e.store || 'debrecen']?.name)} ${app.hostNames(e).join(' ')}`))
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const allBookings = (app.bookings || []).filter(b => stores.length === 0 || stores.includes(b.store));


  // Egy időszak sorai: események és kézi foglalások napokra bontva
  const rowsFor = (pred) => {
    const items = [
      ...allEvents.filter(e => pred(eventDay(e))).map(e => ({ kind: 'event', key: eventDay(e), sort: timeOf(e), e })),
      ...allBookings.filter(b => pred(b.date)).map(b => ({ kind: 'booking', key: b.date, sort: b.from, b })),
    ].sort((a, b) => a.key.localeCompare(b.key) || a.sort.localeCompare(b.sort));
    const groups = [];
    for (const it of items) {
      const last = groups[groups.length - 1];
      if (last && last.key === it.key) last.items.push(it); else groups.push({ key: it.key, items: [it] });
    }
    return groups;
  };

  const openNewEvent = () => {
    app.eventForm.resetFields();
    app.eventForm.setFieldsValue({ store: app.defaultStoreFor(stores.length === 1 ? stores[0] : undefined) });
    app.setEditingEventId(null);
    app.setIsCopyingEvent(false);
    app.setIsExternalForm(false);
    app.setIsEventModalOpen(true);
  };
  const openAttendees = (e) => { app.setSelectedEventIdForAttendees(eid(e)); app.setIsAttendeesModalOpen(true); };
  const toggleGate = (e) => app.handleToggleGate(eid(e), !e.is_open);
  // Az asztalfoglalásból jött foglalást a Foglalások fülön kezelik (a lemondás e-mailt is küld)
  const canBook = (b) => !b.tableBookingId && (isOwner || (occ.enabled && app.canManageStore(b.store)));
  const bumpBooking = (b, d) => app.saveBooking({ id: b._id, store: b.store, date: b.date, label: b.label, from: b.from, to: b.to, seats: Math.max(1, b.seats + d) });
  const selectedEvent = selected ? (app.tournaments || []).find(e => eid(e) === selected) : null;

  // --- Részek ---

  const stateOf = (e) => {
    const c = capacity(e);
    if (e.eventType === 'community') return { label: 'Közösségi', tone: 'plain' };
    if (e.isOpenAttendance) return { label: 'Nincs jelentkezés', tone: 'quiet' };
    if (e.external_url) return { label: 'Külső jelentkezés', tone: 'quiet' };
    if (!e.is_open) return { label: 'Lezárva', tone: 'red' };
    if (c.full) return { label: 'Betelt', tone: 'plain' };
    return { label: 'Nyitva', tone: 'plain' };
  };

  // Az állapotcímke színe (telefonon és gépen ugyanaz)
  const pillClass = (st) => `${s.pill} ${st.tone === 'red' ? s.pillRed : st.tone === 'quiet' ? s.pillQuiet : st.label === 'Betelt' ? s.pillFull : s.pillOpen}`;

  // Telefonon: egy esemény kártyája: idő, név, állapot, telítettségsáv, és a három leggyakoribb teendő (a Check-in kiemelve)
  const eventCard = (e) => {
    const c = capacity(e);
    const st = stateOf(e);
    const hasRegs = !e.external_url && !e.isOpenAttendance;
    const manage = app.canManage(e);
    // Az állapotot a címke mondja (Lezárva, Betelt, Külső jelentkezés); a sor csak a szabad helyeket teszi hozzá
    const note = e.eventType === 'community' ? `${c.reserved} hely lefoglalva` : !manage ? 'csak megtekintés' : e.isOpenAttendance ? 'kötetlen létszám'
      : c.counted && !c.full && c.max && e.is_open ? `${Math.max(0, c.max - c.cur)} hely szabad` : '';
    return (
      // az egész kártya megnyitja a teendőket (a gombjai és linkjei kivételével); billentyűzettel a címsor gombja
      <div key={eid(e)} className={`${s.card} ${s.cardTap}`} data-kartya onClick={(ev) => { if (!ev.target.closest('button, a')) setSelected(eid(e)); }}>
        {/* a felhasználó választása (C változat): bal oldalt egy oszlopban a játék logója és alatta az időpont, jobbra a teljes
            név (több sorban is, nem vágódik le), alatta az állapot és a bolt */}
        <button type="button" className={s.evHead} onClick={() => setSelected(eid(e))} aria-label={`${e.name}: teendők`}>
          <span className={s.evCol}><GameIcon e={e} /><b className={s.num}>{timeOf(e)}</b></span>
          <span className={s.evMain}>
            <span className={s.evTop}><b className={s.evName} data-nev>{e.name}</b><RightOutlined className={s.cardChevron} aria-hidden="true" /></span>
            <span className={s.evMeta}><span className={pillClass(st)}>{st.label}</span><span>{SHORT_STORES[e.store || 'debrecen']}{note ? ` · ${note}` : ''}</span></span>
          </span>
        </button>
        {c.counted && (
          <span className={s.capRow}>
            <CapBar e={e} c={c} />
            <span className={s.num}><b>{c.text}</b>{e.queue_count > 0 && <span className={s.quiet}> · {e.queue_count} vár</span>}</span>
          </span>
        )}
        <div className={s.cardBtns}>
          {!manage ? (
            <button type="button" className={s.bigBtn} onClick={() => setSelected(eid(e))}>Részletek</button>
          ) : hasRegs ? (
            <>
              <Link className={`${s.bigBtn} ${s.bigBtnMain}`} href={checkinPageUrl(e)}>Check-in</Link>
              <button type="button" className={s.bigBtn} onClick={() => openAttendees(e)}>Jelentkezők</button>
              <button type="button" className={s.bigBtn} onClick={() => toggleGate(e)} disabled={app.togglingGateId === eid(e)}>{e.is_open ? 'Lezárás' : 'Megnyitás'}</button>
            </>
          ) : (
            <>
              <button type="button" className={s.bigBtn} onClick={() => app.openEditEvent(e)}>Szerkesztés</button>
              <button type="button" className={s.bigBtn} onClick={() => setSelected(eid(e))}>Teendők</button>
            </>
          )}
        </div>
      </div>
    );
  };

  const bookingCard = (b) => (
    <div key={b._id} className={s.card}>
      <span className={s.cardHead} style={{ cursor: 'default' }}>
        <span className={s.cardTitle}><b className={s.num}>{b.from}–{b.to}</b> <b>{b.label}</b></span>
        <b className={s.num}>{b.seats} hely</b>
      </span>
      <span className={s.cardSub}><i className={`${s.dot} ${s.dotBooking}`} aria-hidden="true" />{SHORT_STORES[b.store]} · {b.tableBookingId ? 'asztalfoglalás' : 'kézi foglalás'}</span>
      {b.tableBookingId && has('tableBookings') && app.canManageStore(b.store) && (
        <div className={s.cardBtns}><button type="button" className={s.bigBtn} onClick={() => goTab('foglalasok')}>Részletek</button></div>
      )}
      {canBook(b) && (
        <div className={s.cardBtns}>
          <button type="button" className={s.bigBtn} onClick={() => bumpBooking(b, -1)} disabled={b.seats <= 1}>−1 hely</button>
          <button type="button" className={s.bigBtn} onClick={() => bumpBooking(b, 1)}>+1 hely</button>
          <button type="button" className={s.bigBtn} onClick={() => goTab('telitettseg')}>Szerkesztés</button>
        </div>
      )}
    </div>
  );

  // Gépen: egy időszak táblázata napokra bontva
  const table = (groups, emptyText) => (
    <div className={s.tableBox}>
      <table className={s.table}>
        <thead>
          <tr><th style={{ width: 96 }}>Idő</th><th>Esemény / foglalás</th><th>Bolt</th><th className={s.right}>Létszám</th><th className={s.right}>Vár</th><th>Állapot</th><th className={s.right}>Műveletek</th></tr>
        </thead>
        <tbody>
          {groups.length === 0 && <tr><td colSpan={7} className={s.emptyCell}>{emptyText}</td></tr>}
          {groups.map(g => [
            <tr key={g.key} className={s.dayRow}><td colSpan={7} className={g.key === todayKey ? s.dayToday : undefined}>{g.key === todayKey && <MaBadge />}{dayTitle(g.key, todayKey)}</td></tr>,
            ...g.items.map(it => {
              if (it.kind === 'booking') {
                const b = it.b;
                return (
                  <tr key={`b${b._id}`} className={s.tr}>
                    <td className={s.num}><b>{b.from}–{b.to}</b></td>
                    <td><b>{b.label}</b> <span className={s.quiet}>· {b.tableBookingId ? 'asztalfoglalás' : 'kézi foglalás'}</span></td>
                    <td className={s.quiet}>{STORES[b.store]?.name}</td>
                    <td className={`${s.right} ${s.num}`}><b>{b.seats} hely</b></td>
                    <td className={`${s.right} ${s.quiet}`}>—</td>
                    <td><span className={s.pill}>Foglalva</span></td>
                    <td className={s.right}>
                      {canBook(b) ? (
                        <>
                          <button type="button" className={s.act} onClick={() => bumpBooking(b, 1)}>Bővítés</button>
                          <button type="button" className={s.act} onClick={() => goTab('telitettseg')}>Szerkesztés</button>
                          <Popconfirm title="Törlöd ezt a foglalást?" okText="Törlés" cancelText="Mégse" okButtonProps={{ danger: true }} onConfirm={() => app.deleteBooking(b._id)}>
                            <button type="button" className={`${s.act} ${s.actDanger}`}>Törlés</button>
                          </Popconfirm>
                        </>
                      ) : b.tableBookingId && has('tableBookings') && app.canManageStore(b.store)
                        ? <button type="button" className={s.act} onClick={() => goTab('foglalasok')}>Részletek</button>
                        : <span className={s.quiet}>Csak megtekintés</span>}
                    </td>
                  </tr>
                );
              }
              const e = it.e;
              const c = capacity(e);
              const st = stateOf(e);
              const hasRegs = !e.external_url && !e.isOpenAttendance;
              const manage = app.canManage(e);
              return (
                <tr key={eid(e)} className={s.tr}>
                  <td className={s.num}><b>{timeOf(e)}</b></td>
                  <td><span className={s.nameCell}><GameIcon e={e} /><span className={s.nameText}><button type="button" className={s.linkCell} onClick={() => setSelected(eid(e))}><b>{e.name}</b></button><span className={s.quiet}>{e.category || 'Egyéb'}</span></span></span></td>
                  <td className={s.quiet}>{STORES[e.store || 'debrecen']?.name}</td>
                  <td className={`${s.right} ${s.num}`}><span className={s.capCell}><CapBar e={e} c={c} /><b>{c.text}</b></span></td>
                  <td className={`${s.right} ${s.num} ${s.quiet}`}>{e.queue_count > 0 ? e.queue_count : '—'}</td>
                  <td><span className={pillClass(st)}>{st.label}</span></td>
                  <td className={s.right}>
                    {!manage && <span className={s.quiet}>Csak megtekintés</span>}
                    {manage && hasRegs && <Link className={`${s.act} ${s.actMain}`} href={checkinPageUrl(e)}>Check-in</Link>}
                    {manage && hasRegs && <button type="button" className={s.act} onClick={() => openAttendees(e)}>Jelentkezők</button>}
                    {manage && hasRegs && <button type="button" className={s.act} onClick={() => toggleGate(e)} disabled={app.togglingGateId === eid(e)}>{e.is_open ? 'Lezárás' : 'Megnyitás'}</button>}
                    {manage && <button type="button" className={s.act} onClick={() => app.openEditEvent(e)}>Szerkesztés</button>}
                  </td>
                </tr>
              );
            }),
          ])}
        </tbody>
      </table>
    </div>
  );

  // Telefonon: napokra bontott kártyák
  const cards = (groups, emptyText) => (groups.length === 0 ? <p className={s.empty}>{emptyText}</p> : groups.map(g => (
    <section key={g.key} className={s.dayGroup}>
      <h3 className={`${s.dayHead} ${g.key === todayKey ? s.dayHeadToday : ''}`}>{g.key === todayKey && <MaBadge />}{dayTitle(g.key, todayKey)}</h3>
      {g.items.map(it => (it.kind === 'booking' ? bookingCard(it.b) : eventCard(it.e)))}
    </section>
  )));

  const listOf = (groups, emptyText) => (
    <>
      <div className={s.onPhone}>{cards(groups, emptyText)}</div>
      <div className={s.onDesk}>{table(groups, emptyText)}</div>
    </>
  );

  // A szervezők további szűrői: az általuk tartott események, a saját játékaik, játékonként
  const toggleGame = (game) => setGames(list => (list.includes(game) ? list.filter(g => g !== game) : [...list, game]));
  const manageableGames = Object.keys(GAME_CONFIG).filter(g => app.canManageGame(g));
  const hasRestrictedGames = manageableGames.length > 0 && manageableGames.length < Object.keys(GAME_CONFIG).length;
  const isOwnGames = games.length === manageableGames.length && manageableGames.every(g => games.includes(g));
  const organizerChips = !isOwner && (
    <div className={s.chips} role="group" aria-label="Szűrők">
      <button type="button" className={s.chip} aria-pressed={onlyMine} onClick={() => setOnlyMine(m => !m)}>Általam tartott</button>
      {hasRestrictedGames && <button type="button" className={s.chip} aria-pressed={isOwnGames} onClick={() => setGames(isOwnGames ? [] : manageableGames)}>Saját játékaim</button>}
      {Object.keys(GAME_CONFIG).map(game => (
        <button key={game} type="button" className={s.chip} aria-pressed={games.includes(game)} onClick={() => toggleGame(game)}>{game}</button>
      ))}
    </div>
  );

  // A mai napi telítettség boltonként (a Telítettség fülre visz); szervezőnek a saját boltjai, bekapcsolt modulnál
  const occupancyCard = () => {
    const storeIds = STORE_IDS.filter(id => isOwner || app.canManageStore(id));
    if (!tabs.some(t => t[0] === 'telitettseg') || storeIds.length === 0) return null;
    const rows = storeIds.map(id => ({ id, o: dayOccupancy({ store: id, day: todayKey, tournaments: app.tournaments, bookings: app.bookings, capacity: occ.capacity }) }));
    const anyCap = rows.some(r => r.o.cap);
    return (
      <button type="button" className={s.occCard} onClick={() => goTab('telitettseg')}>
        <span className={s.occHead}><b>Napi telítettség · ma</b><span className={s.quiet}><ArrowLabel text={isOwner ? 'Foglalás, beállítás ›' : 'Foglalás ›'} /></span></span>
        {isOwner && !occ.enabled && <span className={s.hint}>A modul ki van kapcsolva: csak te látod.</span>}
        {anyCap ? <span className={s.occRows}>{rows.map(({ id, o }) => (
          <span key={id} className={s.occRow}>
            <span className={s.occName}>{SHORT_STORES[id]}</span>
            {o.cap ? (
              <>
                <span className={s.occBar} aria-hidden="true">
                  <span style={{ width: `${Math.min(100, (o.events / o.cap) * 100)}%`, background: o.over ? '#ef7b74' : '#e5b15d' }} />
                  <span style={{ width: `${Math.min(100 - Math.min(100, (o.events / o.cap) * 100), (o.manual / o.cap) * 100)}%`, background: '#d9cdc8' }} />
                </span>
                <b className={`${s.num} ${o.over ? s.red : ''}`} style={{ width: 64, textAlign: 'right' }}>{o.used}/{o.cap}</b>
              </>
            ) : <span className={s.quiet} style={{ flex: 1 }}>nincs megadva</span>}
          </span>
        ))}</span> : isOwner && <span className={s.hint}>Állítsd be a boltok napi férőhelyét a Telítettség fülön.</span>}
      </button>
    );
  };

  // Események: a mai vagy a legközelebbi esemény van felül, hónaponként lapozva (keresésnél minden hónap);
  // az Előző események gombra a legutóbbi 5 nap, amikor volt esemény (a legfrissebb elöl), kereséskor minden találat
  // A kezdőoldal (2026-12-09, a látványterv szerint): a cím alatt egy mondat a mai napról, a felhívások, három szám, a mai
  // események (gépen sorok, telefonon a kártyák), telefonon a gyors gombok, gépen a hét a boltokban és oldalt a mai várólista
  // és a ma dolgozók; alattuk a hónap többi napja (a mai nap fent van, a listában nem ismétlődik).
  const eventsView = (alerts) => {
    const searching = query.trim() !== '';
    const dash = !searching && !showPast;
    const isPast = (key) => key !== '' && key < todayKey;
    const firstUpcoming = allEvents.find(e => eventDay(e) >= todayKey);
    const shownMonth = month || new Date(`${(firstUpcoming ? eventDay(firstUpcoming) : todayKey).slice(0, 7)}-01T12:00:00`);
    const mKey = keyOf(shownMonth).slice(0, 7);
    const isCurrent = mKey === todayKey.slice(0, 7);
    const pastCount = allEvents.filter(e => isPast(eventDay(e))).length;
    const pastGroups = showPast ? rowsFor(isPast).reverse().filter(g => g.items.some(i => i.kind === 'event')) : [];
    const groups = showPast
      ? (searching ? pastGroups : pastGroups.slice(0, pastDays))
      : rowsFor(key => searching || (key.slice(0, 7) === mKey && (!isCurrent || key > todayKey)));
    const todayItems = dash ? (rowsFor(key => key === todayKey)[0]?.items || []) : [];
    const goMonth = (n) => setMonth(new Date(shownMonth.getFullYear(), shownMonth.getMonth() + n, 1));
    const count = groups.reduce((n, g) => n + g.items.filter(i => i.kind === 'event').length, 0);
    const togglePast = () => { setShowPast(p => !p); setPastDays(PAST_DAYS_STEP); };
    const aside = dash ? TodayAside({ app, events: allEvents, todayKey }) : null;
    return (
      <>
        <div className={s.titleRow}>
          <div className={s.titleText}>
            <h1 className={s.title}>{showPast ? 'Előző események' : 'Események'}</h1>
            <p className={s.sub} data-napi-osszegzes={dash || undefined}>{searching ? `${count} találat` : showPast ? `${groups.length} nap · ${count} esemény` : daySummary(allEvents, todayKey)}</p>
          </div>
          {dash && <button type="button" className={`${s.pillBtn} ${s.deskOnly}`} aria-pressed={false} onClick={togglePast}>Előző események{pastCount > 0 ? ` (${pastCount})` : ''}</button>}
          <button type="button" className={`${s.primary} ${s.deskOnly}`} onClick={openNewEvent}>Új esemény</button>
        </div>
        {showPast && <button type="button" className={s.pastBtn} aria-pressed onClick={togglePast}><LeftOutlined /> Vissza a mai és közelgő eseményekhez</button>}
        {alerts}
        {dash && (
          <div className={`${s.dash} ${aside ? s.dashAside : ''}`}>
            <div className={s.dashMain}>
              <KpiStrip events={allEvents} todayKey={todayKey} />
              <div className={s.onDesk}><TodayRows app={app} events={allEvents} bookings={allBookings} todayKey={todayKey} onOpen={setSelected} onAttendees={openAttendees} /></div>
              <section className={`${s.dayGroup} ${s.onPhoneFlex}`} aria-label="Ma">
                <h2 className={`${s.dayHead} ${s.dayHeadToday}`}><MaBadge />{dayTitle(todayKey, todayKey)}</h2>
                {todayItems.length === 0 ? <p className={s.empty}>Ma nincs esemény.</p> : todayItems.map(it => (it.kind === 'booking' ? bookingCard(it.b) : eventCard(it.e)))}
              </section>
              {/* Gyors gombok telefonon (a Továbbiak fül leggyakoribb pontjai); gépen ugyanezek az oldalsávban vannak */}
              <div className={s.onPhone}><QuickActions app={app} /></div>
              <div className={s.onDesk}><WeekGrid events={allEvents} todayKey={todayKey} storeIds={stores.length ? STORE_IDS.filter(id => stores.includes(id)) : STORE_IDS} onOpen={setSelected} /></div>
              {occupancyCard()}
            </div>
            {aside && <div className={s.onDesk}>{aside}</div>}
          </div>
        )}
        {organizerChips}
        <section className={dash ? s.listBox : s.listPlain} aria-labelledby={dash ? 'kovetkezo-cim' : undefined}>
          {dash && (
            <div className={s.listHead}>
              <h2 id="kovetkezo-cim" className={s.listTitle}>{isCurrent ? 'Következő napok' : `${shownMonth.getFullYear()}. ${MONTHS[shownMonth.getMonth()]}`}</h2>
              <span className={s.quiet}>{MONTHS[shownMonth.getMonth()]}{isCurrent ? ', még' : ':'} {count} esemény</span>
            </div>
          )}
          {dash && (
            <div className={s.pager}>
              <button type="button" className={s.round} onClick={() => goMonth(-1)} aria-label="Előző hónap"><LeftOutlined /></button>
              <span className={s.pagerLabel}><b>{shownMonth.getFullYear()}. {MONTHS[shownMonth.getMonth()]}</b><small className={s.phoneOnly}>{count} esemény</small></span>
              {!isCurrent && <button type="button" className={s.linkBtn} onClick={() => { const d = new Date(); setMonth(new Date(d.getFullYear(), d.getMonth(), 1)); }}>Mostani hónap</button>}
              <button type="button" className={s.round} onClick={() => goMonth(1)} aria-label="Következő hónap"><RightOutlined /></button>
            </div>
          )}
          {listOf(groups, searching ? 'Nincs találat.' : showPast ? 'Nincs korábbi esemény.' : isCurrent ? 'Ebben a hónapban már nincs több esemény.' : 'Ebben a hónapban nincs esemény.')}
        </section>
        {groups.length < pastGroups.length && <button type="button" className={s.pastBtn} onClick={() => setPastDays(n => n + PAST_DAYS_STEP)}><HistoryOutlined /> Előző {Math.min(PAST_DAYS_STEP, pastGroups.length - groups.length)} nap betöltése (még {pastGroups.length - groups.length} nap van)</button>}
        {dash && <button type="button" className={`${s.pastBtn} ${s.phoneOnlyFlex} ${!pastCount ? s.pastBtnQuiet : ''}`} aria-pressed={false} onClick={togglePast}><HistoryOutlined /> Előző események{pastCount > 0 ? ` (${pastCount})` : ''}</button>}
        {!showPast && <Fab label="Új esemény" onClick={openNewEvent} />}
      </>
    );
  };

  // A Továbbiak sorai: ikon, felirat (és magyarázat), nyíl
  const rowBody = (Icon, label, hint) => <><span className={s.toolIcon} aria-hidden="true"><Icon /></span><span className={s.toolText}><b>{label}</b>{hint && <small>{hint}</small>}</span></>;
  const linkRow = (Icon, label, hint, href, external) => (external
    ? <a className={s.tool} href={href} data-eszkoz {...(external === 'tab' ? { target: '_blank', rel: 'noopener' } : {})}>{rowBody(Icon, label, hint)}<RightOutlined className={s.chev} /></a>
    : <Link className={s.tool} href={href} data-eszkoz>{rowBody(Icon, label, hint)}<RightOutlined className={s.chev} /></Link>);
  const buttonRow = (Icon, label, hint, onClick, danger) => (
    <button type="button" className={`${s.tool} ${danger ? s.toolDanger : ''}`} onClick={onClick} data-eszkoz>{rowBody(Icon, label, hint)}<RightOutlined className={s.chev} /></button>
  );

  // Továbbiak: minden, ami nem egy eseményhez tartozik, és a fiók (mindenkinek csak az, amihez joga van)
  const moreView = () => {
    const upcoming = allEvents.filter(e => eventDay(e) >= todayKey);
    const counted = upcoming.filter(e => capacity(e).counted);
    const scope = (list, names) => (Array.isArray(list) ? list.map(names).join(', ') || 'nincs' : 'mind');
    return (
    <>
      <h1 className={s.title}>Továbbiak</h1>
      <h2 className={s.groupTitle}>Események</h2>
      <div className={s.group}>
        {buttonRow(PlusOutlined, 'Új esemény', null, openNewEvent)}
        {linkRow(UnorderedListOutlined, 'Generátor', 'Ismétlődő események egyszerre', '/admin/generator')}
        {app.canPrerelease && linkRow(StarOutlined, 'Pokémon prerelease', 'Jelentkezési szabály, közelgő időpontok', '/admin/prerelease')}
        {has('broadcast') && linkRow(NotificationOutlined, 'Értesítés küldése', 'Telefonos értesítés a látogatóknak', '/admin/ertesitesek')}
        {(has('orders') || has('preorders')) && linkRow(ShopOutlined, 'Webshop', 'Rendelések, termékek, fizetés és számlázás (új lapon nyílik)', '/admin/webshop', 'tab')}
        {has('closures') && linkRow(StopOutlined, 'Nyitvatartás', 'Rendkívüli zárás (leltár, ünnep, szabadság)', '/admin/nyitvatartas')}
        {linkRow(MailOutlined, 'Üzenetek', unreadMessages > 0 ? `${unreadMessages} új válasz` : 'Jelentkezőknek és előrendelőknek', '/admin/uzenetek')}
        {Object.keys(GAME_CONFIG).some(g => app.canManageGame(g)) && linkRow(TeamOutlined, 'Játékosok', 'Játékos bázis játékonként', '/admin/jatekosok')}
        {has('personalData') && linkRow(IdcardOutlined, 'Játékosfiókok', 'Google- és Discord-belépéssel regisztrált játékosok', '/admin/jatekosfiokok')}
        {has('mailbox') && linkRow(InboxOutlined, 'Beérkezett levelek', 'A rendszer postafiókja', '/admin/levelek')}
        {has('mailbox') && buttonRow(MailOutlined, 'Levél a szervezőknek', 'Körlevél minden szervezőnek, a te aláírásoddal', () => setStaffMailOpen(true))}
        {linkRow(MobileOutlined, 'Check-in', null, '/admin/checkin')}
        {tabs.some(t => t[0] === 'telitettseg') && buttonRow(PieChartOutlined, 'Napi telítettség', 'Kézi helyfoglalás a boltokban', () => goTab('telitettseg'))}
        {linkRow(BarChartOutlined, 'Statisztika', null, '/admin/statisztika')}
        {linkRow(GlobalOutlined, 'Nyilvános naptár', null, '/naptar', true)}
      </div>
      {!isOwner && (
        <>
          <h2 className={s.groupTitle}>Közelgő események</h2>
          <div className={s.group}>
            <div className={s.tool}><span><b>{upcoming.length} esemény · {counted.reduce((n, e) => n + (e.current_players || 0), 0)} jelentkező</b><small>{upcoming.reduce((n, e) => n + (e.queue_count || 0), 0)} várólistán · {upcoming.filter(e => !e.is_open && !e.isOpenAttendance && !e.external_url).length} lezárva</small></span></div>
          </div>
        </>
      )}
      {(has('preorders') || has('leagues') || has('website') || (!isOwner && has('users'))) && (
        <>
          <h2 className={s.groupTitle}>Modulok</h2>
          <div className={s.group}>
            {has('preorders') && linkRow(ShoppingOutlined, 'Előrendelés', null, '/admin/elorendeles')}
            {has('leagues') && linkRow(TrophyOutlined, 'Ligák', null, '/admin/liga')}
            {has('website') && linkRow(ReadOutlined, 'Weboldal', 'Hírek, galéria, képfal', WEBSITE_ADMIN, true)}
            {!isOwner && has('users') && linkRow(TeamOutlined, 'Felhasználók', null, '/admin/felhasznalok')}
          </div>
        </>
      )}
      {isOwner && (
      <>
      <h2 className={s.groupTitle}>Tulajdonos</h2>
      <div className={s.group}>
        {linkRow(TeamOutlined, 'Felhasználók és csoportok', null, '/admin/felhasznalok')}
        {linkRow(ProfileOutlined, 'Rendszer és napló', null, '/admin/rendszer')}
        {buttonRow(StopOutlined, 'Feketelista', `${(app.blacklist || []).length} tiltott e-mail`, () => app.setIsBlacklistModalOpen(true))}
        <div className={s.tool} data-eszkoz>
          <span className={s.toolIcon} aria-hidden="true"><ToolOutlined /></span>
          <span className={s.toolText}><b>Karbantartás</b><small>{app.isMaintenance ? 'Bekapcsolva: nem lehet jelentkezni' : 'Kikapcsolva'}</small></span>
          <Popconfirm title={`Biztosan ${app.isMaintenance ? 'kikapcsolod' : 'bekapcsolod'} a karbantartást?`} onConfirm={() => app.toggleMaintenance(!app.isMaintenance)} okText="Igen" cancelText="Mégse">
            <Switch checked={!!app.isMaintenance} aria-label="Karbantartás" />
          </Popconfirm>
        </div>
      </div>
      <h2 className={s.groupTitle}>Adatok</h2>
      <div className={s.group}>
        {buttonRow(DownloadOutlined, 'Teljes adatbázis mentés', 'JSON fájl letöltése', app.handleExportDB)}
        <Popconfirm title="Biztosan törlöd a 2 hónapnál régebbi eseményeket és jelentkezőiket?" onConfirm={app.handleCleanupOldEvents} okText="Törlés" cancelText="Mégse" okButtonProps={{ danger: true }}>
          {buttonRow(DeleteOutlined, 'Régi események törlése', '2 hónapnál régebbiek, jelentkezőikkel', undefined, true)}
        </Popconfirm>
      </div>
      </>
      )}
      <h2 className={s.groupTitle}>Fiók · {app.userDisplayName || app.userName}</h2>
      <div className={s.group}>
        <PushToggle />
        <button type="button" className={s.tool} onClick={onShowChangelog} data-eszkoz><span className={s.toolIcon} aria-hidden="true"><StarOutlined /></span><span className={s.toolText}><b>Újdonságok</b></span>{unseenCount > 0 ? <span className={s.badge}>{unseenCount}</span> : <RightOutlined className={s.chev} />}</button>
        {isOwner && buttonRow(LockOutlined, 'Saját jelszó', null, () => { app.ownPasswordForm.resetFields(); app.setIsOwnPasswordModalOpen(true); })}
        {buttonRow(LogoutOutlined, 'Kijelentkezés', null, () => app.handleLogout(), true)}
        <Popconfirm title="Kijelentkezel minden eszközről?" description="A telefonodon és a többi gépen is újra be kell majd lépned." onConfirm={() => app.handleLogout(true)} okText="Kijelentkezés" cancelText="Mégse" okButtonProps={{ danger: true }}>
          {buttonRow(LogoutOutlined, 'Kijelentkezés minden eszközről', 'Ha elveszett a telefonod, vagy más gépen bent maradtál', undefined, true)}
        </Popconfirm>
      </div>
      {!isOwner && <p className={s.tip}>Kezelt játékok: {scope(app.allowedCategories, c => c)}. Kezelt boltok: {scope(app.allowedStores, id => STORE_NAMES[id] || id)}.</p>}
      {!standalone && <p className={s.tip}>Tipp: telepítsd web appként. Safariban: Megosztás → Főképernyőhöz adás.</p>}
    </>
    );
  };

  return (
    <ConfigProvider theme={adminTheme}>
      {/* iPhone: a 16 px alatti beviteli mezőkbe koppintva a Safari ránagyít; az ablakokban (antd) is legyen 16 px */}
      <style>{'@media (pointer: coarse) { .ant-input, .ant-input-affix-wrapper input, .ant-select-selection-search-input, .ant-select-selection-item, .ant-picker input, textarea.ant-input { font-size: 16px !important; } }'}</style>
      <div className={s.shell}>
        <header className={`${s.topbar} ${tab === 'esemenyek' && (searchOpen || query) ? s.topbarSearching : ''}`}>
          <b className={s.topTitle}>{tab === 'esemenyek' && showPast ? 'Előző események' : tabs.find(t => t[0] === tab)[1]}</b>
          {/* a kereső gépen mindig a felső sávban, telefonon a nagyító gomb nyitja a cím helyén */}
          {tab === 'esemenyek' && (
            <label className={s.search}>
              <SearchOutlined />
              <input ref={searchRef} type="search" value={query} onChange={(ev) => setQuery(ev.target.value)} placeholder="Név, játék, szervező" enterKeyHint="search" aria-label="Keresés" />
              {query && <button type="button" onClick={() => setQuery('')} aria-label="Keresés törlése"><CloseOutlined /></button>}
            </label>
          )}
          {tab === 'esemenyek' && <button type="button" className={`${s.iconBtn} ${s.phoneOnly}`} onClick={toggleSearch} aria-label={searchOpen ? 'Keresés bezárása' : 'Keresés'} aria-expanded={searchOpen}>{searchOpen ? <CloseOutlined /> : <SearchOutlined />}</button>}
          <span className={`${s.quiet} ${s.num} ${s.deskOnly} ${s.updated}`}>Frissítve {updatedAt.toLocaleTimeString('hu-HU', { hour: '2-digit', minute: '2-digit' })}</span>
          <button type="button" className={s.iconBtn} onClick={refresh} aria-label="Frissítés" disabled={refreshing}><SyncOutlined spin={refreshing} /></button>
          {tab === 'esemenyek' && <><span className={`${s.topSep} ${s.deskOnly}`} aria-hidden="true" /><StoreMenu stores={stores} setStores={setStores} /></>}
        </header>

        <nav className={s.tabbar} aria-label="Admin">
          <b className={s.brand}>Tavern Admin</b>
          {tabs.map(([key, label, Icon]) => (
            // telefonon az alsó sávban a látványterv szerint Események, Foglalások, Levelek, Check-in, Továbbiak: a Telítettség
            // ott a Továbbiak fülön és a telítettség kártyáján érhető el
            <a key={key} href={tabHref(key)} className={`${s.tabBtn} ${key === 'telitettseg' ? s.deskTab : ''} ${key === 'tovabbiak' ? s.lastTab : ''}`} aria-current={tab === key ? 'page' : undefined} onClick={(ev) => onTabClick(ev, key)} data-ful={key}>
              <Icon className={s.tabIcon} aria-hidden="true" />
              {label}{key === 'tovabbiak' && (unseenCount > 0 || unreadMessages > 0) && <i className={s.tabDot} aria-label={unreadMessages > 0 ? `${unreadMessages} új válasz` : 'Új újdonság'} />}{key === 'foglalasok' && pendingTables > 0 && <span className={`${s.tabCount} ${s.num}`} aria-label={`${pendingTables} új foglalási kérés`} data-ful-szam>{pendingTables}</span>}
            </a>
          ))}
          {/* Telefonon az alsó sávban a Levelek is (a „Beérkezett levelek” joggal), az új levelek számával; gépen az oldalsávban van */}
          {has('mailbox') && (
            <Link href="/admin/levelek" className={`${s.tabBtn} ${s.phoneTab}`} data-ful="levelek">
              <InboxOutlined className={s.tabIcon} aria-hidden="true" />
              Levelek{unreadInbox > 0 && <span className={`${s.tabCount} ${s.num}`} aria-label={`${unreadInbox} új levél`}>{unreadInbox}</span>}
            </Link>
          )}
          {/* Telefonon a Check-in is az alsó sávban (a látványterv szerint) */}
          <Link href="/admin/checkin" className={`${s.tabBtn} ${s.phoneTab}`} data-ful="checkin">
            <MobileOutlined className={s.tabIcon} aria-hidden="true" />
            Check-in
          </Link>
          {/* Gépen: a többi oldal csoportokban (2026-12-09, a látványterv szerint), elöl a levelezés az új darabszámmal */}
          <div className={s.sideLinks} data-oldalsav>
            {(() => {
              const quick = quickActionsFor(app);
              const used = new Set();
              const item = (href, badge = 0, label) => { const q = quick.find(x => x[1] === href); if (!q) return null; used.add(q); return [label || q[0], q[1], q[2], q[3] || false, badge]; };
              const groups = [
                [null, [item('/admin/levelek', unreadInbox, 'Beérkezett levelek'), ['Üzenetek', '/admin/uzenetek', MailOutlined, false, unreadMessages], item('/admin/checkin'), item('/admin/generator')]],
                ['Játékosok', [item('/admin/jatekosok'), item('/admin/jatekosfiokok'), item('/admin/liga')]],
                ['Bolt és látogatók', [item('/admin/webshop'), item('/admin/elorendeles'), item('/admin/prerelease'), item('/admin/ertesitesek'), item('/admin/nyitvatartas')]],
                ['Rendszer', [item('/admin/statisztika'), item('/admin/felhasznalok'), item(WEBSITE_ADMIN), item('/admin/rendszer'), item('/naptar')]],
              ];
              groups[3][1].push(...quick.filter(q => !used.has(q)).map(q => [q[0], q[1], q[2], !!q[3], 0]));
              return groups.map(([, list]) => list.filter(Boolean)).map((list, gi) => (list.length === 0 ? null : (
                <div key={gi} className={s.sideGroup} role="group" aria-label={groups[gi][0] || 'Levelezés és események'}>
                  {groups[gi][0] && <span className={s.sideHead}>{groups[gi][0]}</span>}
                  {list.map(([label, href, Icon, external, badge]) => {
                    const body = <><Icon className={s.sideIcon} aria-hidden="true" /><span>{label}</span>{badge > 0 && <span className={`${s.sideBadge} ${s.num}`} aria-label={`${badge} új`}>{badge}</span>}</>;
                    const cls = `${s.sideLink} ${badge > 0 ? s.sideLinkNew : ''}`;
                    return external
                      ? <a key={href} href={href} className={cls} {...(external === 'tab' ? { target: '_blank', rel: 'noopener', 'aria-label': `${label} (új lapon nyílik)` } : {})}>{body}</a>
                      : <Link key={href} href={href} className={cls}>{body}</Link>;
                  })}
                </div>
              )));
            })()}
          </div>
          <span className={s.sideUser}>
            <span className={s.sideAvatar} aria-hidden="true">{initials(app.userDisplayName || app.userName)}</span>
            <span className={s.sideUserText}><b>{app.userDisplayName || app.userName}</b><span>{isOwner ? 'Tulajdonos' : 'Szervező'}</span></span>
          </span>
        </nav>

        <main key={tab} className={`${s.main} admin-screen-in`}>
          {/* nagy felhívás, ha új dolog vár (a saját fülén a foglalás sora nem kell); az Események fülön a cím és a napi
              összegzés alatt (a látványterv szerint), a többin a tetején */}
          {(() => { const alerts = <AdminAlerts items={[
            { key: 'foglalas', count: tab === 'foglalasok' ? 0 : pendingTables, text: 'asztalfoglalási kérés vár döntésre', hint: pendingList.slice(0, 3).map(b => `${b.name} (${bookingDay(b.date).replace(/^.*?, /, '')})`).join(', '), href: tabHref('foglalasok'), onClick: () => goTab('foglalasok'),
              details: <BookingAlertDetails app={app} bookings={pendingList} todayKey={todayKey} moreHref={tabHref('foglalasok')} onMore={() => goTab('foglalasok')} /> },
            { key: 'uzenet', count: unreadMessages, text: unreadMessages === 1 ? 'új válasz az üzenetedre' : 'új válasz az üzeneteidre', hint: 'Üzenetek', href: '/admin/uzenetek' },
            { key: 'level', count: unreadInbox, text: 'új levél', hint: (app.inbox?.latest || []).map(m => m.from).filter(Boolean).join(', ') || 'Beérkezett levelek', href: '/admin/levelek', persistent: !!app.inbox?.persistent,
              details: app.inbox?.latest?.length ? <MailAlertDetails mails={app.inbox.latest} total={unreadInbox} /> : null },
          ]} />; return tab === 'esemenyek' ? eventsView(alerts) : alerts; })()}
          {tab === 'foglalasok' && (<><h1 className={s.title}>Asztalfoglalások</h1><TableBookingAdmin app={app} todayKey={todayKey} /></>)}
          {tab === 'telitettseg' && (<><h1 className={s.title}>Napi telítettség</h1><OccupancyManager app={app} /></>)}
          {tab === 'tovabbiak' && moreView()}
        </main>
      </div>

      <PullToRefresh onRefresh={refresh} />
      <EventDialog app={app} evt={selectedEvent} onClose={() => setSelected(null)} />
      {has('mailbox') && <StaffMailModal open={staffMailOpen} onClose={() => setStaffMailOpen(false)} messageApi={app.messageApi} />}
      <AdminModals app={app} />
    </ConfigProvider>
  );
}

// Egy esemény adatai és teendői középre nyíló ablakban (az eseményre koppintva, gépen a névre kattintva). Jobb felső
// sarokban X, és az ablakon kívül kattintva is bezárul. Telefonon sem teljes képernyős (app.css: .esemeny-ablak kivétel).
function EventDialog({ app, evt, onClose }) {
  const open = !!evt;
  const [last, setLast] = useState(evt);
  const [longText, setLongText] = useState(false);
  // Bezáráskor az ablak még elhalványul: addig az utolsó esemény maradjon rajta
  if (evt && evt !== last) { setLast(evt); setLongText(false); }
  const e = evt || last;
  if (!e) return null;

  const id = eid(e);
  const c = capacity(e);
  const hasRegs = !e.external_url && !e.isOpenAttendance;
  const isRgn = !!rgnEventId(e.external_url);
  const manage = app.canManage(e);
  const closed = !e.is_open;
  const run = (fn) => () => { onClose(); fn(); };
  // törlés előtt: ha van kinek szólni, felajánljuk a tömeges üzenetet „Elmarad” sablonnal (a törlés után a jelentkezők már nincsenek meg)
  const people = (e.current_players || 0) + (e.queue_count || 0) + (e.saved_count || 0);
  const offerBulk = manage && app.messaging?.canMessage && people > 0 && String(e.date) > app.serverNow();
  const deleteNote = (hasRegs || offerBulk) ? (
    <span style={{ display: 'block', maxWidth: 280 }}>
      {hasRegs ? 'A jelentkezések is törlődnek. ' : ''}
      {offerBulk && <>Előtte szólj a résztvevőknek: <button type="button" className={s.inlineLink} onClick={run(() => app.setBulkTarget({ event: e, template: 'elmarad' }))} data-torles-uzenet>Üzenetet írok</button></>}
    </span>
  ) : undefined;
  const d = new Date(`${eventDay(e)}T12:00:00`);
  const type = e.eventType && e.eventType !== 'tournament' ? getEventTypeConfig(e.eventType) : null;
  const store = STORE_INFO[e.store || 'debrecen'];
  const hosts = app.hostNames(e);
  const description = String(e.description || '').trim();
  const longDesc = description.length > 280 || description.split('\n').length > 5;

  const share = async () => {
    const url = eventShareUrl(e);
    try {
      if (navigator.share) await navigator.share({ title: e.name, url });
      else { await navigator.clipboard.writeText(url); toast('Kimásoltuk a linket.'); }
    } catch { /* a megosztás bezárása nem hiba */ }
  };

  const action = (key, icon, label, props) => {
    const { href, onClick, external } = props;
    if (href) return external
      ? <a key={key} className={s.action} href={href} target="_blank" rel="noopener noreferrer">{icon}<span>{label}</span></a>
      : <Link key={key} className={s.action} href={href}>{icon}<span>{label}</span></Link>;
    return <button key={key} type="button" className={s.action} onClick={onClick}>{icon}<span>{label}</span></button>;
  };
  const row = (label, value) => (value ? <div className={s.dRow}><dt>{label}</dt><dd>{value}</dd></div> : null);

  return (
    <Modal
      open={open}
      onCancel={onClose}
      centered
      footer={null}
      width={560}
      className="esemeny-ablak"
      closeIcon={<CloseOutlined style={{ color: '#E5B15D' }} />}
      title={null}
      styles={{ container: { padding: 0, overflow: 'hidden', background: '#1d1517' }, body: { padding: 0 } }}
    >
      <div className={s.dBody} data-esemeny-ablak>
        {e.imageUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img className={s.dImage} src={e.imageUrl} alt="" onError={(ev) => { ev.currentTarget.style.display = 'none'; }} />
        )}
        <div className={s.dHead}>
          <p className={s.sheetWhen}>{cap(`${WEEKDAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}.`)} · {timeOf(e)}</p>
          <h2 className={s.sheetTitle}>{e.name}</h2>
          <div className={s.dChips}>
            <span className={s.dChip}><i className={s.dot} style={{ background: getGameColor(e) }} aria-hidden="true" />{e.category || 'Egyéb'}</span>
            {type && <span className={s.dChip} style={{ color: type.color }}>{type.label}</span>}
            {e.isFeatured && <span className={s.dChip} style={{ color: '#e5b15d' }}>Kiemelt</span>}
            {e.decklistEnabled && <span className={s.dChip}>Decklist</span>}
            {isRgn ? <span className={s.dChip}>Riftbound jelentkezés</span> : e.external_url ? <span className={s.dChip}>Külső jelentkezés</span> : null}
          </div>
        </div>

        {c.counted ? (
          <div className={s.sheetCap}>
            <div className={s.sheetCapRow}>
              <b className={s.num}>{c.cur}<span>{c.max ? ` / ${c.max}` : ''}</span></b>
              <span className={c.full ? s.gold : s.ok}>{[c.full ? 'Betelt' : c.max ? `${Math.max(0, c.max - c.cur)} hely szabad` : '', e.queue_count > 0 ? `${e.queue_count} várólistán` : ''].filter(Boolean).join(' · ')}</span>
            </div>
            <CapBar e={e} c={c} big />
            {hasRegs && <span className={s.quiet}>{closed ? 'Jelentkezés lezárva' : 'Jelentkezés nyitva'}</span>}
          </div>
        ) : null}

        <dl className={s.dList}>
          {row('Helyszín', store ? `${store.name}${store.streetAddress ? `, ${store.streetAddress}` : ''}` : STORES[e.store || 'debrecen']?.name)}
          {row('Szervező', hosts.length ? hosts.join(', ') : 'nincs megadva')}
          {!c.counted && row('Létszám', c.text)}
          {e.eventType === 'community' && row('Lefoglalt helyek', `${c.reserved} hely a napi telítettségből`)}
          {e.isOpenAttendance && e.eventType !== 'community' && row('Jelentkezés', 'nincs, kötetlen létszám')}
          {!manage && row('Jogosultság', 'Csak megtekintés: ezt az eseményt nem kezelheted.')}
        </dl>

        {description && (
          <div className={s.dDesc}>
            <p className={`${s.dDescText} ${longDesc && !longText ? s.dDescClamp : ''}`}>{description}</p>
            {longDesc && <button type="button" className={s.dMore} onClick={() => setLongText(v => !v)}>{longText ? 'Kevesebb' : 'Teljes leírás'}</button>}
          </div>
        )}

        {(e.attendees || []).length > 0 && (
          <div className={s.dAttendees}>
            <p className={s.dLabel}>Jelentkezők</p>
            <AttendeeNames attendees={e.attendees} max={16} size="small" />
          </div>
        )}

        <div className={s.actions}>
          {manage && hasRegs && action('checkin', <MobileOutlined />, 'Check-in', { href: checkinPageUrl(e) })}
          {manage && hasRegs && action('regs', <UnorderedListOutlined />, 'Jelentkezők', { onClick: run(() => { app.setSelectedEventIdForAttendees(id); app.setIsAttendeesModalOpen(true); }) })}
          {manage && isRgn && action('rgn', <UnorderedListOutlined />, 'Riftbound jelentkezők', { onClick: run(() => app.setSelectedRgnEventId(id)) })}
          {manage && action('edit', <EditOutlined />, 'Szerkesztés', { onClick: run(() => app.openEditEvent(e)) })}
          {manage && hasRegs && action('gate', closed ? <UnlockOutlined /> : <LockOutlined />, app.togglingGateId === id ? 'Folyamatban…' : closed ? 'Megnyitás' : 'Lezárás', { onClick: () => app.handleToggleGate(id, closed) })}
          {manage && action('copy', <CopyOutlined />, 'Másolás új időpontra', { onClick: run(() => app.openCopyEvent(e)) })}
          {manage && app.messaging?.canMessage && action('bulk', <NotificationOutlined />, 'Üzenet mindenkinek', { onClick: run(() => app.setBulkTarget({ event: e })) })}
          {action('share', <ShareAltOutlined />, 'Megosztás', { onClick: share })}
          {hasRegs && action('page', <FormOutlined />, 'Jelentkezési oldal', { href: registrationPageUrl(e), external: true })}
          {e.external_url && action('ext', <LinkOutlined />, isRgn ? 'Riftbound oldal' : 'Külső oldal', { href: e.external_url, external: true })}
        </div>

        {manage && (
          <Popconfirm title="Biztosan törlöd ezt az eseményt?" description={deleteNote} onConfirm={run(() => app.handleDeleteTournament(id))} okText="Törlés" cancelText="Mégse" okButtonProps={{ danger: true }}>
            <button type="button" className={s.deleteBtn}><DeleteOutlined /> Esemény törlése</button>
          </Popconfirm>
        )}
      </div>
    </Modal>
  );
}
