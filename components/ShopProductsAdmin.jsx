"use client";
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Checkbox, Collapse, Drawer, Dropdown, Form, Grid, Input, InputNumber, Modal, Segmented, Select, Switch, Table, message } from 'antd';
import { PlusOutlined, MoreOutlined, LinkOutlined, ExportOutlined, DeleteOutlined, PictureOutlined, EditOutlined, CheckOutlined, CloseOutlined } from '@ant-design/icons';
import ProductImagesField from '@/components/ProductImagesField';
import { formatPrice, PRODUCT_NAME_MAX, PRODUCT_DESC_MAX, PRODUCT_RELEASE_MAX, PRODUCT_STOCK_MAX, PRODUCT_LIMIT_MAX, PRODUCT_PRICE_MAX, PREORDER_STORES, storeLabel } from '@/lib/preorders';
import { LOW_STOCK } from '@/lib/shop/catalogView';
import { withSlugs } from '@/lib/shop/slug';
import s from './WebshopAdmin.module.css';

const KINDS = [{ value: 'stock', label: 'Készletről' }, { value: 'preorder', label: 'Előrendelés' }];
const FILTERS = [
  { key: 'all', label: 'Mind', test: () => true },
  { key: 'active', label: 'Aktív', test: (p) => p.isOpen },
  { key: 'hidden', label: 'Rejtett', test: (p) => !p.isOpen },
  { key: 'low', label: `Kevés (1–${LOW_STOCK} db)`, test: (p) => p.free !== null && p.free >= 1 && p.free <= LOW_STOCK },
  { key: 'out', label: 'Elfogyott', test: (p) => p.free === 0 },
  { key: 'preorder', label: 'Előrendelés', test: (p) => p.kind === 'preorder' },
  { key: 'stock', label: 'Készletről', test: (p) => p.kind !== 'preorder' },
];

const blank = (v) => v === null || v === undefined || v === '';
function StockText({ p }) {
  if (p.free === null) return <span className={s.muted}>Nincs korlát{p.held > 0 ? ` · ${p.held} foglalva` : ''}</span>;
  const tone = p.free === 0 ? 'var(--sa-bad)' : p.free <= LOW_STOCK ? 'var(--sa-warn)' : 'var(--sa-text)';
  return <span className={s.num}><b style={{ color: tone }}>{p.free} szabad</b><span className={s.muted}> / {p.held} foglalva</span></span>;
}

function QuickStock({ p, busy, onSave }) {
  const [edit, setEdit] = useState(false);
  const [value, setValue] = useState(null);
  const [err, setErr] = useState('');
  const start = (e) => { e.stopPropagation(); setValue(p.stock ?? null); setErr(''); setEdit(true); };
  const cancel = () => { setEdit(false); setErr(''); };
  const commit = async () => {
    const next = blank(value) ? null : value;
    if (next === (p.stock ?? null)) { cancel(); return; }
    const res = await onSave(p, { stock: next });
    if (res === true) setEdit(false);
    else setErr(res || 'Nem sikerült, próbáld újra.');
  };
  if (!edit) {
    return (
      <button type="button" className={s.stockBtn} onClick={start} onKeyDown={(e) => e.stopPropagation()} aria-label={`${p.name}: készlet módosítása`} data-gyors-keszlet={p.id}>
        <StockText p={p} /><EditOutlined aria-hidden="true" />
      </button>
    );
  }
  return (
    <span className={s.stockEdit} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') cancel(); }}>
      <InputNumber autoFocus size="large" min={0} max={PRODUCT_STOCK_MAX} precision={0} value={value} onChange={setValue} placeholder="Nincs korlát" status={err ? 'error' : ''} onPressEnter={commit} aria-label={`${p.name}: teljes készlet`} aria-invalid={!!err} data-gyors-keszlet-mezo />
      <Button size="large" type="primary" icon={<CheckOutlined />} loading={busy} onClick={commit} aria-label="Készlet mentése" data-gyors-keszlet-mentes />
      <Button size="large" type="text" icon={<CloseOutlined />} onClick={cancel} aria-label="Mégse" />
      {err && <span className={s.fieldErr} role="alert" data-gyors-keszlet-hiba>{err}</span>}
    </span>
  );
}

