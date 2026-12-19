"use client";
import { Button, Tag, theme } from "antd";
import { ShareAltOutlined } from "@ant-design/icons";
import { getGameConfig } from '@/lib/gameConfig';
import { getEventTypeConfig, isSpecialEvent, isPokemonPrerelease } from '@/lib/eventTypes';
import { prereleasePath } from '@/lib/prerelease';
import { useEffect, useState } from 'react';
import { copyText } from '@/lib/toast';
import SwapText from '@/components/ui/SwapText';

export const tavernTheme = {
  algorithm: theme.darkAlgorithm,
  token: {
    colorPrimary: '#E5B15D',       
    colorBgBase: '#121212',        
    colorBgElevated: '#1a1012',    
    colorBorder: '#4A2E33',        
    colorBorderSecondary: '#4A2E33',
    colorText: '#E0D6C8',          
    colorTextHeading: '#E5B15D',
    colorTextPlaceholder: '#a8999b',
    colorError: '#ef7b74', // a sötét háttéren is olvasható piros (az alap #dc4446 kontrasztja kevés)
    colorTextSecondary: '#b8aca7',
    colorTextTertiary: '#a3958f',
    fontFamily: 'var(--font-manrope), system-ui, sans-serif',
    borderRadius: 10,
    borderRadiusLG: 16,
    borderRadiusSM: 6,
    controlHeightLG: 44,
    boxShadowSecondary: '0 12px 32px rgba(0, 0, 0, 0.45)',
  },
  components: {
    Modal: { contentBg: '#1a1012', headerBg: '#1a1012', paddingMD: 24 },
    Table: { colorBgContainer: '#2B1A1C', headerBg: '#1a1012', borderColor: '#4A2E33' },
    Input: { colorBgContainer: '#2B1A1C', inputFontSize: 16, inputFontSizeLG: 16 },
    InputNumber: { inputFontSize: 16, inputFontSizeLG: 16 },
    Select: { colorBgContainer: '#2B1A1C', fontSize: 16, optionFontSize: 15 },
    Button: { fontWeight: 700, primaryColor: '#120d0e', primaryShadow: 'none', defaultShadow: 'none', dangerShadow: 'none' },
    Card: { colorBorderSecondary: '#2f2326', boxShadowTertiary: 'none' },
    Tag: { defaultBg: '#2a2022' },
  }
};

export const defaultLogoUrl = '/jatekok/egyeb.png';

export const STORES = {
  debrecen: { id: 'debrecen', name: 'Tavern Debrecen', color: '#E5B15D' },
  miskolc: { id: 'miskolc', name: 'Tavern Miskolc', color: '#8b5cf6' },
  jatekceh: { id: 'jatekceh', name: 'JátékCéh', color: '#10b981' }
};

export { getGameConfig };

export const getCategoryImage = (category) => {
  return getGameConfig(category).logo || defaultLogoUrl;
};


// a Pokémon prerelease-nek saját jelentkező oldala van (lib/prerelease.js)
export const registrationPageUrl = (evt) => (isPokemonPrerelease(evt) ? prereleasePath(evt) : `/jelentkezes/${encodeURIComponent(String(evt._id || evt.id))}`);
export const checkinPageUrl = (evt) => `/admin/checkin?event=${encodeURIComponent(String(evt._id || evt.id))}`;

export const eventShareUrl = (evt) => `${window.location.origin}/esemeny/${encodeURIComponent(String(evt._id || evt.id))}`;

// Esemény megosztása: telefonon a rendszer megosztó menüje, gépen a link vágólapra másolása.
// copyOnly: mindig azonnal vágólapra másol (admin felület); iconOnly: csak ikon, felirat nélkül
export const ShareEventButton = ({ evt, messageApi, copyOnly = false, iconOnly = false, ...buttonProps }) => {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return undefined;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);
  const share = async () => {
    const url = eventShareUrl(evt);
    if (!copyOnly && navigator.share) {
      try { await navigator.share({ title: evt.name, url }); return; }
      catch (e) { if (e?.name === 'AbortError') return; /* egyébként vágólapra másolunk */ }
    }
    if (await copyText(url)) setCopied(true);
    else messageApi?.info({ content: url, duration: 10 });
  };
  return <Button icon={<ShareAltOutlined />} onClick={share} title={copyOnly ? 'Megosztás – link másolása' : undefined} {...buttonProps}>{iconOnly ? null : <SwapText text={copied ? 'Kimásolva' : 'Megosztás'} sizes={['Megosztás', 'Kimásolva']} />}</Button>;
};

// Különleges esemény (szett megjelenés, expo...) címkéje; versenynél nem jelenik meg
export const EventTypeTag = ({ evt, size = 'default' }) => {
  if (!isSpecialEvent(evt)) return null;
  const t = getEventTypeConfig(evt);
  const big = size === 'large';
  return (
    <Tag style={{ background: t.gradient, border: `1px solid ${t.color}`, color: '#fff', fontWeight: 'bold', fontSize: big ? 14 : 12, padding: big ? '4px 12px' : '1px 8px', textShadow: '0 1px 2px rgba(0,0,0,0.5)', boxShadow: `0 0 8px ${t.color}88` }}>
      {t.label}
    </Tag>
  );
};

// Játékszűrésnél a másik bolt eseménye (lásd PublicCalendar): halványan, a bolt nevével jelenik meg
export const otherStore = (evt) => (evt._otherStore ? STORES[evt._otherStore] : null);
export const OtherStoreTag = ({ evt }) => { const s = otherStore(evt); return s ? <Tag style={{ margin: 0, background: 'transparent', borderColor: s.color, color: s.color }}>{s.name}</Tag> : null; };

// A különleges események megjelenéséhez (keret, fény) a globals.css a --special-color változót használja
export const specialVars = (evt) => (isSpecialEvent(evt) ? { '--special-color': getEventTypeConfig(evt).color } : {});

// Jelentkezők rövidített nevei (Vezetéknév + kezdőbetű); `max` felett "+N" jelzéssel
// numbered: a várólistán sorszámmal (1. = ő lép elő legközelebb; a lista jelentkezési sorrendben jön)
export const AttendeeNames = ({ attendees, max = Infinity, size = 'default', numbered = false }) => {
  const list = attendees || [];
  if (list.length === 0) return null;
  const shown = list.slice(0, max);
  const rest = list.length - shown.length;
  const fontSize = size === 'small' ? '12px' : '14px';
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
      {shown.map((a, i) => (
        <Tag key={i} style={{ margin: 0, fontSize, background: a.queue ? 'transparent' : '#3a2a14', color: a.queue ? '#baaaac' : '#E5B15D', borderColor: a.queue ? '#4A2E33' : '#6b4f22', borderStyle: a.queue ? 'dashed' : 'solid' }} title={a.queue ? (numbered ? `${i + 1}. a várólistán` : 'Várólistán') : undefined} {...(numbered && { 'data-varolista-sorszam': i + 1 })}>{numbered ? `${i + 1}. ` : ''}{a.name}</Tag>
      ))}
      {rest > 0 && <Tag style={{ margin: 0, fontSize, background: 'transparent', color: '#baaaac', borderColor: '#4A2E33' }}>+{rest}</Tag>}
    </div>
  );
};
