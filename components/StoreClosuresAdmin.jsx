"use client";
import { useCallback, useEffect, useState } from 'react';
import { Button, Input, Popconfirm } from 'antd';
import { DeleteOutlined, StopOutlined } from '@ant-design/icons';
import { STORE_NAMES } from '@/lib/permissions';
import { eventDay } from '@/lib/occupancy';
import { CLOSURE_MESSAGE_MAX, CLOSURE_MAX_DAYS, addDay, closureLine, closureRangeText, daysBetween, isDay } from '@/lib/storeClosures';
import s from './StoreClosuresAdmin.module.css';

// Zárva napok (2026-12-10, a felhasználó kérése): a bolt egy napra vagy egy időszakra zárva; a naptár és a weboldal
// „Ma zárva” feliratot és az itt megadott üzenetet mutatja. Szerver: app/api/admin-closures, közös rész: lib/storeClosures.js.
const IDEAS = ['Leltár miatt ma zárva vagyunk.', 'Ünnepi zárva tartás. Boldog ünnepeket!', 'Rendezvény miatt zárva vagyunk.', 'Szabadságon vagyunk, hamarosan újra várunk!'];
const flip = (list, x) => (list.includes(x) ? list.filter(y => y !== x) : [...list, x]);

async function call(body) {
  const res = await fetch('/api/admin-closures', body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { cache: 'no-store' });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new Error(data?.error || 'Hálózati hiba történt.');
  return data;
}

