import { NextResponse } from 'next/server';
import { getTavernDb } from '@/lib/mongodb';
import { logSystemError } from '@/lib/systemLog';
import { consumeRateLimit } from '@/lib/rateLimit';
import { checkEmailDomain } from '@/lib/emailDomain';
import { reservedByProduct, toObjectId } from '@/lib/preorderData';
import { getPlayerAccount } from '@/lib/playerAccount';
import { SHOP_FILTER } from '@/lib/shop/catalogView';
import { isOutOfStock, sanitizeRestock, saveRestockRequest, RESTOCK_EMAIL_LIMIT, RESTOCK_IP_LIMIT } from '@/lib/shop/restock';

export const dynamic = 'force-dynamic';

const fail = (error, status = 400, extra = {}) => NextResponse.json({ error, ...extra }, { status });

export async function POST(request) {
  try {
    const body = await request.json().catch(() => null);
    if (body?.website) return NextResponse.json({ success: true });
    const input = sanitizeRestock(body);
    if (input.error) return fail(input.error, 400, { field: input.field });

    const db = await getTavernDb();
    const ip = (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown';
    const allowed = await consumeRateLimit(db, `restock-ip:${ip}`, RESTOCK_IP_LIMIT, 60 * 60 * 1000)
      && await consumeRateLimit(db, `restock:${input.email}`, RESTOCK_EMAIL_LIMIT, 60 * 60 * 1000);
    if (!allowed) return fail('Túl sok próbálkozás. Próbáld újra később.', 429);

    const mail = await checkEmailDomain(input.email);
    if (!mail.ok) return fail(mail.error, 400, { field: 'email', ...(mail.suggestion ? { suggestion: mail.suggestion } : {}) });

    const product = await db.collection('preorder_products').findOne({ _id: toObjectId(input.productId), ...SHOP_FILTER });
    if (!product) return fail('Ez a termék már nem érhető el a webshopban.', 404);
    const committed = (await reservedByProduct(db, [input.productId])).get(input.productId) || 0;
    if (!isOutOfStock(product, committed)) return fail('Ez a termék most is kapható, tedd a kosárba.', 409, { code: 'in_stock' });

    const account = await getPlayerAccount().catch(() => null);
    await saveRestockRequest(db, { productId: input.productId, email: input.email, accountId: account?._id || null });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('restock request error:', error);
    await logSystemError('shop: újra kapható értesítő', error);
    return fail('Most nem sikerült elmenteni. Próbáld újra később.', 500);
  }
}
