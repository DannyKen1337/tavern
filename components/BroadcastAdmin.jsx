"use client";
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Input, Popconfirm, Select } from 'antd';
import { SendOutlined, MobileOutlined } from '@ant-design/icons';
import { STORE_NAMES } from '@/lib/permissions';
import { isPokemonPrerelease } from '@/lib/eventTypes';
import { TOPICS, topicOfUrl } from '@/lib/playerPrefs';
import s from './BroadcastAdmin.module.css';

const TITLE_MAX = 50, BODY_MAX = 160; // ugyanaz, mint a szerveren (lib/broadcast.js)
const PAGES = [['/', 'Főoldal'], ['/naptar', 'Naptár'], ['/elorendeles', 'Előrendelés'], ['/liga', 'Ligák'], ['/hirek', 'Hírek'], ['/galeria', 'Galéria'], ['/asztalfoglalas', 'Asztalfoglalás']];
const when = (d) => new Date(d).toLocaleString('hu-HU', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const flip = (list, x) => (list.includes(x) ? list.filter(y => y !== x) : [...list, x]);
const newId = () => crypto.randomUUID();

async function call(body) {
  const res = await fetch('/api/admin-broadcast', body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { cache: 'no-store' });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new Error(data?.error || 'Hálózati hiba történt.');
  return data;
}

// Értesítés küldése a látogatóknak: megírás élő előnézettel, kiknek, hová vigyen, próba a saját telefonra, küldés megerősítéssel
export default function BroadcastAdmin({ app }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [url, setUrl] = useState('/');
  const [stores, setStores] = useState([]);
  const [game, setGame] = useState(null);
  // miről szól (a játékosfiókok témái): alapból a linkből, a szervező átállíthatja
  const [topic, setTopic] = useState(null);
  const shownTopic = topic || topicOfUrl(url);
  const [reach, setReach] = useState(null); // { key, count }
  const [busy, setBusy] = useState('');
  const [id, setId] = useState(newId);

  const load = useCallback(() => call().then((d) => { setData(d); setStores(v => (v.length ? v : d.stores)); }).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);

  const key = `${[...stores].sort().join()}|${game || ''}|${shownTopic}`;
  useEffect(() => {
    if (!stores.length) return undefined;
    let alive = true;
    call({ action: 'count', stores, game, topic: shownTopic }).then((r) => { if (alive) setReach({ key, count: r.count, devices: r.devices, mails: r.mails }); }).catch(() => {});
    return () => { alive = false; };
    // a key a stores és a game együttese
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const count = !stores.length ? 0 : reach?.key === key ? reach.count : null;
  const mails = reach?.key === key ? reach.mails || 0 : 0;
  // „3 készülék” vagy „3 készülék és 2 e-mail-cím” (a fiókkal rendelkező játékosok, akik e-mailt kértek)
  const whom = (n) => (mails ? `${n - mails} készülék és ${mails} e-mail-cím` : `${n} készülék`);

  // ahová koppintáskor visz: az oldalak, és a közelgő események (a prerelease linkjét a szervezők osztják meg, azok kimaradnak)
  const targets = useMemo(() => {
    const now = new Date().toLocaleDateString('sv-SE');
    const events = (app.tournaments || []).filter(e => String(e.date) >= now && !isPokemonPrerelease(e)).sort((a, b) => String(a.date).localeCompare(String(b.date))).slice(0, 80);
    return [{ label: 'Oldal', options: PAGES.map(([value, label]) => ({ value, label })) }, { label: 'Esemény', options: events.map(e => ({ value: `/esemeny/${e._id || e.id}`, label: `${e.name}, ${when(e.date)}` })) }];
  }, [app.tournaments]);

  const act = (name, work) => async () => {
    setBusy(name);
    try { await work(); } catch (e) { app.messageApi?.error(e.message); } finally { setBusy(''); }
  };
  const draft = { title, body, url, stores, game, topic: shownTopic };
  const test = act('test', async () => { await call({ action: 'test', ...draft }); app.messageApi?.success('Elküldtük a saját telefonodra.'); });
  const send = act('send', async () => {
    const r = await call({ action: 'send', id, ...draft });
    app.messageApi?.success(`Elindult: ${r.target} címzett.`);
    setTitle(''); setBody(''); setUrl('/'); setGame(null); setTopic(null); setId(newId());
    await load();
    setTimeout(load, 5000);
  });

  if (error) return <p className={s.empty}>{error}</p>;
  if (!data) return <p className={s.empty}>Betöltés…</p>;
  if (!data.stores.length) return <p className={s.empty}>Nincs olyan bolt, amelynek értesítést küldhetnél. A tulajdonos adhat hozzáférést.</p>;
  const ready = title.trim() && body.trim() && stores.length > 0;

  return (
    <div className={s.wrap} data-ertesites-kuldo>
      <section className={s.form} aria-label="Új értesítés">
        <label className={s.field}><span>Cím <i>{title.length} / {TITLE_MAX}</i></span><Input size="large" value={title} maxLength={TITLE_MAX} onChange={(e) => setTitle(e.target.value)} placeholder="Pokémon kupa szombaton" data-cim /></label>
        <label className={s.field}><span>Szöveg <i>{body.length} / {BODY_MAX}</i></span><Input.TextArea size="large" value={body} maxLength={BODY_MAX} onChange={(e) => setBody(e.target.value)} autoSize={{ minRows: 3, maxRows: 6 }} placeholder="Még 8 hely van. Kezdés 10:30-kor." data-szoveg /></label>
        <div className={s.field}><span id="ertesites-hova">Hová vigyen, ha rákoppintanak?</span><Select size="large" showSearch={{ optionFilterProp: 'label' }} value={url} onChange={setUrl} options={targets} aria-labelledby="ertesites-hova" data-hova /></div>
        {data.stores.length > 1 && (
          <div className={s.field}><span>Kiknek szóljon?</span>
            <div className={s.chips} role="group" aria-label="Boltok">{data.stores.map(x => <button key={x} type="button" aria-pressed={stores.includes(x)} onClick={() => setStores(v => flip(v, x))} data-bolt={x}>{STORE_NAMES[x]}</button>)}</div>
          </div>
        )}
        <div className={s.field}><span>Miről szól?</span>
          <div className={s.chips} role="group" aria-label="Téma">{TOPICS.map(([v, label]) => <button key={v} type="button" aria-pressed={shownTopic === v} onClick={() => setTopic(v)} data-tema={v}>{label}</button>)}</div>
          <small>A fiókkal rendelkező játékosok közül csak az kapja meg, akit ez érdekel.</small>
        </div>
        <div className={s.field}><span id="ertesites-jatek">Melyik játékról szól?</span><Select size="large" value={game || ''} onChange={(v) => setGame(v || null)} options={[{ value: '', label: 'Mindenkinek szól' }, ...data.games.map(g => ({ value: g, label: g }))]} aria-labelledby="ertesites-jatek" data-jatek /></div>
      </section>

      <section className={s.side} aria-label="Előnézet és küldés">
        <div className={s.phone} aria-label="Így jelenik meg a telefonon">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/tavern-icon-192.png" alt="" width="40" height="40" />
          <div><b data-elonezet-cim>{title.trim() || 'Az értesítés címe'}</b><span data-elonezet-szoveg>{body.trim() || 'Ide kerül a szöveg.'}</span></div>
          <time>most</time>
        </div>
        <p className={s.reach} data-elerheto={count ?? ''}>{count === null ? <><b>…</b> készülék kapja meg</> : <><b>{whom(count)}</b> kapja meg</>}</p>
        <Popconfirm title={mails ? `Elküldöd ${count - mails} készülékre és ${mails} e-mail-címre?` : `Elküldöd ${count} készülékre?`} description="A kiküldött értesítés nem vonható vissza." okText="Küldés" cancelText="Mégse" onConfirm={send} disabled={!ready || !count}>
          <Button type="primary" size="large" block icon={<SendOutlined />} loading={busy === 'send'} disabled={!ready || !count} data-kuldes>Küldés</Button>
        </Popconfirm>
        <Button size="large" block icon={<MobileOutlined />} loading={busy === 'test'} disabled={!ready || !data.devices} onClick={test} data-proba>Próba a saját telefonomra</Button>
        {!data.devices && <small>A próbához kapcsold be a „Telefonos értesítést” a Továbbiak › Fiók részben.</small>}
        {count === 0 && stores.length > 0 && <small>{data.total ? 'Ezzel a választással most senki nem kapná meg.' : 'Még senki nem kapcsolta be az értesítéseket. A látogatók az alkalmazásban és az oldal alján, az „Értesítések” gombbal tudják.'}</small>}
      </section>

      <section className={s.history} aria-label="Korábbi értesítések">
        <h2>Korábbi értesítések</h2>
        {data.history.length ? (
          <ul>{data.history.map(h => (
            <li key={h.id} data-kuldve={h.status}>
              <b>{h.title}</b><p>{h.body}</p>
              <small>{when(h.at)}, {h.by}. {h.status === 'done' ? `${h.sent} készülékre${h.mailSent ? ` és ${h.mailSent} e-mail-címre` : ''} ment ki` : h.status === 'test' ? 'Tesztkörnyezet, nem ment ki' : 'Küldés folyamatban…'}. {h.stores.map(x => STORE_NAMES[x]).join(', ')}{h.game ? `, ${h.game}` : ''}</small>
            </li>
          ))}</ul>
        ) : <p className={s.empty}>Még nem ment ki értesítés.</p>}
      </section>
    </div>
  );
}
