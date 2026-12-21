"use client";
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Drawer, Grid, Input, Pagination, Select, Tag, message } from 'antd';
import { CheckOutlined, FileDoneOutlined, WarningOutlined, ReloadOutlined, CloseOutlined, UndoOutlined } from '@ant-design/icons';
import { STORE_NAMES } from '@/lib/permissions';
import s from './WebshopAdmin.module.css';

const huf = (n) => `${String(Math.round(n || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} Ft`;
const when = (d) => (d ? new Date(d).toLocaleString('hu-HU', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
const day = (d) => (d ? new Date(d).toLocaleDateString('hu-HU', { month: 'short', day: 'numeric' }) : '');
const VIEWS = [
  { key: 'todo', label: 'Átadásra vár' },
  { key: 'handed', label: 'Átadva' },
  { key: 'waiting', label: 'Fizetés folyamatban' },
  { key: '', label: 'Mind' },
];
const EMPTY = {
  todo: ['Nincs átadásra váró rendelés', 'Ha valaki kifizet egy rendelést, itt jelenik meg. Amikor odaadtad neki, nyomd meg az „Átadtam” gombot.'],
  handed: ['Még nincs átadott rendelés', 'Az „Átadtam” gombbal jelölt rendelések kerülnek ide.'],
  waiting: ['Most senki nem fizet', 'Itt azok vannak, akik épp a fizetési oldalon tartanak. 30 perc után maguktól lezárulnak.'],
  '': ['Még nincs rendelés', 'Az első webshopos rendelés itt fog megjelenni.'],
};
const STATUS = {
  pending_payment: ['Fizetés folyamatban', 'gold'],
  paid: ['Fizetve', 'green'],
  expired: ['Nem fizette ki', 'default'],
  cancelled: ['Megszakítva', 'default'],
  refunded: ['Visszatérítve', 'default'],
};
const SHIPPING = { pickup: 'Átvétel a boltban', parcel_locker: 'Csomagautomata', home_delivery: 'Házhoz szállítás' };
const address = (a) => (a ? [a.postalCode, a.city, [a.line1, a.line2].filter(Boolean).join(' ')].filter(Boolean).join(' ') : '');
const itemsText = (o) => o.items.map(l => `${l.quantity} × ${l.name}`).join(', ');
const storeName = (id) => STORE_NAMES[id] || id;

function StatusTag({ order }) {
  if (order.status === 'paid' && order.handedOverAt) return <Tag color="blue" style={{ margin: 0 }} data-rendeles-statusz="handed">Átadva</Tag>;
  const [label, color] = STATUS[order.status] || [order.status, 'default'];
  return <Tag color={color} style={{ margin: 0 }} data-rendeles-statusz={order.status}>{label}</Tag>;
}

function InvoiceBadge({ order, billing = true }) {
  if (order.billingoInvoiceUrl) return <a href={order.billingoInvoiceUrl} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="inline-flex items-center gap-1" style={{ color: '#E5B15D', fontSize: 13 }} data-szamla-link><FileDoneOutlined /> Számla</a>;
  if (order.invoiceMissing && billing) return <Tag color="red" icon={<WarningOutlined />} style={{ margin: 0 }} data-szamla-hianyzik>{order.invoiceState === 'failed' ? 'Számla hiba' : 'Nincs számla'}</Tag>;
  return null;
}

async function load(params) {
  const res = await fetch(`/api/admin-orders?${new URLSearchParams(params)}`, { cache: 'no-store' });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new Error(data?.error || 'Hálózati hiba történt.');
  return data;
}

export default function OrdersAdmin({ onChange }) {
  const isPhone = !Grid.useBreakpoint().md;
  const [messageApi, contextHolder] = message.useMessage();
  const [filters, setFilters] = useState({ view: 'todo', q: '', store: '', invoice: '', page: 1 });
  const [search, setSearch] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(null);
  const [busy, setBusy] = useState('');
  const lock = useRef(false);

  const fetchList = useCallback(() => load(filters).then((d) => { setData(d); setError(''); }).catch((e) => setError(e.message)).finally(() => setLoading(false)), [filters]);
  useEffect(() => { fetchList(); }, [fetchList]);
  const refresh = () => { setLoading(true); fetchList(); };
  const set = (patch) => setFilters(f => ({ ...f, ...patch, page: patch.page ?? 1 }));

  const act = async (order, kind, url, body) => {
    if (lock.current) return null;
    lock.current = true;
    setBusy(`${kind}:${order.id}`);
    try {
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error || 'Most nem sikerült, próbáld újra.');
      return json.order;
    } catch (e) {
      messageApi.error(e.message);
      return null;
    } finally {
      lock.current = false;
      setBusy('');
    }
  };

  const handover = async (order, handedOver) => {
    const fresh = await act(order, 'handover', `/api/admin-orders/${order.id}/handover`, { handedOver });
    if (!fresh) return;
    messageApi.success(handedOver ? `${order.orderNumber}: átadva ${order.customer.name} részére.` : `${order.orderNumber}: újra átadásra vár.`);
    if (open?.id === fresh.id) setOpen(fresh);
    refresh();
    onChange?.();
  };

  const retry = async (order) => {
    const fresh = await act(order, 'invoice', `/api/admin-orders/${order.id}/retry-invoice`);
    if (!fresh) return;
    messageApi.success('A számla elkészült.');
    setOpen(fresh);
    refresh();
    onChange?.();
  };

  const counts = data?.counts || {};
  const stores = data?.stores || [];
  const [emptyTitle, emptyText] = filters.invoice ? ['Nincs számla nélküli rendelés', 'Minden fizetett rendeléshez elkészült a számla.'] : filters.q ? ['Nincs találat', 'Próbáld a rendelésszámmal, a vevő nevével vagy e-mail címével.'] : EMPTY[filters.view];

  return (
    <div data-rendelesek>
      {contextHolder}
      {data && !data.billingoConfigured && <div className={`${s.notice} ${s.calm}`} data-billingo-nincs><WarningOutlined /> A számlázás még nincs bekapcsolva: a fizetett rendelésekhez most nem készül számla. Bekapcsolás után pótolhatod őket.</div>}
      {data?.invoiceMissing > 0 && !filters.invoice && data.billingoConfigured && (
        <button type="button" className={`${s.notice} ${s.bad}`} onClick={() => set({ invoice: 'missing', view: '' })} data-hianyzo-szamlak>
          <WarningOutlined /> {data.invoiceMissing} fizetett rendelésnél hiányzik a számla.<em>Megnézem</em>
        </button>
      )}

      <div className={s.views} role="group" aria-label="Melyik rendelések látszanak">
        {VIEWS.map(v => (
          <button key={v.key || 'mind'} type="button" className={s.view} aria-pressed={!filters.invoice && filters.view === v.key} onClick={() => set({ view: v.key, invoice: '' })} data-rendeles-nezet={v.key || 'mind'}>
            {v.label}{v.key && counts[v.key] > 0 && <span>{counts[v.key]}</span>}
          </button>
        ))}
        {filters.invoice && <button type="button" className={s.view} aria-pressed onClick={() => set({ invoice: '' })}>Számla nélküliek <CloseOutlined aria-label="Szűrés törlése" /></button>}
      </div>

      <div className={s.toolbar}>
        <Input.Search allowClear size="large" placeholder="Keresés: rendelésszám, név vagy e-mail" value={search} onChange={(e) => { setSearch(e.target.value); if (!e.target.value) set({ q: '' }); }} onSearch={(v) => set({ q: v.trim() })} aria-label="Keresés a rendelések között" data-rendeles-kereses />
        {stores.length > 1 && <Select size="large" value={filters.store} onChange={(v) => set({ store: v })} options={[{ value: '', label: 'Minden bolt' }, ...stores.map(id => ({ value: id, label: storeName(id) }))]} style={{ minWidth: 170 }} aria-label="Bolt" />}
        <Button size="large" icon={<ReloadOutlined />} onClick={refresh} loading={loading} aria-label="Frissítés">{isPhone ? null : 'Frissítés'}</Button>
      </div>

      {error && <div className={`${s.notice} ${s.bad}`}>{error}</div>}
      {!error && !data && <div className={s.list}><div className={s.empty}>Betöltés…</div></div>}
      {!error && data && data.orders.length === 0 && <div className={s.list}><div className={s.empty} data-rendeles-ures><b>{emptyTitle}</b>{emptyText}</div></div>}
      {!error && data && data.orders.length > 0 && (
        <div className={s.list}>
          {data.orders.map(o => {
            const todo = o.status === 'paid' && !o.handedOverAt;
            return (
              <div key={o.id} role="button" tabIndex={0} className={s.item} onClick={() => setOpen(o)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen(o); } }} data-rendeles-kartya={o.orderNumber}>
                <span className={s.itemMain}>
                  <span className={s.itemTitle}>{o.customer.name || 'Névtelen vevő'} {!(todo && filters.view === 'todo') && <StatusTag order={o} />} <InvoiceBadge order={o} billing={data.billingoConfigured} /></span>
                  <span className={s.itemSub} style={{ color: '#e0d6c8' }}>{itemsText(o)}</span>
                  <span className={s.itemSub}><span className={s.num}>{o.orderNumber}</span> · {storeName(o.shipping.store)} · {when(o.paidAt || o.createdAt)}</span>
                </span>
                <span className={s.itemSide}>
                  <span className={s.price}>{huf(o.totalHuf)}</span>
                  {todo && <Button type="primary" size="large" icon={<CheckOutlined />} loading={busy === `handover:${o.id}`} onClick={(e) => { e.stopPropagation(); handover(o, true); }} onKeyDown={(e) => e.stopPropagation()} style={{ color: '#120d0e', fontWeight: 800 }} data-atadtam>Átadtam</Button>}
                  {o.handedOverAt && <span className={s.small}>Átadva {day(o.handedOverAt)}</span>}
                </span>
              </div>
            );
          })}
        </div>
      )}
      {data && data.total > data.pageSize && <div className="flex justify-center mt-4"><Pagination current={data.page} pageSize={data.pageSize} total={data.total} onChange={(page) => set({ page })} showSizeChanger={false} /></div>}

      <Drawer open={!!open} onClose={() => setOpen(null)} title={open ? `${open.customer.name || 'Rendelés'} · ${open.orderNumber}` : ''} size={isPhone ? '100%' : 460} destroyOnHidden>
        {open && (
          <div className={s.detail} data-rendeles-reszletek>
            <div className="flex items-center gap-2 flex-wrap"><StatusTag order={open} /><InvoiceBadge order={open} billing={data?.billingoConfigured !== false} /></div>
            {open.status === 'paid' && (
              open.handedOverAt
                ? <Button size="large" icon={<UndoOutlined />} loading={busy === `handover:${open.id}`} onClick={() => handover(open, false)} data-atadas-vissza>Mégsem adtam át</Button>
                : <Button type="primary" size="large" block icon={<CheckOutlined />} loading={busy === `handover:${open.id}`} onClick={() => handover(open, true)} style={{ color: '#120d0e', fontWeight: 800 }} data-atadtam>Átadtam a vevőnek</Button>
            )}
            <section className={s.section}>
              <h3>Mit rendelt</h3>
              <ul className={s.lines}>
                {open.items.map(l => <li key={l.productId}><span>{l.quantity} × {l.name}</span><span>{huf(l.unitPriceHuf * l.quantity)}</span></li>)}
                {open.shipping.feeHuf > 0 && <li><span>Szállítás</span><span>{huf(open.shipping.feeHuf)}</span></li>}
                <li className={s.sum}><span>Összesen</span><span>{huf(open.totalHuf)}</span></li>
              </ul>
            </section>
            <section className={s.section}>
              <h3>Vevő</h3>
              <p>{open.customer.name}</p>
              <p><a href={`mailto:${open.customer.email}`}>{open.customer.email}</a>{open.customer.phone && <> · <a href={`tel:${open.customer.phone.replace(/\s+/g, '')}`}>{open.customer.phone}</a></>}</p>
            </section>
            <section className={s.section}>
              <h3>Átvétel</h3>
              <p>{SHIPPING[open.shipping.type] || open.shipping.type}: {storeName(open.shipping.store)}{open.shipping.pointId ? `, automata: ${open.shipping.pointId}` : ''}</p>
              {open.shipping.address && <p>Cím: {address(open.shipping.address)}</p>}
            </section>
            <section className={s.section}>
              <h3>Hol tart</h3>
              <ol className={s.steps}>
                <li data-kesz="true">Megrendelte<small>{when(open.createdAt)}</small></li>
                <li data-kesz={!!open.paidAt}>Kifizette<small>{when(open.paidAt)}</small></li>
                <li data-kesz={!!(open.billingoInvoiceId || open.billingoInvoiceUrl)}>Számla elkészült</li>
                <li data-kesz={!!open.handedOverAt}>Átadva{open.handedOverBy ? ` (${open.handedOverBy})` : ''}<small>{when(open.handedOverAt)}</small></li>
              </ol>
            </section>
            {open.invoiceMissing && (
              <section className={s.section}>
                <h3>Számla</h3>
                {open.invoiceError && <p style={{ color: '#ff9b9b' }}>Nem sikerült elkészíteni: {open.invoiceError}</p>}
                {data?.billingoConfigured === false
                  ? <p style={{ color: '#a89c98' }}>A számlázás még nincs bekapcsolva. Bekapcsolás után itt pótolhatod.</p>
                  : <Button size="large" icon={<FileDoneOutlined />} loading={busy === `invoice:${open.id}`} onClick={() => retry(open)} data-szamla-ujra>Számla elkészítése most</Button>}
              </section>
            )}
            {open.customer.billingAddress && <section className={s.section}><h3>Számlázási adatok</h3><p>{open.customer.billingName || open.customer.name}, {address(open.customer.billingAddress)}</p></section>}
            <details className={s.tech}>
              <summary>Technikai adatok</summary>
              {open.stripeSessionId && <p>Stripe fizetés: {open.stripeSessionId}</p>}
              {open.stripePaymentIntentId && <p>Stripe tranzakció: {open.stripePaymentIntentId}</p>}
              {open.billingoInvoiceId && <p>Billingo számla: {open.billingoInvoiceId}</p>}
              <p>Rendelésszám: {open.orderNumber}</p>
            </details>
          </div>
        )}
      </Drawer>
    </div>
  );
}
