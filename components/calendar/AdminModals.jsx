"use client";
import { Typography, Button, Tag, Space, Popconfirm, Table, Modal, Form, Input, Select, Checkbox, Radio } from "antd";
import { useState } from "react";
import { CheckOutlined, StopOutlined, DeleteOutlined, CloseOutlined, EyeOutlined, MobileOutlined, WarningOutlined, MailOutlined, NotificationOutlined } from "@ant-design/icons";
import { resolveAttendance } from '@/lib/attendance';
import { GAME_CONFIG } from '@/lib/gameConfig';
import { EVENT_TYPES, showsDecklist, isPokemonPrerelease } from '@/lib/eventTypes';
import { prereleasePath } from '@/lib/prerelease';
import { feeAllowed } from '@/lib/entryFee';
import { findHostConflicts } from '@/lib/hostConflicts';
import RgnAttendeesModal from '@/components/RgnAttendeesModal';
import MessageModal from '@/components/MessageModal';
import EventBulkMessage, { EventSavers } from '@/components/EventBulkMessage';
import useIsPhone from '@/lib/useIsPhone';
import { getOpeningHoursWarning } from '@/lib/storeHours';
import { STORES, checkinPageUrl, registrationPageUrl } from './shared';
import { AddParticipantForm } from './AddParticipantForm';

const { Text } = Typography;

// Megbízhatóság a check-in előzmények alapján: zöld = mindig eljött, narancs = 1-2 kihagyás, piros = 3+ kihagyás
const ReliabilityTag = ({ stats }) => {
  if (!stats || stats.attended + stats.noShow === 0) return <span style={{ color: '#a3a3ab', fontSize: 12 }}>Még nincs check-in adat</span>;
  const total = stats.attended + stats.noShow;
  const color = stats.noShow >= 3 ? 'red' : stats.noShow > 0 ? 'orange' : 'green';
  return (
    <Tag color={color} style={{ marginTop: 4 }} title={`Megjelent: ${stats.attended} · Nem jelent meg: ${stats.noShow} (összesen ${total} esemény)`}>
      {stats.noShow > 0 ? `Nem jött el: ${stats.noShow} / ${total} alkalom` : `Mindig eljött (${total} / ${total})`}
    </Tag>
  );
};

