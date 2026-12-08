"use client";
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Drawer, Empty, Form, Grid, Input, Modal, Segmented, Table, Tag, message } from 'antd';
import { SearchOutlined, CloseOutlined, LogoutOutlined, DeleteOutlined, EyeOutlined, EditOutlined, LockOutlined } from '@ant-design/icons';
import { STORE_NAMES } from '@/lib/permissions';
import { topicLabel } from '@/lib/playerPrefs';
import { filterAccounts } from '@/lib/playerAccountFilter';
import { GoogleIcon, DiscordIcon } from '@/components/PlayerLogin';

const panel = 'bg-[#191314] rounded-xl border border-[#2a2022]';
const muted = { color: '#9a8a8c', fontSize: 13 };
const sideBtn = { color: '#E0D6C8', borderColor: '#2a2022', background: '#2a2022' };
const fmt = (d) => (d ? new Date(d).toLocaleDateString('hu-HU', { year: 'numeric', month: 'short', day: 'numeric' }) : '—');
const fmtEvent = (s) => {
  const [day, time] = String(s || '').split('T');
  return day ? `${day.replaceAll('-', '. ')}.${time ? ` ${time.slice(0, 5)}` : ''}` : '—';
};
const PREORDER_STATUS = { atveve: ['Átvéve', 'green'], fizetve: ['Fizetve', 'blue'], megerkezett: ['Megérkezett', 'gold'], varakozik: ['Vár', 'default'] };

const NoEmail = () => <Tag color="orange" style={{ margin: 0 }} data-nincs-email>Nincs megerősített e-mail</Tag>;

function Providers({ row }) {
  return (
    <span className="flex flex-wrap gap-1">
      {row.google && <Tag style={{ margin: 0 }} icon={<span className="inline-flex w-3 h-3 mr-1 align-[-2px]"><GoogleIcon /></span>}>Google</Tag>}
      {row.discord && <Tag style={{ margin: 0, color: '#c7cbff' }} icon={<span className="inline-flex w-3 h-3 mr-1 align-[-2px]"><DiscordIcon /></span>}>Discord</Tag>}
    </span>
  );
}

function Who({ row }) {
  return (
    <div>
      <div style={{ color: '#E5B15D', fontWeight: 'bold' }}>{row.nick || row.name || 'Névtelen játékos'}</div>
      {row.nick && row.name && <div style={{ color: '#E0D6C8' }}>{row.name}</div>}
      {row.discord?.username && <div style={muted}>Discord: {row.discord.username}</div>}
    </div>
  );
}

