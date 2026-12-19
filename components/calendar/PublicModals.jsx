"use client";
import { isPokemonPrerelease } from '@/lib/eventTypes';
import { formatFt } from '@/lib/prerelease';
import { entryFee, feeLabel } from '@/lib/entryFee';
import { Typography, Button, Tag, Modal, Form, Input } from "antd";
import { CloseOutlined, StarFilled } from "@ant-design/icons";
import { getGameColor, gameInk } from '@/lib/gameConfig';
import { isSpecialEvent } from '@/lib/eventTypes';
import { rgnEventId } from '@/lib/rgn';
import { AttendeeNames, EventTypeTag, STORES, ShareEventButton, defaultLogoUrl, getCategoryImage } from './shared';
import SaveEventButton from '@/components/SaveEventButton';
import LinkedText from '@/components/ui/LinkedText';

const { Title } = Typography;

export const PublicModals = ({ app }) => {
  if (!app) return null;
  const { 
    isEventDetailsModalOpen, setIsEventDetailsModalOpen, selectedEventDetails, formatEventDate, initiateJoin, 
    selectedEventToJoin,
    isUnsubscribeModalOpen, setIsUnsubscribeModalOpen, unsubscribeForm, initiateUnsubscribe, submitUnsubscribe, isUnsubscribing,
    isAuthModalOpen, setIsAuthModalOpen, isRegistering, setIsRegistering, authForm, handleAuthSubmit, canRegister
  } = app;
  
  return (
    <>
      <Modal title={<span style={{ fontSize: '1.4rem', fontFamily: 'Georgia, serif' }}>Esemény részletei</span>} open={isEventDetailsModalOpen} onCancel={() => setIsEventDetailsModalOpen(false)} closeIcon={<CloseOutlined style={{ color: '#E5B15D' }} />}
        // telefonon a hosszabb gomb („Tovább a weboldalra”) új sorba törik: sorköz kell, különben hozzáér a fölötte lévőkhöz (2026-12-05)
        styles={{ footer: { display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'center', rowGap: 8 } }}
        footer={[
          <Button key="close" onClick={() => setIsEventDetailsModalOpen(false)}>Bezárás</Button>,
          selectedEventDetails ? <ShareEventButton key="share" evt={selectedEventDetails} messageApi={app.messageApi} /> : null,
          selectedEventDetails?.isOpenAttendance ? null : selectedEventDetails?.external_url ? ( <Button key="ext" type="primary" style={{ color: '#000', fontWeight: 'bold' }} onClick={() => { window.open(selectedEventDetails.external_url, '_blank', 'noopener,noreferrer'); setIsEventDetailsModalOpen(false); }}>Tovább a weboldalra</Button> ) : isPokemonPrerelease(selectedEventDetails) ? null : ( <Button key="join" type="primary" style={{ color: '#000', fontWeight: 'bold' }} disabled={!selectedEventDetails?.is_open} onClick={() => initiateJoin(selectedEventDetails)}>{selectedEventDetails?.is_open ? 'Jelentkezés' : 'Lezárva'}</Button> )
        ]}>
        {selectedEventDetails && (() => {
          const detailsTagColor = getGameColor(selectedEventDetails);
          return (
          <div className="space-y-4 pt-4">
            <div className="flex justify-center mb-6">
              <div className="bg-[#0a0a0a] p-4 rounded-2xl border-2 border-[#4A2E33] shadow-lg flex items-center justify-center" style={{ width: '150px', height: '150px' }}>
                <img src={selectedEventDetails.imageUrl || getCategoryImage(selectedEventDetails.category)} alt={selectedEventDetails.category} style={{ width: '100%', height: '100%', objectFit: 'contain' }} onError={(e) => { if (e.target.getAttribute('data-retried') !== 'true') { e.target.setAttribute('data-retried', 'true'); e.target.src = getCategoryImage(selectedEventDetails.category); } else { e.target.src = defaultLogoUrl; } }} />
              </div>
            </div>
            <div className="text-center mb-6">
              <Title level={3} style={{ margin: '0 0 10px 0' }}>{selectedEventDetails.name}</Title>
              <Tag color={detailsTagColor} style={{ background: detailsTagColor, borderColor: detailsTagColor, color: gameInk(detailsTagColor), fontSize: '14px', padding: '4px 12px' }}>{selectedEventDetails.category}</Tag>
              {selectedEventDetails.isFeatured && <Tag icon={<StarFilled />} color="gold" style={{ fontSize: '14px', padding: '4px 12px', fontWeight: 'bold', marginLeft: 8 }}>Kiemelt</Tag>}
              {isSpecialEvent(selectedEventDetails) && <div className="mt-2"><EventTypeTag evt={selectedEventDetails} size="large" /></div>}
            </div>
            <div className="bg-[#2B1A1C] p-4 rounded-xl border border-[#4A2E33]">
              <p className="mb-2"><strong style={{ color: '#E5B15D' }}>Időpont:</strong> {formatEventDate(selectedEventDetails.date)}</p>
              {selectedEventDetails._otherStore && <p className="mb-2"><strong style={{ color: '#E5B15D' }}>Helyszín:</strong> {STORES[selectedEventDetails._otherStore]?.name} <span style={{ color: '#9a8a8c' }}>(másik bolt)</span></p>}
              
              {entryFee(selectedEventDetails) && <p className="mb-2" data-ar><strong style={{ color: '#E5B15D' }}>{feeLabel(selectedEventDetails)}:</strong> {formatFt(entryFee(selectedEventDetails))}</p>}
              {!selectedEventDetails.isOpenAttendance && !selectedEventDetails.external_url && ( <p><strong style={{ color: '#E5B15D' }}>Létszám:</strong> {selectedEventDetails.current_players} / {selectedEventDetails.max_players}</p> )}
              {selectedEventDetails.external_url && rgnEventId(selectedEventDetails.external_url) && selectedEventDetails.rgn?.syncedAt && selectedEventDetails.rgn?.ok !== false && ( <p><strong style={{ color: '#E5B15D' }}>Létszám:</strong> {selectedEventDetails.current_players}{selectedEventDetails.rgn.capacity ? ` / ${selectedEventDetails.rgn.capacity}` : ''}{selectedEventDetails.queue_count > 0 ? ` (várólistán: ${selectedEventDetails.queue_count})` : ''} <span style={{ color: '#9a8a8c' }}>· a Riftbound oldal szerint</span></p> )}
            </div>
            {/* mentés a játékosfiókba (lib/savedEvents.js); a key miatt eseményenként új állapot */}
            <SaveEventButton key={String(selectedEventDetails._id || selectedEventDetails.id)} evt={selectedEventDetails} />
            {!selectedEventDetails.isOpenAttendance && !selectedEventDetails.external_url && (selectedEventDetails.attendees || []).length > 0 && (() => {
              const active = selectedEventDetails.attendees.filter(a => !a.queue);
              const queued = selectedEventDetails.attendees.filter(a => a.queue);
              return (
                <div className="bg-[#2B1A1C] p-4 rounded-xl border border-[#4A2E33] mt-4">
                  <strong style={{ color: '#E5B15D' }}>Jelentkeztek ({active.length}):</strong>
                  {active.length > 0 ? <AttendeeNames attendees={active} /> : <p style={{ color: '#a3a3ab', fontStyle: 'italic', margin: '6px 0 0' }}>Még senki.</p>}
                  {queued.length > 0 && (<><strong style={{ color: '#baaaac', display: 'block', marginTop: 12 }}>Várólistán ({queued.length}):</strong><AttendeeNames attendees={queued} numbered /></>)}
                </div>
              );
            })()}
            {selectedEventDetails.description && (
              <div className="mt-4 border-t border-[#2f2326] pt-4"><p className="m-0 text-[13px] font-extrabold uppercase tracking-[0.06em] text-[#a3958f]">Leírás</p><LinkedText text={selectedEventDetails.description} data-esemeny-leiras className="mt-2 max-w-[65ch] text-[15px] leading-[1.6] text-[#d9cfc8] [overflow-wrap:anywhere] [&_p]:m-0 [&_p+p]:mt-3" linkClassName="text-[#e5b15d] underline underline-offset-2" /></div>
            )}
            {isPokemonPrerelease(selectedEventDetails) && <p style={{ textAlign: 'center', color: '#E0D6C8' }} data-prerelease-megjegyzes>A jelentkezés linkjét a helyi közösségben osztjuk meg.</p>}
            {!selectedEventDetails.isOpenAttendance && !selectedEventDetails.external_url && !isPokemonPrerelease(selectedEventDetails) && (
              <div style={{ textAlign: 'center', marginTop: 10 }}>
                <Button type="link" danger onClick={() => initiateUnsubscribe(selectedEventDetails)}>Már jelentkeztem, de le szeretnék iratkozni</Button>
              </div>
            )}
          </div>
          );
        })()}
      </Modal>

      <Modal title={<span style={{ color: '#ff4d4f', fontSize: '1.2rem', fontFamily: 'Georgia, serif' }}>Leiratkozás</span>} open={isUnsubscribeModalOpen} onCancel={() => setIsUnsubscribeModalOpen(false)} onOk={() => unsubscribeForm.submit()} confirmLoading={isUnsubscribing} closeIcon={<CloseOutlined style={{ color: '#ff4d4f' }} />} okText="Leiratkozás" cancelText="Mégse" okButtonProps={{ danger: true }}>
        <Form form={unsubscribeForm} layout="vertical" onFinish={submitUnsubscribe} className="mt-4">
          <p style={{ marginBottom: 15, color: '#baaaac' }}>Add meg az e-mail címed, amivel jelentkeztél a(z) <b style={{color: '#E5B15D'}}>{selectedEventToJoin?.name}</b> eseményre:</p>
          <Form.Item name="email" label="E-mail cím" normalize={(v) => (typeof v === 'string' ? v.trim() : v)} rules={[{ required: true, type: 'email', message: 'Érvényes e-mail kell!' }]}><Input type="email" inputMode="email" autoComplete="email" placeholder="pelda@email.com" /></Form.Item>
        </Form>
      </Modal>

      <Modal 
        title={<span style={{ fontSize: '1.3rem', fontFamily: 'Georgia, serif', color: '#E5B15D' }}>{isRegistering ? 'Új Admin Regisztrálása' : 'Adminisztrátori Belépés'}</span>} 
        open={isAuthModalOpen} 
        onCancel={() => { setIsAuthModalOpen(false); authForm.resetFields(); }} 
        onOk={() => authForm.submit()} 
        closeIcon={<CloseOutlined style={{ color: '#E5B15D' }} />} 
        okText={isRegistering ? 'Regisztráció' : 'Belépés'} 
        cancelText="Mégse" 
        okButtonProps={{ style: { color: '#000', fontWeight: 'bold' } }}
      >
        <Form form={authForm} layout="vertical" onFinish={handleAuthSubmit} className="mt-4">
          {!isRegistering && (
            <Form.Item name="loginId" label="Felhasználónév vagy E-mail" rules={[{ required: true, message: 'Kötelező megadni!' }]}>
              <Input placeholder="admin / admin@tavern.hu" size="large" />
            </Form.Item>
          )}
          {isRegistering && (
            <>
              <Form.Item name="username" label="Felhasználónév" rules={[{ required: true, message: 'Kötelező megadni!' }]}>
                <Input placeholder="Pl.: tavern_admin" size="large" />
              </Form.Item>
              <Form.Item name="email" label="E-mail cím" rules={[{ required: true, type: 'email', message: 'Érvényes e-mail címet adj meg!' }]}>
                <Input placeholder="admin@tavern.hu" size="large" />
              </Form.Item>
            </>
          )}
          <Form.Item name="password" label="Jelszó" rules={[{ required: true, message: 'Kötelező megadni!' }]}>
            <Input.Password placeholder="********" size="large" />
          </Form.Item>
          {canRegister && (
            <div style={{ textAlign: 'center', marginTop: 20 }}>
              <Button type="link" onClick={() => { setIsRegistering(!isRegistering); authForm.resetFields(); }} style={{ color: '#baaaac', textDecoration: 'underline' }}>
                {isRegistering ? 'Már van fiókod? Lépj be itt!' : 'Nincs még fiókod? Regisztrálj!'}
              </Button>
            </div>
          )}
        </Form>
      </Modal>
    </>
  );
};
