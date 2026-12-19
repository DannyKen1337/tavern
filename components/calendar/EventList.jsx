"use client";
import { Typography, Card, Button, Tag, List } from "antd";
import { TeamOutlined, CalendarOutlined, LinkOutlined, UsergroupAddOutlined, StarFilled } from "@ant-design/icons";
import { getGameColor, gameInk } from '@/lib/gameConfig';
import { getEventTypeConfig, isSpecialEvent } from '@/lib/eventTypes';
import { rgnEventId } from '@/lib/rgn';
import { isPokemonPrerelease } from '@/lib/eventTypes';
import { AttendeeNames, EventTypeTag, OtherStoreTag, defaultLogoUrl, getCategoryImage, specialVars } from './shared';
import SaveEventButton from '@/components/SaveEventButton';
import l from './EventList.module.css';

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

      const open = () => { setSelectedEventDetails(evt); setIsEventDetailsModalOpen(true); };
      const synced = evt.external_url && rgnEventId(evt.external_url) && evt.rgn?.syncedAt && evt.rgn?.ok !== false;

      return (
          <Card
            size="small"
            className={`${l.card}${special ? ' special-card' : evt.isFeatured ? ' featured-card' : ''}${evt._otherStore ? ' other-store' : ''}`}
            style={special
              ? { ...specialVars(evt), borderColor: special.color, background: `linear-gradient(135deg, ${special.color}24 0%, #1d1416 55%)` }
              : evt.isFeatured
              ? { borderColor: '#c9a24a', background: 'linear-gradient(135deg, #2e2314 0%, #1d1416 60%)' }
              : undefined}
          >
            <div className={l.row}>
              <div className={l.main} onClick={open}>
                <img className={l.logo} src={evt.imageUrl || getCategoryImage(evt.category)} alt="" width={56} height={56} onError={(e) => { if (e.target.getAttribute('data-retried') !== 'true') { e.target.setAttribute('data-retried', 'true'); e.target.src = getCategoryImage(evt.category); } else { e.target.src = defaultLogoUrl; } }} />
                <div className={l.body}>
                  <p className={l.when}><CalendarOutlined aria-hidden="true" />{formatEventDate(evt.date)}</p>
                  <Title level={4} className={l.title}>{evt.name}</Title>
                  <div className={l.tags}>
                    <EventTypeTag evt={evt} />
                    {evt.isFeatured && <Tag icon={<StarFilled />} color="gold" className={l.tag}>Kiemelt</Tag>}
                    <Tag className={l.tag} style={{ background: eventColor, color: gameInk(eventColor), borderColor: eventColor }}>{evt.category || "Egyéb"}</Tag>
                    <OtherStoreTag evt={evt} />
                  </div>
                  {evt.isOpenAttendance ? null : evt.external_url ? (
                    synced ? (
                      <p className={l.count}><TeamOutlined aria-hidden="true" /><span><b>{evt.current_players}{evt.rgn.capacity ? ` / ${evt.rgn.capacity}` : ''}</b> fő</span>{evt.queue_count > 0 && <span className={l.queue}>{evt.queue_count} várólistán</span>}<span className={l.ext}><LinkOutlined aria-hidden="true" /> Jelentkezés a Riftbound oldalán</span></p>
                    ) : <p className={l.count}><span className={l.ext}><LinkOutlined aria-hidden="true" /> Külső oldal</span></p>
                  ) : (
                    <>
                      <p className={l.count}><TeamOutlined aria-hidden="true" /><span><b>{evt.current_players} / {evt.max_players}</b> fő</span>{evt.queue_count > 0 && <span className={l.queue}>{evt.queue_count} várólistán</span>}</p>
                      <AttendeeNames attendees={evt.attendees} max={8} size="small" />
                    </>
                  )}
                </div>
              </div>
              {!evt.isOpenAttendance && !prerelease && (
                <div className={l.actions}>
                  <Button type={btnType === 'primary' ? 'primary' : 'default'} icon={btnIcon} size="large" disabled={!evt.is_open && !evt.external_url} onClick={() => initiateJoin(evt)} className={btnType === 'primary' ? l.join : l.joinAlt}>
                    {(!evt.is_open && !evt.external_url) ? "Lezárva" : btnText}
                  </Button>
                  {!evt.external_url && <Button type="text" size="large" className={l.leave} onClick={() => initiateUnsubscribe(evt)}>Leiratkozás</Button>}
                </div>
              )}
            </div>
            {evt.external_url && <SaveEventButton compact evt={evt} className="mt-3" />}
          </Card>
      );
  };

  const items = tournamentsData || [];
  return (
    <List locale={{ emptyText: <Text style={{ color: '#a3a3ab', fontStyle: 'italic' }}>Nincs megjeleníthető esemény.</Text> }} dataSource={items} renderItem={(evt) => <List.Item className={l.item}>{renderCard(evt)}</List.Item>} />
  );
};
