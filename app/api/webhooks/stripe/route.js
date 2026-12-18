import { NextResponse } from 'next/server';
import { getTavernDb } from '@/lib/mongodb';
import { logSystemError } from '@/lib/systemLog';
import { appUrl } from '@/lib/mailer';
import { stripeConfig, verifyStripeSignature } from '@/lib/stripe';
import { ensureShopIndexes, handleStripeEvent } from '@/lib/shop/orders';
import { shopEffects } from '@/lib/shop/effects';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(request) {
  const { webhookSecret } = stripeConfig();
  if (!webhookSecret) return NextResponse.json({ error: 'A Stripe webhook nincs beállítva.' }, { status: 503 });
  const payload = await request.text();
  if (!verifyStripeSignature(payload, request.headers.get('stripe-signature'), webhookSecret)) {
    return NextResponse.json({ error: 'Érvénytelen aláírás.' }, { status: 400 });
  }
  let event;
  try { event = JSON.parse(payload); } catch { return NextResponse.json({ error: 'Hibás adat.' }, { status: 400 }); }
  try {
    const db = await getTavernDb();
    await ensureShopIndexes(db);
    const result = await handleStripeEvent(db, event, shopEffects(db, { subject: appUrl(request) }));
    return NextResponse.json({ received: true, action: result.action });
  } catch (error) {
    console.error('stripe webhook error:', error);
    await logSystemError('stripe webhook', error, { type: event?.type });
    return NextResponse.json({ error: 'Feldolgozási hiba.' }, { status: 500 });
  }
}
