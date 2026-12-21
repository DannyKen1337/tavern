import { NextResponse } from 'next/server';
import { getTavernDb } from '@/lib/mongodb';
import { logSystemError } from '@/lib/systemLog';
import { verifyAdmin } from '@/lib/auth';
import { isBillingoConfigured } from '@/lib/billingo';
import { paymentMode } from '@/lib/stripe';
import { ORDERS, ensureShopIndexes } from '@/lib/shop/orders';
import { canSeeOrders, orderStoresFor, orderListFilter, parseListQuery, adminOrder, ORDERS_PAGE_SIZE, ORDER_VIEWS } from '@/lib/shop/orderAccess';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  try {
    const session = await verifyAdmin();
    if (!session) return NextResponse.json({ error: 'Jogosulatlan hozzáférés' }, { status: 401 });
    if (!canSeeOrders(session)) return NextResponse.json({ error: 'Nincs jogosultságod a rendelésekhez. A tulajdonos adhat hozzáférést.' }, { status: 403 });
    const stores = orderStoresFor(session);
    const query = parseListQuery(new URL(request.url).searchParams);
    const db = await getTavernDb();
    await ensureShopIndexes(db);
    const filter = orderListFilter(query, stores);
    const base = { q: query.q, store: query.store };
    const [total, rows, missing, ...viewCounts] = await Promise.all([
      db.collection(ORDERS).countDocuments(filter),
      db.collection(ORDERS).find(filter).sort({ createdAt: query.view === 'todo' ? 1 : -1 }).skip((query.page - 1) * ORDERS_PAGE_SIZE).limit(ORDERS_PAGE_SIZE).toArray(),
      db.collection(ORDERS).countDocuments(orderListFilter({ invoice: 'missing' }, stores)),
      ...ORDER_VIEWS.map(view => db.collection(ORDERS).countDocuments(orderListFilter({ ...base, view }, stores))),
    ]);
    return NextResponse.json({
      orders: rows.map(adminOrder),
      total,
      page: query.page,
      pageSize: ORDERS_PAGE_SIZE,
      stores,
      invoiceMissing: missing,
      counts: Object.fromEntries(ORDER_VIEWS.map((v, i) => [v, viewCounts[i]])),
      billingoConfigured: isBillingoConfigured(),
      paymentMode: paymentMode(),
    });
  } catch (error) {
    console.error('admin orders error:', error);
    await logSystemError('admin-orders', error);
    return NextResponse.json({ error: 'A rendeléseket most nem sikerült betölteni.' }, { status: 500 });
  }
}
