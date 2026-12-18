import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { getTavernDb } from '@/lib/mongodb';
import { logSystemError } from '@/lib/systemLog';
import { verifyAdmin } from '@/lib/auth';
import { billingoAdapter } from '@/lib/billingo';
import { ORDERS } from '@/lib/shop/orders';
import { canSeeOrders, canManageOrder, adminOrder } from '@/lib/shop/orderAccess';
import { retryInvoice } from '@/lib/shop/retryInvoice';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(request, { params }) {
  try {
    const session = await verifyAdmin();
    if (!session) return NextResponse.json({ error: 'Jogosulatlan hozzáférés' }, { status: 401 });
    if (!canSeeOrders(session)) return NextResponse.json({ error: 'Nincs jogosultságod a rendelésekhez. A tulajdonos adhat hozzáférést.' }, { status: 403 });
    const { id } = await params;
    if (!ObjectId.isValid(String(id)) || String(id).length !== 24) return NextResponse.json({ error: 'Ismeretlen rendelés.' }, { status: 404 });
    const db = await getTavernDb();
    const order = await db.collection(ORDERS).findOne({ _id: new ObjectId(String(id)) });
    if (!order || !canManageOrder(session, order)) return NextResponse.json({ error: 'Ismeretlen rendelés.' }, { status: 404 });
    const result = await retryInvoice(db, order, { billingo: billingoAdapter(), logError: logSystemError, adminName: session.displayName || session.username });
    if (!result.ok) return NextResponse.json({ error: result.error, code: result.code }, { status: result.status });
    const fresh = await db.collection(ORDERS).findOne({ _id: order._id });
    return NextResponse.json({ success: true, order: adminOrder(fresh) });
  } catch (error) {
    console.error('retry invoice error:', error);
    await logSystemError('admin-orders: számla újrapróbálása', error);
    return NextResponse.json({ error: 'A számla újrapróbálása most nem sikerült.' }, { status: 500 });
  }
}
