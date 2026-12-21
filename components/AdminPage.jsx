"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { ConfigProvider, theme } from 'antd';
import s from './AdminPage.module.css';
import { WELCOME_KEY } from '@/lib/displayName';
import DiceRoll from '@/components/DiceRoll';
import { loginDiceAllowed, claimLoginDice } from '@/lib/loaderGate';

// Az admin aloldalainak közös kerete (Generátor, Check-in, Előrendelés, Ligák, Statisztika, Felhasználók, Rendszer,
// Telítettség), az admin felület (AdminApp) kinézetével: egyszerű, sötét, gyors. Felül sáv a visszalépéssel,
// alatta a cím és az oldal tartalma. width: 'narrow' (űrlapok, check-in), 'normal' vagy 'wide' (táblázatok).

// Az admin felületek antd témája: az AdminApp színei (arany csak a fő gombon és a kiemelt adaton)
export const adminTheme = {
  algorithm: theme.darkAlgorithm,
  token: {
    colorPrimary: '#e5b15d',
    colorBgBase: '#0f0b0c',
    colorBgContainer: '#191314',
    colorBgElevated: '#1d1517',
    colorBorder: '#3a2d30',
    colorBorderSecondary: '#241b1d',
    colorText: '#f3ece3',
    colorTextSecondary: '#b8aca7',
    colorTextTertiary: '#9a8d89',
    colorTextPlaceholder: '#a8999b',
    colorTextHeading: '#f3ece3',
    colorLink: '#e5b15d',
    colorError: '#ef7b74',
    borderRadius: 8,
    borderRadiusLG: 12,
    borderRadiusSM: 6,
    controlHeightLG: 44,
    motionDurationMid: '0.18s',
    motionDurationSlow: '0.2s',
    fontFamily: 'var(--font-manrope), system-ui, sans-serif',
  },
  components: {
    Modal: { contentBg: '#1d1517', headerBg: '#1d1517', titleColor: '#f3ece3' },
    Table: { colorBgContainer: '#191314', headerBg: '#161112', headerColor: '#a89c98', headerSplitColor: 'transparent', borderColor: '#241b1d', rowHoverBg: '#1f1819', cellPaddingBlock: 12, cellPaddingInline: 14, headerBorderRadius: 0 },
    Drawer: { colorBgElevated: '#151011', footerPaddingBlock: 12, footerPaddingInline: 20 },
    Input: { colorBgContainer: '#2a2022', inputFontSizeLG: 16 },
    InputNumber: { colorBgContainer: '#2a2022', inputFontSizeLG: 16 },
    Select: { colorBgContainer: '#2a2022', fontSizeLG: 16 },
    DatePicker: { colorBgContainer: '#2a2022' },
    Tabs: { itemSelectedColor: '#f3ece3', inkBarColor: '#e5b15d', itemColor: '#9a8d89', itemHoverColor: '#f3ece3' },
    Segmented: { itemSelectedBg: '#f3ece3', itemSelectedColor: '#120d0e', trackBg: '#191314' },
    Button: { primaryColor: '#120d0e', defaultBg: '#2a2022', defaultBorderColor: '#2a2022', defaultColor: '#f3ece3' },
  },
};

const WIDTHS = { narrow: s.narrow, normal: s.normal, wide: s.wide };

// Betöltés közben üdvözlő képernyő: „Üdvözöllek, <teljes név>!”, és hosszabb betöltésnél (0,9 mp után) alatta egy
// eldobott 3D dobókocka (components/DiceRoll.jsx: véletlen 1–20, 20-asnál kis ünneplés), de csak belépéskor
// (munkamenetenként egyszer: lib/loaderGate.js); a többi betöltésnél csak egy egyszerű töltőanimáció (forgó kör). A név a munkamenetből jön
// (name); amíg az nincs meg, a böngészőben az utoljára belépett név (WELCOME_KEY, csak kényelmi: kijelentkezéskor
// törlődik), így a köszöntés rögtön látszik. Gyors betöltésnél (0,25 mp alatt) fel sem villan.
const readWelcomeName = () => { try { return localStorage.getItem(WELCOME_KEY) || ''; } catch { return ''; } };
const noSubscribe = () => () => {};

export function AdminLoading({ name = '' }) {
  const cached = useSyncExternalStore(noSubscribe, readWelcomeName, () => '');
  const shown = String(name || cached || '').trim();
  // a kocka csak belépéskor (a lap első megjelenésekor döntjük el, a böngésző tárhelyéből)
  const [diceOk, setDiceOk] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setDiceOk(loginDiceAllowed()); }, []);
  // ha egy belépett felhasználó első betöltése lement (a kocka nélkül is), a kocka erre a munkamenetre elfogyott
  const nameRef = useRef(name);
  useEffect(() => { nameRef.current = name; });
  useEffect(() => () => { if (nameRef.current) claimLoginDice(); }, []);
  // a többi betöltésnél (nem belépéskor) csak egy egyszerű töltőanimáció, szöveg nélkül
  if (!diceOk) {
    return (
      <div className={s.loading} role="status" aria-label="Betöltés…" data-tolto>
        <span className={s.spinner} aria-hidden="true" />
      </div>
    );
  }
  return (
    <div className={s.loading} role="status" aria-live="polite" data-udvozlo>
      <div className={s.welcome}>
        <p className={s.welcomeKicker}>Tavern naptár</p>
        <h1 className={s.welcomeTitle} data-udvozlo-nev={shown || undefined}>{shown ? <>Üdvözöllek,<span className={s.welcomeName}>{shown}!</span></> : 'Üdvözöllek!'}</h1>
        <DiceRoll delay={900} enabled={diceOk} onShown={claimLoginDice} />
        <p className={s.welcomeSub}>Betöltjük az adatokat…</p>
      </div>
    </div>
  );
}

// phoneTabs: telefonon az admin alsó sávja (components/AdminPhoneTabs.jsx) azokon az aloldalakon, amelyek abban fülként
// szerepelnek (Check-in, Beérkezett levelek), hogy onnan is el lehessen lépni a többi fülre.
export default function AdminPage({ title, sub, actions, width = 'normal', back = '/admin', backLabel = 'Admin', phoneTabs = null, children }) {
  return (
    <ConfigProvider theme={adminTheme}>
      {/* iPhone: a 16 px alatti beviteli mezőkbe koppintva a Safari ránagyít; az ablakokban (antd) is legyen 16 px */}
      <style>{'@media (pointer: coarse) { .ant-input, .ant-input-affix-wrapper input, .ant-input-number-input, .ant-select-selection-search-input, .ant-select-selection-item, .ant-picker input, textarea.ant-input { font-size: 16px !important; } }'}</style>
      <div className={`${s.shell} ${phoneTabs ? s.withTabs : ''}`}>
        <header className={s.topbar}>
          <Link href={back} className={s.back}>‹ {backLabel}</Link>
          <b className={s.topTitle}>{title}</b>
          <span className={s.topSpacer} />
        </header>
        <main className={`${s.main} ${WIDTHS[width] || s.normal} admin-push-in`}>
          <div className={`${s.titleRow} ${!sub && !actions ? s.titleOnly : ''}`}>
            <div className={s.titleText}>
              <h1 className={s.title}>{title}</h1>
              {sub && <p className={s.sub}>{sub}</p>}
            </div>
            {actions && <div className={s.actions}>{actions}</div>}
          </div>
          {children}
        </main>
        {phoneTabs}
      </div>
    </ConfigProvider>
  );
}
