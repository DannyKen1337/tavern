"use client";
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, DatePicker, Drawer, Dropdown, Grid, Input, Modal, Pagination, Select, Table, Tooltip, message } from 'antd';
import 'dayjs/locale/hu';
import { CheckOutlined, CopyOutlined, MailOutlined, DownloadOutlined, FileDoneOutlined, ReloadOutlined, RightOutlined, UndoOutlined, PictureOutlined } from '@ant-design/icons';
import { STORE_NAMES } from '@/lib/permissions';
import s from './WebshopAdmin.module.css';

const huf = (n) => `${String(Math.round(n || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0')}\u00a0Ft`;
const stamp = (d) => (d ? new Date(d).toLocaleString('hu-HU', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : '');
const storeName = (id) => STORE_NAMES[id] || id || '—';
const SHIPPING = { pickup: 'Átvétel a boltban', parcel_locker: 'Csomagautomata', home_delivery: 'Házhoz szállítás' };
const address = (a) => (a ? [a.postalCode, a.city, [a.line1, a.line2].filter(Boolean).join(' ')].filter(Boolean).join(' ') : '');
const pieces = (o) => o.items.reduce((n, l) => n + l.quantity, 0);

const TABS = [
  { key: 'all', label: 'Összes', count: 'all', params: {} },
  { key: 'paid', label: 'Fizetve', count: 'paid', params: { status: 'paid' } },
  { key: 'missing', label: 'Számla hiányzik', count: 'invoiceMissing', params: { invoice: 'missing' } },
  { key: 'pending', label: 'Fizetésre vár', count: 'pending', params: { status: 'pending_payment' } },
  { key: 'expired', label: 'Lejárt', count: 'expired', params: { status: 'expired' } },
];
const EMPTY = {
  all: ['Még nincs rendelés', 'Az első webshopos rendelés itt fog megjelenni.'],
  paid: ['Nincs fizetett rendelés', 'A kifizetett rendelések kerülnek ide.'],
  missing: ['Minden számla kész', 'Egyik fizetett rendelésnél sem hiányzik a számla.'],
  pending: ['Most senki nem fizet', 'Itt azok vannak, akik épp a fizetési oldalon tartanak. 30 perc után maguktól lejárnak.'],
  expired: ['Nincs lejárt rendelés', 'Ha valaki nem fizeti ki 30 percen belül a rendelését, ide kerül.'],
};
const PAY = {
  pending_payment: ['warn', 'Fizetésre vár'],
  paid: ['ok', 'Fizetve'],
  expired: ['muted', 'Lejárt'],
  cancelled: ['muted', 'Megszakítva'],
  refunded: ['info', 'Visszatérítve'],
};

function Badge({ tone, children, ...rest }) {
  return <span className={s.badge} data-tonus={tone} {...rest}>{children}</span>;
}
function PayBadge({ order }) {
  const [tone, label] = PAY[order.status] || ['muted', order.status];
  return <Badge tone={tone} data-rendeles-statusz={order.status}>{label}</Badge>;
}
function InvoiceBadge({ order, billing }) {
  if (order.billingoInvoiceUrl) return <a className={s.badge} data-tonus="ok" href={order.billingoInvoiceUrl} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} data-szamla-link>Számla kész</a>;
  if (order.billingoInvoiceId) return <Badge tone="ok">Számla kész</Badge>;
  if (order.invoiceMissing && billing) return <Badge tone="bad" data-szamla-hianyzik>{order.invoiceState === 'failed' ? 'Számla hiba' : 'Hiányzik'}</Badge>;
  return <span className={s.muted}>—</span>;
}

const EXPORTS = [
  { type: 'group', label: 'Könyvelésnek', children: [
    { key: 'accounting:xlsx', label: 'Excel (.xlsx)', 'data-export': 'accounting:xlsx' },
    { key: 'accounting:csv', label: 'CSV (pontosvesszővel)', 'data-export': 'accounting:csv' },
  ] },
  { type: 'group', label: 'Futárnak', children: [
    { key: 'courier:xlsx', label: 'Excel (.xlsx)', 'data-export': 'courier:xlsx' },
    { key: 'courier:csv', label: 'CSV (pontosvesszővel)', 'data-export': 'courier:csv' },
  ] },
];

