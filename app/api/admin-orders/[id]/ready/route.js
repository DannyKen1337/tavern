import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { getTavernDb } from '@/lib/mongodb';
import { logSystemError } from '@/lib/systemLog';
import { verifyAdmin } from '@/lib/auth';
import { isMailConfigured, sendMail } from '@/lib/mailer';
import { ORDERS } from '@/lib/shop/orders';
import { canSeeOrders, adminOrder } from '@/lib/shop/orderAccess';
import { markReadyForPickup, readyProblem } from '@/lib/shop/orderReady';

export const dynamic = 'force-dynamic';

export async function POST(request, { params }) {
  try {
    const session = await verifyAdmin();
    if (!session) return NextResponse.json({ error: 'Jogosulatlan hozzáférés' }, { status: 401 });
    if (!canSeeOrders(session)) return NextResponse.json({ error: 'Nincs jogosultságod a rendelésekhez. A tulajdonos adhat hozzáférést.' }, { status: 403 });
    const { id } = await params;
    if (!ObjectId.isValid(String(id)) || String(id).length !== 24) return NextResponse.json({ error: 'Ismeretlen rendelés.' }, { status: 404 });
    const db = await getTavernDb();
    const order = await db.collection(ORDERS).findOne({ _id: new ObjectId(String(id)) });
    const problem = readyProblem(session, order);
    if (problem) return NextResponse.json({ error: problem.error }, { status: problem.status });
    if (order.readyEmailSentAt) return NextResponse.json({ success: true, already: true, order: adminOrder(order) });
    if (!isMailConfigured()) return NextResponse.json({ error: 'A levélküldés nincs beállítva, ezért most nem tudunk szólni a vevőnek.' }, { status: 503 });

    const result = await markReadyForPickup(db, order, { send: (mail) => sendMail({ to: order.customer.email, ...mail }) });
    if (result.error) {
      await logSystemError('admin-orders: átvehető levél', result.error, { orderNumber: order.orderNumber });
      return NextResponse.json({ error: 'A levelet most nem sikerült elküldeni. Próbáld újra pár perc múlva.' }, { status: 502 });
    }
    if (result.sent) await db.collection('audit_logs').insertOne({ adminName: session.username, action: 'WEBSHOP ÁTVEHETŐ', details: `${order.orderNumber}: „Átveheted” levél a vevőnek`, date: new Date() });
    const fresh = await db.collection(ORDERS).findOne({ _id: order._id });
    return NextResponse.json({ success: true, already: !result.sent, order: adminOrder(fresh) });
  } catch (error) {
    console.error('order ready error:', error);
    await logSystemError('admin-orders: átvehető', error);
    return NextResponse.json({ error: 'Most nem sikerült menteni. Próbáld újra.' }, { status: 500 });
  }
}
