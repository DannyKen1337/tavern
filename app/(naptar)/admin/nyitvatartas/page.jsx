"use client";
import { redirect } from 'next/navigation';
import { useCalendar } from '@/app/useCalendar';
import { useLoaderGate } from '@/lib/loaderGate';
import AdminPage, { AdminLoading } from '@/components/AdminPage';
import StoreClosuresAdmin from '@/components/StoreClosuresAdmin';

// Nyitvatartás: rendkívüli zárva napok („Nyitvatartás” jog; a kezelt boltokban): a naptár és a weboldal „Ma zárva” feliratot és üzenetet mutat
export default function ClosuresPage() {
  const app = useCalendar();
  const waiting = useLoaderGate(app.loading);
  if (waiting) return <AdminLoading name={app.userDisplayName} />;
  if (app.userRole !== 'owner' && !(app.userRole === 'admin' && app.hasFeature('closures'))) redirect('/admin');
  return (
    <AdminPage title="Nyitvatartás">
      {app.contextHolder}
      <StoreClosuresAdmin app={app} />
    </AdminPage>
  );
}