export default function StoreClosuresAdmin({ app }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [stores, setStores] = useState([]);
  const [when, setWhen] = useState('today'); // today | tomorrow | range
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(() => call().then((d) => {
    setData(d);
    // alapból a naptárban kiválasztott bolt (ha kezelheti), különben az első
    setStores(v => (v.length ? v : [d.stores.includes(app.selectedStore) ? app.selectedStore : d.stores[0]].filter(Boolean)));
    setFrom(v => v || d.today);
    setTo(v => v || d.today);
  }).catch((e) => setError(e.message)), [app.selectedStore]);
  useEffect(() => { load(); }, [load]);

  const today = data?.today || '';
  const next = today ? addDay(today, 1) : '';
  const [rFrom, rTo] = when === 'today' ? [today, today] : when === 'tomorrow' ? [next, next] : [from, to && to >= from ? to : from];
  const range = [rFrom, rTo];
  const rangeOk = isDay(rFrom) && isDay(rTo) && rFrom >= today && daysBetween(rFrom, rTo) < CLOSURE_MAX_DAYS;

  // az erre a napokra már meghirdetett események a kiválasztott boltokban (nem törlődnek, csak figyelmeztetünk)
  const clashes = rangeOk ? (app.tournaments || []).filter(e => stores.includes(e.store || 'debrecen') && eventDay(e) >= rFrom && eventDay(e) <= rTo)
    .sort((a, b) => String(a.date).localeCompare(String(b.date))) : [];

  if (error) return <p className={s.empty}>{error}</p>;
  if (!data) return <p className={s.empty}>Betöltés…</p>;
  if (!data.stores.length) return <p className={s.empty}>Nincs olyan bolt, amelynek a zárva napjait beállíthatnád. A tulajdonos adhat hozzáférést.</p>;

  const preview = closureLine({ from: range[0], to: range[1], message: message.trim() }, today);
  const ready = stores.length > 0 && rangeOk;
  const save = async () => {
    setBusy('save');
    try {
      const r = await call({ action: 'add', stores, from: range[0], to: range[1], message });
      setData(d => ({ ...d, closures: r.closures }));
      app.messageApi?.success('Beállítva. A naptár és a weboldal már mutatja.');
      setMessage('');
    } catch (e) { app.messageApi?.error(e.message); } finally { setBusy(''); }
  };
  const remove = async (id) => {
    setBusy(id);
    try {
      const r = await call({ action: 'delete', id });
      setData(d => ({ ...d, closures: r.closures }));
      app.messageApi?.success('Kivéve. A bolt ezen a napon újra a szokott nyitvatartással látszik.');
    } catch (e) { app.messageApi?.error(e.message); } finally { setBusy(''); }
  };
  const thisYear = Number(today.slice(0, 4));

  return (
    <div className={s.wrap} data-zarva-admin>
      <p className={s.intro}>A boltok alapból a szokott heti nyitvatartás szerint látszanak, ehhez nem kell semmit beállítani. Itt csak a rendkívüli zárást add meg (leltár, ünnep, szabadság): ezeken a napokon a naptár és a weboldal „Zárva” feliratot és az itt megadott üzenetet mutatja.</p>
      <section className={s.form} aria-label="Új zárva nap">
        {data.stores.length > 1 && (
          <div className={s.field}><span>Melyik bolt?</span>
            <div className={s.chips} role="group" aria-label="Boltok">{data.stores.map(x => <button key={x} type="button" aria-pressed={stores.includes(x)} onClick={() => setStores(v => flip(v, x))} data-bolt={x}>{STORE_NAMES[x]}</button>)}</div>
          </div>
        )}
        <div className={s.field}><span>Mikor van zárva?</span>
          <div className={s.chips} role="group" aria-label="Mikor">
            {[['today', 'Ma'], ['tomorrow', 'Holnap'], ['range', 'Más nap vagy időszak']].map(([v, label]) => <button key={v} type="button" aria-pressed={when === v} onClick={() => setWhen(v)} data-mikor={v}>{label}</button>)}
          </div>
          {when === 'range' && (
            <div className={s.dates}>
              <label>Első nap<input type="date" value={from} min={today} onChange={(e) => { setFrom(e.target.value); if (!to || to < e.target.value) setTo(e.target.value); }} data-elso-nap /></label>
              <label>Utolsó nap<input type="date" value={to} min={from || today} max={from ? addDay(from, CLOSURE_MAX_DAYS - 1) : undefined} onChange={(e) => setTo(e.target.value)} data-utolso-nap /></label>
            </div>
          )}
          {when === 'range' && !rangeOk && <small className={s.warn}>Adj meg egy mai vagy későbbi napot. Egyszerre legfeljebb {CLOSURE_MAX_DAYS} nap állítható be.</small>}
        </div>
        <label className={s.field}><span>Mit írjon ki? <i>{message.length} / {CLOSURE_MESSAGE_MAX}</i></span>
          <Input size="large" className={s.input} value={message} maxLength={CLOSURE_MESSAGE_MAX} onChange={(e) => setMessage(e.target.value)} placeholder="Leltár miatt zárva vagyunk, holnap a szokott időben várunk!" data-uzenet />
        </label>
        <div className={s.ideas} role="group" aria-label="Ötletek az üzenethez">
          {IDEAS.map(t => <button key={t} type="button" onClick={() => setMessage(t)} data-otlet>{t}</button>)}
        </div>
      </section>

      <section className={s.side} aria-label="Előnézet és mentés">
        <div className={s.preview} aria-label="Így látják a látogatók">
          <small>Így látszik a naptárban és a weboldalon{stores.length > 1 ? ` (${stores.length} boltnál)` : ''}:</small>
          <p data-elonezet><StopOutlined aria-hidden="true" /> {rangeOk ? preview : 'Válassz egy napot.'}</p>
        </div>
        {clashes.length > 0 && (
          <div className={s.clash} data-utkozes role="status">
            <b>{clashes.length === 1 ? 'Erre a napra már van egy esemény:' : `Ezekre a napokra már ${clashes.length} esemény van:`}</b>
            <ul>{clashes.slice(0, 5).map(e => <li key={e._id || e.id}>{e.name}, {new Date(e.date).toLocaleString('hu-HU', { month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</li>)}</ul>
            {clashes.length > 5 && <small>és még {clashes.length - 5}.</small>}
            <small>Az események maradnak a naptárban. Ha elmaradnak, töröld vagy tedd át őket külön.</small>
          </div>
        )}
        <Button type="primary" size="large" block loading={busy === 'save'} disabled={!ready} onClick={save} data-zarva-mentes>Beállítom</Button>
        <small>A beállítás után azonnal látszik. Bármikor kiveheted lent, a listából.</small>
      </section>

      <section className={s.list} aria-label="Beállított zárva napok">
        <h2>Beállított zárva napok</h2>
        {data.closures.length ? (
          <ul>{data.closures.map(c => (
            <li key={c.id} data-zarva-bejegyzes={c.store}>
              <div>
                <b>{STORE_NAMES[c.store] || c.store}: {closureRangeText(c, thisYear)}{c.from <= today && today <= c.to ? <em> most</em> : null}</b>
                {c.message ? <p>{c.message}</p> : <p className={s.muted}>Üzenet nélkül („Zárva”).</p>}
                {c.by && <small>Beállította: {c.by}</small>}
              </div>
              {data.stores.includes(c.store) && (
                <Popconfirm title="Kiveszed ezt a zárva napot?" description="A bolt ezen a napon újra a szokott nyitvatartással látszik." okText="Kiveszem" cancelText="Mégse" onConfirm={() => remove(c.id)}>
                  <Button icon={<DeleteOutlined />} loading={busy === c.id} aria-label={`${STORE_NAMES[c.store]}, ${closureRangeText(c, thisYear)} kivétele`} data-zarva-torles>Kiveszem</Button>
                </Popconfirm>
              )}
            </li>
          ))}</ul>
        ) : <p className={s.empty}>Nincs beállított zárva nap. A boltok a szokott nyitvatartással látszanak.</p>}
      </section>
    </div>
  );
}
