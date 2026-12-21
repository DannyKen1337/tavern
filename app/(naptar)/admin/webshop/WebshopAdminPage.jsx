"use client";
import { redirect } from 'next/navigation';
import { useCalendar } from '@/app/useCalendar';
import { useLoaderGate } from '@/lib/loaderGate';
import AdminPage, { AdminLoading } from '@/components/AdminPage';
import WebshopAdmin from '@/components/WebshopAdmin';

export default function WebshopAdminPage({ initialTab }) {
  const app = useCalendar();
  const waiting = useLoaderGate(app.loading);
  if (waiting) return <AdminLoading name={app.userDisplayName} />;
  const owner = app.userRole === 'owner';
  const staff = owner || app.userRole === 'admin';
  const access = { orders: staff && (owner || app.hasFeature('orders')), products: staff && (owner || app.hasFeature('preorders')) };
  if (!access.orders && !access.products) redirect('/admin');
  return (
    <AdminPage title="Webshop" sub="Itt látod, kinek kell átadni a rendelését, és itt teszed fel a termékeket." width="wide">
      {app.contextHolder}
      <WebshopAdmin initialTab={initialTab} access={access} />
    </AdminPage>
  );
}
