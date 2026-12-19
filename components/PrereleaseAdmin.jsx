"use client";
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { InputNumber, Switch, Button } from 'antd';
import { PlusOutlined, LinkOutlined, ExportOutlined } from '@ant-design/icons';
import { STORE_NAMES } from '@/lib/permissions';
import { isPokemonPrerelease } from '@/lib/eventTypes';
import { PRERELEASE_CITIES, cityOfStore, cityPath, formatFt, groupEvents } from '@/lib/prerelease';
import PrereleaseNewDates from '@/components/PrereleaseNewDates';
import { checkinPageUrl } from '@/components/calendar/shared';
import s from './PrereleaseAdmin.module.css';
import { toast } from '@/lib/toast';

// Pokémon prerelease munkafelület (app/(naptar)/admin/prerelease). Egy jog van, a bolt joga dönti el, melyik városét éri el:
// akinek az egyik, annak rögtön az nyílik meg; akinek mindkettő, az először választ, utána fent a kapcsolóval vált
// (?varos=debrecen|miskolc; a jelölés csúszik, a tartalom abba az irányba úszik be). Városonként: a közelgő időpontok
// (jelentkezők, check-in, szerkesztés, másolás, lezárás) csoportonként, új időpontok egyszerre (PrereleaseNewDates), az oldal linkje és a jelentkezési szabály.
const eid = (e) => String(e._id || e.id);
const part = (date, opts) => { const d = new Date(date); return isNaN(d.getTime()) ? '' : d.toLocaleDateString('hu-HU', opts); };
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Budapest' });
const isFull = (e) => e.max_players > 0 && e.current_players >= e.max_players;

// A város közelgő időpontjai egy mondatban: mennyi a jelentkező, mi telt be
function summaryOf(events) {
  if (!events.length) return 'Nincs közelgő időpont.';
  const people = events.reduce((n, e) => n + (e.current_players || 0), 0);
  const queue = events.reduce((n, e) => n + (e.queue_count || 0), 0);
  const full = events.filter(isFull).length;
  return [`${people} jelentkező ${events.length} időpontra`, full && `${full} betelt`, queue && `${queue} fő várólistán`].filter(Boolean).join(', ') + '.';
}

function DateRow({ e, app }) {
  const id = eid(e);
  const manage = app.canManage(e);
  const open = e.is_open === true;
  const taken = e.current_players || 0;
  return (
    <li className={s.row} data-pre-esemeny={id}>
      <div className={s.date}>
        <span>{part(e.date, { month: 'short' })}</span>
        <b>{new Date(e.date).getDate()}</b>
        <span>{part(e.date, { weekday: 'short' })}</span>
      </div>
      <div className={s.info}>
        <h3>{e.name}</h3>
        <p>{String(e.date).slice(11, 16)}, {STORE_NAMES[e.store || 'debrecen']}{e.price ? `, ${formatFt(e.price)}` : ''}</p>
      </div>
      <div className={s.seats}>
        <p><b>{taken}</b> / {e.max_players || 0}{e.queue_count > 0 && <span> +{e.queue_count} várólistán</span>}</p>
        <span className={s.bar} aria-hidden="true"><i style={{ width: `${e.max_players ? Math.min(100, (taken / e.max_players) * 100) : 0}%` }} /></span>
        <p className={s.state}>{open ? (isFull(e) ? 'Betelt, a várólista nyitva' : 'Lehet jelentkezni') : 'Lezárva'}</p>
      </div>
      {manage && (
        <div className={s.actions}>
          <Button onClick={() => { app.setSelectedEventIdForAttendees(id); app.setIsAttendeesModalOpen(true); }} data-pre-jelentkezok>Jelentkezők</Button>
          <Link className={s.action} href={checkinPageUrl(e)}>Check-in</Link>
          <Button type="text" onClick={() => app.openEditEvent(e)} data-pre-szerkeszt>Szerkesztés</Button>
          <Button type="text" onClick={() => app.openCopyEvent(e)}>Másolás</Button>
          <Button type="text" loading={app.togglingGateId === id} onClick={() => app.handleToggleGate(id, !open)} data-pre-zar>{open ? 'Lezárás' : 'Megnyitás'}</Button>
        </div>
      )}
    </li>
  );
}