const fileNameOf = (res, fallback) => /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') || '')?.[1] || fallback;

async function load(params) {
  const res = await fetch(`/api/admin-orders?${new URLSearchParams(params)}`, { cache: 'no-store' });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new Error(data?.error || 'Hálózati hiba történt.');
  return data;
}

function Skeleton() {
  return <div className={s.skel} aria-busy="true" aria-label="Betöltés">{[0, 1, 2, 3, 4].map(i => <div key={i} className={s.skelRow}><i style={{ width: 110 }} /><i style={{ width: '22%' }} /><i style={{ width: '14%' }} /><i style={{ width: 70, marginLeft: 'auto' }} /><i style={{ width: 80 }} /></div>)}</div>;
}

export default function OrdersAdmin({ onChange }) {
  const isPhone = !Grid.useBreakpoint().md;
  const [messageApi, contextHolder] = message.useMessage();
  const [modal, modalHolder] = Modal.useModal();
  const [tab, setTab] = useState('all');
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [store, setStore] = useState('');
  const [range, setRange] = useState(null);
  const [page, setPage] = useState(1);
  const [exporting, setExporting] = useState(false);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(null);
  const [busy, setBusy] = useState('');
  const lock = useRef(false);
  const copy = async (text, label) => {
    try { await navigator.clipboard.writeText(text); messageApi.success(`${label} kimásolva.`); } catch { messageApi.info(text); }
  };

  const from = range?.[0]?.format('YYYY-MM-DD') || '';
  const to = range?.[1]?.format('YYYY-MM-DD') || '';
  const filterParams = { ...TABS.find(t => t.key === tab).params, q, store, ...(from ? { from } : {}), ...(to ? { to } : {}) };
  const params = { ...filterParams, page };
  const key = JSON.stringify(params);
  const fetchList = useCallback(() => load(JSON.parse(key)).then((d) => { setData(d); setError(''); }).catch((e) => setError(e.message)).finally(() => setLoading(false)), [key]);
  useEffect(() => { fetchList(); }, [fetchList]);
  const refresh = () => { setLoading(true); fetchList(); };
  const pick = (next) => { setTab(next); setPage(1); };
  const clear = () => { setTab('all'); setQ(''); setSearch(''); setStore(''); setRange(null); setPage(1); };

  const download = async ({ key: choice }) => {
    if (exporting) return;
    const [preset, format] = choice.split(':');
    setExporting(true);
    try {
      const res = await fetch(`/api/admin-orders/export?${new URLSearchParams({ ...filterParams, preset, format })}`, { cache: 'no-store' });
      if (!res.ok) {
        const json = await res.json().catch(() => null);
        throw new Error(json?.error || 'Az exportálás nem sikerült.');
      }
      const rows = Number(res.headers.get('X-Export-Rows') || 0);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileNameOf(res, `tavern-rendelesek.${format}`);
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      messageApi.success(`${rows} rendelés letöltve (${preset === 'courier' ? 'futárnak' : 'könyvelésnek'}).`);
    } catch (e) {
      messageApi.error(e.message);
    } finally {
      setExporting(false);
    }
  };

  const act = async (order, kind, url, body) => {
    if (lock.current) return null;
    lock.current = true;
    setBusy(`${kind}:${order.id}`);
    try {
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error || 'Most nem sikerült, próbáld újra.');
      return { ...json.order, items: json.order.items.map((l, i) => ({ ...l, image: order.items[i]?.image || null })) };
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
    messageApi.success(handedOver ? `${order.orderNumber}: átadva.` : `${order.orderNumber}: az átadás visszavonva.`);
    if (open?.id === fresh.id) setOpen(fresh);
    refresh();
    onChange?.();
  };

  const markReady = (order) => modal.confirm({
    title: 'Szólsz a vevőnek, hogy átveheti?',
    content: (
      <div className={s.confirmBody} data-atveheto-kerdes>
        <p><b>{order.customer.name}</b> ezt a levelet kapja: „Átveheted a rendelésed ({order.orderNumber})”, benne a tételek, a bolt címe és nyitvatartása.</p>
        <p className={s.muted}>A levél csak egyszer megy ki. A webshopos rendelések nem kapják meg az előrendelők „Megérkezett” levelét, így dupla értesítés nem lesz.</p>
      </div>
    ),
    okText: 'Igen, szólok',
    cancelText: 'Mégse',
    okButtonProps: { 'data-atveheto-ok': true },
    rootClassName: s.scope,
    onOk: async () => {
      const fresh = await act(order, 'ready', `/api/admin-orders/${order.id}/ready`);
      if (!fresh) return;
      messageApi.success(`${order.orderNumber}: szóltunk a vevőnek, hogy átveheti.`);
      if (open?.id === fresh.id) setOpen(fresh);
      refresh();
      onChange?.();
    },
  });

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
  const billing = !!data?.billingoConfigured;
  const filtered = q || store || range || tab !== 'all';
  const nothing = !data || data.total === 0;
  const [emptyTitle, emptyText] = q ? ['Nincs találat', 'Próbáld a rendelésszámmal, a vevő nevével vagy az e-mail címével.'] : EMPTY[tab];

  const quick = (o) => {
    if (o.status === 'paid' && !o.handedOverAt) return <Button size="small" icon={<CheckOutlined />} loading={busy === `handover:${o.id}`} onClick={(e) => { e.stopPropagation(); handover(o, true); }} data-atadtam>Átadtam</Button>;
    if (o.handedOverAt) return <Badge tone="info">Átadva</Badge>;
    return <RightOutlined className={s.muted} aria-hidden="true" />;
  };

  const columns = [
    { title: 'Rendelés', key: 'n', width: 170, render: (_, o) => <div className={s.cellStack}><span className={`${s.strong} ${s.num}`}>{o.orderNumber}</span><span className={`${s.muted} ${s.num}`}>{stamp(o.createdAt)}</span></div> },
    { title: 'Vevő', key: 'c', render: (_, o) => <div className={s.cellStack}><span className={s.strong}>{o.customer.name || 'Névtelen vevő'}</span><span className={s.muted}>{o.customer.email}</span></div> },
    { title: 'Átvétel', key: 's', width: 170, render: (_, o) => <div className={s.cellStack}><span>{storeName(o.shipping.store)}</span><span className={s.muted}>{SHIPPING[o.shipping.type] || o.shipping.type}</span></div> },
    { title: 'Tétel', key: 'q', width: 72, align: 'right', render: (_, o) => <span className={s.num}>{pieces(o)} db</span> },
    { title: 'Végösszeg', key: 't', width: 120, align: 'right', render: (_, o) => <span className={s.money}>{huf(o.totalHuf)}</span> },
    { title: 'Fizetés', key: 'p', width: 140, render: (_, o) => <PayBadge order={o} /> },
    { title: 'Számla', key: 'i', width: 120, render: (_, o) => <InvoiceBadge order={o} billing={billing} /> },
    { title: <span className="sr-only">Művelet</span>, key: 'a', width: 120, align: 'right', render: (_, o) => quick(o) },
  ];

  const kpis = [
    { key: 'pending', label: 'Fizetésre vár', value: counts.pending ?? '–' },
    { key: 'paid', label: 'Fizetve', value: counts.paid ?? '–' },
    { key: 'missing', label: 'Számla hiányzik', value: counts.invoiceMissing ?? '–', tone: billing && counts.invoiceMissing > 0 ? 'bad' : undefined },
    { key: 'paid', id: 'revenue', label: 'Bevétel', value: data ? huf(data.revenueHuf) : '–' },
  ];

  return (
    <div data-rendelesek>
      {contextHolder}{modalHolder}
      <div className={s.kpis} role="group" aria-label="Összesítés">
        {kpis.map(k => (
          <button key={k.id || k.key} type="button" className={s.kpi} aria-pressed={tab === k.key && !k.id} data-hangsuly={k.tone} onClick={() => pick(k.key)} data-kpi={k.id || k.key}>
            <span>{k.label}</span><b>{k.value}</b>
          </button>
        ))}
      </div>

      <div className={s.filters}>
        <div className={s.seg} role="group" aria-label="Rendelések állapota">
          {TABS.map(t => (
            <button key={t.key} type="button" className={s.segItem} aria-pressed={tab === t.key} onClick={() => pick(t.key)} data-rendeles-ful={t.key}>
              {t.label}{counts[t.count] > 0 && <small>{counts[t.count]}</small>}
            </button>
          ))}
        </div>
      </div>
      <div className={s.toolbar}>
        <Input.Search allowClear size="large" placeholder="Rendelésszám, név vagy e-mail" value={search} onChange={(e) => { setSearch(e.target.value); if (!e.target.value) { setQ(''); setPage(1); } }} onSearch={(v) => { setQ(v.trim()); setPage(1); }} aria-label="Keresés a rendelések között" data-rendeles-kereses />
        <Button size="large" type="text" icon={<ReloadOutlined />} onClick={refresh} loading={loading} aria-label="Frissítés" title="Frissítés" />
        {stores.length > 1 && <Select size="large" value={store} onChange={(v) => { setStore(v); setPage(1); }} options={[{ value: '', label: 'Minden bolt' }, ...stores.map(id => ({ value: id, label: storeName(id) }))]} style={{ width: isPhone ? '100%' : 180 }} aria-label="Bolt" />}
        <DatePicker.RangePicker size="large" value={range} onChange={(v) => { setRange(v); setPage(1); }} placeholder={['Ettől', 'Eddig']} format="YYYY. MM. DD." allowEmpty={[true, true]} inputReadOnly={isPhone} className={s.range} aria-label="Időszak" data-rendeles-idoszak />
        <Tooltip title={nothing && data ? 'Nincs mit exportálni ezekkel a szűrőkkel.' : ''}>
          <span className={s.exportWrap}>
            <Dropdown menu={{ items: EXPORTS, onClick: download }} trigger={['click']} disabled={nothing || exporting} placement="bottomRight">
              <Button size="large" icon={<DownloadOutlined />} loading={exporting} disabled={nothing} block={isPhone} data-export-gomb>Exportálás</Button>
            </Dropdown>
          </span>
        </Tooltip>
      </div>

      {error && <div className={s.alert}><span>{error}</span><Button onClick={refresh}>Újra</Button></div>}
      {!error && !data && <Skeleton />}
      {!error && data && data.orders.length === 0 && (
        <div className={s.empty} data-rendeles-ures>
          <b>{emptyTitle}</b>{emptyText}
          {filtered && <Button onClick={clear}>Szűrők törlése</Button>}
        </div>
      )}
      {!error && data && data.orders.length > 0 && (isPhone ? (
        <div className={s.cards}>
          {data.orders.map(o => (
            <div key={o.id} role="button" tabIndex={0} className={s.card} onClick={() => setOpen(o)} onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); setOpen(o); } }} data-rendeles-kartya={o.orderNumber}>
              <div className={s.cardRow}><span className={s.strong}>{o.customer.name || 'Névtelen vevő'}</span><span className={s.money}>{huf(o.totalHuf)}</span></div>
              <div className={s.cardRow}><span className={s.muted}>{o.items.map(l => `${l.quantity} × ${l.name}`).join(', ')}</span></div>
              <div className={s.cardRow}><span className={`${s.muted} ${s.num}`}>{o.orderNumber} · {storeName(o.shipping.store)}</span><span className="flex gap-1.5"><PayBadge order={o} />{(billing || o.billingoInvoiceUrl) && <InvoiceBadge order={o} billing={billing} />}</span></div>
              {o.status === 'paid' && !o.handedOverAt && <Button block size="large" icon={<CheckOutlined />} loading={busy === `handover:${o.id}`} onClick={(e) => { e.stopPropagation(); handover(o, true); }} data-atadtam>Átadtam</Button>}
            </div>
          ))}
        </div>
      ) : (
        <div className={s.tableWrap}>
          <Table rowKey="id" columns={columns} dataSource={data.orders} pagination={false} loading={loading && !!data} tableLayout="fixed" onRow={(o) => ({ onClick: () => setOpen(o), onKeyDown: (e) => { if (e.key === 'Enter') setOpen(o); }, tabIndex: 0, 'data-rendeles-kartya': o.orderNumber })} />
        </div>
      ))}
      {data && data.total > data.pageSize && <div className="flex justify-center mt-4"><Pagination current={data.page} pageSize={data.pageSize} total={data.total} onChange={setPage} showSizeChanger={false} /></div>}

      <Drawer
        open={!!open}
        onClose={() => setOpen(null)}
        size={isPhone ? '100%' : 480}
        destroyOnHidden
        rootClassName={s.scope}
        title={open ? <button type="button" className={s.copy} onClick={() => copy(open.orderNumber, 'A rendelésszám')} aria-label={`${open.orderNumber} rendelésszám másolása`} data-rendelesszam-masolas>{open.orderNumber}<CopyOutlined /></button> : null}
        footer={open?.status === 'paid' ? (open.handedOverAt
          ? <Button size="large" block icon={<UndoOutlined />} loading={busy === `handover:${open.id}`} onClick={() => handover(open, false)} data-atadas-vissza>Mégsem adtam át</Button>
          : <Button type="primary" size="large" block icon={<CheckOutlined />} loading={busy === `handover:${open.id}`} onClick={() => handover(open, true)} data-atadtam>Átadtam a vevőnek</Button>) : null}
      >
        {open && (
          <div className={s.detail} data-rendeles-reszletek>
            <div className={s.detailHead}>
              <PayBadge order={open} />
              {open.handedOverAt && <Badge tone="info">Átadva</Badge>}
              {!open.handedOverAt && open.readyEmailSentAt && <Badge tone="ok" data-atveheto-jelzes>Átvehető</Badge>}
              <span className={`${s.muted} ${s.num}`}>{stamp(open.createdAt)}</span>
            </div>
            {open.status === 'paid' && open.shipping.type === 'pickup' && !open.handedOverAt && (open.readyEmailSentAt
              ? <div className={`${s.alert} ${s.calm}`} data-atveheto-kiment><span>Szóltunk a vevőnek, hogy átveheti: <b className={s.num}>{stamp(open.readyEmailSentAt)}</b>. Ez a levél többször nem megy ki.</span></div>
              : <div className={s.readyBox}>
                <span>Összekészítetted? Szólj a vevőnek egy levélben, hogy jöhet érte.</span>
                <Button size="large" icon={<MailOutlined />} loading={busy === `ready:${open.id}`} disabled={!!busy} onClick={() => markReady(open)} data-atveheto>Összekészítve, átvehető</Button>
              </div>)}
            {open.invoiceMissing && (billing
              ? <div className={s.alert} data-szamla-figyelmeztetes><span>Ehhez a fizetett rendeléshez még nincs számla.{open.invoiceError ? ` Az utolsó próbálkozás hibája: ${open.invoiceError}` : ''}</span><Button icon={<FileDoneOutlined />} loading={busy === `invoice:${open.id}`} disabled={!!busy} onClick={() => retry(open)} data-szamla-ujra>Számla újrapróbálása</Button></div>
              : <div className={`${s.alert} ${s.calm}`}><span>A számlázás még nincs bekapcsolva. Bekapcsolás után innen pótolhatod a számlát.</span></div>)}

            <section className={s.section}>
              <h3>Tételek</h3>
              <ul className={s.lines}>
                {open.items.map(l => (
                  <li key={l.productId}>
                    <span className={`${s.thumb}`}>{l.image ? <img src={l.image} alt="" /> : <PictureOutlined aria-hidden="true" />}</span>
                    <span className={s.lineName}>{l.name}<small>{l.quantity} × {huf(l.unitPriceHuf)}</small></span>
                    <span className={s.lineSum}>{huf(l.unitPriceHuf * l.quantity)}</span>
                  </li>
                ))}
              </ul>
              <div className={s.totals}>
                {open.shipping.feeHuf > 0 && <><div><span>Termékek</span><span>{huf(open.totalHuf - open.shipping.feeHuf)}</span></div><div><span>Szállítás</span><span>{huf(open.shipping.feeHuf)}</span></div></>}
                <div className={s.grand}><span>Összesen</span><span>{huf(open.totalHuf)}</span></div>
              </div>
            </section>

            <section className={s.section}>
              <h3>Vevő</h3>
              <p className={s.strong}>{open.customer.name}</p>
              <div className={s.contact}><a href={`mailto:${open.customer.email}`}>{open.customer.email}</a><Button type="text" size="small" icon={<CopyOutlined />} onClick={() => copy(open.customer.email, 'Az e-mail cím')} aria-label="E-mail cím másolása" /></div>
              {open.customer.phone && <div className={s.contact}><a href={`tel:${open.customer.phone.replace(/\s+/g, '')}`} className={s.num}>{open.customer.phone}</a><Button type="text" size="small" icon={<CopyOutlined />} onClick={() => copy(open.customer.phone, 'A telefonszám')} aria-label="Telefonszám másolása" /></div>}
            </section>

            <section className={s.section}>
              <h3>Átvétel</h3>
              <p>{SHIPPING[open.shipping.type] || open.shipping.type}: {storeName(open.shipping.store)}{open.shipping.pointId ? `, automata: ${open.shipping.pointId}` : ''}</p>
              {open.shipping.address && <p className={s.muted}>{address(open.shipping.address)}</p>}
              {open.customer.billingAddress && <p className={s.muted}>Számlázási cím: {open.customer.billingName || open.customer.name}, {address(open.customer.billingAddress)}</p>}
            </section>

            <section className={s.section}>
              <h3>Idővonal</h3>
              <ol className={s.steps}>
                <li data-kesz="true">Létrehozva<small>{stamp(open.createdAt)}</small></li>
                <li data-kesz="true">Fizetésre vár</li>
                {['expired', 'cancelled'].includes(open.status)
                  ? <li data-kesz="true">{PAY[open.status][1]}</li>
                  : <>
                    <li data-kesz={!!open.paidAt}>Fizetve<small>{stamp(open.paidAt)}</small></li>
                    <li data-kesz={!!(open.billingoInvoiceId || open.billingoInvoiceUrl)}>Számla kiállítva</li>
                    {open.shipping.type === 'pickup' && <li data-kesz={!!open.readyEmailSentAt}>Átvehető, szóltunk<small>{stamp(open.readyEmailSentAt)}</small></li>}
                    <li data-kesz={!!open.handedOverAt}>Átadva{open.handedOverBy ? ` (${open.handedOverBy})` : ''}<small>{stamp(open.handedOverAt)}</small></li>
                  </>}
              </ol>
            </section>

            <details className={s.tech}>
              <summary>Technikai részletek</summary>
              <dl>
                <dt>Rendelésszám</dt><dd>{open.orderNumber}</dd>
                {open.stripeSessionId && <><dt>Stripe fizetés</dt><dd>{open.stripeSessionId}</dd></>}
                {open.stripePaymentIntentId && <><dt>Stripe tranzakció</dt><dd>{open.stripePaymentIntentId}</dd></>}
                {open.billingoInvoiceId && <><dt>Billingo számla</dt><dd>{open.billingoInvoiceId}</dd></>}
              </dl>
            </details>
          </div>
        )}
      </Drawer>
    </div>
  );
}
