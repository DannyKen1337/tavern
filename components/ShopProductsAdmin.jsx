"use client";
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Checkbox, Collapse, Drawer, Dropdown, Form, Grid, Input, InputNumber, Modal, Segmented, Select, Switch, message } from 'antd';
import { PlusOutlined, MoreOutlined, LinkOutlined, EyeOutlined, DeleteOutlined } from '@ant-design/icons';
import ProductImagesField from '@/components/ProductImagesField';
import { getGameColor } from '@/lib/gameConfig';
import { formatPrice, PRODUCT_NAME_MAX, PRODUCT_DESC_MAX, PRODUCT_RELEASE_MAX, PRODUCT_STOCK_MAX, PRODUCT_LIMIT_MAX, PRODUCT_PRICE_MAX, PREORDER_STORES, storeLabel } from '@/lib/preorders';
import { LOW_STOCK } from '@/lib/shop/catalogView';
import { withSlugs } from '@/lib/shop/slug';
import { toast } from '@/lib/toast';
import s from './WebshopAdmin.module.css';

const SHOWN = [{ value: 'all', label: 'Mind' }, { value: 'open', label: 'Látszik' }, { value: 'closed', label: 'Rejtett' }, { value: 'low', label: 'Fogyóban' }];
const KINDS = [{ value: 'stock', label: 'Raktáron van' }, { value: 'preorder', label: 'Előrendelés' }];

const freeOf = (p, preorders) => (Number.isInteger(p.stock) ? Math.max(0, p.stock - (p.reservedStock || 0) - preorders) : null);
function stockInfo(free) {
  if (free === null) return ['none', 'Nincs darabszám'];
  if (free === 0) return ['out', 'Elfogyott'];
  if (free <= LOW_STOCK) return ['low', `Már csak ${free} db`];
  return ['ok', `${free} db`];
}

