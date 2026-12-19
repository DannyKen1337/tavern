"use client";
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ConfigProvider, Button, Modal, Form, Input, InputNumber, Select, Segmented, Switch, Tag, Popconfirm, Typography, message, Empty } from 'antd';
import { PlusOutlined, RightOutlined, LinkOutlined, FileExcelOutlined, EditOutlined, DeleteOutlined, LockOutlined, UnlockOutlined, TeamOutlined, EyeOutlined, CloseOutlined, CreditCardOutlined, NotificationOutlined, ShopOutlined, UpOutlined } from '@ant-design/icons';
import { adminTheme } from '@/components/AdminPage';
import MessageModal from '@/components/MessageModal';
import PreorderOrders from '@/components/PreorderOrders';
import ArrivalNoticeModal from '@/components/ArrivalNoticeModal';
import ProductImagesField from '@/components/ProductImagesField';
import { getGameColor } from '@/lib/gameConfig';
import useLiveRefresh from '@/lib/useLiveRefresh';
import { preorderLink, preorderGameLink, formatPrice, PRODUCT_NAME_MAX, PRODUCT_DESC_MAX, PRODUCT_RELEASE_MAX, PRODUCT_STOCK_MAX, PRODUCT_LIMIT_MAX, PRODUCT_PRICE_MAX, STRIPE_URL_MAX, normalizeStripeUrl, PREORDER_STORES, storeLabel, preorderStoreLink } from '@/lib/preorders';
import { toast } from '@/lib/toast';
import { withSlugs } from '@/lib/shop/slug';

const { Title, Text } = Typography;

