"use client";
import Link from 'next/link';
import {
  CopyOutlined, MobileOutlined, ShoppingCartOutlined, TrophyOutlined, BarChartOutlined, TeamOutlined, StarOutlined,
  DashboardOutlined, GlobalOutlined, CalendarOutlined, ContactsOutlined, InboxOutlined, NotificationOutlined, IdcardOutlined, StopOutlined, ShopOutlined } from '@ant-design/icons';
import { GAME_CONFIG } from '@/lib/gameConfig';
import s from './QuickActions.module.css';

const WEBSITE_ADMIN = `${process.env.NEXT_PUBLIC_WEBSITE_URL || '/weblapteszt'}/admin`;

// Az admin gyors gombjai a bejelentkezett felhasználó rangja és jogai szerint:
// mindenkinek Generátor, Check-in, Statisztika, Naptár; a Játékosok annak, aki legalább egy játékot kezel; az Előrendelés, a Webshop (Rendelések és számlák vagy Előrendelés jog), a Pokémon prerelease, a Ligák, a Weboldal és a Felhasználók csak annak,
// akinek a csoportja megadja (a Nyitvatartás is: „Nyitvatartás” jog); a Rendszer csak a tulajdonosnak. Telefonon keretes gombok, mind egyszerre látszik (a felhasználó kérése), gépen egy sorban.
export function quickActionsFor(app) {
  const owner = app.userRole === 'owner';
  const has = (f) => owner || app.hasFeature(f);
  return [
    ['Generátor', '/admin/generator', CopyOutlined],
    ['Check-in', '/admin/checkin', MobileOutlined],
    Object.keys(GAME_CONFIG).some(g => owner || app.canManageGame?.(g)) && ['Játékosok', '/admin/jatekosok', ContactsOutlined],
    has('personalData') && ['Játékosfiókok', '/admin/jatekosfiokok', IdcardOutlined],
    has('preorders') && ['Előrendelés', '/admin/elorendeles', ShoppingCartOutlined],
    (has('orders') || has('preorders')) && ['Webshop', '/admin/webshop', ShopOutlined, 'tab'],
    app.canPrerelease && ['Pokémon prerelease', '/admin/prerelease', StarOutlined],
    has('broadcast') && ['Értesítés küldése', '/admin/ertesitesek', NotificationOutlined],
    has('closures') && ['Nyitvatartás', '/admin/nyitvatartas', StopOutlined],
    has('leagues') && ['Ligák', '/admin/liga', TrophyOutlined],
    has('mailbox') && ['Levelek', '/admin/levelek', InboxOutlined],
    ['Statisztika', '/admin/statisztika', BarChartOutlined],
    has('users') && ['Felhasználók', '/admin/felhasznalok', TeamOutlined],
    owner && ['Rendszer', '/admin/rendszer', DashboardOutlined],
    has('website') && ['Weboldal', WEBSITE_ADMIN, GlobalOutlined, true],
    ['Naptár', '/naptar', CalendarOutlined, true],
  ].filter(Boolean);
}

// Telefonon soronként legfeljebb négy gomb, egyenletesen elosztva (5: 3 + 2, 7: 4 + 3, 13: 4 + 3 + 3 + 3). Visszaadja, hogy az
// i-edik gomb hány tizenketted széles.
export function phoneSpan(i, n) {
  const rows = Math.ceil(n / 4), base = Math.floor(n / rows), longer = n % rows;
  return 12 / (i < longer * (base + 1) ? base + 1 : base);
}
// a keskeny telefonos helyre rövidebb felirat
const SHORT = { 'Pokémon prerelease': 'Prerelease', 'Felhasználók': 'Fiókok', 'Értesítés küldése': 'Értesítés', 'Játékosfiókok': 'Játékosfiók' };

export default function QuickActions({ app }) {
  const items = quickActionsFor(app);
  const label = (text) => (SHORT[text] ? <><span className={s.long}>{text}</span><span className={s.short} aria-hidden="true">{SHORT[text]}</span></> : <span>{text}</span>);
  return (
    <nav className={`${s.quick} ${s.bar}`} style={{ '--n': items.length }} aria-label="Gyors gombok">
      {items.map(([text, href, Icon, external], i) => (external
        ? <a key={href} href={href} className={s.btn} style={{ '--span': phoneSpan(i, items.length) }} aria-label={external === 'tab' ? `${text} (új lapon nyílik)` : text} {...(external === 'tab' ? { target: '_blank', rel: 'noopener' } : {})}><Icon aria-hidden="true" />{label(text)}</a>
        : <Link key={href} href={href} className={s.btn} style={{ '--span': phoneSpan(i, items.length) }} aria-label={text}><Icon aria-hidden="true" />{label(text)}</Link>))}
    </nav>
  );
}