function City({ city, app, saved, draft, onDraft, onSaved, onOpen }) {
  const [saving, setSaving] = useState(false);
  const [adding, setAdding] = useState(false);
  const [switching, setSwitching] = useState(false);
  const { name, stores } = PRERELEASE_CITIES[city];
  const path = cityPath(city);
  const events = (app.tournaments || []).filter(e => isPokemonPrerelease(e) && cityOfStore(e.store) === city && String(e.date) >= today()).sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const changed = draft.maxChoices !== saved.maxChoices || draft.onePerGroup !== saved.onePerGroup;
  const canSave = changed && Number.isInteger(draft.maxChoices);

  const groups = groupEvents(events);
  const copy = async () => {
    const url = `${window.location.origin}${path}`;
    try { await navigator.clipboard.writeText(url); toast('Kimásoltuk a linket.'); } catch { app.messageApi.info(url); }
  };
  // az oldal ki- és bekapcsolása rögtön mentődik (a szabálytól függetlenül)
  const setOpen = async (open) => {
    setSwitching(true);
    try {
      const res = await fetch('/api/admin-prerelease', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ city, action: 'open', open }) });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) { app.messageApi.error(json?.error || 'Most nem sikerült átkapcsolni.'); return; }
      app.messageApi.success(open ? 'Az oldal bekapcsolva.' : 'Az oldal kikapcsolva.');
      onOpen(json.settings.open);
    } catch {
      app.messageApi.error('Hálózati hiba történt.');
    } finally {
      setSwitching(false);
    }
  };
  const save = async () => {
    setSaving(true);
    try {
      const res = await fetch('/api/admin-prerelease', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ city, maxChoices: draft.maxChoices, onePerGroup: draft.onePerGroup }) });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) { app.messageApi.error(json?.error || 'A mentés most nem sikerült.'); return; }
      app.messageApi.success('Mentve. Az oldalon azonnal így működik.');
      onSaved(json.settings);
    } catch {
      app.messageApi.error('Hálózati hiba történt.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={s.city} data-pre-varos={city}>
      <div className={s.head}>
        <div>
          <h2 className={s.cityName}>{name}</h2>
          <p className={s.finding} data-pre-osszegzes>{summaryOf(events)}</p>
        </div>
        <Button type="primary" size="large" icon={<PlusOutlined />} onClick={() => setAdding(true)} data-pre-uj>Új időpontok</Button>
      </div>

      {!saved.open && (
        <div className={s.offNote} role="status" data-pre-kikapcsolva>
          <p><b>A jelentkező oldal ki van kapcsolva.</b> A látogatók most nem látják az időpontokat, és nem tudnak jelentkezni. A már leadott jelentkezések megmaradnak.</p>
          <Button size="large" onClick={() => setOpen(true)} loading={switching}>Bekapcsolás</Button>
        </div>
      )}

      {events.length ? groups.map(({ group, items }) => (
        <section key={group || '-'} className={s.groupBox} data-pre-csoportnev={group}>
          {(group || groups.length > 1) && <h3 className={s.groupName}>{group || 'Csoport nélkül'}</h3>}
          <ul className={s.rows}>{items.map(e => <DateRow key={eid(e)} e={e} app={app} />)}</ul>
        </section>
      )) : (
        <p className={s.empty} data-pre-ures>Vedd fel az időpontokat, akár több hétvégét egyszerre, és rögtön megjelennek a jelentkező oldalon. A naptárban csak látszik, jelentkezni ott nem lehet.</p>
      )}

      <PrereleaseNewDates open={adding} onClose={() => setAdding(false)} city={city} stores={stores.filter(id => app.canManageStore(id))} existing={events} now={app.serverNow()}
        messageApi={app.messageApi} onCreated={() => { setAdding(false); app.fetchData(true); }} />

      <div className={s.side}>
        <section className={s.box} aria-labelledby="pre-szabaly">
          <h3 id="pre-szabaly">Jelentkezési szabály</h3>
          <label className={s.setting}>
            <span>Egy ember legfeljebb ennyi időpontra jelentkezhet<small>0 = korlátlan. A korábbi jelentkezései is számítanak.</small></span>
            <InputNumber min={0} max={20} precision={0} value={draft.maxChoices} onChange={(v) => onDraft({ ...draft, maxChoices: v })} size="large" style={{ width: 84 }} data-pre-max />
          </label>
          <label className={s.setting}>
            <span>Egy csoportból csak egyet választhat<small>Például az „1. hétvége” időpontjai közül csak egyet.</small></span>
            <Switch checked={draft.onePerGroup} onChange={(on) => onDraft({ ...draft, onePerGroup: on })} data-pre-csoport />
          </label>
          <Button onClick={save} loading={saving} disabled={!canSave} type={canSave ? 'primary' : 'default'} size="large" data-pre-mentes>{changed ? 'Szabály mentése' : 'Mentve'}</Button>
        </section>
        <section className={s.box} aria-labelledby="pre-oldal">
          <h3 id="pre-oldal">Jelentkező oldal</h3>
          <label className={s.setting}>
            <span>{saved.open ? 'Be van kapcsolva' : 'Ki van kapcsolva'}<small>Kikapcsolva a látogató csak annyit lát, hogy a jelentkezés most nincs nyitva.</small></span>
            <Switch checked={saved.open} onChange={setOpen} loading={switching} data-pre-nyitva />
          </label>
          <p className={s.url}>tavern.hu{path}</p>
          <div className={s.pair}>
            <Button size="large" icon={<LinkOutlined />} onClick={copy} data-pre-link>Link másolása</Button>
            <Button size="large" icon={<ExportOutlined />} href={path} target="_blank" rel="noopener">Megnyitás</Button>
          </div>
        </section>
      </div>
    </div>
  );
}

