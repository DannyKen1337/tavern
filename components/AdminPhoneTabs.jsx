"use client";
import Link from 'next/link';
import { CalendarOutlined, ScheduleOutlined, InboxOutlined, MobileOutlined, AppstoreOutlined } from '@ant-design/icons';
import s from './AdminPhoneTabs.module.css';

// Telefonon az admin alsó sávja az aloldalakon is (2026-12-09, a felhasználó kérése: a Check-in gomb után eltűnt):
// ugyanazok a fülek, mint az admin felületen (AdminApp): Események, Foglalások, Levelek, Check-in, Továbbiak, a
// darabszámokkal. Gépen nem látszik (ott a visszalépés a felső sávban van). current: a megnyitott fül kulcsa.
export default function AdminPhoneTabs({ app, current }) {
  const isOwner = app.userRole === 'owner';
  const has = (feature) => isOwner || app.hasFeature?.(feature);
  const pending = (app.tableBookings || []).filter(b => b.status === 'pending').length;
  const unreadInbox = app.inbox?.unread || 0;
  const tabs = [
    ['esemenyek', 'Események', CalendarOutlined, '/admin?lap=esemenyek'],
    has('tableBookings') && ['foglalasok', 'Foglalások', ScheduleOutlined, '/admin?lap=foglalasok', pending, 'új foglalási kérés'],
    has('mailbox') && ['levelek', 'Levelek', InboxOutlined, '/admin/levelek', unreadInbox, 'új levél'],
    ['checkin', 'Check-in', MobileOutlined, '/admin/checkin'],
    ['tovabbiak', 'Továbbiak', AppstoreOutlined, '/admin?lap=tovabbiak'],
  ].filter(Boolean);
  return (
    <nav className={s.bar} aria-label="Admin" data-also-sav>
      {tabs.map(([key, label, Icon, href, count, countLabel]) => (
        <Link key={key} href={href} className={s.tab} aria-current={current === key ? 'page' : undefined} data-ful={key}>
          <Icon className={s.icon} aria-hidden="true" />
          {label}
          {count > 0 && <span className={s.count} aria-label={`${count} ${countLabel}`}>{count}</span>}
        </Link>
      ))}
    </nav>
  );
}
