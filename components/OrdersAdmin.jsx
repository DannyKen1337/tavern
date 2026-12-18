"use client";
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Drawer, Empty, Grid, Input, Pagination, Select, Table, Tag, message } from 'antd';
import { ReloadOutlined, FileDoneOutlined, WarningOutlined, LinkOutlined } from '@ant-design/icons';
import { STORE_NAMES } from '@/lib/permissions';

const panel = 'bg-[#191314] rounded-xl border border-[#2a2022]';
const muted = { color: '#9a8a8c', fontSize: 13 };
const huf = (n) => `${String(Math.round(n || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} Ft`;
const when = (d) => (d ? new Date(d).toLocaleString('hu-HU', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
const STATUS = {
  pending_payment: ['Fizetésre vár', 'gold'],
  paid: ['Fizetve', 'green'],
  expired: ['Lejárt', 'default'],
  cancelled: ['Lemondva', 'default'],
  refunded: ['Visszatérítve', 'purple'],
};
const SHIPPING = { pickup: 'Személyes átvétel', parcel_locker: 'Csomagautomata', home_delivery: 'Házhoz szállítás' };
const INVOICE_FILTERS = [{ value: '', label: 'Minden számla' }, { value: 'missing', label: 'Számla hiányzik' }, { value: 'failed', label: 'Számla sikertelen' }, { value: 'issued', label: 'Számla kész' }];
const address = (a) => (a ? [a.postalCode, a.city, [a.line1, a.line2].filter(Boolean).join(' ')].filter(Boolean).join(' ') : '');

function StatusTag({ status }) {
  const [label, color] = STATUS[status] || [status, 'default'];
  return <Tag color={color} style={{ margin: 0 }} data-rendeles-statusz={status}>{label}</Tag>;
}

function InvoiceCell({ order }) {
  if (order.billingoInvoiceUrl) return <a href={order.billingoInvoiceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 min-h-[32px]" style={{ color: '#E5B15D' }} data-szamla-link><FileDoneOutlined /> Számla</a>;
  if (order.billingoInvoiceId) return <Tag color="green" style={{ margin: 0 }}>Kiállítva</Tag>;
  if (order.invoiceMissing) return <Tag color="red" icon={<WarningOutlined />} style={{ margin: 0 }} data-szamla-hianyzik>{order.invoiceState === 'failed' ? 'Sikertelen' : 'Hiányzik'}</Tag>;
  return <span style={muted}>—</span>;
}

async function load(params) {
  const res = await fetch(`/api/admin-orders?${new URLSearchParams(params)}`, { cache: 'no-store' });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new Error(data?.error || 'Hálózati hiba történt.');
  return data;
}

export default function OrdersAdmin() {
  const isPhone = !Grid.useBreakpoint().md;
  const [messageApi, contextHolder] = message.useMessage();
  const [filters, setFilters] = useState({ q: '', status: '', store: '', invoice: '', page: 1 });
  const [search, setSearch] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(null);
  const [retrying, setRetrying] = useState(false);
  const retryLock = useRef(false);

  const fetchList = useCallback(() => load(filters).then((d) => { setData(d); setError(''); }).catch((e) => setError(e.message)).finally(() => setLoading(false)), [filters]);
  useEffect(() => { fetchList(); }, [fetchList]);
  const refresh = () => { setLoading(true); fetchList(); };

  const set = (patch) => setFilters(f => ({ ...f, ...patch, page: patch.page ?? 1 }));

  const retry = async (order) => {
    if (retryLock.current) return;
    retryLock.current = true;
    setRetrying(true);
    try {
      const res = await fetch(`/api/admin-orders/${order.id}/retry-invoice`, { method: 'POST' });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error || 'A számla újrapróbálása most nem sikerült.');
      messageApi.success('A számla elkészült.');
      setOpen(body.order);
      setData(d => (d ? { ...d, orders: d.orders.map(o => (o.id === body.order.id ? body.order : o)), invoiceMissing: Math.max(0, d.invoiceMissing - 1) } : d));
    } catch (e) {
      messageApi.error(e.message);
    } finally {
      retryLock.current = false;
      setRetrying(false);
    }
  };

  const columns = [
    { title: 'Rendelés', key: 'n', render: (_, o) => <div><b style={{ color: '#E5B15D' }}>{o.orderNumber}</b><div style={muted}>{when(o.createdAt)}</div></div> },
    { title: 'Vevő', key: 'c', render: (_, o) => <div><div style={{ color: '#E0D6C8' }}>{o.customer.name}</div><div style={muted}>{o.customer.email}</div></div> },
    { title: 'Bolt / átvétel', key: 's', render: (_, o) => <div><div style={{ color: '#E0D6C8' }}>{STORE_NAMES[o.shipping.store] || o.shipping.store}</div><div style={muted}>{SHIPPING[o.shipping.type] || o.shipping.type}</div></div> },
    { title: 'Végösszeg', key: 't', align: 'right', render: (_, o) => <b className="tabular-nums" style={{ color: '#E0D6C8' }}>{huf(o.totalHuf)}</b> },
    { title: 'Állapot', key: 'st', render: (_, o) => <StatusTag status={o.status} /> },
    { title: 'Számla', key: 'i', render: (_, o) => <InvoiceCell order={o} /> },
  ];

  const stores = data?.stores || [];
  return (
    <div className="flex flex-col gap-4" data-rendelesek>
      {contextHolder}
      {data && !data.billingoConfigured && <div className={`${panel} p-3`} style={{ color: '#faad14' }} data-billingo-nincs><WarningOutlined /> A Billingo kulcs még nincs beállítva: a fizetett rendelésekhez most nem készül automatikusan számla.</div>}
      {data && data.paymentMode !== 'stripe' && <div className={`${panel} p-3`} style={muted}>{data.paymentMode === 'mock' ? 'Próbafizetés van bekapcsolva: a rendelések nem valódi fizetésből jönnek.' : 'Az online fizetés még nincs bekapcsolva (hiányzik a Stripe kulcs).'}</div>}
      {data?.invoiceMissing > 0 && <button type="button" className={`${panel} p-3 text-left min-h-[44px]`} style={{ color: '#ff7875' }} onClick={() => set({ invoice: 'missing', status: '' })} data-hianyzo-szamlak><WarningOutlined /> {data.invoiceMissing} fizetett rendelésnél hiányzik a számla. Megnézem</button>}

      <div className={`${panel} p-3 grid gap-2 md:grid-cols-[1fr_auto_auto_auto_auto]`}>
        <Input.Search allowClear placeholder="Rendelésszám, név vagy e-mail" value={search} onChange={(e) => setSearch(e.target.value)} onSearch={(v) => set({ q: v.trim() })} aria-label="Keresés a rendelések között" data-rendeles-kereses />
        <Select value={filters.status} onChange={(v) => set({ status: v })} options={[{ value: '', label: 'Minden állapot' }, ...Object.entries(STATUS).map(([value, [label]]) => ({ value, label }))]} style={{ minWidth: 150 }} aria-label="Állapot" />
        {stores.length > 1 && <Select value={filters.store} onChange={(v) => set({ store: v })} options={[{ value: '', label: 'Minden bolt' }, ...stores.map(s => ({ value: s, label: STORE_NAMES[s] || s }))]} style={{ minWidth: 150 }} aria-label="Bolt" />}
        <Select value={filters.invoice} onChange={(v) => set({ invoice: v })} options={INVOICE_FILTERS} style={{ minWidth: 150 }} aria-label="Számla" data-szamla-szuro />
        <Button icon={<ReloadOutlined />} onClick={refresh} loading={loading} aria-label="Frissítés">Frissítés</Button>
      </div>

      {error && <p style={{ color: '#ff7875' }}>{error}</p>}
      {!error && data && data.orders.length === 0 && <div className={`${panel} p-8`}><Empty description={<span style={muted}>Nincs a szűrésnek megfelelő rendelés.</span>} /></div>}
      {!error && data && data.orders.length > 0 && (isPhone ? (
        <div className="flex flex-col gap-2">
          {data.orders.map(o => (
            <button key={o.id} type="button" className={`${panel} p-3 text-left flex flex-col gap-2 min-h-[44px]`} onClick={() => setOpen(o)} data-rendeles-kartya>
              <span className="flex items-center justify-between gap-2"><b style={{ color: '#E5B15D' }}>{o.orderNumber}</b><StatusTag status={o.status} /></span>
              <span style={{ color: '#E0D6C8' }}>{o.customer.name} <span style={muted}>· {o.customer.email}</span></span>
              <span className="flex items-center justify-between gap-2" style={muted}><span>{STORE_NAMES[o.shipping.store] || o.shipping.store} · {when(o.createdAt)}</span><b className="tabular-nums" style={{ color: '#E0D6C8' }}>{huf(o.totalHuf)}</b></span>
              <span><InvoiceCell order={o} /></span>
            </button>
          ))}
        </div>
      ) : (
        <div className={panel}>
          <Table rowKey="id" columns={columns} dataSource={data.orders} pagination={false} loading={loading} onRow={(o) => ({ onClick: () => setOpen(o), style: { cursor: 'pointer' } })} />
        </div>
      ))}
      {data && data.total > data.pageSize && <Pagination current={data.page} pageSize={data.pageSize} total={data.total} onChange={(page) => set({ page })} showSizeChanger={false} className="self-center" />}

      <Drawer open={!!open} onClose={() => setOpen(null)} title={open ? `Rendelés ${open.orderNumber}` : ''} width={isPhone ? '100%' : 480} destroyOnHidden>
        {open && (
          <div className="flex flex-col gap-4" data-rendeles-reszletek>
            <div className="flex items-center gap-2 flex-wrap"><StatusTag status={open.status} /><InvoiceCell order={open} /></div>
            <section>
              <h3 style={{ color: '#E5B15D' }}>Tételek</h3>
              <ul className="flex flex-col gap-1">
                {open.items.map(l => <li key={l.productId} className="flex justify-between gap-2" style={{ color: '#E0D6C8' }}><span>{l.name} × {l.quantity}</span><span className="tabular-nums">{huf(l.unitPriceHuf * l.quantity)}</span></li>)}
                {open.shipping.feeHuf > 0 && <li className="flex justify-between gap-2" style={muted}><span>Szállítás</span><span className="tabular-nums">{huf(open.shipping.feeHuf)}</span></li>}
                <li className="flex justify-between gap-2 pt-1 border-t border-[#2a2022]" style={{ color: '#E5B15D' }}><b>Végösszeg</b><b className="tabular-nums">{huf(open.totalHuf)}</b></li>
              </ul>
            </section>
            <section style={{ color: '#E0D6C8' }}>
              <h3 style={{ color: '#E5B15D' }}>Vevő és átvétel</h3>
              <p>{open.customer.name}<br /><span style={muted}>{open.customer.email}{open.customer.phone ? ` · ${open.customer.phone}` : ''}</span></p>
              <p>{SHIPPING[open.shipping.type] || open.shipping.type}: {STORE_NAMES[open.shipping.store] || open.shipping.store}{open.shipping.pointId ? `, automata: ${open.shipping.pointId}` : ''}</p>
              {open.shipping.address && <p style={muted}>Szállítási cím: {address(open.shipping.address)}</p>}
              {open.customer.billingAddress && <p style={muted}>Számlázási adatok: {open.customer.billingName || open.customer.name}, {address(open.customer.billingAddress)}</p>}
            </section>
            <section style={muted}>
              <p>Létrehozva: {when(open.createdAt)}{open.paidAt ? ` · Fizetve: ${when(open.paidAt)}` : ''}</p>
              {open.stripeSessionId && <p className="break-all">Stripe fizetés: {open.stripeSessionId}</p>}
              {open.billingoInvoiceId && <p>Billingo számla: {open.billingoInvoiceId}{open.billingoInvoiceUrl && <> · <a href={open.billingoInvoiceUrl} target="_blank" rel="noopener noreferrer" style={{ color: '#E5B15D' }}><LinkOutlined /> megnyitás</a></>}</p>}
              {open.invoiceError && <p style={{ color: '#ff7875' }}>Utolsó számlahiba: {open.invoiceError}</p>}
            </section>
            {open.invoiceMissing && (
              <Button type="primary" size="large" icon={<FileDoneOutlined />} loading={retrying} disabled={retrying || data?.billingoConfigured === false} onClick={() => retry(open)} block data-szamla-ujra>
                Számla újrapróbálása
              </Button>
            )}
            {open.invoiceMissing && data?.billingoConfigured === false && <p style={muted}>Az újrapróbáláshoz előbb be kell állítani a Billingo kulcsot.</p>}
          </div>
        )}
      </Drawer>
    </div>
  );
}