const panel = 'bg-[#191314] p-4 rounded-xl border border-[#2a2022]';
const sideBtn = { color: '#E0D6C8', borderColor: '#2a2022', background: '#2a2022' };
const formatHu = (d) => (d ? new Date(d).toLocaleString('hu-HU', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
const STATUS_OPTIONS = [{ value: 'all', label: 'Mind' }, { value: 'open', label: 'Nyitott' }, { value: 'closed', label: 'Lezárt' }];
const SHOP_STATUS_OPTIONS = [{ value: 'all', label: 'Mind' }, { value: 'open', label: 'Látszik' }, { value: 'closed', label: 'Rejtett' }];

// Előrendelések kezelése: termékek játékonként, a beérkezett jelentkezések és Excel export
export default function PreorderAdmin({ shopOnly = false }) {
  const [messageApi, contextHolder] = message.useMessage();
  const [data, setData] = useState(null);
  const [messageTo, setMessageTo] = useState(null); // üzenet egy előrendelőnek (MessageModal)
  const [error, setError] = useState('');
  const [status, setStatus] = useState('all');
  const [gameFilter, setGameFilter] = useState([]);
  const [listOf, setListOf] = useState(null); // az előrendelők ablaka: { productId } vagy { game }
  // productId => a termék kártyája ki van-e nyitva; alapból a nyitott előrendelések nyitva, a lezártak összecsukva (a felhasználó kérése)
  const [cardOpen, setCardOpen] = useState({});
  // játék => a játék termékei látszanak-e; alapból összecsukva, ha a játékban csak lezárt előrendelés van (a felhasználó kérése)
  const [gameShown, setGameShown] = useState({});
  const [editing, setEditing] = useState(null); // null: zárva; {}: új termék; {id,...}: szerkesztés
  const [saving, setSaving] = useState(false);
  const [arrival, setArrival] = useState(null); // a „Megérkezett” értesítő termékének azonosítója
  const [form] = Form.useForm();

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/admin-preorders', { cache: 'no-store' });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json || json.error) { setError((json && json.error) || 'Az adatok nem tölthetők be.'); return; }
      setError('');
      setData(json);
    } catch {
      setError('Hálózati hiba történt.');
    }
  }, []);

  // Az első betöltés külső rendszerből (API) szinkronizál, ezért effektben fut
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);
  // Az új jelentkezések oldalfrissítés nélkül is megjelennek
  useLiveRefresh(load, 10000);

  const post = async (actionType, payload) => {
    try {
      const res = await fetch('/api/admin-preorders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ actionType, payload }) });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json || json.error) { messageApi.error((json && json.error) || 'A művelet nem sikerült.'); return null; }
      return json;
    } catch {
      messageApi.error('Hálózati hiba történt.');
      return null;
    }
  };

  const ordersByProduct = useMemo(() => {
    const map = new Map();
    (data?.preorders || []).forEach(o => { if (!map.has(o.productId)) map.set(o.productId, []); map.get(o.productId).push(o); });
    return map;
  }, [data]);

  const shopLinks = useMemo(() => new Map(withSlugs((data?.products || []).filter(p => p.isOpen && p.shopEnabled && p.price > 0).map(p => ({ id: p.id, name: p.name, category: p.category }))).map(x => [x.id, x.href])), [data]);
  const shopHref = (p) => shopLinks.get(p.id) || withSlugs([{ id: p.id, name: p.name, category: p.category }])[0].href;

  const copy = async (text, okText = 'Kimásoltuk a linket.') => {
    try { await navigator.clipboard.writeText(text); toast(okText); }
    catch { messageApi.info({ content: text, duration: 10 }); }
  };

  const openEditor = (product) => {
    setEditing(product);
    form.setFieldsValue({ category: product.category, name: product.name || '', releaseDate: product.releaseDate || '', description: product.description || '', stock: product.stock ?? null, perPersonLimit: product.perPersonLimit ?? null, price: product.price ?? null, stripeUrl: product.stripeUrl || '', stores: product.stores || [], images: product.images || [], kind: product.kind || 'preorder', shopEnabled: !!product.shopEnabled, isOpen: product.id ? !!product.isOpen : true, weightGrams: product.weightGrams ?? null, dimensions: product.dimensions || { lengthCm: null, widthCm: null, heightCm: null } });
  };

  const save = async (values) => {
    setSaving(true);
    const ok = await post('SAVE_PRODUCT', { ...values, id: editing?.id });
    setSaving(false);
    if (!ok) return;
    messageApi.success(editing?.id ? 'Termék mentve.' : shopOnly ? 'Termék felvéve.' : 'Termék felvéve, az előrendelés nyitott.');
    setEditing(null);
    form.resetFields();
    load();
  };

  const setOpen = async (p, isOpen) => {
    if (!(await post('SET_PRODUCT_OPEN', { id: p.id, isOpen }))) return;
    messageApi.success(shopOnly ? (isOpen ? 'A termék megjelenik a boltban.' : 'A termék el van rejtve a boltból.') : isOpen ? 'Előrendelés megnyitva.' : 'Előrendelés lezárva. A jelentkezések megmaradnak.');
    setCardOpen(c => ({ ...c, [p.id]: true })); // az épp lezárt kártya nyitva marad; a következő betöltéskor már összecsukva jön
    load();
  };

  const removeProduct = async (p) => {
    if (!(await post('DELETE_PRODUCT', { id: p.id }))) return;
    messageApi.success('Termék törölve.');
    load();
  };

  const setHandedOver = async (o, handedOver) => {
    if (!(await post('SET_PREORDER_HANDED_OVER', { id: o.id, handedOver }))) return;
    messageApi.success(handedOver ? `Átadva: ${o.name}` : 'Átadás visszavonva.');
    load();
  };

  const setPaid = async (o, paid) => {
    if (!(await post('SET_PREORDER_PAID', { id: o.id, paid }))) return;
    messageApi.success(paid ? `Fizetve: ${o.name}` : 'Fizetés visszavonva.');
    load();
  };

  const removeOrder = async (o) => {
    if (!(await post('DELETE_PREORDER', { id: o.id }))) return;
    messageApi.success('Jelentkezés törölve.');
    load();
  };

  if (error && !data) return <div className={panel}><Text style={{ color: '#ff7875' }}>{error}</Text></div>;
  if (!data) return <div className={panel}><Text style={{ color: '#baaaac' }}>Betöltés...</Text></div>;

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const products = shopOnly ? data.products.filter(p => p.shopEnabled) : data.products;
  const games = data.games.filter(g => (gameFilter.length === 0 || gameFilter.includes(g)) && (!shopOnly || products.some(p => p.category === g)));
  const matchesStatus = (p) => status === 'all' || (status === 'open' ? p.isOpen : !p.isOpen);
  const openCount = products.filter(p => p.isOpen).length;

  const productById = new Map(data.products.map(p => [p.id, p]));
  // az ablak sorai: egy termék, vagy egy játék (a szűrésnek megfelelő) összes terméke
  const listProducts = !listOf ? [] : listOf.productId ? [productById.get(listOf.productId)].filter(Boolean) : products.filter(p => p.category === listOf.game && matchesStatus(p));
  const orderActions = {
    paid: setPaid,
    handed: setHandedOver,
    remove: removeOrder,
    message: (o) => setMessageTo({ kind: 'preorder', refId: o.id, name: o.name, context: `Előrendelés: ${productById.get(o.productId)?.name || ''}` }),
  };

  const renderShopProduct = (p) => {
    const orders = ordersByProduct.get(p.id) || [];
    const reserved = p.reservedStock || 0;
    const free = p.stock === null ? null : Math.max(0, p.stock - reserved - orders.reduce((n, o) => n + (o.quantity || 0), 0));
    return (
      <div key={p.id} className="rounded-xl border p-3 sm:p-4 bg-[#2a2022] flex flex-col gap-3" style={{ borderColor: '#3a2d30', opacity: p.isOpen ? 1 : 0.8 }} data-termek-kartya={p.id} data-webshop-termek>
        <div className="flex gap-3 items-start">
          <div className="shrink-0 rounded-lg overflow-hidden grid place-items-center" style={{ width: 72, height: 72, background: '#1d1617', border: '1px solid #3a2d30' }}>
            {p.images?.[0]
              ? <img src={p.images[0]} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain', padding: 4 }} />
              : <span style={{ width: 14, height: 14, borderRadius: '50%', background: getGameColor({ category: p.category }) }} />}
          </div>
          <div className="min-w-0 flex-1 flex flex-col gap-1">
            <div style={{ color: '#f3ece3', fontSize: 16, fontWeight: 800, overflowWrap: 'anywhere', lineHeight: 1.3 }}>{p.name}</div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Tag color={p.isOpen ? 'green' : 'default'} style={{ margin: 0 }}>{p.isOpen ? 'Látszik a boltban' : 'Rejtett'}</Tag>
              <Tag style={{ margin: 0 }}>{p.kind === 'stock' ? 'Készletről' : 'Előrendelés'}</Tag>
              {free === 0 && <Tag color="red" style={{ margin: 0 }}>Elfogyott</Tag>}
              {p.stores?.length > 0
                ? p.stores.map(id => <Tag key={id} icon={<ShopOutlined />} style={{ margin: 0 }}>{storeLabel(id)}</Tag>)
                : <Tag icon={<ShopOutlined />} style={{ margin: 0, color: '#9a8a8c' }}>Minden bolt</Tag>}
            </div>
            <div style={{ color: '#baaaac', fontSize: 13 }}>
              Készlet: <b style={{ color: '#E0D6C8' }}>{free === null ? 'korlátlan' : `${free} db szabad`}</b>
              {reserved > 0 && <> · <b style={{ color: '#f0b860' }}>{reserved} db fizetésre vár</b></>}
              {p.perPersonLimit ? <> · Limit: <b style={{ color: '#E0D6C8' }}>{p.perPersonLimit} db / fő</b></> : null}
              {orders.length > 0 && <> · {orders.length} előrendelő (Előrendelés oldal)</>}
            </div>
          </div>
          <div className="text-right shrink-0" style={{ color: '#E5B15D', fontSize: 18, fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>{p.price !== null ? formatPrice(p.price) : '—'}</div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="small" icon={<EditOutlined />} style={sideBtn} onClick={() => openEditor(p)}>Szerkesztés</Button>
          {p.isOpen
            ? <Button size="small" icon={<LockOutlined />} style={sideBtn} onClick={() => setOpen(p, false)} data-webshop-elrejt>Elrejtés</Button>
            : <Button size="small" icon={<UnlockOutlined />} style={sideBtn} onClick={() => setOpen(p, true)} data-webshop-megjelenit>Megjelenítés</Button>}
          <Button size="small" icon={<EyeOutlined />} style={sideBtn} href={shopHref(p)} target="_blank" rel="noopener" disabled={!p.isOpen}>Webshop oldala</Button>
          <Button size="small" icon={<LinkOutlined />} style={sideBtn} onClick={() => copy(`${origin}${shopHref(p)}`)}>Link másolása</Button>
          <Popconfirm title="Törlöd a terméket?" description={orders.length ? `A hozzá tartozó ${orders.length} előrendelés is törlődik.` : 'A képei is törlődnek.'} onConfirm={() => removeProduct(p)} okText="Törlés" cancelText="Mégse" okButtonProps={{ danger: true }}>
            <Button size="small" danger icon={<DeleteOutlined />}>Törlés</Button>
          </Popconfirm>
        </div>
      </div>
    );
  };

  const renderProduct = (p) => {
    const orders = ordersByProduct.get(p.id) || [];
    const total = orders.reduce((s, o) => s + (o.quantity || 0), 0);
    const soldOut = p.stock !== null && total >= p.stock;
    const handedCount = orders.filter(o => o.handedOverAt).length;
    const paidOrders = orders.filter(o => o.paidAt);
    const paidQty = paidOrders.reduce((s, o) => s + (o.quantity || 0), 0);
    // darabszám átvételi hely szerint (ha valaki már választott boltot; a régi sorok „nincs megadva”)
    const byStore = orders.some(o => o.pickupStore)
      ? [...orders.reduce((m, o) => m.set(o.pickupStore || '', (m.get(o.pickupStore || '') || 0) + (o.quantity || 0)), new Map())].sort((a, b) => (a[0] ? PREORDER_STORES.indexOf(a[0]) : 99) - (b[0] ? PREORDER_STORES.indexOf(b[0]) : 99))
      : [];
    const shown = cardOpen[p.id] ?? p.isOpen;
    // összecsukott (alapból a lezárt) termék: csak egy sor a névvel és az összesítővel, kattintásra kinyílik
    if (!shown) return (
      <div key={p.id} className="rounded-xl border px-4 py-2.5 bg-[#2a2022] flex flex-wrap items-center gap-x-3 gap-y-1" style={{ borderColor: '#2a2022', borderLeft: `5px solid ${getGameColor({ category: p.category })}`, opacity: 0.85 }} data-termek-kartya={p.id} data-osszecsukva>
        <button
          type="button"
          onClick={() => setCardOpen(c => ({ ...c, [p.id]: true }))}
          aria-expanded={false}
          title="A termék részleteinek és gombjainak megjelenítése"
          className="bg-transparent border-none p-0 cursor-pointer text-left flex items-center gap-2 hover:underline min-h-[32px]"
          style={{ color: '#E0D6C8', fontSize: 16, fontWeight: 'bold', overflowWrap: 'anywhere', textUnderlineOffset: 4 }}
        >
          <RightOutlined style={{ fontSize: 11, color: '#9a8a8c' }} />
          {p.name}
        </button>
        <Tag color={p.isOpen ? 'green' : 'default'} style={{ margin: 0 }}>{p.isOpen ? 'Nyitott' : 'Lezárva'}</Tag>
        {p.stores?.length > 0 && p.stores.map(id => <Tag key={id} icon={<ShopOutlined />} style={{ margin: 0 }} data-termek-bolt={id}>{storeLabel(id)}</Tag>)}
        <span style={{ color: '#9a8a8c', fontSize: 13 }}>{orders.length} jelentkező · {total} db{orders.length > 0 ? ` · ${handedCount} / ${orders.length} átadva` : ''}</span>
      </div>
    );
    return (
      <div key={p.id} className="rounded-xl border p-4 bg-[#2a2022]" style={{ borderColor: '#2a2022', borderLeft: `5px solid ${getGameColor({ category: p.category })}`, opacity: p.isOpen ? 1 : 0.85 }} data-termek-kartya={p.id}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setListOf({ productId: p.id })}
                title="Jelentkezők megnyitása"
                className="bg-transparent border-none p-0 cursor-pointer text-left flex items-center gap-2 hover:underline"
                style={{ color: '#E0D6C8', fontSize: 17, fontWeight: 'bold', overflowWrap: 'anywhere', textUnderlineOffset: 4 }}
              >
                <RightOutlined style={{ fontSize: 11, color: '#9a8a8c' }} />
                {p.name}
              </button>
              <Tag color={p.isOpen ? 'green' : 'default'} style={{ margin: 0 }}>{p.isOpen ? 'Nyitott' : 'Lezárva'}</Tag>
              {soldOut && <Tag color="red" style={{ margin: 0 }}>{total > p.stock ? `Túlfoglalva (+${total - p.stock} db)` : 'Elfogyott'}</Tag>}
              {p.price !== null && <span style={{ color: '#E5B15D', fontWeight: 'bold' }}>{formatPrice(p.price)}</span>}
              {p.stores?.length > 0
                ? p.stores.map(id => <Tag key={id} icon={<ShopOutlined />} style={{ margin: 0 }} data-termek-bolt={id}>{storeLabel(id)}</Tag>)
                : <Tag icon={<ShopOutlined />} style={{ margin: 0, color: '#9a8a8c' }}>Minden bolt</Tag>}
              {p.arrivalNotice && <Tag color="gold" icon={<NotificationOutlined />} style={{ margin: 0 }} title={`${formatHu(p.arrivalNotice.at)} – ${p.arrivalNotice.by}`} data-ertesitve>Értesítve ({p.arrivalNotice.count} fő)</Tag>}
              {p.arrivalByStore && Object.entries(p.arrivalByStore).map(([id, n]) => <Tag key={id} color="gold" icon={<ShopOutlined />} style={{ margin: 0 }} title={`${formatHu(n.at)} – ${n.by}`} data-ertesitve-bolt={id}>Megérkezett: {storeLabel(id)} ({n.count} fő)</Tag>)}
              {p.stripeUrl && <Tag color="purple" icon={<CreditCardOutlined />} style={{ margin: 0 }} title={p.stripeUrl} data-stripe-cimke>Megveszem most gomb</Tag>}
            </div>
            <div style={{ color: '#9a8a8c', fontSize: 13, marginTop: 2 }}>
              {p.releaseDate ? `Megjelenés: ${p.releaseDate} · ` : ''}Felvette: {p.createdBy || '—'}, {formatHu(p.createdAt)}
            </div>
            <div style={{ color: '#baaaac', fontSize: 13, marginTop: 2 }}>
              Limit: <b style={{ color: '#E0D6C8' }}>{p.perPersonLimit ? `${p.perPersonLimit} db / fő` : 'korlátlan'}</b>
              {p.perPersonLimit === null && <span style={{ color: '#faad14' }}> (nincs beállítva, szerkesztéssel megadható)</span>}
              {' · '}Elérhető mennyiség: <b style={{ color: '#E0D6C8' }}>{p.stock !== null ? `${p.stock} db` : 'nincs felső határ'}</b>
            </div>
            {byStore.length > 0 && (
              <div style={{ color: '#baaaac', fontSize: 13, marginTop: 2 }} data-atvetel-osszesito>
                Átvétel szerint: {byStore.map(([id, qty], i) => <span key={id}>{i > 0 && ' · '}{id ? storeLabel(id) : 'nincs megadva'}: <b style={{ color: '#E0D6C8' }}>{qty} db</b></span>)}
              </div>
            )}
            {p.description && <div style={{ color: '#baaaac', fontSize: 13, marginTop: 4, whiteSpace: 'pre-wrap' }}>{p.description}</div>}
          </div>
          <div className="text-right shrink-0">
            <div style={{ color: soldOut ? '#ff7875' : '#E5B15D', fontSize: 22, fontWeight: 'bold', lineHeight: 1.1 }}>{total}{p.stock !== null ? ` / ${p.stock}` : ''} db</div>
            <div style={{ color: '#9a8a8c', fontSize: 13 }}>{orders.length} jelentkező</div>
            {orders.length > 0 && <div style={{ color: paidOrders.length === orders.length ? '#E5B15D' : '#9a8a8c', fontSize: 13 }}>{paidOrders.length} / {orders.length} fizetve{p.price !== null && paidQty > 0 ? ` · ${formatPrice(paidQty * p.price)}` : ''}</div>}
            {orders.length > 0 && <div style={{ color: handedCount === orders.length ? '#52c41a' : '#9a8a8c', fontSize: 13 }}>{handedCount} / {orders.length} átadva</div>}
            {p.price !== null && total > 0 && <div style={{ color: '#9a8a8c', fontSize: 13 }} title="Darabszám × ár">≈ {formatPrice(total * p.price)}</div>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2 mt-3">
          <Button size="small" icon={<TeamOutlined />} style={{ ...sideBtn, color: '#E5B15D', borderColor: '#E5B15D' }} onClick={() => setListOf({ productId: p.id })} data-jelentkezok={p.id}>Jelentkezők ({orders.length})</Button>
          <Button size="small" icon={<LinkOutlined />} style={sideBtn} onClick={() => copy(preorderLink(origin, p.id))} title="Csak ezt a terméket mutató link, meghirdetéshez">Link másolása</Button>
          <Button size="small" icon={<LinkOutlined />} style={sideBtn} onClick={() => copy(preorderGameLink(origin, p.category))} title={`A(z) ${p.category} összes nyitott előrendelését mutató link`}>Játék linkje</Button>
          <Button size="small" icon={<FileExcelOutlined />} style={sideBtn} href={`/api/admin-preorders/export?productId=${encodeURIComponent(p.id)}`}>Excel</Button>
          {data.messaging?.canMessage && orders.length > 0 && (
            <Button size="small" icon={<NotificationOutlined />} style={{ ...sideBtn, color: '#E5B15D', borderColor: '#5c4520' }} onClick={() => setArrival(p.id)} data-megerkezett title="E-mail a feliratkozóknak, hogy a termék megérkezett és átvehető">Megérkezett</Button>
          )}
          <Button size="small" icon={<EditOutlined />} style={sideBtn} onClick={() => openEditor(p)}>Szerkesztés</Button>
          {p.isOpen
            ? <Popconfirm title="Lezárod az előrendelést?" description="A nyilvános oldalon nem jelenik meg többé, a jelentkezések megmaradnak." onConfirm={() => setOpen(p, false)} okText="Lezárás" cancelText="Mégse"><Button size="small" icon={<LockOutlined />} style={sideBtn}>Lezárás</Button></Popconfirm>
            : <Button size="small" icon={<UnlockOutlined />} style={sideBtn} onClick={() => setOpen(p, true)}>Újranyitás</Button>}
          {!p.isOpen && <Button size="small" icon={<UpOutlined />} style={sideBtn} onClick={() => setCardOpen(c => ({ ...c, [p.id]: false }))} data-osszecsukas>Összecsukás</Button>}
          <Popconfirm title="Törlöd a terméket?" description={orders.length ? `A hozzá tartozó ${orders.length} jelentkezés is törlődik. Előtte érdemes Excelbe menteni.` : undefined} onConfirm={() => removeProduct(p)} okText="Törlés" cancelText="Mégse" okButtonProps={{ danger: true }}>
            <Button size="small" danger icon={<DeleteOutlined />}>Törlés</Button>
          </Popconfirm>
        </div>
      </div>
    );
  };

  return (
    <ConfigProvider theme={adminTheme}>
      {contextHolder}
      <MessageModal target={messageTo} status={data.messaging} onClose={() => setMessageTo(null)} />
      <div className="flex flex-col gap-4">
        <div className={`${panel} flex flex-col gap-3`}>
          {shopOnly ? (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <Button type="primary" icon={<PlusOutlined />} style={{ color: '#000', fontWeight: 'bold' }} onClick={() => openEditor({ category: gameFilter.length === 1 ? gameFilter[0] : undefined, shopEnabled: true, kind: 'stock' })} disabled={data.games.length === 0} data-webshop-uj-termek>Új termék</Button>
                <Button icon={<EyeOutlined />} style={sideBtn} href="/webshop" target="_blank" rel="noopener">Webshop megnyitása</Button>
                <Button icon={<LinkOutlined />} style={sideBtn} onClick={() => copy(`${origin}/webshop`)}>Webshop linkjének másolása</Button>
              </div>
              <Text style={{ color: '#9a8a8c', fontSize: 13 }}>
                Itt azok a termékek vannak, amelyeknél be van kapcsolva az online fizetés ({products.filter(p => p.isOpen).length} látszik a webshopban). Egy előrendelést az Előrendelés oldalon a szerkesztésnél tehetsz a webshopba.
              </Text>
            </>
          ) : (
            <>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="primary" icon={<PlusOutlined />} style={{ color: '#000', fontWeight: 'bold' }} onClick={() => openEditor({ category: gameFilter.length === 1 ? gameFilter[0] : undefined })} disabled={data.games.length === 0}>Új termék</Button>
              <Button icon={<FileExcelOutlined />} style={sideBtn} href="/api/admin-preorders/export" disabled={data.products.length === 0}>Excel (összes termék)</Button>
              <Button icon={<LinkOutlined />} style={sideBtn} onClick={() => copy(preorderLink(origin))}>Nyilvános link másolása</Button>
              <Button icon={<EyeOutlined />} style={sideBtn} href="/elorendeles" target="_blank" rel="noopener">Megnyitás</Button>
            </div>
            <div className="flex flex-wrap items-center gap-2" data-bolt-linkek>
              <span style={{ color: '#baaaac', fontSize: 13 }}><ShopOutlined /> Bolt linkje (csak annak a boltnak az előrendelései, a helyi közösségnek):</span>
              {PREORDER_STORES.map(id => (
                <Button key={id} size="small" icon={<LinkOutlined />} style={sideBtn} onClick={() => copy(preorderStoreLink(origin, id), `${storeLabel(id)} linkje vágólapra másolva!`)} data-bolt-link={id}>{storeLabel(id)}</Button>
              ))}
            </div>
            <Text style={{ color: '#9a8a8c', fontSize: 13 }}>
              Nyilvános oldal: <span style={{ color: '#E0D6C8' }}>{preorderLink(origin)}</span> · {openCount} nyitott előrendelés. Ez az összesítő: minden játék és minden bolt előrendelése látszik rajta. A termékeknél a „Link másolása” csak azt az egy terméket, a „Játék linkje” annak a játéknak az összes előrendelését mutatja.
            </Text>
            </>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <Segmented options={shopOnly ? SHOP_STATUS_OPTIONS : STATUS_OPTIONS} value={status} onChange={setStatus} />
            <Select aria-label="Szűrés játék szerint" mode="multiple" allowClear value={gameFilter} onChange={setGameFilter} options={data.games.map(g => ({ value: g, label: g }))} placeholder="Minden játék" maxTagCount="responsive" style={{ minWidth: 220, flex: 1 }} />
          </div>
        </div>

        {shopOnly && data.games.length > 0 && products.length === 0 && <div className={panel} data-webshop-ures><Empty description={<span style={{ color: '#baaaac' }}>Még nincs online rendelhető termék. Az „Új termék” gombbal vehetsz fel egyet.</span>} /></div>}
        {data.games.length === 0 && <div className={panel}><Empty description={<span style={{ color: '#baaaac' }}>Nincs olyan játék, amelynek a termékeit kezelheted.</span>} /></div>}

        {games.map(game => {
          const items = products.filter(p => p.category === game && matchesStatus(p));
          const all = products.filter(p => p.category === game);
          const gameOrders = items.flatMap(p => ordersByProduct.get(p.id) || []);
          const gameTotal = gameOrders.reduce((s, o) => s + (o.quantity || 0), 0);
          // csak lezárt előrendelés: a játék alapból összecsukva (a „Lezárt” szűrőnél nyitva, hiszen azokat keresi)
          const onlyClosed = all.length > 0 && all.every(p => !p.isOpen);
          const collapsed = !(gameShown[game] ?? !(onlyClosed && status !== 'closed'));
          return (
            <section key={game} className={panel} aria-label={game} data-jatek-szakasz={game} data-osszecsukva={collapsed ? '' : undefined}>
              <div className="flex flex-wrap items-center justify-between gap-2" style={{ marginBottom: items.length && !collapsed ? 12 : 0 }}>
                <Title level={5} style={{ margin: 0, fontWeight: 800, color: '#f3ece3' }}>
                  <button
                    type="button"
                    disabled={items.length === 0 || (shopOnly && !collapsed)}
                    onClick={() => (collapsed ? setGameShown(g => ({ ...g, [game]: true })) : setListOf({ game }))}
                    aria-expanded={collapsed ? false : undefined}
                    title={collapsed ? 'A lezárt előrendelések megjelenítése' : items.length ? 'A játék összes jelentkezőjének megnyitása' : undefined}
                    className="bg-transparent border-none p-0 flex items-center gap-2 text-left enabled:cursor-pointer enabled:hover:underline"
                    style={{ color: 'inherit', font: 'inherit', textUnderlineOffset: 4 }}
                  >
                    {items.length > 0 && !(shopOnly && !collapsed) && <RightOutlined style={{ fontSize: 11, color: '#9a8a8c' }} />}
                    <span style={{ width: 12, height: 12, borderRadius: '50%', background: getGameColor({ category: game }), display: 'inline-block' }} />
                    {game}
                    {all.length > 0 && <span style={{ color: '#9a8a8c', fontSize: 13, fontWeight: 'normal', fontFamily: 'inherit' }}>({all.length} {collapsed ? (shopOnly ? 'rejtett termék' : 'lezárt termék') : 'termék'}{shopOnly ? '' : ` · ${gameOrders.length} jelentkezés · ${gameTotal} db`})</span>}
                  </button>
                </Title>
                <span className="flex flex-wrap gap-2">
                  {onlyClosed && !collapsed && <Button size="small" icon={<UpOutlined />} style={sideBtn} onClick={() => setGameShown(g => ({ ...g, [game]: false }))} data-jatek-osszecsukas>Összecsukás</Button>}
                  {!shopOnly && all.length > 0 && <Button size="small" icon={<FileExcelOutlined />} style={sideBtn} href={`/api/admin-preorders/export?category=${encodeURIComponent(game)}`} title={`A(z) ${game} összes termékének jelentkezői egy Excel fájlban`}>Excel</Button>}
                  <Button size="small" icon={<PlusOutlined />} style={{ ...sideBtn, color: '#E5B15D' }} onClick={() => openEditor(shopOnly ? { category: game, shopEnabled: true, kind: 'stock' } : { category: game })}>Termék hozzáadása</Button>
                </span>
              </div>
              {collapsed ? null : items.length > 0
                ? <div className="flex flex-col gap-3">{items.map(shopOnly ? renderShopProduct : renderProduct)}</div>
                : all.length > 0 && <Text style={{ color: '#a3a3ab', fontStyle: 'italic', fontSize: 13 }}>Nincs a szűrésnek megfelelő termék.</Text>}
            </section>
          );
        })}
      </div>

      {listProducts.length > 0 && (
        <PreorderOrders
          key={listOf.productId || listOf.game}
          title={listOf.productId ? listProducts[0].name : `${listOf.game}: minden előrendelő`}
          orders={listProducts.flatMap(p => ordersByProduct.get(p.id) || [])}
          productName={listOf.game && listProducts.length > 1 ? (o) => productById.get(o.productId)?.name : null}
          canMessage={!!data.messaging?.canMessage}
          actions={orderActions}
          onClose={() => setListOf(null)}
        />
      )}

      {arrival && productById.get(arrival) && (
        <ArrivalNoticeModal
          product={productById.get(arrival)}
          orders={ordersByProduct.get(arrival) || []}
          canSend={!!data.messaging?.send}
          signer={data.me || ''}
          post={post}
          onClose={() => setArrival(null)}
          onSent={(res) => {
            setArrival(null);
            if (res.sent) messageApi.success(`Kiment ${res.sent} levél.`);
            if (res.later) messageApi.warning({ content: `${res.later} levél a napi korlát miatt ma nem ment ki. Holnap a „Megérkezett” gombbal folytathatod: aki már megkapta, nem kapja meg újra.`, duration: 12 });
            if (res.failed?.length) messageApi.warning({ content: `${res.failed.length} levél nem ment ki: ${res.failed.join(', ')}. Később újra megpróbálhatod: aki már megkapta, az nem kapja meg újra.`, duration: 10 });
            load();
          }}
        />
      )}

      <Modal
        title={<span style={{ fontWeight: 800, color: '#f3ece3' }}>{editing?.id ? 'Termék szerkesztése' : 'Új termék'}</span>}
        open={editing !== null}
        onCancel={() => { setEditing(null); form.resetFields(); }}
        onOk={() => form.submit()}
        okText={editing?.id ? 'Mentés' : 'Felvétel'}
        cancelText="Mégse"
        confirmLoading={saving}
        okButtonProps={{ style: { color: '#000', fontWeight: 'bold' } }}
        closeIcon={<CloseOutlined style={{ color: '#E5B15D' }} />}
        forceRender
      >
        <Form form={form} layout="vertical" onFinish={save} requiredMark={false} className="mt-4">
          <Form.Item name="images" label="Képek (nem kötelező)" valuePropName="value">
            <ProductImagesField />
          </Form.Item>
          <Form.Item name="kind" label="Típus" initialValue="preorder">
            <Segmented block options={[{ value: 'preorder', label: 'Előrendelés' }, { value: 'stock', label: 'Készletről' }]} data-termek-tipus />
          </Form.Item>
          <div className="grid gap-x-4 sm:grid-cols-2">
            <Form.Item name="isOpen" label="Látható a nyilvános oldalon" valuePropName="checked" initialValue extra="Kikapcsolva rejtett: nem lehet rendelni, a meglévő rendelések megmaradnak.">
              <Switch checkedChildren="Aktív" unCheckedChildren="Rejtett" data-termek-aktiv />
            </Form.Item>
            <Form.Item name="shopEnabled" label="Online fizetés (webshop)" valuePropName="checked" initialValue={false} extra="Bekapcsolva kosárba tehető és kártyával fizethető. Ehhez ár kell.">
              <Switch checkedChildren="Be" unCheckedChildren="Ki" data-termek-webshop />
            </Form.Item>
          </div>
          <Form.Item name="category" label="Játék" rules={[{ required: true, message: 'Válassz játékot!' }]}>
            <Select options={data.games.map(g => ({ value: g, label: g }))} placeholder="Melyik játékhoz tartozik?" />
          </Form.Item>
          <Form.Item name="name" label="Termék / kiegészítő neve" rules={[{ required: true, whitespace: true, message: 'Add meg a termék nevét!' }]}>
            <Input maxLength={PRODUCT_NAME_MAX} placeholder="Pl.: Ascended Heroes Elite Trainer Box" />
          </Form.Item>
          <div className="grid gap-x-4 sm:grid-cols-2">
            <Form.Item name="stock" label="Elérhető mennyiség (nem kötelező)" extra="Összesen ennyi darab rendelhető elő. Ha üresen hagyod, nincs felső határ.">
              <InputNumber min={0} max={PRODUCT_STOCK_MAX} precision={0} suffix="db" placeholder="Nincs felső határ" style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="perPersonLimit" label="Limit személyenként" rules={[{ required: true, message: 'Add meg a limitet (0 = korlátlan)!' }]} extra="Kötelező. A 0 korlátlant jelent. Az azonos e-mail cím és az azonos telefonszám is egy vásárlónak számít.">
              <InputNumber min={0} max={PRODUCT_LIMIT_MAX} precision={0} suffix="db / fő" placeholder="0 = korlátlan" style={{ width: '100%' }} />
            </Form.Item>
          </div>
          <Form.Item name="price" label="Ár" dependencies={['shopEnabled']} extra="Darabonkénti ár forintban. Online fizetésnél kötelező, egyébként elhagyható."
            rules={[({ getFieldValue }) => ({ validator: (_, v) => (getFieldValue('shopEnabled') && !(Number.isInteger(v) && v > 0) ? Promise.reject(new Error('Online fizetéshez adj meg 0-nál nagyobb árat.')) : Promise.resolve()) })]}>
            <InputNumber min={0} max={PRODUCT_PRICE_MAX} precision={0} step={500} suffix="Ft" placeholder="Pl.: 25000" style={{ width: '100%' }} formatter={(val) => (val === undefined || val === null || val === '' ? '' : String(val).replace(/\B(?=(\d{3})+(?!\d))/g, ' '))} parser={(val) => String(val || '').replace(/\D/g, '')} />
          </Form.Item>
          <Form.Item name="stores" label="Bolt (nem kötelező)" extra="Melyik boltban vehető át. Ha üresen hagyod, mindegyikben. A bolt linkjén csak az ott átvehető termékek látszanak, az összesítőn minden.">
            <Select mode="multiple" allowClear placeholder="Minden bolt" options={PREORDER_STORES.map(id => ({ value: id, label: storeLabel(id) }))} data-bolt-valaszto />
          </Form.Item>
          <Form.Item name="stripeUrl" label="Stripe fizetési link (nem kötelező)"
            extra="Ha megadod, a vásárló a „Megveszem most” gombbal rögtön fizethet. A gombra kattintva bekerül a jelentkezők közé akkor is, ha végül nem fizet. Később is hozzáadható, átírható, vagy üresre törölve kivehető."
            rules={[{ validator: (_, v) => { const r = normalizeStripeUrl(v); return r.error ? Promise.reject(new Error(r.error)) : Promise.resolve(); } }]}>
            <Input maxLength={STRIPE_URL_MAX} placeholder="https://buy.stripe.com/…" inputMode="url" autoCapitalize="none" allowClear />
          </Form.Item>
          <Form.Item name="releaseDate" label="Megjelenés (nem kötelező)">
            <Input maxLength={PRODUCT_RELEASE_MAX} placeholder="Pl.: 2026. november 14." />
          </Form.Item>
          <details className="mb-4 rounded-lg border border-[#2a2022] bg-[#140f10] px-3 py-2" data-szallitasi-adatok>
            <summary className="cursor-pointer min-h-[44px] flex items-center" style={{ color: '#E0D6C8', fontWeight: 600 }}>Szállítási adatok (nem kötelező)</summary>
            <p style={{ color: '#9a8a8c', fontSize: 13, margin: '4px 0 12px' }}>A csomagküldéshez lesz rá szükség. Most még nem jelenik meg sehol.</p>
            <Form.Item name="weightGrams" label="Súly csomagolva">
              <InputNumber min={1} max={100000} precision={0} suffix="g" placeholder="Pl.: 850" style={{ width: '100%' }} />
            </Form.Item>
            <div className="grid grid-cols-3 gap-2">
              <Form.Item name={['dimensions', 'lengthCm']} label="Hossz"><InputNumber min={1} max={300} precision={0} suffix="cm" style={{ width: '100%' }} /></Form.Item>
              <Form.Item name={['dimensions', 'widthCm']} label="Szélesség"><InputNumber min={1} max={300} precision={0} suffix="cm" style={{ width: '100%' }} /></Form.Item>
              <Form.Item name={['dimensions', 'heightCm']} label="Magasság"><InputNumber min={1} max={300} precision={0} suffix="cm" style={{ width: '100%' }} /></Form.Item>
            </div>
          </details>
          <Form.Item name="description" label="Leírás (nem kötelező)" extra="Pl. tartalom, átvétel módja. A nyilvános oldalon a termék alatt jelenik meg.">
            <Input.TextArea maxLength={PRODUCT_DESC_MAX} autoSize={{ minRows: 3, maxRows: 8 }} />
          </Form.Item>
        </Form>
      </Modal>
    </ConfigProvider>
  );
}
