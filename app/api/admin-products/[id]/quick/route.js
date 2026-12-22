import { NextResponse } from 'next/server';
import { scheduleRestockNotice } from '@/lib/shop/restockNotice';
import { ObjectId } from 'mongodb';
import { getTavernDb } from '@/lib/mongodb';
import { logSystemError } from '@/lib/systemLog';
import { verifyAdmin } from '@/lib/auth';
import { canManageCategory, hasFeature } from '@/lib/permissions';
import { refreshPublic, TAG } from '@/lib/publicCache';
import { reservedByProduct } from '@/lib/preorderData';
import { sanitizeQuickEdit, quickEditProblem, canQuickEditStores, quickEditLog } from '@/lib/shop/quickEdit';

export const dynamic = 'force-dynamic';

const shape = (p, held) => ({ id: String(p._id), stock: Number.isInteger(p.stock) ? p.stock : null, isOpen: !!p.isOpen, shopEnabled: !!p.shopEnabled, held });

export async function PATCH(request, { params }) {
  try {
    const session = await verifyAdmin();
    if (!session) return NextResponse.json({ error: 'Jogosulatlan hozzáférés' }, { status: 401 });
    if (!hasFeature(session, 'preorders')) return NextResponse.json({ error: 'Nincs jogosultságod a termékekhez. A tulajdonos adhat hozzáférést.' }, { status: 403 });
    const { id } = await params;
    if (!ObjectId.isValid(String(id)) || String(id).length !== 24) return NextResponse.json({ error: 'A termék nem található.' }, { status: 404 });
    const body = await request.json().catch(() => null);
    const input = sanitizeQuickEdit(body);
    if (input.error) return NextResponse.json({ error: input.error, field: input.field }, { status: input.status || 400 });

    const db = await getTavernDb();
    const products = db.collection('preorder_products');
    const product = await products.findOne({ _id: new ObjectId(String(id)) });
    if (!product || !canManageCategory(session, product.category) || !canQuickEditStores(session, product)) return NextResponse.json({ error: 'A termék nem található.' }, { status: 404 });

    const preordered = (await reservedByProduct(db, [String(product._id)])).get(String(product._id)) || 0;
    const reserved = Number.isInteger(product.reservedStock) ? product.reservedStock : 0;
    const held = preordered + reserved;
    const problem = quickEditProblem(product, input.fields, { held });
    if (problem) return NextResponse.json({ error: problem.error, field: problem.field }, { status: problem.status });

    const guard = Number.isInteger(input.fields.stock) ? { $expr: { $lte: [{ $add: [{ $ifNull: ['$reservedStock', 0] }, preordered] }, input.fields.stock] } } : {};
    const res = await products.updateOne({ _id: product._id, ...guard }, { $set: { ...input.fields, updatedAt: new Date() } });
    if (!res.matchedCount) return NextResponse.json({ error: 'Közben valaki fizetni kezdett ebből a termékből. Frissítsd a listát, és próbáld újra.', field: 'stock' }, { status: 409 });

    await db.collection('audit_logs').insertOne({ adminName: session.username, action: 'WEBSHOP GYORS SZERKESZTÉS', details: quickEditLog(product, input.fields), date: new Date() });
    refreshPublic(TAG.elorendeles);
    if (Number.isInteger(input.fields.stock) || input.fields.isOpen === true || input.fields.shopEnabled === true) scheduleRestockNotice(db, product._id, request);
    const fresh = await products.findOne({ _id: product._id });
    return NextResponse.json({ success: true, product: shape(fresh, held) });
  } catch (error) {
    console.error('quick product edit error:', error);
    await logSystemError('admin-products quick', error);
    return NextResponse.json({ error: 'A mentés nem sikerült, próbáld újra.' }, { status: 500 });
  }
}