const quickNote = (p, fields) => {
  if ('stock' in fields) return `${p.name}: készlet mentve.`;
  if ('isOpen' in fields) return fields.isOpen ? `${p.name}: újra látszik.` : `${p.name}: elrejtve.`;
  return fields.shopEnabled ? `${p.name}: online fizetés bekapcsolva.` : `${p.name}: online fizetés kikapcsolva.`;
};

export default function ShopProductsAdmin({ onChange }) {
  const screens = Grid.useBreakpoint();
  const isPhone = !screens.md;
  const [messageApi, contextHolder] = message.useMessage();
  const [modal, modalHolder] = Modal.useModal();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [game, setGame] = useState('');
  const [filter, setFilter] = useState('all');
  const [editing, setEditing] = useState(null);
  const [initial, setInitial] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busyKey, setBusyKey] = useState('');
  const [form] = Form.useForm();
  const kind = Form.useWatch('kind', form);
  const shopEnabled = Form.useWatch('shopEnabled', form);
  const stockValue = Form.useWatch('stock', form);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/admin-preorders', { cache: 'no-store' });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json || json.error) { setError(json?.error || 'A termékeket most nem sikerült betölteni.'); return; }
      setError('');
      setData(json);
    } catch {
      setError('Hálózati hiba történt.');
    }
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const post = async (actionType, payload) => {
    try {
      const res = await fetch('/api/admin-preorders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ actionType, payload }) });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json || json.error) { messageApi.error(json?.error || 'Nem sikerült, próbáld újra.'); return null; }
      return json;
    } catch {
      messageApi.error('Hálózati hiba történt.');
      return null;
    }
  };

  const committed = useMemo(() => {
    const map = new Map();
    (data?.preorders || []).forEach(o => map.set(o.productId, (map.get(o.productId) || 0) + (o.quantity || 0)));
    return map;
  }, [data]);
  const products = useMemo(() => (data?.products || []).map(p => {
    const held = (p.reservedStock || 0) + (committed.get(p.id) || 0);
    return { ...p, held, free: Number.isInteger(p.stock) ? Math.max(0, p.stock - held) : null };
  }), [data, committed]);
  const links = useMemo(() => new Map(withSlugs(products.filter(p => p.shopEnabled).map(p => ({ id: p.id, name: p.name, category: p.category }))).map(x => [x.id, x.href])), [products]);

  const games = data?.games || [];
  const text = q.trim().toLowerCase();
  const base = products.filter(p => (!game || p.category === game) && (!text || p.name.toLowerCase().includes(text)));
  const active = FILTERS.find(f => f.key === filter);
  const rows = base.filter(active.test).sort((a, b) => Number(b.isOpen) - Number(a.isOpen) || a.name.localeCompare(b.name, 'hu'));
  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  const openEditor = (p) => {
    const values = {
      images: p.images || [], name: p.name || '', description: p.description || '', category: p.category ?? (game || (games.length === 1 ? games[0] : undefined)),
      price: p.price ?? null, stock: p.stock ?? null, perPersonLimit: p.perPersonLimit || null,
      isOpen: p.id ? !!p.isOpen : true, shopEnabled: p.id ? !!p.shopEnabled : true, kind: p.kind || 'stock', releaseDate: p.releaseDate || '',
      stores: p.stores?.length ? p.stores : PREORDER_STORES,
      weightGrams: p.weightGrams ?? null, dimensions: p.dimensions || { lengthCm: null, widthCm: null, heightCm: null },
    };
    setEditing(p);
    setInitial(values);
    setDirty(false);
    form.resetFields();
    form.setFieldsValue(values);
  };
  const closeEditor = () => { setEditing(null); setDirty(false); };
  const requestClose = () => {
    if (!dirty) { closeEditor(); return; }
    modal.confirm({ title: 'Elveted a változtatásokat?', content: 'Amit nem mentettél el, elvész.', okText: 'Elvetés', okButtonProps: { danger: true }, cancelText: 'Szerkesztés folytatása', onOk: closeEditor });
  };
  const discard = () => {
    if (!editing?.id) { closeEditor(); return; }
    form.resetFields();
    form.setFieldsValue(initial);
    setDirty(false);
  };

  const save = async (v) => {
    setSaving(true);
    const stores = v.stores?.length === PREORDER_STORES.length ? [] : v.stores || [];
    const ok = await post('SAVE_PRODUCT', {
      ...v, id: editing?.id, stores, perPersonLimit: v.perPersonLimit || 0,
      releaseDate: v.kind === 'preorder' ? v.releaseDate || '' : '', stripeUrl: editing?.stripeUrl || '',
    });
    setSaving(false);
    if (!ok) return;
    messageApi.success(editing?.id ? 'Mentve.' : 'A termék elkészült.');
    closeEditor();
    load();
    onChange?.();
  };

  const quick = async (p, fields) => {
    setBusyKey(`${Object.keys(fields)[0]}:${p.id}`);
    try {
      const res = await fetch(`/api/admin-products/${p.id}/quick`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(fields) });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        const msg = json?.error || 'Nem sikerült, próbáld újra.';
        if (!('stock' in fields)) messageApi.error(msg);
        return msg;
      }
      const { stock, isOpen, shopEnabled } = json.product;
      setData(d => ({ ...d, products: d.products.map(x => (x.id === p.id ? { ...x, stock, isOpen, shopEnabled } : x)) }));
      messageApi.success(quickNote(p, fields));
      onChange?.();
      return true;
    } catch {
      messageApi.error('Hálózati hiba történt.');
      return 'Hálózati hiba történt.';
    } finally {
      setBusyKey('');
    }
  };
  const remove = (p) => modal.confirm({
    title: `Törlöd: ${p.name}?`,
    content: 'A képei és az előrendelései is törlődnek. Ha csak most nem árulod, inkább rejtsd el.',
    okText: 'Törlés', okButtonProps: { danger: true }, cancelText: 'Mégse',
    onOk: async () => { if (await post('DELETE_PRODUCT', { id: p.id })) { messageApi.success('Termék törölve.'); load(); onChange?.(); } },
  });
  const copyLink = async (p) => {
    const url = `${origin}${links.get(p.id)}`;
    try { await navigator.clipboard.writeText(url); messageApi.success('Kimásoltuk a linket.'); } catch { messageApi.info({ content: url, duration: 10 }); }
  };
  const menuFor = (p) => ({
    items: [
      ...(p.shopEnabled ? [
        { key: 'open', icon: <ExportOutlined />, label: 'Megnyitás a webshopban', disabled: !p.isOpen, onClick: ({ domEvent }) => { domEvent.stopPropagation(); window.open(links.get(p.id), '_blank', 'noopener'); } },
        { key: 'copy', icon: <LinkOutlined />, label: 'Link másolása', onClick: ({ domEvent }) => { domEvent.stopPropagation(); copyLink(p); } },
      ] : []),
      { type: 'divider' },
      { key: 'del', icon: <DeleteOutlined />, label: 'Törlés', danger: true, onClick: ({ domEvent }) => { domEvent.stopPropagation(); remove(p); } },
    ],
  });
  const more = (p) => (
    <span onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      <Dropdown menu={menuFor(p)} trigger={['click']} placement="bottomRight">
        <Button type="text" icon={<MoreOutlined style={{ fontSize: 18 }} />} aria-label={`${p.name}: további műveletek`} style={{ width: 44, height: 44 }} data-termek-menu />
      </Dropdown>
    </span>
  );
  const thumb = (p, big) => <span className={`${s.thumb} ${big ? s.thumbLg : ''}`}>{p.images?.[0] ? <img src={p.images[0]} alt="" /> : <PictureOutlined aria-hidden="true" />}</span>;
  const toggle = (p, field, label) => (
    <span className={s.switchCell} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      <Switch checked={!!p[field]} loading={busyKey === `${field}:${p.id}`} disabled={!!busyKey && busyKey.endsWith(p.id)} onChange={(v) => quick(p, { [field]: v })} aria-label={`${p.name}: ${label}`} data-gyors-kapcsolo={field} />
    </span>
  );
  const stockCell = (p) => <QuickStock p={p} busy={busyKey === `stock:${p.id}`} onSave={quick} />;

  const columns = [
    { title: 'Termék', key: 'n', render: (_, p) => <div className={s.nameCell}>{thumb(p)}<div className={s.cellStack}><span className={s.strong}>{p.name}</span><span className={s.muted}>{p.category}</span></div></div> },
    { title: 'Látszik', key: 'vis', width: 92, render: (_, p) => toggle(p, 'isOpen', 'látszik a webshopban') },
    { title: 'Online fizetés', key: 'shop', width: 124, render: (_, p) => toggle(p, 'shopEnabled', 'online fizetés') },
    { title: 'Típus', key: 'k', width: 110, render: (_, p) => <span>{p.kind === 'preorder' ? 'Előrendelés' : 'Készletről'}</span> },
    { title: 'Készlet', key: 'q', width: 250, render: (_, p) => stockCell(p) },
    { title: 'Ár', key: 'p', width: 110, align: 'right', render: (_, p) => <span className={s.money}>{p.price ? formatPrice(p.price) : '—'}</span> },
    { title: <span className="sr-only">Műveletek</span>, key: 'a', width: 60, align: 'right', render: (_, p) => more(p) },
  ];

  const committedNow = editing?.id ? committed.get(editing.id) || 0 : 0;
  const reservedNow = editing?.reservedStock || 0;
  const sellable = blank(stockValue) ? null : Math.max(0, Number(stockValue) - reservedNow - committedNow);
  const hasShipping = !!(initial && (initial.weightGrams || initial.dimensions?.lengthCm));
  const drawerSize = screens.xl ? 1080 : '100%';

  return (
    <div data-webshop-termekek>
      {contextHolder}{modalHolder}
      <div className={s.filters}>
        <div className={s.seg} role="group" aria-label="Termékek szűrése">
          {FILTERS.map(f => {
            const n = base.filter(f.test).length;
            return <button key={f.key} type="button" className={s.segItem} aria-pressed={filter === f.key} onClick={() => setFilter(f.key)} data-termek-nezet={f.key}>{f.label}{data && <small>{n}</small>}</button>;
          })}
        </div>
      </div>
      <div className={s.toolbar}>
        <Input allowClear size="large" placeholder="Keresés a termékek között" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Keresés a termékek között" />
        {games.length > 1 && <Select size="large" value={game} onChange={setGame} options={[{ value: '', label: 'Minden játék' }, ...games.map(g => ({ value: g, label: g }))]} style={{ width: isPhone ? '100%' : 200 }} aria-label="Játék" />}
        <Button type="primary" size="large" block={isPhone} icon={<PlusOutlined />} onClick={() => openEditor({})} disabled={games.length === 0} data-webshop-uj-termek>Új termék</Button>
      </div>

      {error && !data && <div className={s.alert}><span>{error}</span><Button onClick={load}>Újra</Button></div>}
      {!error && !data && <div className={s.skel} aria-busy="true" aria-label="Betöltés">{[0, 1, 2, 3].map(i => <div key={i} className={s.skelRow}><i style={{ width: 44, height: 44, borderRadius: 8 }} /><i style={{ width: '30%' }} /><i style={{ width: 90, marginLeft: 'auto' }} /><i style={{ width: 70 }} /></div>)}</div>}
      {data && rows.length === 0 && (
        <div className={s.empty} data-webshop-ures>
          {products.length === 0
            ? <><b>Még nincs termék</b>Az „Új termék” gombbal vehetsz fel egyet: kép, név, ár, és már látszik is.</>
            : <><b>Nincs a szűrésnek megfelelő termék</b>Próbálj másik szűrést, vagy töröld a keresést.<Button onClick={() => { setFilter('all'); setQ(''); setGame(''); }}>Szűrők törlése</Button></>}
        </div>
      )}
      {data && rows.length > 0 && (isPhone ? (
        <div className={s.cards}>
          {rows.map(p => (
            <div key={p.id} role="button" tabIndex={0} className={s.card} onClick={() => openEditor(p)} onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openEditor(p); } }} data-webshop-termek={p.id}>
              <div className={s.nameCell}>{thumb(p, true)}<div className={s.cellStack} style={{ flex: 1 }}><span className={s.strong} style={{ whiteSpace: 'normal' }}>{p.name}</span><span className={s.muted}>{p.category} · {p.kind === 'preorder' ? 'Előrendelés' : 'Készletről'}</span></div>{more(p)}</div>
              <div className={s.cardRow}>{stockCell(p)}<span className={s.money}>{p.price ? formatPrice(p.price) : '—'}</span></div>
              <div className={s.quickRow}>
                <span>{toggle(p, 'isOpen', 'látszik a webshopban')}Látszik</span>
                <span>{toggle(p, 'shopEnabled', 'online fizetés')}Online fizetés</span>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className={s.tableWrap}>
          <Table rowKey="id" columns={columns} dataSource={rows} pagination={rows.length > 50 ? { pageSize: 50, showSizeChanger: false } : false} tableLayout="fixed" onRow={(p) => ({ onClick: () => openEditor(p), onKeyDown: (e) => { if (e.key === 'Enter' && e.target === e.currentTarget) openEditor(p); }, tabIndex: 0, 'data-webshop-termek': p.id })} />
        </div>
      ))}

      <Drawer
        open={editing !== null}
        onClose={requestClose}
        title={editing?.id ? editing.name : 'Új termék'}
        size={drawerSize}
        destroyOnHidden
        rootClassName={s.scope}
        footer={
          <div className={s.saveBar} data-tiszta={!dirty && !!editing?.id} data-mentes-sav>
            <span>{dirty ? 'Nem mentett változtatások' : editing?.id ? 'Minden mentve' : 'Új termék, még nincs mentve'}</span>
            <span className="flex gap-2" style={{ fontWeight: 400 }}>
              {(dirty || !editing?.id) ? <Button size="large" onClick={discard} data-termek-elvetes>Elvetés</Button> : <Button size="large" onClick={closeEditor}>Bezárás</Button>}
              <Button type="primary" size="large" loading={saving} disabled={!dirty && !!editing?.id} onClick={() => form.submit()} data-termek-mentes>Mentés</Button>
            </span>
          </div>
        }
      >
        <Form form={form} layout="vertical" onFinish={save} onValuesChange={() => setDirty(true)} requiredMark={false} scrollToFirstError data-termek-szerkeszto>
          <div className={s.editor}>
            <div className={s.col}>
              <section className={s.panel}>
                <h4>Alapadatok</h4>
                <Form.Item name="name" label="Név" rules={[{ required: true, whitespace: true, message: 'Add meg a termék nevét.' }]}>
                  <Input size="large" maxLength={PRODUCT_NAME_MAX} placeholder="Pl. Prismatic Evolutions Elite Trainer Box" />
                </Form.Item>
                <Form.Item name="description" label="Leírás" extra="Mi van benne, mire figyeljen a vevő.">
                  <Input.TextArea rows={5} maxLength={PRODUCT_DESC_MAX} showCount style={{ fontSize: 16, lineHeight: 1.6, maxWidth: '68ch' }} />
                </Form.Item>
              </section>
              <section className={s.panel} style={{ paddingBottom: 18 }}>
                <h4>Képek</h4>
                <Form.Item name="images" valuePropName="value" noStyle><ProductImagesField /></Form.Item>
              </section>
              <section className={s.panel}>
                <h4>Árazás és készlet</h4>
                <div className={s.pair}>
                  <Form.Item name="price" label="Ár" dependencies={['shopEnabled']} rules={[({ getFieldValue }) => ({ validator: (_, v) => (!getFieldValue('shopEnabled') || (Number.isInteger(v) && v > 0) ? Promise.resolve() : Promise.reject(new Error('Online fizetéshez add meg az árat.'))) })]}>
                    <InputNumber size="large" min={0} max={PRODUCT_PRICE_MAX} precision={0} suffix="Ft" style={{ width: '100%' }} inputMode="numeric" />
                  </Form.Item>
                  <Form.Item name="stock" label="Teljes készlet" extra="Üresen hagyva nincs felső határ.">
                    <InputNumber size="large" min={0} max={PRODUCT_STOCK_MAX} precision={0} suffix="db" style={{ width: '100%' }} inputMode="numeric" />
                  </Form.Item>
                </div>
                {editing?.id && (reservedNow > 0 || committedNow > 0 || sellable !== null) && (
                  <div className={s.stockFacts} data-keszlet-osszesito>
                    {reservedNow > 0 && <span>Fizetés alatt: <b>{reservedNow} db</b></span>}
                    {committedNow > 0 && <span>Előrendelve: <b>{committedNow} db</b></span>}
                    <span>Azonnal eladható: <b>{sellable === null ? 'nincs korlát' : `${sellable} db`}</b></span>
                  </div>
                )}
                <Form.Item name="perPersonLimit" label="Egy vevő legfeljebb" extra="Üresen hagyva nincs korlát.">
                  <InputNumber size="large" min={0} max={PRODUCT_LIMIT_MAX} precision={0} suffix="db" style={{ width: isPhone ? '100%' : 180 }} inputMode="numeric" />
                </Form.Item>
              </section>
            </div>

            <div className={s.col}>
              <section className={s.panel}>
                <h4>Megjelenés és értékesítés</h4>
                <div className={s.switchRow}>
                  <span><b>Aktív</b><small>Kikapcsolva senki nem látja és nem rendelheti meg, de nem vész el.</small></span>
                  <Form.Item name="isOpen" valuePropName="checked" noStyle><Switch aria-label="Aktív" data-termek-aktiv /></Form.Item>
                </div>
                <div className={s.switchRow}>
                  <span><b>Online fizetés</b><small>{shopEnabled ? 'A webshopban kosárba tehető, és kártyával fizetik ki.' : 'Csak előrendelni lehet, a vevő átvételkor fizet.'}</small></span>
                  <Form.Item name="shopEnabled" valuePropName="checked" noStyle><Switch aria-label="Online fizetés" data-termek-webshop /></Form.Item>
                </div>
                <Form.Item name="kind" label="Típus" style={{ marginTop: 4 }}>
                  <Segmented block options={KINDS} data-termek-tipus />
                </Form.Item>
                {kind === 'preorder' && (
                  <Form.Item name="releaseDate" label="Mikor érkezik?" extra="Ahogy a vevő látja, pl. 2027. január 17.">
                    <Input size="large" maxLength={PRODUCT_RELEASE_MAX} />
                  </Form.Item>
                )}
              </section>
              <section className={s.panel}>
                <h4>Kategória és boltok</h4>
                <Form.Item name="category" label="Játék" rules={[{ required: true, message: 'Válassz játékot.' }]}>
                  <Select size="large" options={games.map(g => ({ value: g, label: g }))} placeholder="Válassz" data-termek-jatek />
                </Form.Item>
                <Form.Item name="stores" label="Hol vehető át?" rules={[{ required: true, type: 'array', min: 1, message: 'Legalább egy boltot jelölj be.' }]}>
                  <Checkbox.Group className="flex flex-col gap-2" options={PREORDER_STORES.map(id => ({ value: id, label: storeLabel(id) }))} />
                </Form.Item>
              </section>
              <section className={s.panel} style={{ padding: '6px 6px 2px' }}>
                <Collapse ghost defaultActiveKey={hasShipping ? ['ship'] : []} items={[{
                  key: 'ship',
                  forceRender: true,
                  label: <b style={{ color: 'var(--sa-text)', fontSize: 15 }}>Szállítási adatok</b>,
                  children: (
                    <div data-szallitasi-adatok>
                      <p className={s.muted} style={{ margin: '0 0 12px' }}>Csak a csomagküldéshez kell, bolti átvételnél hagyd üresen.</p>
                      <Form.Item name="weightGrams" label="Súly csomagolva">
                        <InputNumber size="large" min={1} max={100000} precision={0} suffix="g" style={{ width: '100%' }} inputMode="numeric" />
                      </Form.Item>
                      <div className={s.trio}>
                        <Form.Item name={['dimensions', 'lengthCm']} label="Hossz"><InputNumber size="large" min={1} max={300} precision={0} suffix="cm" style={{ width: '100%' }} /></Form.Item>
                        <Form.Item name={['dimensions', 'widthCm']} label="Szélesség"><InputNumber size="large" min={1} max={300} precision={0} suffix="cm" style={{ width: '100%' }} /></Form.Item>
                        <Form.Item name={['dimensions', 'heightCm']} label="Magasság"><InputNumber size="large" min={1} max={300} precision={0} suffix="cm" style={{ width: '100%' }} /></Form.Item>
                      </div>
                    </div>
                  ),
                }]} />
              </section>
            </div>
          </div>
        </Form>
      </Drawer>
    </div>
  );
}
