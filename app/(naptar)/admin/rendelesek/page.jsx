"use client";
import { redirect } from 'next/navigation';
import { useCalendar } from '@/app/useCalendar';
import { useLoaderGate } from '@/lib/loaderGate';
import AdminPage, { AdminLoading } from '@/components/AdminPage';
import OrdersAdmin from '@/components/OrdersAdmin';

export default function OrdersPage() {
  const app = useCalendar();
  const waiting = useLoaderGate(app.loading);
  if (waiting) return <AdminLoading name={app.userDisplayName} />;
  if (app.userRole !== 'owner' && !(app.userRole === 'admin' && app.hasFeature('orders'))) redirect('/admin');
  return (
    <AdminPage title="Rendelések">
      {app.contextHolder}
      <OrdersAdmin />
    </AdminPage>
  );
}
