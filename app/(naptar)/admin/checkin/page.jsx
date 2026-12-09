"use client";
import { Suspense } from 'react';
import { useSearchParams, redirect } from 'next/navigation';
import CheckinView from '@/components/CheckinView';
import AdminPage, { AdminLoading } from '@/components/AdminPage';
import AdminPhoneTabs from '@/components/AdminPhoneTabs';
import { useCalendar } from '@/app/useCalendar';
import { useLoaderGate } from '@/lib/loaderGate';

function CheckinContent() {
  const app = useCalendar();
  // a betöltő megvárja a már elkezdett kockadobás végét (lib/loaderGate.js)
  const waiting = useLoaderGate(app.loading);
  const eventId = useSearchParams().get('event');

  if (waiting) return <AdminLoading name={app.userDisplayName} />;
  // Csak bejelentkezett szervezőknek
  if (app.userRole !== 'admin' && app.userRole !== 'owner') redirect('/admin');

  return (
    <AdminPage title="Check-in" width="narrow" back={eventId ? '/admin/checkin' : '/admin'} backLabel={eventId ? 'Események' : 'Admin'} phoneTabs={<AdminPhoneTabs app={app} current="checkin" />}>
      {app.contextHolder}
      <CheckinView app={app} eventId={eventId} />
    </AdminPage>
  );
}

// A useSearchParams miatt Suspense határ kell (lásd Next.js dokumentáció)
export default function CheckinPage() {
  return (
    <Suspense fallback={<AdminLoading />}>
      <CheckinContent />
    </Suspense>
  );
}
