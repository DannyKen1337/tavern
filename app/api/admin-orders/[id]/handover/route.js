import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { getTavernDb } from '@/lib/mongodb';
import { logSystemError } from '@/lib/systemLog';
import { verifyAdmin } from '@/lib/auth';
import { ORDERS } from '@/lib/shop/orders';
import { canSeeOrders, canManageOrder, adminOrder } from '@/lib/shop/orderAccess';

export const dynamic = 'force-dynamic';

export async function POST(request, { params }) {
  try {
    const session = await verifyAdmin();
    if (!session) return NextResponse.json({ error: 'Jogosulatlan hozzáférés' }, { status: 401 });
    if (!canSeeOrders(session)) return NextResponse.json({ error: 'Nincs jogosultságod a rendelésekhez. A tulajdonos adhat hozzáférést.' }, { status: 403 });
    const { id } = await params;
    if (!ObjectId.isValid(String(id)) || String(id).length !== 24) return NextResponse.json({ error: 'Ismeretlen rendelés.' }, { status: 404 });
    const body = await request.json().catch(() => null);
    const handedOver = body?.handedOver === true;
    const db = await getTavernDb();
    const order = await db.collection(ORDERS).findOne({ _id: new ObjectId(String(id)) });
    if (!order || !canManageOrder(session, order)) return NextResponse.json({ error: 'Ismeretlen rendelés.' }, { status: 404 });
    if (order.status !== 'paid') return NextResponse.json({ error: 'Csak kifizetett rendelést lehet átadottnak jelölni.' }, { status: 409 });
    const who = session.displayName || session.username;
    const update = handedOver ? { $set: { handedOverAt: new Date(), handedOverBy: who } } : { $unset: { handedOverAt: '', handedOverBy: '' } };
    await db.collection(ORDERS).updateOne({ _id: order._id }, update);
    await db.collection('audit_logs').insertOne({ adminName: session.username, action: 'WEBSHOP ÁTADÁS', details: `${order.orderNumber}: ${handedOver ? 'átadva a vevőnek' : 'átadás visszavonva'}`, date: new Date() });
    const fresh = await db.collection(ORDERS).findOne({ _id: order._id });
    return NextResponse.json({ success: true, order: adminOrder(fresh) });
  } catch (error) {
    console.error('order handover error:', error);
    await logSystemError('admin-orders: átadás', error);
    return NextResponse.json({ error: 'Az átadást most nem sikerült menteni.' }, { status: 500 });
  }
}
