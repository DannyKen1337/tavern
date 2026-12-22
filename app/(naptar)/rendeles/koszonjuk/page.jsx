import Link from 'next/link';
import { getTavernDb } from '@/lib/mongodb';
import { ORDERS } from '@/lib/shop/orders';
import { formatHuf } from '@/lib/shop/money';
import { canViewOrder, parseThanksQuery, thanksSummary } from '@/lib/shop/thanks';
import { SHOP_CONTACT } from '@/lib/shop/storeDetails';
import { toObjectId } from '@/lib/preorderData';
import { getPlayerAccount } from '@/lib/playerAccount';
import ShopClearCart from '@/components/ShopClearCart';
import ThanksRefresh from '@/components/ThanksRefresh';
import { ShopShell } from '@/components/ShopParts';
import s from '@/components/Shop.module.css';

export const metadata = { title: 'Rendelés – Tavern', robots: { index: false } };
export const dynamic = 'force-dynamic';

async function loadSummary({ number, sessionId }) {
  if (!number) return null;
  try {
    const account = await getPlayerAccount().catch(() => null);
    if (!sessionId && !account) return null;
    const db = await getTavernDb();
    const order = await db.collection(ORDERS).findOne({ orderNumber: number });
    if (!canViewOrder(order, { sessionId, accountId: account ? String(account._id) : null })) return null;
    const ids = (order.items || []).map(l => toObjectId(l.productId)).filter(Boolean);
    const products = ids.length ? await db.collection('preorder_products').find({ _id: { $in: ids } }, { projection: { kind: 1, releaseDate: 1, images: 1 } }).toArray() : [];
    return thanksSummary(order, products);
  } catch {
    return null;
  }
}

function Message({ title, children, state, action }) {
  return (
    <div className={`${s.empty} ${s.thanksMsg}`} data-rendeles-allapot={state}>
      <h1 className={s.h2}>{title}</h1>
      {children}
      {action}
    </div>
  );
}

export default async function OrderThanksPage({ searchParams }) {
  const query = parseThanksQuery(await searchParams);
  if (query.cancelled) {
    return (
      <ShopShell back={{ href: '/webshop/kosar', label: 'Kosár' }}>
        <Message title="A fizetés megszakadt" state="megszakitva" action={<Link href="/webshop/kosar" className={s.linkBtn}>Vissza a kosárhoz</Link>}>
          <p>Nem történt fizetés. A termékeket fél órán át még félretesszük neked, utána újra elérhetők lesznek.</p>
        </Message>
      </ShopShell>
    );
  }

  const order = await loadSummary(query);
  if (!order) {
    return (
      <ShopShell back={{ href: '/webshop', label: 'Webshop' }}>
        <Message title="Köszönjük!" state="ismeretlen" action={<Link href="/webshop" className={s.linkBtn}>Vissza a webshopba</Link>}>
          <p>Ha fizettél, pár percen belül e-mailben megkapod a visszaigazolást a rendelésszámmal és az átvétel részleteivel.</p>
          <p>Ha nem jön meg, írj nekünk: <a href={`mailto:${SHOP_CONTACT.email}`} className={s.inlineLink}>{SHOP_CONTACT.email}</a></p>
        </Message>
      </ShopShell>
    );
  }

  if (order.status !== 'paid') {
    const waiting = order.status === 'pending_payment';
    return (
      <ShopShell back={{ href: '/webshop', label: 'Webshop' }}>
        {waiting && <ThanksRefresh />}
        <Message title={waiting ? 'Feldolgozzuk a fizetésed' : 'Ez a rendelés nem lett kifizetve'} state={order.status} action={<Link href={waiting ? '/webshop' : '/webshop/kosar'} className={s.linkBtn}>{waiting ? 'Vissza a webshopba' : 'Vissza a kosárhoz'}</Link>}>
          <p>{waiting ? 'Pár másodperc, és ez az oldal magától frissül. A visszaigazolást e-mailben is elküldjük.' : 'A fizetés nem jött létre, ezért a termékeket már nem tartjuk félre. Próbáld újra a kosárból.'}</p>
          <p className={s.num}>Rendelésszám: <b data-rendelesszam>{order.orderNumber}</b></p>
        </Message>
      </ShopShell>
    );
  }

  return (
    <ShopShell back={{ href: '/webshop', label: 'Webshop' }}>
      <ShopClearCart />
      <div className={s.thanks} data-rendeles-allapot="paid">
        <div className={s.thanksHead}>
          <span className={s.okMark} aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.2 4.2L19 7" /></svg></span>
          <h1 className={s.title}>Köszönjük a rendelésed!</h1>
          <p className={s.sub}>Megkaptuk a fizetésed. A visszaigazolást és a számlát e-mailben küldjük.</p>
        </div>
        <div className={s.cartLayout}>
          <section className={s.panel} aria-labelledby="rendeles-tetelek">
            <h2 id="rendeles-tetelek" className={s.h2}>A rendelésed</h2>
            <ul className={s.lines} data-koszono-tetelek>
              {order.items.map(l => (
                <li key={l.productId} className={s.line}>
                  <span className={s.lineImg}>{l.image ? <img src={l.image} alt="" width="64" height="64" /> : null}</span>
                  <div className={s.lineMain}>
                    <div className={s.lineTop}><span className={s.lineName}>{l.name}</span><b className={s.lineSum}>{formatHuf(l.lineHuf)}</b></div>
                    <span className={`${s.note} ${s.num}`}>{l.quantity} db × {formatHuf(l.unitPriceHuf)} · {l.kind === 'stock' ? 'készletről' : 'előrendelés'}</span>
                  </div>
                </li>
              ))}
            </ul>
            {order.feeHuf > 0 && <div className={`${s.subTotal} ${s.num}`}><span>Szállítás</span><span>{formatHuf(order.feeHuf)}</span></div>}
            <div className={s.total}><span>Végösszeg</span><span data-vegosszeg>{formatHuf(order.totalHuf)}</span></div>
          </section>

          <section className={s.panel} aria-labelledby="rendeles-atvetel">
            <h2 id="rendeles-atvetel" className={s.h2}>Átvétel</h2>
            <div className={s.orderNo}>
              <span>Rendelésszám</span>
              <b className={s.num} data-rendelesszam>{order.orderNumber}</b>
              <small>Átvételkor mondd be ezt a számot, vagy mutasd meg a visszaigazoló levelet.</small>
            </div>
            {order.store && (
              <div className={s.storeCard} data-koszono-bolt={order.store.id}>
                <b>{order.store.name}</b>
                <span>{order.store.address}</span>
                <span className={s.num}>Nyitva: {order.store.hours}</span>
              </div>
            )}
            <ul className={s.pickList}>
              {order.pickup.map(n => <li key={n.kind} data-atvetel-mikor={n.kind}>{n.text}</li>)}
            </ul>
          </section>
        </div>
        <p className={s.thanksBack}><Link href="/webshop" className={s.linkBtn}>Vissza a webshopba</Link></p>
      </div>
    </ShopShell>
  );
}