export default function PrereleaseAdmin({ app }) {
  const router = useRouter();
  const wanted = useSearchParams().get('varos');
  const [saved, setSaved] = useState(null); // város => beállítás (csak az elérhető városok)
  const [drafts, setDrafts] = useState({}); // a még nem mentett szabály városváltáskor is megmarad
  const [error, setError] = useState('');
  const [dir, setDir] = useState(0); // a váltás iránya: 1 jobbra, -1 balra

  useEffect(() => {
    let alive = true;
    fetch('/api/admin-prerelease', { cache: 'no-store' })
      .then(async (res) => ({ ok: res.ok, json: await res.json().catch(() => null) }))
      .then(({ ok, json }) => { if (!alive) return; if (ok && json?.cities) setSaved(Object.fromEntries(json.cities.map(c => [c.id, c.settings]))); else setError(json?.error || 'Most nem tölthető be.'); })
      .catch(() => { if (alive) setError('Hálózati hiba történt. Frissítsd az oldalt.'); });
    return () => { alive = false; };
  }, []);

  if (error) return <p className={s.empty} role="alert">{error}</p>;
  if (!saved) return <p className={s.empty} role="status">Betöltés…</p>;
  const ids = Object.keys(saved);
  if (!ids.length) return <p className={s.empty}>Egyik prerelease bolt joga sincs meg hozzá. A boltot a Felhasználók oldalon lehet megadni.</p>;
  const city = ids.length === 1 ? ids[0] : ids.find(c => c === wanted);

  // mindkét városhoz van joga: először választ
  if (!city) {
    return (
      <div className={s.chooser} data-pre-valaszto>
        <h2>Melyik bolt prerelease-ét nyitod meg?</h2>
        {ids.map(id => {
          const events = (app.tournaments || []).filter(e => isPokemonPrerelease(e) && cityOfStore(e.store) === id && String(e.date) >= today());
          return (
            <Link key={id} href={`/admin/prerelease?varos=${id}`} className={s.choice} data-pre-valaszt={id}>
              <b>{PRERELEASE_CITIES[id].name}</b>
              <span>{PRERELEASE_CITIES[id].stores.map(x => STORE_NAMES[x]).join(' és ')}</span>
              <span>{summaryOf(events)}</span>
            </Link>
          );
        })}
      </div>
    );
  }

  const go = (id) => {
    if (id === city) return;
    setDir(ids.indexOf(id) > ids.indexOf(city) ? 1 : -1);
    router.replace(`/admin/prerelease?varos=${id}`, { scroll: false });
  };
  return (
    <div className={s.root} data-prerelease-admin>
      {ids.length > 1 && (
        <div className={s.switch} role="group" aria-label="Melyik bolt" style={{ '--n': ids.length, '--i': ids.indexOf(city) }} data-pre-valto>
          {ids.map(id => <button key={id} type="button" aria-pressed={id === city} onClick={() => go(id)} data-pre-valt={id}>{PRERELEASE_CITIES[id].name}</button>)}
        </div>
      )}
      <div key={city} className={dir ? s.slide : undefined} style={{ '--dir': dir }}>
        <City city={city} app={app} saved={saved[city]} draft={drafts[city] || saved[city]}
          onDraft={(d) => setDrafts(x => ({ ...x, [city]: d }))}
          onSaved={(v) => { setSaved(x => ({ ...x, [city]: v })); setDrafts(x => ({ ...x, [city]: v })); }}
          onOpen={(open) => setSaved(x => ({ ...x, [city]: { ...x[city], open } }))} />
      </div>
    </div>
  );
}