function Facts({ items }) {
  return (
    <dl className="grid grid-cols-[minmax(110px,auto)_1fr] gap-x-4 gap-y-2 m-0">
      {items.filter(Boolean).map(([k, v]) => (
        <div key={k} className="contents">
          <dt style={muted}>{k}</dt>
          <dd className="m-0" style={{ color: '#E0D6C8', overflowWrap: 'anywhere' }}>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function Section({ title, action, children }) {
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="m-0" style={{ color: '#E5B15D', fontFamily: 'Georgia, serif', fontSize: 16 }}>{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

const EDITABLE = ['nick', 'name', 'email'];
const changedKeys = (values, acc) => EDITABLE.filter(k => String(values[k] ?? '').trim() !== String(acc[k] ?? ''));

function Prefs({ prefs }) {
  if (!prefs) return <p className="m-0" style={muted}>Még nem állította be.</p>;
  const list = (arr, label) => (arr.length ? arr.map(label).join(', ') : 'nincs kiválasztva');
  return (
    <Facts items={[
      ['Boltok', prefs.stores.length === Object.keys(STORE_NAMES).length ? 'Mindegyik' : list(prefs.stores, (id) => STORE_NAMES[id] || id)],
      ['Játékok', prefs.games.length ? prefs.games.join(', ') : 'Mindegyik (az újak is)'],
      ['Témák', list(prefs.topics, (t) => topicLabel(t) || t)],
      ['E-mail', prefs.email ? 'Kér értesítést' : 'Nem kér'],
      ['Telefon', prefs.push ? 'Kér értesítést' : 'Nem kér'],
    ]} />
  );
}

function RegList({ items }) {
  if (!items.length) return <p className="m-0" style={muted}>Nincs jelentkezése.</p>;
  return (
    <ul className="m-0 p-0 list-none flex flex-col gap-2" data-reszlet-jelentkezesek>
      {items.map((r, i) => (
        <li key={`${r.eventId}-${i}`} className="flex items-start justify-between gap-3">
          <span>
            <span style={{ color: '#E0D6C8' }}>{r.name}</span>
            <span className="block" style={muted}>{fmtEvent(r.date)}{r.store ? ` · ${r.store}` : ''}</span>
          </span>
          {r.pending ? <Tag color="gold" style={{ margin: 0 }}>Megerősítésre vár</Tag>
            : r.queue ? <Tag color="orange" style={{ margin: 0 }}>Várólista</Tag>
              : r.upcoming ? <Tag color="green" style={{ margin: 0 }}>Közelgő</Tag>
                : <Tag style={{ margin: 0 }}>Lezajlott</Tag>}
        </li>
      ))}
    </ul>
  );
}

function OrderList({ items }) {
  if (!items.length) return <p className="m-0" style={muted}>Nincs előrendelése.</p>;
  return (
    <ul className="m-0 p-0 list-none flex flex-col gap-2" data-reszlet-elorendelesek>
      {items.map((o, i) => {
        const [label, color] = PREORDER_STATUS[o.status] || PREORDER_STATUS.varakozik;
        return (
          <li key={`${o.productId}-${i}`} className="flex items-start justify-between gap-3">
            <span>
              <span style={{ color: '#E0D6C8' }}>{o.name} × {o.quantity}</span>
              <span className="block" style={muted}>{o.date ? fmt(o.date) : '—'}{o.pickupStore ? ` · ${o.pickupStore}` : ''}</span>
            </span>
            <Tag color={color} style={{ margin: 0 }}>{label}</Tag>
          </li>
        );
      })}
    </ul>
  );
}

export default function PlayerAccountsAdmin() {
  const [api, holder] = message.useMessage();
  const [modal, modalHolder] = Modal.useModal();
  const screens = Grid.useBreakpoint();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('mind');
  const [openId, setOpenId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [busy, setBusy] = useState('');
  const [editing, setEditing] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form] = Form.useForm();
  const [pwForm] = Form.useForm();

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/admin-player-accounts', { cache: 'no-store' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) { setError(json.error || 'Nem sikerült betölteni.'); return; }
      setError('');
      setData(json);
    } catch { setError('Hálózati hiba.'); }
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  const openDetail = useCallback(async (id, { keep = false } = {}) => {
    setOpenId(id);
    if (!keep) { setDetail(null); setEditing(false); }
    try {
      const res = await fetch(`/api/admin-player-accounts?id=${encodeURIComponent(id)}`, { cache: 'no-store' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) { api.error(json.error || 'Nem sikerült betölteni.'); setOpenId(null); return; }
      setDetail(json);
    } catch { api.error('Hálózati hiba.'); setOpenId(null); }
  }, [api]);

  const act = async (action, row) => {
    setBusy(action);
    try {
      const res = await fetch('/api/admin-player-accounts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, id: row.id }) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) { api.error(json.error || 'Nem sikerült.'); return; }
      if (action === 'DELETE') {
        api.success('A fiókot töröltük.');
        setOpenId(null);
        setDetail(null);
      } else {
        api.success('Minden eszközön kijelentkeztettük.');
      }
      load();
    } catch { api.error('Hálózati hiba.'); } finally { setBusy(''); }
  };

  const closePassword = () => { setPwOpen(false); pwForm.resetFields(); };
  const askPassword = async (acc) => {
    const values = await form.validateFields().catch(() => null);
    if (!values) return;
    if (!changedKeys(values, acc).length) { api.info('Nem változtattál semmit.'); return; }
    pwForm.resetFields();
    setPwOpen(true);
  };
  const saveWithPassword = async (acc) => {
    const pw = await pwForm.validateFields().catch(() => null);
    if (!pw) return;
    setSaving(true);
    try {
      const changes = Object.fromEntries(EDITABLE.map(k => [k, form.getFieldValue(k) ?? '']));
      const res = await fetch('/api/admin-player-accounts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'UPDATE', id: acc.id, changes, password: pw.password }) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (json.field === 'password') { pwForm.setFields([{ name: 'password', value: '', errors: [json.error || 'Hibás jelszó.'] }]); return; }
        closePassword();
        if (json.field) form.setFields([{ name: json.field, errors: [json.error] }]);
        else api.error(json.error || 'Nem sikerült menteni.');
        return;
      }
      closePassword();
      setEditing(false);
      api.success('Elmentve.');
      openDetail(acc.id, { keep: true });
      load();
    } catch { api.error('Hálózati hiba.'); } finally { setSaving(false); }
  };

  const confirmLogout = (row) => modal.confirm({
    title: 'Kijelentkezteted minden eszközről?',
    content: `${row.nick || row.name || 'A játékos'} minden telefonon és gépen kilép. Újra be tud lépni a Google- vagy Discord-fiókjával.`,
    okText: 'Kijelentkeztetés',
    cancelText: 'Mégse',
    onOk: () => act('LOGOUT_ALL', row),
  });
  const confirmDelete = (row) => modal.confirm({
    title: 'Törlöd a játékosfiókot?',
    content: 'A fiók adatai és a beállításai véglegesen törlődnek, ez nem vonható vissza. A jelentkezései és az előrendelései megmaradnak, csak a fiókról válnak le.',
    okText: 'Végleges törlés',
    okButtonProps: { danger: true },
    cancelText: 'Mégse',
    onOk: () => act('DELETE', row),
  });

  const all = useMemo(() => data?.accounts || [], [data]);
  const rows = useMemo(() => filterAccounts(all, { q: query, filter }), [all, query, filter]);
  const countOf = (f) => filterAccounts(all, { filter: f }).length;

  if (error && !data) return <div className={`${panel} p-4`} style={{ color: '#ff7875' }}>{error}</div>;
  if (!data) return <div className={`${panel} p-4`} style={{ color: '#baaaac' }}>Betöltés...</div>;

  const emailCell = (r) => (r.email ? <span style={{ color: '#baaaac', overflowWrap: 'anywhere' }}>{r.email}</span> : <NoEmail />);
  const activity = (r) => <div><div style={{ color: '#E0D6C8' }}>{r.registrations} jelentkezés · {r.preorders} előrendelés</div><div style={muted}>Utoljára belépett: {fmt(r.lastLoginAt)}</div></div>;
  const detailBtn = (r) => <Button size="small" icon={<EyeOutlined />} style={{ ...sideBtn, color: '#E5B15D' }} onClick={() => openDetail(r.id)} data-jatekosfiok-reszletek>Részletek</Button>;
  const columns = [
    { title: 'Játékos', key: 'who', render: (_, r) => <Who row={r} />, sorter: (a, b) => (a.nick || a.name).localeCompare(b.nick || b.name, 'hu') },
    { title: 'E-mail', key: 'email', render: (_, r) => emailCell(r) },
    { title: 'Belépés', key: 'prov', render: (_, r) => <Providers row={r} /> },
    { title: 'Tevékenység', key: 'act', render: (_, r) => activity(r), sorter: (a, b) => new Date(a.lastLoginAt || 0) - new Date(b.lastLoginAt || 0) },
    { title: 'Létrehozva', key: 'created', render: (_, r) => <span style={muted}>{fmt(r.createdAt)}</span>, sorter: (a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0), defaultSortOrder: 'descend' },
    { title: '', key: 'open', width: 120, render: (_, r) => detailBtn(r) },
  ];
  const acc = detail?.account;

  return (
    <>
      {holder}
      {modalHolder}
      <p style={{ color: '#9a8a8c', marginTop: 0 }}>
        A Google- vagy Discord-belépéssel regisztrált játékosok. Ez nem a szervezők listája: ők a Felhasználók között vannak.
      </p>
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <Input allowClear prefix={<SearchOutlined style={{ color: '#E5B15D' }} />} placeholder="Keresés: név, becenév, e-mail, Discord-név..." value={query} onChange={e => setQuery(e.target.value)} style={{ maxWidth: 360, flex: 1 }} data-jatekosfiok-kereso />
        <div style={{ maxWidth: '100%', overflowX: 'auto', scrollbarWidth: 'none' }}>
          <Segmented value={filter} onChange={setFilter} data-jatekosfiok-szuro options={[
            { value: 'mind', label: `Mind (${all.length})` },
            { value: 'google', label: `Google (${countOf('google')})` },
            { value: 'discord', label: `Discord (${countOf('discord')})` },
            { value: 'nincs-email', label: `Nincs e-mail (${countOf('nincs-email')})` },
          ]} />
        </div>
        <span style={muted} data-jatekosfiok-darab>{rows.length} játékos</span>
      </div>

      {rows.length === 0
        ? <div className={`${panel} p-6`}><Empty description={<span style={{ color: '#baaaac' }}>{all.length ? 'Nincs találat.' : 'Még senki nem regisztrált játékosfiókot.'}</span>} /></div>
        : screens.md
          ? <div className={panel}><Table size="small" dataSource={rows} rowKey="id" columns={columns} onRow={(r) => ({ 'data-sor': r.id })} pagination={rows.length > 50 ? { pageSize: 50, showSizeChanger: false } : false} data-jatekosfiok-tabla /></div>
          : (
            <div className="flex flex-col gap-2" data-jatekosfiok-kartyak>
              {rows.slice(0, 200).map(r => (
                <div key={r.id} className={`${panel} p-3 flex flex-col gap-2`} data-sor={r.id}>
                  <div className="flex items-start justify-between gap-2"><Who row={r} /><Providers row={r} /></div>
                  <div>{emailCell(r)}</div>
                  {activity(r)}
                  <div>{detailBtn(r)}</div>
                </div>
              ))}
            </div>
          )}

      <Drawer
        open={!!openId}
        onClose={() => { setOpenId(null); setDetail(null); }}
        size={screens.md ? 520 : '100%'}
        closeIcon={<CloseOutlined style={{ color: '#E5B15D' }} />}
        title={<span style={{ fontFamily: 'Georgia, serif' }}>{acc ? (acc.nick || acc.name || 'Névtelen játékos') : 'Játékosfiók'}</span>}
        data-jatekosfiok-fiok
      >
        {!detail ? <p style={{ color: '#baaaac' }}>Betöltés...</p> : (
          <div className="flex flex-col gap-6" data-jatekosfiok-reszlet>
            {!acc.email && <div><NoEmail /><p className="mt-2 mb-0" style={muted}>E-mailes értesítést nem kaphat, amíg nem erősíti meg a címét a Discordban, vagy nem köt be Google-fiókot.</p></div>}
            <Section title="Adatok" action={detail.canEdit && !editing && <Button size="small" icon={<EditOutlined />} style={{ ...sideBtn, color: '#E5B15D' }} onClick={() => setEditing(true)} data-jatekosfiok-szerkesztes>Szerkesztés</Button>}>
              {editing ? (
                <Form form={form} key={acc.id} layout="vertical" requiredMark={false} initialValues={{ nick: acc.nick, name: acc.name, email: acc.email }} data-jatekosfiok-urlap
                  onValuesChange={(changed) => form.setFields(Object.keys(changed).map(name => ({ name, errors: [] })))}>
                  <Form.Item name="nick" label="Becenév" extra="Ez látszik a jelentkezéseknél. Üresen is hagyható.">
                    <Input maxLength={24} />
                  </Form.Item>
                  <Form.Item name="name" label="Teljes név">
                    <Input maxLength={120} />
                  </Form.Item>
                  <Form.Item name="email" label="E-mail-cím" rules={[{ type: 'email', message: 'Ez nem érvényes e-mail-cím.' }]}
                    extra="Ha megváltoztatod, a játékos e-mailes értesítése kikapcsol, mert a hozzájárulása a régi címre szólt. Az ezzel a címmel leadott jelentkezések és előrendelések is a fiókjához kerülnek.">
                    <Input type="email" maxLength={254} />
                  </Form.Item>
                  <div className="flex flex-wrap gap-2">
                    <Button onClick={() => setEditing(false)}>Mégse</Button>
                    <Button type="primary" style={{ color: '#000', fontWeight: 'bold' }} onClick={() => askPassword(acc)} data-jatekosfiok-mentes>Mentés</Button>
                  </div>
                </Form>
              ) : (
                <Facts items={[
                  ['Becenév', acc.nick || '—'],
                  ['Teljes név', acc.name || '—'],
                  ['E-mail', acc.email || '—'],
                  ['Létrehozva', fmt(acc.createdAt)],
                  ['Utoljára belépett', fmt(acc.lastLoginAt)],
                  acc.emailConsentAt && ['E-mailt kért', fmt(acc.emailConsentAt)],
                ]} />
              )}
            </Section>
            <Section title="Belépési módok">
              <Facts items={[
                ['Google', acc.google ? [acc.google.name, acc.google.email].filter(Boolean).join(' · ') || 'Összekötve' : 'Nincs összekötve'],
                ['Discord', acc.discord ? [acc.discord.username, acc.discord.email || 'nincs megerősített e-mail'].filter(Boolean).join(' · ') : 'Nincs összekötve'],
              ]} />
            </Section>
            <Section title="Értesítések">
              <Prefs prefs={acc.prefs} />
            </Section>
            <Section title={`Jelentkezések (${acc.registrations})`}>
              <RegList items={detail.registrations} />
            </Section>
            <Section title={`Előrendelések (${acc.preorders})`}>
              <OrderList items={detail.preorders} />
            </Section>
            <div className="flex flex-wrap gap-2 pt-2" style={{ borderTop: '1px solid #2a2022' }}>
              <Button icon={<LogoutOutlined />} style={sideBtn} loading={busy === 'LOGOUT_ALL'} disabled={!!busy} onClick={() => confirmLogout(acc)} data-kijelentkeztetes>Kijelentkeztetés minden eszközről</Button>
              {detail.canDelete && <Button danger icon={<DeleteOutlined />} loading={busy === 'DELETE'} disabled={!!busy} onClick={() => confirmDelete(acc)} data-jatekosfiok-torles>Fiók törlése</Button>}
            </div>
          </div>
        )}
      </Drawer>

      <Modal
        open={pwOpen}
        onCancel={closePassword}
        onOk={() => acc && saveWithPassword(acc)}
        confirmLoading={saving}
        zIndex={1100}
        okText="Megerősítés és mentés"
        cancelText="Mégse"
        closeIcon={<CloseOutlined style={{ color: '#E5B15D' }} />}
        title={<span style={{ fontFamily: 'Georgia, serif' }}>Erősítsd meg a jelszavaddal</span>}
        forceRender
      >
        <p style={{ color: '#baaaac', marginTop: 0 }}>A változtatások csak akkor mentődnek el, ha a jelszavad helyes. Addig semmi nem változik.</p>
        <Form form={pwForm} layout="vertical" requiredMark={false} onFinish={() => acc && saveWithPassword(acc)} data-jelszo-urlap>
          <Form.Item name="password" label="A tulajdonosi jelszavad" rules={[{ required: true, message: 'Add meg a jelszavad.' }]}>
            <Input.Password prefix={<LockOutlined style={{ color: '#E5B15D' }} />} autoComplete="current-password" autoFocus />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
