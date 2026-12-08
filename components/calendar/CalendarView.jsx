"use client";
import { Typography, Grid, Button, Tag, Modal, Divider, ConfigProvider } from "antd";
import { useState } from "react";
import { CalendarOutlined, CloseOutlined, LeftOutlined, RightOutlined, StarFilled } from "@ant-design/icons";
import { S } from '@/app/styles';
import { getGameColor, gameInk } from '@/lib/gameConfig';
import { getEventTypeConfig, isSpecialEvent } from '@/lib/eventTypes';
import { AttendeeNames, EventTypeTag, OtherStoreTag, STORES, otherStore, tavernTheme, specialVars } from './shared';
import { PublicModals } from './PublicModals';
import { EventList } from './EventList';

const { Title, Text, Paragraph } = Typography;
const { useBreakpoint } = Grid;

const MAX_STRIPS_PER_DAY = 3;

// compact: beágyazott (iframe) nézet – nincs dupla cím, keskenyebb rács, alacsonyabb cellák
// weekly: mindig a heti nézet (a nyilvános naptár „Heti” füle); különben gépen havi rács, telefonon heti nézet
export const CalendarView = ({ app, compact = false, weekly = false }) => {
  const { tournaments, setSelectedEventDetails, setIsEventDetailsModalOpen, selectedStore } = app;
  // A naptár csak kliensoldalon renderelődik (betöltés után), így a mai dátum közvetlenül beállítható
  const [currentDate, setCurrentDate] = useState(() => new Date());
  const [realToday] = useState(() => new Date());
  const [selectedDay, setSelectedDay] = useState(null); // napi események felugró ablak
  const screens = useBreakpoint(); const isMobile = weekly || screens.md === false;
  
  const daysInMonth = new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 0).getDate();
  let firstDayOfMonth = new Date(currentDate.getFullYear(), currentDate.getMonth(), 1).getDay();
  firstDayOfMonth = firstDayOfMonth === 0 ? 6 : firstDayOfMonth - 1; 
  const daysArray = Array.from({ length: daysInMonth }, (_, i) => i + 1);
  const emptyCells = Array.from({ length: firstDayOfMonth }, (_, i) => i);
  
  const days = ["Hétfő", "Kedd", "Szerda", "Csütörtök", "Péntek", "Szombat", "Vasárnap"];
  const months = ["Január", "Február", "Március", "Április", "Május", "Június", "Július", "Augusztus", "Szeptember", "Október", "November", "December"];

  const getEventsForDay = (day) => {
    return (tournaments || []).filter(evt => {
      if (!evt.date) return false;
      const d = new Date(evt.date);
      return d.getFullYear() === currentDate.getFullYear() && d.getMonth() === currentDate.getMonth() && d.getDate() === day;
    }).sort((a,b) => new Date(a.date) - new Date(b.date));
  };

  const getEventTime = (dateStr) => {
      if (!dateStr) return ""; const d = new Date(dateStr); if(isNaN(d)) return "";
      return d.toLocaleTimeString('hu-HU', { hour: '2-digit', minute: '2-digit' });
  };

  const getMonday = (d) => { const date = new Date(d); const day = date.getDay(); const diff = date.getDate() - day + (day === 0 ? -6 : 1); return new Date(date.setDate(diff)); };
  const weekStart = getMonday(currentDate); weekStart.setHours(0, 0, 0, 0);
  const weekEnd = new Date(weekStart); weekEnd.setDate(weekEnd.getDate() + 6); weekEnd.setHours(23, 59, 59, 999);
  const formatMobileDateRange = (start, end) => `${start.getFullYear()}. ${String(start.getMonth() + 1).padStart(2, '0')}. ${String(start.getDate()).padStart(2, '0')}. - ${end.getFullYear()}. ${String(end.getMonth() + 1).padStart(2, '0')}. ${String(end.getDate()).padStart(2, '0')}.`;
  
  const eventsByDay = Array(7).fill().map(() => []);
  (tournaments || []).forEach(evt => {
     if(!evt.date) return; const d = new Date(evt.date);
     if(d >= weekStart && d <= weekEnd) { let dayIdx = d.getDay() - 1; if (dayIdx === -1) dayIdx = 6; eventsByDay[dayIdx].push(evt); }
  });
  eventsByDay.forEach(dayEvents => dayEvents.sort((a,b) => new Date(a.date) - new Date(b.date)));

  const prevWeek = () => setCurrentDate(new Date(currentDate.getTime() - 7 * 24 * 60 * 60 * 1000));
  const nextWeek = () => setCurrentDate(new Date(currentDate.getTime() + 7 * 24 * 60 * 60 * 1000));

  return (
    <ConfigProvider theme={tavernTheme}>
      <div>
        {isMobile ? (
          <div className="mobile-weekly-calendar">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '25px', background: '#1a1012', padding: '15px', borderRadius: '16px', border: '1px solid #4A2E33' }}>
              <Button icon={<LeftOutlined />} onClick={prevWeek} style={{ background: '#2B1A1C', color: '#E0D6C8', borderColor: '#4A2E33' }} />
              <div style={{ textAlign: 'center' }}>
                <Text style={{ display: 'block', color: '#baaaac', fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: '4px' }}>Heti nézet</Text>
                <Title level={5} style={{ color: '#E5B15D', margin: 0, fontFamily: 'Georgia, serif' }}>{formatMobileDateRange(weekStart, weekEnd)}</Title>
              </div>
              <Button icon={<RightOutlined />} onClick={nextWeek} style={{ background: '#2B1A1C', color: '#E0D6C8', borderColor: '#4A2E33' }} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              {days.map((dayName, idx) => {
                const dayEvents = eventsByDay[idx];
                const currentDayDate = new Date(weekStart); currentDayDate.setDate(currentDayDate.getDate() + idx);
                const isToday = realToday && realToday.getDate() === currentDayDate.getDate() && realToday.getMonth() === currentDayDate.getMonth() && realToday.getFullYear() === currentDayDate.getFullYear();
                return (
                  <div key={dayName} style={{ background: '#1a1012', padding: '15px', borderRadius: '16px', border: isToday ? '2px solid #E5B15D' : '1px solid #4A2E33', boxShadow: isToday ? '0 4px 15px rgba(229, 177, 93, 0.15)' : 'none' }}>
                    <div style={{ borderBottom: '1px solid #4A2E33', paddingBottom: '10px', marginBottom: '15px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                       <Title level={4} style={{ color: isToday ? '#E5B15D' : '#d8b4e2', margin: 0, fontFamily: 'Georgia, serif' }}>{dayName} {isToday && <Tag color="gold" style={{marginLeft: 10}}>Ma</Tag>}</Title>
                       <Text style={{ color: '#baaaac', fontWeight: 'bold' }}>{`${String(currentDayDate.getMonth() + 1).padStart(2, '0')}. ${String(currentDayDate.getDate()).padStart(2, '0')}.`}</Text>
                    </div>
                    {dayEvents.length > 0 ? ( <EventList tournamentsData={dayEvents} app={app} /> ) : ( <div style={{ textAlign: 'center', padding: '10px 0' }}><Text style={{ color: '#a3a3ab', fontStyle: 'italic' }}>Nincs kiírt esemény.</Text></div> )}
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <>
            {!compact && <Title level={2} style={S.sectionTitle}><CalendarOutlined style={S.titleIcon}/> Havi Naptár - {STORES[selectedStore]?.name}</Title>}
            {!compact && <Divider style={S.divider} />}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
              <Button size="large" onClick={() => setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() - 1, 1))}>&lt; Előző</Button>
              <Title level={2} style={{ margin: 0, color: '#E5B15D', fontFamily: 'Georgia, serif' }}>{months[currentDate.getMonth()]} {currentDate.getFullYear()}</Title>
              <Button size="large" onClick={() => setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 1))}>Következő &gt;</Button>
            </div>
            <div style={S.calendarScroll}>
              <div style={compact ? { ...S.calendarGrid, minWidth: 0, gap: '6px' } : S.calendarGrid}>
                {days.map(day => <div key={day} style={S.calHeaderCell}>{day}</div>)}
                {emptyCells.map(i => <div key={`empty-${i}`} />)}
                {daysArray.map(day => {
                  const dayEvents = getEventsForDay(day);
                  const isToday = realToday && realToday.getDate() === day && realToday.getMonth() === currentDate.getMonth() && realToday.getFullYear() === currentDate.getFullYear();
                  return (
                    // Az egész nap cella kattintható (napi események ablak); az eseménysávok a saját részleteiket nyitják meg
                    <div key={day} className="cal-day-cell" role="button" tabIndex={0} title="Napi események" onClick={() => setSelectedDay(day)} onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); setSelectedDay(day); } }} style={{...S.calDayCell, ...(compact && { minHeight: '120px', padding: '6px' }), borderColor: isToday ? '#E5B15D' : '#4A2E33'}}>
                      <div style={{...S.calDayNum, color: isToday ? '#E5B15D' : '#baaaac'}}><span className="cal-day-num">{day}</span></div>
                      {/* Zsúfolt napokon csak az első néhány esemény fér ki, a többi a napi felugró ablakban látható */}
                      {/* A különleges események (szett megjelenés, expo...) kerülnek előre, így sosem tűnnek el a "+N további" mögött */}
                      {(() => { const ordered = [...dayEvents.filter(isSpecialEvent), ...dayEvents.filter(e => !isSpecialEvent(e))]; return dayEvents.length > MAX_STRIPS_PER_DAY ? ordered.slice(0, MAX_STRIPS_PER_DAY - 1) : ordered; })().map(evt => {
                          const eventColor = getGameColor(evt);
                          const special = isSpecialEvent(evt) ? getEventTypeConfig(evt) : null;
                          return (
                            <div key={String(evt._id || evt.id)} className={[special ? 'special-strip' : evt.isFeatured ? 'featured-strip' : '', evt._otherStore ? 'other-store' : ''].filter(Boolean).join(' ') || undefined} style={{...S.calEventStrip, ...(special ? { ...specialVars(evt), background: special.gradient, color: '#fff', textShadow: '0 1px 2px rgba(0,0,0,0.5)' } : { backgroundColor: eventColor, color: gameInk(eventColor) }) }} onClick={(e) => { e.stopPropagation(); setSelectedEventDetails(evt); setIsEventDetailsModalOpen(true); }} title={`${getEventTime(evt.date)} ${special ? `${special.label}: ` : ''}${evt.name}${otherStore(evt) ? ` (${otherStore(evt).name})` : ''}`}>
                              {special ? `${special.short} · ` : evt.isFeatured ? '⭐ ' : ''}{getEventTime(evt.date)} {evt.category || 'Egyéb'}
                            </div>
                          );
                      })}
                      {dayEvents.length > MAX_STRIPS_PER_DAY && (
                        <button type="button" className="cal-more-btn" onClick={(e) => { e.stopPropagation(); setSelectedDay(day); }}>+{dayEvents.length - MAX_STRIPS_PER_DAY + 1} további esemény</button>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          </>
        )}
        <Modal
          title={selectedDay && (() => { const d = new Date(currentDate.getFullYear(), currentDate.getMonth(), selectedDay); return <span style={{ fontSize: '1.4rem', fontFamily: 'Georgia, serif', color: '#E5B15D' }}>{d.getFullYear()}. {months[d.getMonth()].toLowerCase()} {selectedDay}. – {days[(d.getDay() + 6) % 7]}</span>; })()}
          open={selectedDay !== null}
          onCancel={() => setSelectedDay(null)}
          footer={null}
          width={700}
          closeIcon={<CloseOutlined style={{ color: '#E5B15D' }} />}
        >
          {selectedDay !== null && (() => {
            const dayEvents = getEventsForDay(selectedDay);
            if (dayEvents.length === 0) return <div style={{ textAlign: 'center', padding: '30px 0' }}><Text style={{ color: '#a3a3ab', fontStyle: 'italic', fontSize: '1.1rem' }}>Nincs kiírt esemény ezen a napon.</Text></div>;
            return (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14, paddingTop: 10 }}>
                {dayEvents.map(evt => {
                  const eventColor = getGameColor(evt);
                  return (
                    <div key={String(evt._id || evt.id)} role="button" tabIndex={0} onClick={() => { setSelectedDay(null); setSelectedEventDetails(evt); setIsEventDetailsModalOpen(true); }} onKeyDown={(e) => { if (e.key === 'Enter') { setSelectedDay(null); setSelectedEventDetails(evt); setIsEventDetailsModalOpen(true); } }} className={[isSpecialEvent(evt) ? 'special-card' : '', evt._otherStore ? 'other-store' : ''].filter(Boolean).join(' ') || undefined} style={{ cursor: 'pointer', ...specialVars(evt), background: isSpecialEvent(evt) ? `linear-gradient(135deg, ${getEventTypeConfig(evt).color}2e 0%, #2B1A1C 55%)` : '#2B1A1C', border: isSpecialEvent(evt) ? `2px solid ${getEventTypeConfig(evt).color}` : evt.isFeatured ? '2px solid #FFD700' : '1px solid #4A2E33', borderLeft: `6px solid ${eventColor}`, borderRadius: 12, padding: '14px 18px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 6 }}>
                        <Text strong style={{ color: '#E5B15D', fontSize: '1.25rem' }}>{getEventTime(evt.date)}</Text>
                        <EventTypeTag evt={evt} />
                        <Tag color={eventColor} style={{ background: eventColor, borderColor: eventColor, color: gameInk(eventColor), fontSize: '13px', padding: '2px 10px', margin: 0 }}>{evt.category || 'Egyéb'}</Tag>
                        {evt.isFeatured && <Tag icon={<StarFilled />} color="gold" style={{ margin: 0, fontWeight: 'bold' }}>Kiemelt</Tag>}
                        <OtherStoreTag evt={evt} />
                      </div>
                      <Title level={4} style={{ margin: '0 0 6px 0', color: '#E0D6C8' }}>{evt.name}</Title>
                      {evt.description && <Paragraph ellipsis={{ rows: 3 }} style={{ color: '#baaaac', fontSize: '1rem', margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{evt.description}</Paragraph>}
                      {!evt.isOpenAttendance && !evt.external_url && (
                        <div style={{ marginTop: 8 }}>
                          <Text style={{ color: '#baaaac' }}>Létszám: <Text strong style={{ color: '#E0D6C8' }}>{evt.current_players} / {evt.max_players}</Text></Text>
                          <AttendeeNames attendees={evt.attendees} max={10} size="small" />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </Modal>
        <PublicModals app={app} />
      </div>
    </ConfigProvider>
  );
};
