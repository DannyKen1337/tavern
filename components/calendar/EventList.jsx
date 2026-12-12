"use client";
import { Typography, Card, Button, Tag, List } from "antd";
import { TeamOutlined, CalendarOutlined, LinkOutlined, UsergroupAddOutlined, StarFilled } from "@ant-design/icons";
import { S } from '@/app/styles';
import { getGameColor, gameInk } from '@/lib/gameConfig';
import { getEventTypeConfig, isSpecialEvent } from '@/lib/eventTypes';
import { rgnEventId } from '@/lib/rgn';
import { isPokemonPrerelease } from '@/lib/eventTypes';
import { AttendeeNames, EventTypeTag, OtherStoreTag, defaultLogoUrl, getCategoryImage, specialVars } from './shared';
import SaveEventButton from '@/components/SaveEventButton';

const { Title, Text } = Typography;

// grid: az események kártyarácsban, annyi oszlopban, amennyi kifér (admin felület); egyébként egyoszlopos lista
export const EventList = ({ tournamentsData, app }) => {
  const { formatEventDate, initiateJoin, initiateUnsubscribe, setSelectedEventDetails, setIsEventDetailsModalOpen } = app;
  const renderCard = (evt) => {
      const isFull = evt.current_players >= evt.max_players;
      const prerelease = isPokemonPrerelease(evt); // a naptárban nem lehet rá jelentkezni, és a jelentkező oldalára sincs hivatkozás
      let btnText = "Csatlakozom!"; let btnType = "primary"; let btnIcon = <TeamOutlined />;
      if (evt.external_url) { btnText = "Tovább a weboldalra"; btnType = "default"; btnIcon = <LinkOutlined />; } 
      else if (isFull) { btnText = "Várólista"; btnType = "dashed"; btnIcon = <UsergroupAddOutlined />; }
      
      const eventColor = getGameColor(evt);
      const special = isSpecialEvent(evt) ? getEventTypeConfig(evt) : null;

      return (
          <Card
            size="small"
            className={`${special ? 'cozy-shadow special-card' : evt.isFeatured ? 'cozy-shadow featured-card' : 'cozy-shadow'}${evt._otherStore ? ' other-store' : ''}`}
            style={{
              ...(special
                ? { ...S.eventCard, ...specialVars(evt), border: `2px solid ${special.color}`, background: `linear-gradient(135deg, ${special.color}2e 0%, #2B1A1C 55%)` }
                : evt.isFeatured
                ? { ...S.eventCard, border: '2px solid #FFD700', background: 'linear-gradient(135deg, #3a2a14 0%, #2B1A1C 60%)' }
                : S.eventCard),
            }}
          >
            <div style={S.eventFlex}>
              <div style={{...S.eventInfo, cursor: 'pointer'}} onClick={() => { setSelectedEventDetails(evt); setIsEventDetailsModalOpen(true); }}>
                <div style={{ width: '64px', height: '64px', minWidth: '64px', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#1a1012', borderRadius: '8px', border: '1px solid #4A2E33', padding: '4px' }}>
                  <img src={evt.imageUrl || getCategoryImage(evt.category)} alt={evt.name} style={{ width: '100%', height: '100%', objectFit: 'contain' }} onError={(e) => { if (e.target.getAttribute('data-retried') !== 'true') { e.target.setAttribute('data-retried', 'true'); e.target.src = getCategoryImage(evt.category); } else { e.target.src = defaultLogoUrl; } }} />
                </div>
                
                <div style={S.eventDateBox}><CalendarOutlined style={S.eventDateIcon} /><div style={S.eventDateText}>{formatEventDate(evt.date)}</div></div>
                <div>
                  <EventTypeTag evt={evt} />
                  {evt.isFeatured && <Tag icon={<StarFilled />} color="gold" style={{ marginBottom: 5, fontWeight: 'bold' }}>Kiemelt</Tag>}
                  <Tag color={eventColor} style={{...S.eventTag, background: eventColor, color: gameInk(eventColor), borderColor: eventColor}}>{evt.category || "Egyéb"}</Tag>
                  <OtherStoreTag evt={evt} />
                  <Title level={4} style={S.eventTitle}>{evt.name}</Title>
                  {evt.isOpenAttendance ? null : evt.external_url ? ( rgnEventId(evt.external_url) && evt.rgn?.syncedAt && evt.rgn?.ok !== false ? <><Text type="secondary" style={{color: '#baaaac'}}>Létszám: <Text strong style={{color: '#E0D6C8'}}>{evt.current_players}{evt.rgn.capacity ? ` / ${evt.rgn.capacity}` : ''}</Text></Text>{evt.queue_count > 0 && <Tag color="warning" style={S.queueTag}>Várólistán: {evt.queue_count}</Tag>}<Text type="secondary" style={S.extLinkText}><LinkOutlined style={S.linkIcon}/> Jelentkezés a Riftbound oldalán</Text></> : <Text type="secondary" style={S.extLinkText}><LinkOutlined style={S.linkIcon}/> Külső oldal</Text> ) : ( <><Text type="secondary" style={{color: '#baaaac'}}>Létszám: <Text strong style={{color: '#E0D6C8'}}>{evt.current_players} / {evt.max_players}</Text></Text>{evt.queue_count > 0 && <Tag color="warning" style={S.queueTag}>Várólistán: {evt.queue_count}</Tag>}<AttendeeNames attendees={evt.attendees} max={8} size="small" /></> )}
                </div>
              </div>
              {!evt.isOpenAttendance && !prerelease && (
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                  <Button type={btnType} icon={btnIcon} shape="round" size="large" disabled={!evt.is_open && !evt.external_url} onClick={() => initiateJoin(evt)} style={btnType === 'primary' ? S.primaryBtn : { background: '#2B1A1C', color: '#E0D6C8', borderColor: '#4A2E33' }}>
                    {(!evt.is_open && !evt.external_url) ? "Lezárva" : btnText}
                  </Button>
                  {!evt.external_url && <Button type="link" danger size="small" onClick={() => initiateUnsubscribe(evt)}>Leiratkozás</Button>}
                </div>
              )}
            </div>
            {/* külső jelentkezésnél a fő gomb elvisz az oldalról: a kártyán is el lehet menteni (2026-12-12, a felhasználó kérése) */}
            {evt.external_url && <SaveEventButton compact evt={evt} className="mt-3" />}
          </Card>
      );
  };

  const items = tournamentsData || [];
  return (
    <List locale={{ emptyText: <Text style={{ color: '#a3a3ab', fontStyle: 'italic' }}>Nincs megjeleníthető esemény.</Text> }} dataSource={items} renderItem={(evt) => <List.Item style={S.eventItem}>{renderCard(evt)}</List.Item>} />
  );
};
