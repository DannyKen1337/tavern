import { NextResponse } from 'next/server';
import { getTavernDb } from '@/lib/mongodb';
import { appUrl } from '@/lib/mailer';
import { paymentMode } from '@/lib/stripe';
import { ORDERS, ensureShopIndexes, handleStripeEvent } from '@/lib/shop/orders';
import { shopEffects } from '@/lib/shop/effects';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  if (paymentMode() !== 'mock') return NextResponse.json({ error: 'Nem található.' }, { status: 404 });
  const url = new URL(request.url);
  const sessionId = url.searchParams.get('session') || '';
  const cancel = url.searchParams.get('eredmeny') === 'megszakitva';
  const db = await getTavernDb();
  await ensureShopIndexes(db);
  const order = /^cs_mock_[a-f0-9]{24}$/.test(sessionId) ? await db.collection(ORDERS).findOne({ stripeSessionId: sessionId }) : null;
  if (!order) return NextResponse.json({ error: 'Ismeretlen próbafizetés.' }, { status: 404 });
  const session = {
    id: sessionId,
    client_reference_id: String(order._id),
    metadata: { orderId: String(order._id), orderNumber: order.orderNumber },
    payment_status: cancel ? 'unpaid' : 'paid',
    payment_intent: `pi_mock_${order._id}`,
    customer_details: { name: order.customer.name, email: order.customer.email, address: { country: 'HU', postal_code: '4024', city: 'Debrecen', line1: 'Próba utca 1.' } },
  };
  const base = appUrl(request);
  await handleStripeEvent(db, { type: cancel ? 'checkout.session.expired' : 'checkout.session.completed', data: { object: session } }, shopEffects(db, { subject: base }));
  return NextResponse.redirect(`${base}/rendeles/koszonjuk?rendeles=${encodeURIComponent(order.orderNumber)}${cancel ? '&megszakitva=1' : `&session_id=${encodeURIComponent(sessionId)}`}`, 303);
}