export default function ShopProductsAdmin({ onChange }) {
  const isPhone = !Grid.useBreakpoint().md;
  const [messageApi, contextHolder] = message.useMessage();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [game, setGame] = useState('');
  const [shown, setShown] = useState('all');
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [form] = Form.useForm();
  const kind = Form.useWatch('kind', form);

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
  const products = useMemo(() => (data?.products || []).filter(p => p.shopEnabled).map(p => ({ ...p, free: freeOf(p, committed.get(p.id) || 0) })), [data, committed]);
  const links = useMemo(() => new Map(withSlugs(products.map(p => ({ id: p.id, name: p.name, category: p.category }))).map(x => [x.id, x.href])), [products]);

  if (error && !data) return <div className={`${s.notice} ${s.bad}`}>{error}</div>;
  if (!data) return <div className={s.list}><div className={s.empty}>Betöltés…</div></div>;

  const games = data.games || [];
  const text = q.trim().toLowerCase();
  const rows = products
    .filter(p => (!game || p.category === game) && (!text || p.name.toLowerCase().includes(text)))
    .filter(p => shown === 'all' || (shown === 'open' ? p.isOpen : shown === 'closed' ? !p.isOpen : p.free !== null && p.free <= LOW_STOCK))
    .sort((a, b) => Number(b.isOpen) - Number(a.isOpen) || a.name.localeCompare(b.name, 'hu'));
  const lowCount = products.filter(p => p.isOpen && p.free !== null && p.free <= LOW_STOCK).length;
  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  const openEditor = (p) => {
    setEditing(p);
    const allStores = !p.stores?.length;
    form.resetFields();
    form.setFieldsValue({
      images: p.images || [], name: p.name || '', category: p.category ?? (game || (games.length === 1 ? games[0] : undefined)), price: p.price ?? null, description: p.description || '',
      kind: p.kind || 'stock', releaseDate: p.releaseDate || '', stock: p.stock ?? null, perPersonLimit: p.perPersonLimit || null,
      stores: allStores ? PREORDER_STORES : p.stores, isOpen: p.id ? !!p.isOpen : true,
      weightGrams: p.weightGrams ?? null, dimensions: p.dimensions || { lengthCm: null, widthCm: null, heightCm: null },
    });
  };

  const save = async (v) => {
    setSaving(true);
    const stores = v.stores?.length === PREORDER_STORES.length ? [] : v.stores || [];
    const ok = await post('SAVE_PRODUCT', {
      ...v, id: editing?.id, stores, shopEnabled: true, perPersonLimit: v.perPersonLimit || 0,
      releaseDate: v.kind === 'preorder' ? v.releaseDate || '' : '', stripeUrl: editing?.stripeUrl || '',
    });
    setSaving(false);
    if (!ok) return;
    toast(editing?.id ? 'Mentve.' : v.isOpen ? 'A termék felkerült a webshopba.' : 'A termék elmentve, rejtve.');
    setEditing(null);
    load();
    onChange?.();
  };

  const setOpen = async (p, isOpen) => {
    if (!(await post('SET_PRODUCT_OPEN', { id: p.id, isOpen }))) return;
    toast(isOpen ? `${p.name}: látszik a webshopban.` : `${p.name}: elrejtve.`);
    load();
    onChange?.();
  };

  const remove = (p) => Modal.confirm({
    title: `Törlöd: ${p.name}?`,
    content: 'A képei is törlődnek. Ha csak ideiglenesen nem árulod, inkább rejtsd el.',
    okText: 'Törlés', okButtonProps: { danger: true }, cancelText: 'Mégse',
    onOk: async () => { if (await post('DELETE_PRODUCT', { id: p.id })) { toast('Termék törölve.'); load(); onChange?.(); } },
  });

  const copy = async (p) => {
    const url = `${origin}${links.get(p.id)}`;
    try { await navigator.clipboard.writeText(url); toast('Kimásoltuk a linket.'); } catch { messageApi.info({ content: url, duration: 10 }); }
  };

  return (
    <div data-webshop-termekek>
      {contextHolder}
      {lowCount > 0 && shown !== 'low' && <button type="button" className={s.notice} onClick={() => setShown('low')} data-fogyoban>{lowCount} termékből már csak kevés van, vagy elfogyott.<em>Megnézem</em></button>}
      <div className={s.toolbar}>
        <Input allowClear size="large" placeholder="Keresés a termékek között" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Keresés a termékek között" />
        {games.length > 1 && <Select size="large" value={game} onChange={setGame} options={[{ value: '', label: 'Minden játék' }, ...games.map(g => ({ value: g, label: g }))]} style={{ minWidth: 180 }} aria-label="Játék" />}
        <Button type="primary" size="large" icon={<PlusOutlined />} onClick={() => openEditor({})} disabled={games.length === 0} style={{ color: '#120d0e', fontWeight: 800 }} data-webshop-uj-termek>Új termék</Button>
      </div>
      <div className={s.views} role="group" aria-label="Melyik termékek látszanak">
        {SHOWN.map(o => <button key={o.value} type="button" className={s.view} aria-pressed={shown === o.value} onClick={() => setShown(o.value)} data-termek-nezet={o.value}>{o.label}</button>)}
      </div>

      {rows.length === 0 ? (
        <div className={s.list}><div className={s.empty} data-webshop-ures>
          {products.length === 0
            ? <><b>Még nincs termék a webshopban</b>Az „Új termék” gombbal vehetsz fel egyet: kép, név, ár, és már látszik is.</>
            : <><b>Nincs ilyen termék</b>Próbálj másik szűrést.</>}
        </div></div>
      ) : (
        <div className={s.list}>
          {rows.map(p => {
            const [level, label] = stockInfo(p.free);
            const menu = [
              { key: 'open', icon: <EyeOutlined />, label: 'Megnyitás a webshopban', disabled: !p.isOpen, onClick: () => window.open(links.get(p.id), '_blank', 'noopener') },
              { key: 'copy', icon: <LinkOutlined />, label: 'Link másolása', onClick: () => copy(p) },
              { type: 'divider' },
              { key: 'del', icon: <DeleteOutlined />, label: 'Törlés', danger: true, onClick: () => remove(p) },
            ];
            return (
              <div key={p.id} role="button" tabIndex={0} className={`${s.item} ${s.product} ${p.isOpen ? '' : s.hidden}`} onClick={() => openEditor(p)} onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openEditor(p); } }} data-webshop-termek={p.id}>
                <span className={s.thumb}>{p.images?.[0] ? <img src={p.images[0]} alt="" /> : <i style={{ background: getGameColor({ category: p.category }) }} />}</span>
                <span className={s.itemMain}>
                  <span className={s.itemTitle}>{p.name}</span>
                  <span className={s.itemSub}>{p.category} · {p.kind === 'preorder' ? 'Előrendelés' : 'Raktáron'} · {p.stores?.length ? p.stores.map(storeLabel).join(', ') : 'Minden bolt'}</span>
                  <span className={s.stock} data-szint={level}>{label}{p.reservedStock > 0 ? ` · ${p.reservedStock} db fizetés alatt` : ''}</span>
                </span>
                <span className={s.itemSide} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                  <span className={s.price}>{p.price ? formatPrice(p.price) : '—'}</span>
                  <label className="inline-flex items-center gap-2" style={{ color: '#c9bdb8', fontSize: 13, minHeight: 44 }}>
                    <Switch checked={p.isOpen} onChange={(v) => setOpen(p, v)} aria-label={`${p.name} látszik a webshopban`} data-webshop-lathato />
                    {p.isOpen ? 'Látszik' : 'Rejtett'}
                  </label>
                  <Dropdown menu={{ items: menu }} trigger={['click']} placement="bottomRight">
                    <Button type="text" icon={<MoreOutlined style={{ fontSize: 18 }} />} aria-label={`${p.name}: további műveletek`} style={{ width: 44, height: 44, color: '#c9bdb8' }} />
                  </Dropdown>
                </span>
              </div>
            );
          })}
        </div>
      )}

      <Drawer
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing?.id ? 'Termék szerkesztése' : 'Új termék'}
        size={isPhone ? '100%' : 560}
        destroyOnHidden
        footer={<div className="flex justify-end gap-2"><Button size="large" onClick={() => setEditing(null)}>Mégse</Button><Button type="primary" size="large" loading={saving} onClick={() => form.submit()} style={{ color: '#120d0e', fontWeight: 800 }} data-termek-mentes>Mentés</Button></div>}
      >
        <Form form={form} layout="vertical" onFinish={save} requiredMark={false} className={s.form} data-termek-szerkeszto scrollToFirstError>
          <h4>A termék</h4>
          <Form.Item name="images" valuePropName="value"><ProductImagesField /></Form.Item>
          <Form.Item name="name" label="Név" rules={[{ required: true, whitespace: true, message: 'Add meg a termék nevét.' }]}>
            <Input size="large" maxLength={PRODUCT_NAME_MAX} placeholder="Pl. Pokémon Prismatic Evolutions ETB" />
          </Form.Item>
          <div className={s.pair}>
            <Form.Item name="category" label="Játék" rules={[{ required: true, message: 'Válassz játékot.' }]}>
              <Select size="large" options={games.map(g => ({ value: g, label: g }))} placeholder="Válassz" />
            </Form.Item>
            <Form.Item name="price" label="Ár" rules={[{ required: true, message: 'Add meg az árat.' }, { type: 'number', min: 1, message: 'Az ár legyen több 0 Ft-nál.' }]}>
              <InputNumber size="large" min={1} max={PRODUCT_PRICE_MAX} precision={0} suffix="Ft" style={{ width: '100%' }} inputMode="numeric" />
            </Form.Item>
          </div>
          <Form.Item name="description" label="Leírás" extra="Mi van benne, mire figyeljen a vevő. Nem kötelező.">
            <Input.TextArea rows={3} maxLength={PRODUCT_DESC_MAX} showCount />
          </Form.Item>

          <hr />
          <h4>Készlet</h4>
          <Form.Item name="kind" label="Hogyan árulod?">
            <Segmented block size="large" options={KINDS} data-termek-tipus />
          </Form.Item>
          {kind === 'preorder' && (
            <Form.Item name="releaseDate" label="Mikor érkezik?" extra="Ahogy a vevő látja, pl. 2027. január 17.">
              <Input size="large" maxLength={PRODUCT_RELEASE_MAX} />
            </Form.Item>
          )}
          <div className={s.pair}>
            <Form.Item name="stock" label={kind === 'preorder' ? 'Hány darabot rendelhetnek?' : 'Hány darab van?'} extra="Üresen hagyva nincs felső határ.">
              <InputNumber size="large" min={0} max={PRODUCT_STOCK_MAX} precision={0} suffix="db" style={{ width: '100%' }} inputMode="numeric" />
            </Form.Item>
            <Form.Item name="perPersonLimit" label="Egy vevő legfeljebb" extra="Üresen hagyva nincs korlát.">
              <InputNumber size="large" min={0} max={PRODUCT_LIMIT_MAX} precision={0} suffix="db" style={{ width: '100%' }} inputMode="numeric" />
            </Form.Item>
          </div>

          <hr />
          <h4>Átvétel és megjelenés</h4>
          <Form.Item name="stores" label="Melyik boltban vehető át?" rules={[{ required: true, type: 'array', min: 1, message: 'Legalább egy boltot jelölj be.' }]}>
            <Checkbox.Group options={PREORDER_STORES.map(id => ({ value: id, label: storeLabel(id) }))} />
          </Form.Item>
          <Form.Item name="isOpen" label="Látszik a webshopban" valuePropName="checked" extra="Kikapcsolva senki nem látja és nem veheti meg, de nem vész el.">
            <Switch data-termek-aktiv />
          </Form.Item>

          <Collapse ghost items={[{
            key: 'ship',
            label: <span style={{ color: '#c9bdb8' }}>Szállítási adatok (csak a csomagküldéshez kell)</span>,
            children: (
              <div data-szallitasi-adatok>
                <Form.Item name="weightGrams" label="Súly csomagolva">
                  <InputNumber size="large" min={1} max={100000} precision={0} suffix="g" style={{ width: '100%' }} />
                </Form.Item>
                <div className={s.trio}>
                  <Form.Item name={['dimensions', 'lengthCm']} label="Hossz"><InputNumber size="large" min={1} max={300} precision={0} suffix="cm" style={{ width: '100%' }} /></Form.Item>
                  <Form.Item name={['dimensions', 'widthCm']} label="Szélesség"><InputNumber size="large" min={1} max={300} precision={0} suffix="cm" style={{ width: '100%' }} /></Form.Item>
                  <Form.Item name={['dimensions', 'heightCm']} label="Magasság"><InputNumber size="large" min={1} max={300} precision={0} suffix="cm" style={{ width: '100%' }} /></Form.Item>
                </div>
              </div>
            ),
          }]} />
        </Form>
      </Drawer>
    </div>
  );
}