// Az admin felület ablakai: esemény létrehozása / szerkesztése / másolása, saját jelszó, jelentkezők, Riftbound-jelentkezők,
// feketelista. Az admin felület (components/AdminApp) használja.
// prerelease: a Pokémon prerelease oldalról nyitva (a típus és a játék fix, nem látszik)
export const AdminModals = ({ app: v, prerelease = false }) => {
  const [messageTo, setMessageTo] = useState(null); // üzenet egy jelentkezőnek (MessageModal)
  const fullData = !!v.messaging?.personalData; // 2. szint: az e-mail cím is látszik
  const manageableGames = Object.keys(GAME_CONFIG).filter(g => v.canManageGame(g));
  const formCategory = Form.useWatch('category', v.eventForm);
  // Pokémon prerelease-nél nincs decklist, külső link és kötetlen létszám (a szerver is így menti: applyPrerelease)
  const isPre = isPokemonPrerelease({ eventType: Form.useWatch('eventType', v.eventForm), category: formCategory });
  // prerelease: 15 percig foglalt, amíg a jelentkező az e-mailben meg nem erősíti
  const pendingTag = (r) => (r.pending ? <Tag color="orange" style={{ margin: 0 }} data-nem-erositette>Még nem erősítette meg</Tag> : null);
  // Előbb az aktív jelentkezők, utána a várólista, mindkettő jelentkezési sorrendben
  const isActiveReg = (r) => r.status === 'Aktív' || r.status === 'Active';
  const currentAttendees = (v.registrations || [])
    .filter(reg => String(reg.tournamentId) === String(v.selectedEventIdForAttendees))
    .sort((a, b) => (isActiveReg(b) - isActiveReg(a)) || (new Date(a.date) - new Date(b.date)));
  const checkedInCount = currentAttendees.filter(r => r.attended === true).length;
  const decklistCount = currentAttendees.filter(r => r.decklist === true).length;
  const attendeesEvent = (v.tournaments || []).find(t => String(t._id || t.id) === String(v.selectedEventIdForAttendees));
  const showDecklist = showsDecklist(attendeesEvent, currentAttendees);
  const phone = useIsPhone();
  const regId = (record) => record._id || record.id;
  const isActive = (s) => s === 'Aktív' || s === 'Active';

  // A jelentkező adatai és műveletei: ugyanazok a táblázatban (gépen) és a kártyákon (telefonon)
  const nameBlock = (record) => (
    <div>
      {record.username
        ? <><div style={{ color: '#E5B15D', fontWeight: 'bold' }}>{record.username}</div><div style={{ color: '#E0D6C8' }}>{record.name}</div></>
        : <div style={{ color: '#E0D6C8', fontWeight: 'bold' }}>{record.name}</div>}
      <ReliabilityTag stats={v.attendanceStats?.[String(regId(record))]} />
    </div>
  );
  const statusTag = (s) => <Tag color={isActive(s) ? 'green' : 'warning'} style={{ margin: 0 }}>{s}</Tag>;
  // igen / nem kapcsoló (megjelent, decklist); telefonon nagy, feliratos gombok
  const toggle = (value, onYes, onNo, { yes, no, yesLabel, noLabel }) => (
    <Space.Compact block={phone}>
      <Button
        icon={<CheckOutlined />}
        type={value === true ? 'primary' : 'default'}
        style={{ ...(value === true ? { background: '#389e0d', borderColor: '#389e0d', color: '#fff' } : {}), ...(phone ? { flex: 1, minHeight: 44 } : {}) }}
        onClick={onYes}
        aria-label={yesLabel}
        title={yesLabel}
      >{phone ? yes : null}</Button>
      <Button
        icon={<CloseOutlined />}
        type={value === false ? 'primary' : 'default'}
        danger={value === false}
        style={phone ? { flex: 1, minHeight: 44 } : undefined}
        onClick={onNo}
        aria-label={noLabel}
        title={noLabel}
      >{phone ? no : null}</Button>
    </Space.Compact>
  );
  const attendedToggle = (record) => toggle(record.attended,
    () => v.setAttendance(regId(record), record.attended === true ? null : true),
    () => v.setAttendance(regId(record), record.attended === false ? null : false),
    { yes: 'Megjelent', no: 'Nem jött', yesLabel: 'Megjelent', noLabel: 'Nem jelent meg' });
  const decklistToggle = (record) => toggle(record.decklist,
    () => v.setDecklist(regId(record), record.decklist === true ? null : true),
    () => v.setDecklist(regId(record), record.decklist === false ? null : false),
    { yes: 'Decklist leadva', no: 'Nincs', yesLabel: 'Leadta a decklistet', noLabel: 'Nem adta le a decklistet' });
  const actionButtons = (record) => {
    const stats = v.attendanceStats?.[String(regId(record))];
    const isBanned = (v.blacklist || []).some(b => b.email === record.email);
    return (
      <Space size={0} wrap>
        {v.messaging?.canMessage && (record.email || record.hasEmail) && <Button type="link" icon={<MailOutlined />} data-uzenet onClick={() => setMessageTo({ kind: 'registration', refId: String(regId(record)), name: [record.username, record.name !== record.username ? record.name : null].filter(Boolean).join(' · '), context: attendeesEvent?.name || '' })}>Üzenet</Button>}
        <Popconfirm title="Törlöd a jelentkezést?" onConfirm={() => v.handleRemoveRegistration(regId(record))} okText="Igen" cancelText="Mégse"><Button type="link" danger icon={<DeleteOutlined />}>Törlés</Button></Popconfirm>
        {v.userRole === 'owner' && record.email && (isBanned
          ? <Tag color="red" style={{ margin: 0 }}>Tiltva</Tag>
          : <Popconfirm title="Feketelistára teszed ezt az e-mail címet?" onConfirm={() => v.handleBanEmail({ email: record.email, reason: stats?.noShow ? `Nem jelent meg: ${stats.noShow} / ${stats.attended + stats.noShow} alkalom` : 'Admin tiltás' })} okText="Igen" cancelText="Mégse">
              <Button type="link" danger icon={<StopOutlined />}>Tiltás</Button>
            </Popconfirm>)}
      </Space>
    );
  };

  return (
    <div>
      
      <Modal title={<span style={{ fontFamily: 'Georgia, serif', fontSize: '1.2rem' }}>{prerelease ? (v.editingEventId ? 'Prerelease szerkesztése' : 'Prerelease másolása') : v.editingEventId ? "Esemény szerkesztése" : v.isCopyingEvent ? "Esemény másolása" : "Új Esemény Létrehozása"}</span>} open={v.isEventModalOpen} onCancel={() => v.setIsEventModalOpen(false)} onOk={() => v.eventForm.submit()} closeIcon={<CloseOutlined style={{ color: '#E5B15D' }} />} okText={v.editingEventId && v.editingSeries && v.seriesScope && v.seriesScope !== 'one' ? `Mentés (${v.editingSeries[v.seriesScope].length} alkalom)` : 'Mentés'} cancelText="Mégse" okButtonProps={{ style: { color: '#000', fontWeight: 'bold' } }}>
        <Form form={v.eventForm} layout="vertical" onFinish={v.saveEvent} className="mt-4" onValuesChange={(changed, all) => {
          if (('category' in changed || 'store' in changed) && Array.isArray(all.hosts)) {
            const eligible = v.eligibleHosts(all.category, all.store);
            v.eventForm.setFieldsValue({ hosts: all.hosts.filter(id => eligible.some(u => u.id === id)) });
          }
        }}>
          {/* Ismétlődő esemény: melyik alkalmakra vonatkozzon a mentés, illetve a sorozat törlése */}
          {v.editingEventId && v.editingSeries && (
            <div style={{ background: '#2B1A1C', border: '1px solid #4A2E33', borderRadius: 10, padding: '12px 14px', marginBottom: 18 }}>
              <div style={{ color: '#E5B15D', fontWeight: 'bold', marginBottom: 4 }}>Ismétlődő esemény: {v.editingSeries.all.length} jövőbeli alkalom</div>
              <div style={{ color: '#9a8a8c', fontSize: 12, marginBottom: 10 }}>{v.editingSeries.all.map(e => v.formatEventDate(e.date)).slice(0, 8).join(' · ')}{v.editingSeries.all.length > 8 ? ' · …' : ''}</div>
              <Form.Item name="seriesScope" label="A mentés vonatkozzon" initialValue="one" style={{ marginBottom: 6 }}>
                <Radio.Group style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <Radio value="one">Csak erre az alkalomra</Radio>
                  <Radio value="following" disabled={v.editingSeries.following.length < 2}>Erre és a következő alkalmakra ({v.editingSeries.following.length} db)</Radio>
                  <Radio value="all">A sorozat összes jövőbeli alkalmára ({v.editingSeries.all.length} db)</Radio>
                </Radio.Group>
              </Form.Item>
              <div style={{ color: '#9a8a8c', fontSize: 12 }}>A többi alkalomnál csak az változik, amit itt átírsz. A napjuk és a külső linkjük megmarad; ha a kezdési időpontot (óra:perc) módosítod, az mindegyiknél változik.</div>
              <div className="flex flex-wrap gap-2" style={{ marginTop: 10 }}>
                {v.editingSeries.following.length > 1 && (
                  <Popconfirm title={`Törlöd ezt és a következő ${v.editingSeries.following.length - 1} alkalmat?`} description="A jelentkezések is törlődnek." onConfirm={() => v.handleDeleteSeries('following')} okText="Törlés" cancelText="Mégse" okButtonProps={{ danger: true }}>
                    <Button size="small" danger>Törlés: ez és a következők</Button>
                  </Popconfirm>
                )}
                <Popconfirm title={`Törlöd a sorozat mind a(z) ${v.editingSeries.all.length} jövőbeli alkalmát?`} description="A jelentkezések is törlődnek." onConfirm={() => v.handleDeleteSeries('all')} okText="Törlés" cancelText="Mégse" okButtonProps={{ danger: true }}>
                  <Button size="small" danger>Az egész sorozat törlése</Button>
                </Popconfirm>
              </div>
            </div>
          )}
          <Form.Item name="name" label="Esemény neve" rules={[{ required: true, message: 'Kötelező!' }]}><Input placeholder="Pl.: Nexus Night BO1" /></Form.Item>
          <Form.Item name="eventType" hidden={prerelease} label="Esemény típusa" initialValue="tournament" extra="A szett megjelenés, az expo, a különleges és a közösségi esemény feltűnőbb, saját megjelenést kap a naptárban. A közösségi esemény (pl. Pokeween) jelentkezés nélkül lefoglal megadott számú helyet. Ha nincs rá jelentkezés, pipáld be a „Kötetlen létszám” opciót.">
            {/* Pokémon prerelease csak a „Pokémon prerelease” joggal (a szerver is ellenőrzi: canManageEvent) */}
            <Select options={Object.entries(EVENT_TYPES).filter(([value]) => value !== 'prerelease' || v.canPrerelease || (formCategory && formCategory !== 'Pokémon TCG')).map(([value, t]) => ({ value, label: `${t.icon ? `${t.icon} ` : ''}${t.label}` }))} />
          </Form.Item>
          {/* Pokémon prerelease: a jelentkezés a saját oldalán (lib/prerelease.js); a csoportból (ha a szabály kéri) csak egy választható */}
          <Form.Item noStyle shouldUpdate={(prev, cur) => prev.eventType !== cur.eventType || prev.category !== cur.category || prev.store !== cur.store}>
            {({ getFieldValue }) => isPokemonPrerelease({ eventType: getFieldValue('eventType'), category: getFieldValue('category') }) ? (
              <Form.Item name="prereleaseGroup" label="Csoport (nem kötelező)" data-prerelease-csoport
                extra={prerelease ? 'Az azonos csoportú időpontokból csak egyet választhat egy ember, ha a szabály be van kapcsolva.' : `A jelentkezés a www.tavern.hu${prereleasePath({ store: getFieldValue('store') })} oldalon van, a naptárban nem lehet rá jelentkezni. Az azonos csoportú időpontokból (pl. „1. hétvége”) csak egyet választhat egy ember, ha ez a Továbbiak › Pokémon prerelease oldalon be van kapcsolva.`}>
                <Input maxLength={40} placeholder="Pl. 1. hétvége / Option 1" />
              </Form.Item>
            ) : null}
          </Form.Item>
          
          <div className={prerelease ? undefined : 'grid grid-cols-2 gap-4'}>
            <Form.Item name="store" label="Helyszín" rules={[{ required: true, message: 'Kérlek válassz boltot!' }]}>
              <Select placeholder="Válassz boltot..." allowClear>
                {Object.values(STORES).filter(store => v.canManageStore(store.id)).map(store => (<Select.Option key={store.id} value={store.id}>{store.name}</Select.Option>))}
              </Select>
            </Form.Item>
            <Form.Item name="category" hidden={prerelease} label="Kategória (Játék)" rules={[{ required: true, message: 'Kérlek válassz játékot!' }]}>
              <Select placeholder="Válassz játékot..." allowClear>
                {manageableGames.map(game => (<Select.Option key={game} value={game}>{game}</Select.Option>))}
              </Select>
            </Form.Item>
          </div>
          
          <Form.Item noStyle shouldUpdate={(prev, cur) => prev.category !== cur.category || prev.store !== cur.store || prev.hosts !== cur.hosts || prev.date !== cur.date}>
            {({ getFieldValue }) => {
              const category = getFieldValue('category');
              const conflicts = findHostConflicts(v.tournaments, { id: v.editingEventId, date: getFieldValue('date'), hosts: getFieldValue('hosts') });
              return (
                <>
                  <Form.Item name="hosts" label="Ki tartja az eseményt? (Opcionális)" extra={category ? 'Csak az adminok látják. Azok közül választhatsz, akik ezt a játékot és boltot kezelhetik.' : 'Előbb válassz játékot.'} style={conflicts.length > 0 ? { marginBottom: 8 } : undefined}>
                    <Select mode="multiple" allowClear disabled={!category} placeholder="Válassz szervezőt..." optionFilterProp="label" options={category ? v.eligibleHosts(category, getFieldValue('store')).map(u => ({ value: u.id, label: u.name || u.username })) : []} />
                  </Form.Item>
                  {conflicts.length > 0 && (
                    <div style={{ color: '#faad14', background: '#2b2111', border: '1px solid #594214', borderRadius: 8, padding: '8px 12px', marginBottom: 16, fontSize: 13 }}>
                      <WarningOutlined /> Ütközés: {conflicts.map(({ hostId, event }) => `${(v.staffList.find(u => u.id === hostId)?.name || v.staffList.find(u => u.id === hostId)?.username) || 'Ismeretlen'} ekkor már tartja: ${event.name} (${v.formatEventDate(event.date)})`).join('; ')}
                    </div>
                  )}
                </>
              );
            }}
          </Form.Item>

          <Form.Item noStyle shouldUpdate={(prev, cur) => prev.date !== cur.date || prev.store !== cur.store}>
            {({ getFieldValue }) => {
              const hoursWarning = getOpeningHoursWarning(getFieldValue('store'), getFieldValue('date'));
              return (
                <>
                  <Form.Item name="date" label="Dátum és Időpont" rules={[{ required: true, message: 'Kötelező!' }]} style={hoursWarning ? { marginBottom: 8 } : undefined}><Input type="datetime-local" /></Form.Item>
                  {hoursWarning && (
                    <div style={{ color: '#faad14', background: '#2b2111', border: '1px solid #594214', borderRadius: 8, padding: '8px 12px', marginBottom: 16, fontSize: 13 }}>
                      <WarningOutlined /> {hoursWarning}
                    </div>
                  )}
                </>
              );
            }}
          </Form.Item>
          {/* Közösségi esemény: jelentkezés helyett lefoglalt helyek (a telítettségbe azonnal beleszámít, a nyilvános naptárban nem látszik) */}
          <Form.Item noStyle shouldUpdate={(prev, cur) => prev.eventType !== cur.eventType}>
            {({ getFieldValue }) => getFieldValue('eventType') === 'community' ? (
              <Form.Item name="reservedSeats" label="Lefoglalt helyek" rules={[{ required: true, message: 'Add meg, hány helyet foglal le!' }]}
                extra="Ennyi hely azonnal foglalt lesz a bolt napi telítettségében. Jelentkezés nincs rá; a nyilvános naptárban csak a neve és a leírása látszik, a helyszám nem.">
                <Input type="number" min={1} max={500} inputMode="numeric" placeholder="Pl. 30" />
              </Form.Item>
            ) : (
          <Form.Item name="isOpenAttendance" hidden={isPre} valuePropName="checked" extra="Nincs maximum létszám és nem lehet jelentkezni: az esemény csak tájékoztatásul jelenik meg a naptárban."><Checkbox>Kötetlen létszám (nincs jelentkezés)</Checkbox></Form.Item>
            )}
          </Form.Item>
          <Form.Item noStyle shouldUpdate={(prev, cur) => prev.isOpenAttendance !== cur.isOpenAttendance || prev.max_players !== cur.max_players || prev.eventType !== cur.eventType}>
            {({ getFieldValue }) => {
              if (getFieldValue('eventType') === 'community') return null;
              const isOpenChecked = !!getFieldValue('isOpenAttendance');
              const isOpenAttendance = resolveAttendance(getFieldValue('max_players'), isOpenChecked).isOpenAttendance;
              return (
                <>
                  <Form.Item name="max_players" label={isPre ? 'Férőhely' : 'Max Létszám'} extra={isPre ? undefined : '0 = kötetlen létszám (nincs jelentkezés)'}><Input type="number" min={isPre ? 1 : 0} placeholder={isOpenChecked ? 'Kötetlen létszám' : 'Alapértelmezett: 16'} disabled={isOpenChecked} /></Form.Item>
                  {/* nevezési díj (lib/entryFee.js): nem kötelező; a Riftbound eseményeknél nincs, ott a saját oldalukon van az ár */}
                  <Form.Item name="price" hidden={!feeAllowed({ category: formCategory, eventType: getFieldValue('eventType') })} label={isPre ? 'Ár (nem kötelező)' : 'Nevezési díj (nem kötelező)'} extra="Forintban. Csak tájékoztatás, fizetni a boltban lehet. Üresen hagyva nem jelenik meg." rules={[{ validator: (_, v) => (v == null || v === '' || (/^\d+$/.test(String(v).trim()) && Number(v) >= 1 && Number(v) <= 1000000) ? Promise.resolve() : Promise.reject(new Error('Egész forintösszeget írj (1 és 1 000 000 között), vagy hagyd üresen.'))) }]}><Input type="number" inputMode="numeric" min={1} max={1000000} placeholder={isPre ? 'Pl. 12000' : 'Pl. 2000'} suffix="Ft" data-nevezesi-dij /></Form.Item>
                  <Form.Item name="external_url" hidden={isPre} label="Külső jelentkezési link (Opcionális)"><Input placeholder="https://..." disabled={isOpenAttendance} /></Form.Item>
                </>
              );
            }}
          </Form.Item>
          <Form.Item name="description" label="Leírás (Opcionális)"><Input.TextArea rows={4} placeholder="További részletek a versenyről..." /></Form.Item>
          <Form.Item name="isFeatured" valuePropName="checked" style={{ marginBottom: 8 }}><Checkbox>Kiemelt verseny/esemény</Checkbox></Form.Item>
          <Form.Item name="decklistEnabled" hidden={isPre} valuePropName="checked" extra="A „Jelentkezők” ablakban és a mobilos check-inben jelölhető, ki adta le a decklistet."><Checkbox>Decklist leadás jelölése</Checkbox></Form.Item>
        </Form>
      </Modal>

      <Modal title={<span style={{ color: '#E5B15D', fontFamily: 'Georgia, serif' }}>Saját jelszó módosítása</span>} open={v.isOwnPasswordModalOpen} onCancel={() => v.setIsOwnPasswordModalOpen(false)} onOk={() => v.ownPasswordForm.submit()} okText="Mentés" cancelText="Mégse" okButtonProps={{ style: { color: '#000', fontWeight: 'bold' } }} closeIcon={<CloseOutlined style={{ color: '#E5B15D' }} />}>
        <Form form={v.ownPasswordForm} layout="vertical" onFinish={v.submitOwnPasswordChange} className="mt-4">
          <Form.Item name="currentPassword" label="Jelenlegi jelszó" rules={[{ required: true, message: 'Kötelező megadni!' }]}>
            <Input.Password placeholder="Jelenlegi jelszó" />
          </Form.Item>
          <Form.Item name="newPassword" label="Új jelszó" extra="Legalább 8 karakter. Jó választás három-négy szó egymás után." rules={[{ required: true, message: 'Kötelező megadni!' }, { min: 8, message: 'Legalább 8 karakter legyen!' }, { max: 72, message: 'Legfeljebb 72 karakter lehet!' }]}>
            <Input.Password placeholder="Legalább 8 karakter" />
          </Form.Item>
          <Form.Item
            name="confirmPassword"
            label="Új jelszó megerősítése"
            dependencies={['newPassword']}
            rules={[
              { required: true, message: 'Kötelező megadni!' },
              ({ getFieldValue }) => ({
                validator(_, value) {
                  if (!value || getFieldValue('newPassword') === value) return Promise.resolve();
                  return Promise.reject(new Error('A két jelszó nem egyezik.'));
                },
              }),
            ]}
          >
            <Input.Password placeholder="Ismételd meg az új jelszót" />
          </Form.Item>
        </Form>
      </Modal>
      <Modal
        title={<span style={{ fontFamily: 'Georgia, serif' }}>Jelentkezők{attendeesEvent ? `: ${attendeesEvent.name}` : ''} · <span style={{ color: '#baaaac', fontSize: '0.9em' }}>{checkedInCount} / {currentAttendees.length} megjelent{showDecklist ? ` · ${decklistCount} decklist` : ''}</span></span>}
        open={v.isAttendeesModalOpen}
        onCancel={() => v.setIsAttendeesModalOpen(false)}
        footer={null}
        width={980}
        destroyOnHidden
        closeIcon={<CloseOutlined style={{ color: '#E5B15D' }} />}
      >
        {attendeesEvent && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
              <Text style={{ color: '#baaaac' }}>Létszám: <b style={{ color: '#E0D6C8' }}>{attendeesEvent.current_players} / {attendeesEvent.max_players}</b>{attendeesEvent.queue_count > 0 ? ` · várólistán: ${attendeesEvent.queue_count}` : ''}</Text>
              <Space wrap>
                <Button icon={<MobileOutlined />} href={checkinPageUrl(attendeesEvent)} target="_blank" rel="noopener">Mobilos check-in</Button>
                <Button icon={<EyeOutlined />} href={registrationPageUrl(attendeesEvent)} target="_blank" rel="noopener">Jelentkezési oldal megnyitása</Button>
                {v.setBulkTarget && v.messaging?.canMessage && v.canManage?.(attendeesEvent) && <Button icon={<NotificationOutlined />} onClick={() => v.setBulkTarget({ event: attendeesEvent })} data-tomeges-gomb>Üzenet mindenkinek</Button>}
              </Space>
            </div>
            <EventSavers key={`m-${attendeesEvent._id || attendeesEvent.id}`} eventId={String(attendeesEvent._id || attendeesEvent.id)} />
            <AddParticipantForm key={String(attendeesEvent._id || attendeesEvent.id)} event={attendeesEvent} app={v} />
          </>
        )}
        <p style={{ color: '#9a8a8c', marginTop: 0 }}>Check-in: jelöld, ki jelent meg (✓) és ki nem (✗){showDecklist ? ', illetve ki adta le a decklistet' : ''}. Újrakattintással a jelölés visszavonható. A megbízhatóság az összes eddigi eseményből számolódik.</p>
        {phone ? (
          <div className="flex flex-col gap-3" data-jelentkezo-kartyak>
            {currentAttendees.length === 0 && <Text style={{ color: '#9a8a8c' }}>Még nincs jelentkező.</Text>}
            {currentAttendees.map((record, i) => (
              <div key={regId(record)} className="rounded-xl border p-3 flex flex-col gap-3" style={{ background: '#211819', borderColor: record.attended === true ? '#2f5d1f' : '#2c2124' }} data-jelentkezo>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0" style={{ overflowWrap: 'anywhere' }}>
                    <span style={{ color: '#a8999b', fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>{i + 1}.</span>
                    {nameBlock(record)}
                    {fullData && record.email && <div style={{ color: '#9a8a8c', fontSize: 13 }}>{record.email}</div>}
                    {record.addedBy && <div style={{ color: '#a3a3ab', fontSize: 12 }}>Felvette: {record.addedBy}</div>}
                  </div>
                  <span className="flex flex-col items-end gap-1">{statusTag(record.status)}{pendingTag(record)}</span>
                </div>
                {attendedToggle(record)}
                {showDecklist && decklistToggle(record)}
                <div style={{ marginLeft: -8 }}>{actionButtons(record)}</div>
              </div>
            ))}
          </div>
        ) : (
        <Table dataSource={currentAttendees} rowKey={regId} pagination={false} scroll={{ x: 880 }} columns={[
          { title: 'Felhasználónév / Teljes név', dataIndex: 'name', key: 'name', render: (_, record) => nameBlock(record) },
          // Az e-mail cím csak 2. szinten (személyes adatok joga); 1. szinten a szerver el sem küldi
          ...(fullData ? [{ title: 'E-mail', dataIndex: 'email', key: 'email', render: (text, record) => <div><span style={{ color: '#baaaac' }}>{text || '—'}</span>{record.addedBy && <div style={{ color: '#a3a3ab', fontSize: 12 }}>Felvette: {record.addedBy}</div>}</div> }] : []),
          { title: 'Státusz', dataIndex: 'status', key: 'status', render: (st, record) => <span className="flex flex-col items-start gap-1">{statusTag(st)}{pendingTag(record)}</span> },
          { title: 'Megjelent?', key: 'attended', render: (_, record) => attendedToggle(record) },
          ...(showDecklist ? [{ title: 'Decklist?', key: 'decklist', render: (_, record) => decklistToggle(record) }] : []),
          { title: 'Művelet', key: 'action', render: (_, record) => actionButtons(record) },
        ]} />
        )}
      </Modal>
      <MessageModal target={messageTo} status={v.messaging} onClose={() => setMessageTo(null)} />
      <EventBulkMessage target={v.bulkTarget} senderName={v.userDisplayName || v.userName} onClose={() => v.setBulkTarget?.(null)} />
      <RgnAttendeesModal
        event={(v.tournaments || []).find(t => String(t._id || t.id) === String(v.selectedRgnEventId))}
        data={v.rgnData}
        open={!!v.selectedRgnEventId}
        onClose={() => v.setSelectedRgnEventId(null)}
        onSync={() => v.syncRgn(v.selectedRgnEventId)}
        syncing={v.rgnSyncing}
      />
      <Modal title={<span style={{ color: '#ff4d4f' }}>Feketelista (Tiltott e-mailek)</span>} open={v.isBlacklistModalOpen} onCancel={() => v.setIsBlacklistModalOpen(false)} footer={null} width={800} closeIcon={<CloseOutlined style={{ color: '#ff4d4f' }} />}>
        <Form form={v.blacklistForm} layout="inline" onFinish={v.handleBanEmail} style={{ marginBottom: 20 }}>
          <Form.Item name="email" rules={[{ required: true, type: 'email', message: 'E-mail kötelező!' }]}><Input placeholder="Tiltandó e-mail" style={{ width: 250 }} /></Form.Item>
          <Form.Item name="reason"><Input placeholder="Indoklás (opcionális)" style={{ width: 250 }} /></Form.Item>
          <Form.Item><Button type="primary" danger htmlType="submit">Tiltás</Button></Form.Item>
        </Form>
        <Table dataSource={v.blacklist} rowKey={(record) => record._id} pagination={{ pageSize: 5 }} columns={[
          { title: 'E-mail cím', dataIndex: 'email', render: e => <strong style={{color: '#ff4d4f'}}>{e}</strong> },
          { title: 'Indoklás', dataIndex: 'reason', render: r => <span style={{color: '#baaaac'}}>{r || '-'}</span> },
          { title: 'Dátum', dataIndex: 'date', render: d => <span style={{color: '#baaaac'}}>{new Date(d).toLocaleDateString('hu-HU')}</span> },
          { title: 'Művelet', render: (_, record) => <Popconfirm title="Feloldod a tiltást?" onConfirm={() => v.handleUnbanEmail(record.email)} okText="Igen" cancelText="Mégse"><Button size="small">Feloldás</Button></Popconfirm> }
        ]} />
      </Modal>

    </div>
  );
};
