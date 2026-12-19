"use client";
import { useEffect, useSyncExternalStore } from 'react';
import { usePathname } from 'next/navigation';
import { isBarPage, isPublicTop, savePage, setupApp, subscribeOnline } from '@/lib/installApp';
import AppBar from './AppBar';
import InstallPrompt from './InstallPrompt';
import Notifications from './Notifications';
import Toaster from './ui/Toaster';
import s from './AppSetup.module.css';

export default function AppSetup() {
  const pathname = usePathname();
  const offline = useSyncExternalStore(subscribeOnline, () => !navigator.onLine && isPublicTop(), () => false);
  useEffect(() => setupApp(), []);
  useEffect(() => { savePage(pathname); }, [pathname]);
  return (
    <>
      <div role="status">{offline && <p className={s.offline} data-nincs-kapcsolat>Nincs internet. A legutóbb mentett adatokat látod.</p>}</div>
      {!offline && <InstallPrompt pathname={pathname} />}
      <AppBar pathname={pathname} />
      {isBarPage(pathname) && <Notifications pathname={pathname} />}
      <Toaster />
    </>
  );
}
