import { getTavernDb } from '@/lib/mongodb';
import { ORDERS } from '@/lib/shop/orders';
import ShopClearCart from '@/components/ShopClearCart';

export const metadata = { title: 'Rendelés – Tavern', robots: { index: false } };
export const dynamic = 'force-dynamic';

const ORDER_NUMBER = /^T\d{6}-[2-9A-Z]{5}$/;

export default async function OrderThanksPage({ searchParams }) {
  const { rendeles, megszakitva } = await searchParams;
  const number = typeof rendeles === 'string' && ORDER_NUMBER.test(rendeles) ? rendeles : null;
  let status = null;
  if (number) {
    try {
      const db = await getTavernDb();
      status = (await db.collection(ORDERS).findOne({ orderNumber: number }, { projection: { status: 1 } }))?.status || null;
    } catch {
      status = null;
    }
  }
  const paid = status === 'paid';
  const cancelled = !paid && megszakitva === '1';
  const title = paid ? 'Köszönjük a rendelésed!' : cancelled ? 'A fizetés megszakadt' : 'Feldolgozzuk a fizetésed';
  return (
    <main className="min-h-screen bg-[#121212] flex items-center justify-center p-4">
      <div className="bg-[#1a1012] p-8 rounded-2xl border-2 border-[#4A2E33] shadow-xl w-full max-w-lg text-center" data-rendeles-allapot={status || 'ismeretlen'}>
        {paid && <ShopClearCart />}
        <h1 className="text-3xl font-bold text-[#E5B15D] font-serif mb-4">{title}</h1>
        {number && <p className="text-[#E0D6C8] mb-3">A rendelésed száma: <b data-rendelesszam>{number}</b></p>}
        <p className="text-[#E0D6C8]">
          {paid
            ? 'Megkaptuk a fizetésed. A visszaigazolást és a számlát e-mailben küldjük.'
            : cancelled
              ? 'Nem történt fizetés. A termékeket fél órán át még félretesszük neked, utána újra elérhetők lesznek.'
              : 'Ha fizettél, pár másodperc múlva megérkezik a visszaigazoló levél. Ha nem jön, írj nekünk a rendelésszámmal.'}
        </p>
        <p className="mt-6 flex justify-center gap-6"><a href={cancelled ? '/webshop/kosar' : '/webshop'} className="text-[#E5B15D] inline-flex items-center min-h-[44px]">{cancelled ? 'Vissza a kosárhoz' : 'Vissza a webshopba'}</a></p>
      </div>
    </main>
  );
}
