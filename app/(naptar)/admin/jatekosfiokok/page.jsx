"use client";
import { redirect } from 'next/navigation';
import { useCalendar } from '@/app/useCalendar';
import { useLoaderGate } from '@/lib/loaderGate';
import AdminPage, { AdminLoading } from '@/components/AdminPage';
import PlayerAccountsAdmin from '@/components/PlayerAccountsAdmin';

export default function PlayerAccountsPage() {
  const app = useCalendar();
  const waiting = useLoaderGate(app.loading);
  if (waiting) return <AdminLoading name={app.userDisplayName} />;
  if (app.userRole !== 'owner' && !(app.userRole === 'admin' && app.hasFeature('personalData'))) redirect('/admin');

  return (
    <AdminPage title="Játékosfiókok">
      {app.contextHolder}
      <PlayerAccountsAdmin />
    </AdminPage>
  );
}
