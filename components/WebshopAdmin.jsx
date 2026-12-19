"use client";
import { useEffect, useState } from 'react';
import { Button } from 'antd';
import { ShoppingOutlined, AppstoreOutlined, SettingOutlined, EyeOutlined } from '@ant-design/icons';
import OrdersAdmin from '@/components/OrdersAdmin';
import PreorderAdmin from '@/components/PreorderAdmin';
import { formatHuf } from '@/lib/shop/money';
import s from './WebshopAdmin.module.css';

const TABS = [
  { key: 'rendelesek', label: 'Rendelések', Icon: ShoppingOutlined, need: 'orders' },
  { key: 'termekek', label: 'Termékek', Icon: AppstoreOutlined, need: 'products' },
  { key: 'beallitasok', label: 'Beállítások', Icon: SettingOutlined },
];

const PAYMENT = {
  stripe: ['ok', 'Bekapcsolva', 'A vevők kártyával fizetnek a Stripe oldalán.'],
  mock: ['warn', 'Próbamód', 'A fizetés csak próba, pénz nem mozog. Élesben ez nem működik.'],
  off: ['off', 'Nincs bekapcsolva', 'Hiányzik a Stripe-kulcs, ezért a bolt kosarában nem lehet fizetni.'],
};

function Row({ title, state, label, hint }) {
  return (
    <div className={s.row} data-webshop-allapot={title}>
      <b>{title}</b>
      <span className={`${s.state} ${s[state]}`}>{label}</span>
      {hint && <small>{hint}</small>}
    </div>
  );
}

function Settings({ status }) {
  if (!status) return <p className={s.note}>Betöltés…</p>;
  const [payState, payLabel, payHint] = PAYMENT[status.payment] || PAYMENT.off;
  return (
    <div data-webshop-beallitasok>
      <h2 className={s.head}>Fizetés és számlázás</h2>
      <div className={s.list}>
        <Row title="Online fizetés" state={payState} label={payLabel} hint={payHint} />
        <Row title="Fizetés visszaigazolása" state={status.webhook ? 'ok' : status.payment === 'stripe' ? 'warn' : 'off'} label={status.webhook ? 'Beállítva' : 'Nincs beállítva'} hint="A Stripe ezen keresztül jelzi, hogy a vevő fizetett. Enélkül a rendelés fizetésre vár marad." />
        <Row title="Számlázás (Billingo)" state={status.billingo ? 'ok' : 'off'} label={status.billingo ? 'Bekapcsolva' : 'Nincs bekapcsolva'} hint={status.billingo ? `Fizetés után a számla magától elkészül, és e-mailben megy a vevőnek. ÁFA: ${status.vat === 'AAM' ? 'alanyi adómentes' : status.vat}.` : 'A rendelések számla nélkül maradnak. A kulcs beállítása után a Rendelések fülön pótolhatod őket.'} />
      </div>
      <h2 className={s.head}>Átvétel</h2>
      <div className={s.list}>
        {status.shipping.map(m => <Row key={m.type} title={m.label} state={m.enabled ? 'ok' : 'off'} label={m.enabled ? (m.feeHuf ? formatHuf(m.feeHuf) : 'Ingyenes') : 'Kikapcsolva'} />)}
      </div>
      <h2 className={s.head}>Bolt</h2>
      <div className={s.list}>
        <Row title="Termékek a boltban" state={status.listedProducts ? 'ok' : 'off'} label={`${status.listedProducts} db`} hint="Azok a látható termékek, amelyeknél be van kapcsolva az online fizetés, és van áruk." />
        {status.access.orders && <Row title="Fizetett rendelések" state="ok" label={`${status.paidOrders} db`} hint={status.invoiceMissing ? `Ebből ${status.invoiceMissing} még számla nélkül.` : null} />}
      </div>
      <div className={s.links}>
        <Button icon={<EyeOutlined />} href="/webshop" target="_blank" rel="noopener">Webshop megnyitása</Button>
      </div>
      <p className={s.note}>A Stripe- és a Billingo-kulcsot, valamint a szállítási módokat a fejlesztő állítja be. Ha valami nincs bekapcsolva, szólj neki.</p>
    </div>
  );
}

export default function WebshopAdmin({ initialTab, access }) {
  const tabs = TABS.filter(t => !t.need || access[t.need]);
  const [tab, setTab] = useState(tabs.some(t => t.key === initialTab) ? initialTab : tabs[0].key);
  const [status, setStatus] = useState(null);

  useEffect(() => {
    let alive = true;
    fetch('/api/admin-webshop/status', { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .then(j => { if (alive) setStatus(j); })
      .catch(() => {});
    return () => { alive = false; };
  }, [tab]);

  const choose = (key) => {
    setTab(key);
    const url = new URL(window.location.href);
    url.searchParams.set('nezet', key);
    window.history.replaceState(null, '', url);
  };

  const onKey = (ev) => {
    const i = tabs.findIndex(t => t.key === tab);
    const next = ev.key === 'ArrowRight' ? tabs[(i + 1) % tabs.length] : ev.key === 'ArrowLeft' ? tabs[(i - 1 + tabs.length) % tabs.length] : null;
    if (!next) return;
    ev.preventDefault();
    choose(next.key);
    document.getElementById(`webshop-ful-${next.key}`)?.focus();
  };

  return (
    <>
      <div className={s.tabs} style={{ '--n': tabs.length }} role="tablist" aria-label="Webshop" onKeyDown={onKey}>
        {tabs.map(({ key, label, Icon }) => (
          <button key={key} id={`webshop-ful-${key}`} type="button" role="tab" aria-selected={tab === key} aria-controls={`webshop-panel-${key}`} tabIndex={tab === key ? 0 : -1} className={s.tab} onClick={() => choose(key)} data-webshop-ful={key}>
            <Icon aria-hidden="true" />{label}
            {key === 'rendelesek' && status?.invoiceMissing > 0 && <span className={s.count} aria-label={`${status.invoiceMissing} rendelés számla nélkül`}>{status.invoiceMissing}</span>}
          </button>
        ))}
      </div>
      <div id={`webshop-panel-${tab}`} role="tabpanel" aria-labelledby={`webshop-ful-${tab}`}>
        {tab === 'rendelesek' && <OrdersAdmin />}
        {tab === 'termekek' && <PreorderAdmin shopOnly />}
        {tab === 'beallitasok' && <Settings status={status} />}
      </div>
    </>
  );
}
