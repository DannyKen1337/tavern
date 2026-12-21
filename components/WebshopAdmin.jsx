"use client";
import { useCallback, useEffect, useState } from 'react';
import { Button, ConfigProvider, Drawer, Grid } from 'antd';
import huHU from 'antd/locale/hu_HU';
import { shopAdminTheme } from '@/components/shopAdminTheme';
import { ShoppingOutlined, AppstoreOutlined, SettingOutlined, ExportOutlined } from '@ant-design/icons';
import OrdersAdmin from '@/components/OrdersAdmin';
import ShopProductsAdmin from '@/components/ShopProductsAdmin';
import { formatHuf } from '@/lib/shop/money';
import s from './WebshopAdmin.module.css';

const TABS = [
  { key: 'rendelesek', label: 'Rendelések', Icon: ShoppingOutlined, need: 'orders' },
  { key: 'termekek', label: 'Termékek', Icon: AppstoreOutlined, need: 'products' },
];

const PAYMENT = {
  stripe: ['ok', 'Bekapcsolva', 'A vevők kártyával fizetnek a Stripe oldalán.'],
  mock: ['warn', 'Próbamód', 'A fizetés csak próba, pénz nem mozog.'],
  off: ['off', 'Nincs bekapcsolva', 'Hiányzik a Stripe-kulcs, ezért a kosárban nem lehet fizetni.'],
};

function testNotice(st) {
  if (!st) return null;
  const parts = [];
  if (st.payment === 'mock') parts.push('a fizetés csak próba, pénz nem mozog');
  if (st.payment === 'off') parts.push('az online fizetés még nincs bekapcsolva');
  if (st.payment === 'stripe' && !st.webhook) parts.push('a fizetés visszaigazolása még nincs beállítva');
  if (!st.billingo) parts.push('a számlázás még nincs bekapcsolva');
  if (!parts.length) return null;
  const text = parts.join(', ');
  return <><b>{st.payment === 'mock' ? 'Próbamód:' : 'Még nincs kész:'}</b> {text}.</>;
}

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
      <div className={s.rows}>
        <Row title="Online fizetés" state={payState} label={payLabel} hint={payHint} />
        <Row title="Fizetés visszaigazolása" state={status.webhook ? 'ok' : status.payment === 'stripe' ? 'warn' : 'off'} label={status.webhook ? 'Beállítva' : 'Nincs beállítva'} hint="Ezen keresztül tudjuk meg, hogy a vevő fizetett. Enélkül a rendelés „Fizetés folyamatban” marad." />
        <Row title="Számlázás (Billingo)" state={status.billingo ? 'ok' : 'off'} label={status.billingo ? 'Bekapcsolva' : 'Nincs bekapcsolva'} hint={status.billingo ? `Fizetés után a számla magától elkészül, és e-mailben megy a vevőnek. ÁFA: ${status.vat === 'AAM' ? 'alanyi adómentes' : status.vat}.` : 'A rendelések addig számla nélkül maradnak, bekapcsolás után pótolhatók.'} />
      </div>
      <h2 className={s.head}>Átvétel</h2>
      <div className={s.rows}>
        {status.shipping.map(m => <Row key={m.type} title={m.label} state={m.enabled ? 'ok' : 'off'} label={m.enabled ? (m.feeHuf ? formatHuf(m.feeHuf) : 'Ingyenes') : 'Kikapcsolva'} />)}
      </div>
      <h2 className={s.head}>Számok</h2>
      <div className={s.rows}>
        <Row title="Termékek a webshopban" state={status.listedProducts ? 'ok' : 'off'} label={`${status.listedProducts} db`} />
        {status.access.orders && <Row title="Fizetett rendelések" state="ok" label={`${status.paidOrders} db`} hint={status.invoiceMissing ? `Ebből ${status.invoiceMissing} még számla nélkül.` : null} />}
      </div>
      <p className={s.note}>A Stripe- és a Billingo-kulcsot, valamint a szállítási módokat a fejlesztő állítja be. Ha valami nincs bekapcsolva, szólj neki.</p>
    </div>
  );
}

export default function WebshopAdmin({ initialTab, access }) {
  const isPhone = !Grid.useBreakpoint().md;
  const tabs = TABS.filter(t => access[t.need]);
  const [tab, setTab] = useState(tabs.some(t => t.key === initialTab) ? initialTab : tabs[0]?.key);
  const [settingsOpen, setSettingsOpen] = useState(initialTab === 'beallitasok');
  const [status, setStatus] = useState(null);

  const loadStatus = useCallback(() => {
    fetch('/api/admin-webshop/status', { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .then(j => { if (j) setStatus(j); })
      .catch(() => {});
  }, []);
  useEffect(() => { loadStatus(); }, [loadStatus]);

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

  const notice = testNotice(status);
  return (
    <ConfigProvider theme={shopAdminTheme} locale={huHU}>
    <div className={`${s.scope} ${s.canvas}`} data-surface="shop-admin">
      {notice && (
        <div className={s.notice} role="status" data-webshop-fejlec data-billingo-nincs={status && !status.billingo ? '' : undefined}>
          <span>{notice}</span>
          <Button size="small" type="link" className={s.noticeAction} onClick={() => setSettingsOpen(true)}>Részletek</Button>
        </div>
      )}

      <div className={s.nav}>
        {tabs.length > 1 ? (
          <div className={s.tabs} style={{ '--n': tabs.length }} role="tablist" aria-label="Webshop" onKeyDown={onKey}>
            {tabs.map(({ key, label, Icon }) => (
              <button key={key} id={`webshop-ful-${key}`} type="button" role="tab" aria-selected={tab === key} aria-controls={`webshop-panel-${key}`} tabIndex={tab === key ? 0 : -1} className={s.tab} onClick={() => choose(key)} data-webshop-ful={key}>
                <Icon aria-hidden="true" />{label}
                {key === 'rendelesek' && status?.todoOrders > 0 && <span className={s.count} aria-label={`${status.todoOrders} rendelés átadásra vár`}>{status.todoOrders}</span>}
              </button>
            ))}
          </div>
        ) : <span />}
        <span className={s.navActions}>
          <Button type="text" icon={<SettingOutlined />} onClick={() => setSettingsOpen(true)} data-webshop-beallitasok-gomb>Beállítások</Button>
          <Button type="text" icon={<ExportOutlined />} href="/webshop" target="_blank" rel="noopener">Webshop</Button>
        </span>
      </div>
      <div id={`webshop-panel-${tab}`} role={tabs.length > 1 ? 'tabpanel' : undefined} aria-labelledby={tabs.length > 1 ? `webshop-ful-${tab}` : undefined}>
        {tab === 'rendelesek' && <OrdersAdmin onChange={loadStatus} />}
        {tab === 'termekek' && <ShopProductsAdmin onChange={loadStatus} />}
      </div>

      <Drawer open={settingsOpen} onClose={() => setSettingsOpen(false)} title="A webshop beállításai" size={isPhone ? '100%' : 480} rootClassName={s.scope}>
        <Settings status={status} />
      </Drawer>
    </div>
    </ConfigProvider>
  );
}
