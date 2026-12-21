import { NextResponse } from 'next/server';
import { getTavernDb } from '@/lib/mongodb';
import { verifyAdmin } from '@/lib/auth';
import { hasFeature } from '@/lib/permissions';
import { isBillingoConfigured, billingoConfig } from '@/lib/billingo';
import { paymentMode, stripeConfig } from '@/lib/stripe';
import { shippingMethods } from '@/lib/shop/shipping';
import { SHOP_FILTER } from '@/lib/shop/catalogView';
import { ORDERS } from '@/lib/shop/orders';
import { canSeeOrders, orderStoresFor, orderListFilter } from '@/lib/shop/orderAccess';

export const dynamic = 'force-dynamic';

export async function GET() {
  const session = await verifyAdmin();
  if (!session) return NextResponse.json({ error: 'Jogosulatlan hozzáférés' }, { status: 401 });
  const orders = canSeeOrders(session);
  const products = hasFeature(session, 'preorders');
  if (!orders && !products) return NextResponse.json({ error: 'Nincs jogosultságod a webshophoz.' }, { status: 403 });
  try {
    const db = await getTavernDb();
    const stores = orderStoresFor(session);
    const [listed, waiting, todo, missing] = await Promise.all([
      db.collection('preorder_products').countDocuments(SHOP_FILTER),
      orders ? db.collection(ORDERS).countDocuments(orderListFilter({ status: 'paid' }, stores)) : 0,
      orders ? db.collection(ORDERS).countDocuments(orderListFilter({ view: 'todo' }, stores)) : 0,
      orders ? db.collection(ORDERS).countDocuments(orderListFilter({ invoice: 'missing' }, stores)) : 0,
    ]);
    const vat = billingoConfig().vat;
    return NextResponse.json({
      access: { orders, products },
      payment: paymentMode(),
      webhook: !!stripeConfig().webhookSecret,
      billingo: isBillingoConfigured(),
      vat: vat || null,
      shipping: Object.values(shippingMethods()).map(m => ({ type: m.type, label: m.label, enabled: m.enabled, feeHuf: m.feeHuf })),
      listedProducts: listed,
      paidOrders: waiting,
      todoOrders: todo,
      invoiceMissing: missing,
    });
  } catch (error) {
    console.error('admin webshop status error:', error);
    return NextResponse.json({ error: 'Az állapotot most nem sikerült betölteni.' }, { status: 500 });
  }
}
