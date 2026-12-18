import { NextResponse } from 'next/server';
import { getTavernDb } from '@/lib/mongodb';
import { logSystemError } from '@/lib/systemLog';
import { consumeRateLimit, isValidEmail } from '@/lib/rateLimit';
import { normalizePhone } from '@/lib/preorders';
import { reservedByProduct, toObjectId } from '@/lib/preorderData';
import { appUrl } from '@/lib/mailer';
import { refreshPublic, TAG } from '@/lib/publicCache';
import { getPlayerAccount } from '@/lib/playerAccount';
import { paymentMode, checkoutSessionParams, createCheckoutSession, mockSession } from '@/lib/stripe';
import { normalizeCartItems, priceOrder } from '@/lib/shop/pricing';
import { resolveShipping } from '@/lib/shop/shipping';
import { reserveStock, releaseStock } from '@/lib/shop/stock';
import { ensureShopIndexes, createPendingOrder, attachStripeSession, cancelPendingOrder, releaseExpiredReservations } from '@/lib/shop/orders';

export const dynamic = 'force-dynamic';

const fail = (error, status = 400, extra = {}) => NextResponse.json({ error, ...extra }, { status });

export async function POST(request) {
  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') return fail('Hiányzó adatok.');
    if (body.website) return fail('A rendelés most nem sikerült.');

    const mode = paymentMode();
    if (mode === 'off') return fail('Az online fizetés még nincs bekapcsolva.', 503, { code: 'payments_off' });

    const name = String(body.customer?.name ?? '').trim().replace(/\s+/g, ' ');
    const email = String(body.customer?.email ?? '').trim().toLowerCase();
    const phone = normalizePhone(body.customer?.phone);
    if (!name || name.length > 120) return fail('Add meg a teljes neved.', 400, { field: 'name' });
    if (!isValidEmail(email)) return fail('Érvényes e-mail-címet adj meg.', 400, { field: 'email' });
    if (!phone) return fail('Érvényes telefonszámot adj meg (pl. +36 30 123 4567).', 400, { field: 'phone' });
    if (body.acceptTerms !== true) return fail('A rendeléshez fogadd el az ÁSZF-et.', 400, { field: 'terms' });

    const cart = normalizeCartItems(body.items);
    if (cart.error) return fail(cart.error, 400, { field: cart.field });

    const db = await getTavernDb();
    const settings = await db.collection('settings').findOne({ _id: 'global_settings' });
    if (settings?.isMaintenance) return fail('A rendelés átmenetileg nem elérhető. Kérjük, nézz vissza később!', 503);

    const ip = (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown';
    const allowed = await consumeRateLimit(db, `shop-checkout-ip:${ip}`, 20, 60 * 60 * 1000)
      && await consumeRateLimit(db, `shop-checkout:${email}`, 10, 60 * 60 * 1000);
    if (!allowed) return fail('Túl sok próbálkozás. Próbáld újra később.', 429);

    await ensureShopIndexes(db);
    await releaseExpiredReservations(db).catch((err) => logSystemError('shop: lejárt foglalások', err));

    const products = await db.collection('preorder_products').find({ _id: { $in: cart.items.map(i => toObjectId(i.productId)) } }).toArray();
    const shipping = resolveShipping(body.shipping, products);
    if (shipping.error) return fail(shipping.error, 400, { field: shipping.field });
    const priced = priceOrder(products, cart.items, shipping.shipping);
    if (priced.error) return fail(priced.error, 409, { field: priced.field, productId: priced.productId });

    const committed = await reservedByProduct(db, cart.items.map(i => i.productId));
    const reserved = await reserveStock(db, cart.items, { committed });
    if (!reserved.ok) {
      const p = products.find(x => String(x._id) === reserved.productId);
      return fail(`A(z) „${p?.name || 'termék'}” ebből a mennyiségből most nem elérhető. Frissítsd az oldalt, és próbáld újra.`, 409, { field: 'items', productId: reserved.productId });
    }

    const account = await getPlayerAccount().catch(() => null);
    const order = await createPendingOrder(db, { lines: priced.lines, shipping: shipping.shipping, customer: { name, email, phone }, totalHuf: priced.totalHuf, accountId: account ? String(account._id) : null })
      .catch(async (err) => { await releaseStock(db, cart.items); throw err; });

    let session;
    try {
      const base = appUrl(request);
      session = mode === 'stripe'
        ? await createCheckoutSession(checkoutSessionParams(order, { baseUrl: base, expiresAt: order.reservedUntil }))
        : mockSession(order, base);
    } catch (err) {
      await cancelPendingOrder(db, order._id, 'stripe_error');
      await logSystemError('shop: Stripe fizetés indítása', err, { orderNumber: order.orderNumber });
      return fail('A fizetést most nem sikerült elindítani. Próbáld újra pár perc múlva.', 502);
    }
    await attachStripeSession(db, order._id, session.id);
    refreshPublic(TAG.elorendeles);

    return NextResponse.json({ success: true, orderNumber: order.orderNumber, checkoutUrl: session.url, mock: mode === 'mock' });
  } catch (error) {
    console.error('shop checkout error:', error);
    await logSystemError('shop: fizetés indítása', error);
    return fail('A rendelés most nem sikerült. Próbáld újra később.', 500);
  }
}
