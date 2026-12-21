import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { getTavernDb } from '@/lib/mongodb';
import { logSystemError } from '@/lib/systemLog';
import { verifyAdmin } from '@/lib/auth';
import { isBillingoConfigured } from '@/lib/billingo';
import { paymentMode } from '@/lib/stripe';
import { ORDERS, ensureShopIndexes } from '@/lib/shop/orders';
import { canSeeOrders, orderStoresFor, orderListFilter, parseListQuery, adminOrder, ORDERS_PAGE_SIZE, ORDER_VIEWS } from '@/lib/shop/orderAccess';
import { parseDateRange } from '@/lib/shop/orderExport';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  try {
    const session = await verifyAdmin();
    if (!session) return NextResponse.json({ error: 'Jogosulatlan hozzáférés' }, { status: 401 });
    if (!canSeeOrders(session)) return NextResponse.json({ error: 'Nincs jogosultságod a rendelésekhez. A tulajdonos adhat hozzáférést.' }, { status: 403 });
    const stores = orderStoresFor(session);
    const searchParams = new URL(request.url).searchParams;
    const query = parseListQuery(searchParams);
    const range = parseDateRange(searchParams);
    const scoped = (q, st) => (range.filter ? { ...orderListFilter(q, st), createdAt: range.filter } : orderListFilter(q, st));
    const db = await getTavernDb();
    await ensureShopIndexes(db);
    const filter = scoped(query, stores);
    const base = { store: query.store };
    const col = db.collection(ORDERS);
    const [total, rows, missing, ...viewCounts] = await Promise.all([
      col.countDocuments(filter),
      col.find(filter).sort({ createdAt: query.view === 'todo' ? 1 : -1 }).skip((query.page - 1) * ORDERS_PAGE_SIZE).limit(ORDERS_PAGE_SIZE).toArray(),
      col.countDocuments(orderListFilter({ invoice: 'missing' }, stores)),
      ...ORDER_VIEWS.map(view => col.countDocuments(scoped({ ...base, view }, stores))),
    ]);
    const [all, paid, pending, expired, invoiceMissingHere, revenue] = await Promise.all([
      col.countDocuments(scoped(base, stores)),
      col.countDocuments(scoped({ ...base, status: 'paid' }, stores)),
      col.countDocuments(scoped({ ...base, status: 'pending_payment' }, stores)),
      col.countDocuments(scoped({ ...base, status: 'expired' }, stores)),
      col.countDocuments(scoped({ ...base, invoice: 'missing' }, stores)),
      col.aggregate([{ $match: scoped({ ...base, status: 'paid' }, stores) }, { $group: { _id: null, sum: { $sum: '$totalHuf' } } }]).toArray(),
    ]);
    const ids = [...new Set(rows.flatMap(o => (o.items || []).map(l => String(l.productId))))].filter(id => ObjectId.isValid(id) && id.length === 24);
    const pics = ids.length ? await db.collection('preorder_products').find({ _id: { $in: ids.map(id => new ObjectId(id)) } }, { projection: { images: { $slice: 1 } } }).toArray() : [];
    const imageOf = new Map(pics.filter(p => p.images?.[0]).map(p => [String(p._id), p.images[0]]));
    return NextResponse.json({
      orders: rows.map(o => { const out = adminOrder(o); out.items = out.items.map(l => ({ ...l, image: imageOf.get(String(l.productId)) || null })); return out; }),
      total,
      page: query.page,
      pageSize: ORDERS_PAGE_SIZE,
      stores,
      invoiceMissing: missing,
      counts: { ...Object.fromEntries(ORDER_VIEWS.map((v, i) => [v, viewCounts[i]])), all, paid, pending, expired, invoiceMissing: invoiceMissingHere },
      revenueHuf: revenue[0]?.sum || 0,
      billingoConfigured: isBillingoConfigured(),
      paymentMode: paymentMode(),
    });
  } catch (error) {
    console.error('admin orders error:', error);
    await logSystemError('admin-orders', error);
    return NextResponse.json({ error: 'A rendeléseket most nem sikerült betölteni.' }, { status: 500 });
  }
}
