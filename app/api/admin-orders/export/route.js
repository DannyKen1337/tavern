import { ObjectId } from 'mongodb';
import { getTavernDb } from '@/lib/mongodb';
import { logSystemError } from '@/lib/systemLog';
import { verifyAdmin } from '@/lib/auth';
import { buildXlsx } from '@/lib/xlsx';
import { billingoConfig } from '@/lib/billingo';
import { ORDERS, ensureShopIndexes } from '@/lib/shop/orders';
import { canSeeOrders, orderStoresFor, orderListFilter, parseListQuery } from '@/lib/shop/orderAccess';
import { EXPORT_PRESETS, EXPORT_FORMATS, EXPORT_MAX_ROWS, parseDateRange, vatRateOf, exportRows, exportWidths, exportFilename, toCsv } from '@/lib/shop/orderExport';

export const dynamic = 'force-dynamic';

const fail = (error, status) => new Response(JSON.stringify({ error }), { status, headers: { 'Content-Type': 'application/json; charset=utf-8' } });

export async function GET(request) {
  try {
    const session = await verifyAdmin();
    if (!session) return fail('Jogosulatlan hozzáférés', 401);
    if (!canSeeOrders(session)) return fail('Nincs jogosultságod a rendelésekhez. A tulajdonos adhat hozzáférést.', 403);
    const params = new URL(request.url).searchParams;
    const preset = EXPORT_PRESETS.includes(params.get('preset')) ? params.get('preset') : 'accounting';
    const format = EXPORT_FORMATS.includes(params.get('format')) ? params.get('format') : 'xlsx';
    const stores = orderStoresFor(session);
    const query = parseListQuery(params);
    const range = parseDateRange(params);
    const filter = orderListFilter(query, stores);
    if (range.filter) filter.createdAt = range.filter;

    const db = await getTavernDb();
    await ensureShopIndexes(db);
    const orders = await db.collection(ORDERS).find(filter).sort({ createdAt: -1 }).limit(EXPORT_MAX_ROWS).toArray();

    let products = new Map();
    if (preset === 'courier' && orders.length) {
      const ids = [...new Set(orders.flatMap(o => (o.items || []).map(l => String(l.productId))))].filter(id => ObjectId.isValid(id) && id.length === 24);
      const docs = ids.length ? await db.collection('preorder_products').find({ _id: { $in: ids.map(id => new ObjectId(id)) } }, { projection: { weightGrams: 1, dimensions: 1 } }).toArray() : [];
      products = new Map(docs.map(p => [String(p._id), p]));
    }

    const rows = exportRows(preset, orders, { vatRate: vatRateOf(billingoConfig().vat), products });
    const filename = exportFilename(preset, format);
    await db.collection('audit_logs').insertOne({
      adminName: session.username,
      action: 'RENDELÉS EXPORT',
      details: `${preset === 'courier' ? 'Futárnak' : 'Könyvelésnek'}, ${format.toUpperCase()}: ${orders.length} rendelés`,
      preset,
      format,
      rows: orders.length,
      filters: { q: query.q, status: query.status, store: query.store, invoice: query.invoice, view: query.view, from: range.from, to: range.to },
      date: new Date(),
    });

    const body = format === 'csv' ? toCsv(rows) : buildXlsx([{ name: preset === 'courier' ? 'Futárnak' : 'Könyvelésnek', rows, widths: exportWidths(preset) }]);
    return new Response(body, {
      status: 200,
      headers: {
        'Content-Type': format === 'csv' ? 'text/csv; charset=utf-8' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store',
        'X-Export-Rows': String(orders.length),
      },
    });
  } catch (error) {
    console.error('orders export error:', error);
    await logSystemError('orders export', error);
    return fail('Az exportálás nem sikerült.', 500);
  }
}
