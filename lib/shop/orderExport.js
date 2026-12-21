import { SHIPPING_LABELS } from './shipping.js';

const STORE_NAMES = { debrecen: 'Tavern Debrecen', miskolc: 'Tavern Miskolc', jatekceh: 'JátékCéh' };

export const EXPORT_PRESETS = ['accounting', 'courier'];
export const EXPORT_FORMATS = ['xlsx', 'csv'];
export const EXPORT_MAX_ROWS = 5000;

const PRESET_SLUG = { accounting: 'konyveles', courier: 'futar' };
const STATUS_LABELS = { pending_payment: 'Fizetésre vár', paid: 'Fizetve', expired: 'Lejárt', cancelled: 'Megszakítva', refunded: 'Visszatérítve' };
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const budapestDay = (date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Budapest', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);

export function formatHu(date) {
  if (!date) return '';
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('hu-HU', { timeZone: 'Europe/Budapest', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
}

export function safeCell(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return Number.isFinite(value) ? value : '';
  const text = String(value);
  return /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
}

const csvField = (value) => {
  const text = String(safeCell(value));
  return /[";\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export function toCsv(rows) {
  return `\uFEFF${rows.map(r => r.map(csvField).join(';')).join('\r\n')}\r\n`;
}

const budapestOffset = (day) => {
  const probe = new Date(`${day}T12:00:00Z`);
  const local = new Date(probe.toLocaleString('en-US', { timeZone: 'Europe/Budapest' }));
  const utc = new Date(probe.toLocaleString('en-US', { timeZone: 'UTC' }));
  return local.getTime() - utc.getTime();
};

const dayStart = (day) => new Date(new Date(`${day}T00:00:00Z`).getTime() - budapestOffset(day));

export function parseDateRange(params) {
  const from = DAY.test(params.get('from') || '') ? params.get('from') : '';
  const to = DAY.test(params.get('to') || '') ? params.get('to') : '';
  if (!from && !to) return { from: '', to: '', filter: null };
  const filter = {};
  if (from) filter.$gte = dayStart(from);
  if (to) {
    const next = new Date(`${to}T00:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    filter.$lt = dayStart(next.toISOString().slice(0, 10));
  }
  return { from, to, filter };
}

export function vatRateOf(vat) {
  const m = /^(\d+)%$/.exec(String(vat || ''));
  return m ? Number(m[1]) / 100 : 0;
}

const addressText = (a) => (a ? [a.postalCode, a.city, a.line1, a.line2, a.country && a.country !== 'HU' ? a.country : ''].filter(Boolean).join(', ') : '');
const storeLabel = (store) => STORE_NAMES[store] || store || '';
const itemsText = (items) => (items || []).map(l => `${l.quantity} × ${l.name}`).join('; ');
const itemCount = (items) => (items || []).reduce((n, l) => n + (Number(l.quantity) || 0), 0);

function invoiceState(o) {
  if (o.billingoInvoiceId) return 'Kiállítva';
  if (o.invoiceState === 'failed') return 'Hiba';
  if (o.status === 'paid') return 'Hiányzik';
  return '';
}

const ACCOUNTING_HEAD = ['Rendelésszám', 'Létrehozva', 'Fizetve', 'Állapot', 'Bolt', 'Átvételi mód', 'Vevő neve', 'E-mail', 'Számlázási név', 'Számlázási cím', 'Tételek', 'Darab', 'Nettó (Ft)', 'Áfa (Ft)', 'Bruttó végösszeg (Ft)', 'Ebből szállítási díj (Ft)', 'Számla azonosító', 'Számla link', 'Számla állapota', 'Stripe fizetési munkamenet', 'Stripe fizetés azonosító'];
const COURIER_HEAD = ['Rendelésszám', 'Átvételi mód', 'Bolt', 'Csomagautomata azonosító', 'Címzett neve', 'Telefonszám', 'E-mail', 'Szállítási cím', 'Tételek', 'Darab', 'Összsúly (g)', 'Csomagméret / megjegyzés', 'Fizetés'];

function accountingRow(o, rate) {
  const gross = Number(o.totalHuf) || 0;
  const net = rate ? Math.round(gross / (1 + rate)) : gross;
  return [
    o.orderNumber, formatHu(o.createdAt), formatHu(o.paidAt), STATUS_LABELS[o.status] || o.status,
    storeLabel(o.shipping?.store), SHIPPING_LABELS[o.shipping?.type] || o.shipping?.type || '',
    o.customer?.name || '', o.customer?.email || '', o.customer?.billingName || '', addressText(o.customer?.billingAddress),
    itemsText(o.items), itemCount(o.items), net, gross - net, gross, Number(o.shipping?.feeHuf) || 0,
    o.billingoInvoiceId || '', o.billingoInvoiceUrl || '', invoiceState(o),
    o.stripeSessionId || '', o.stripePaymentIntentId || '',
  ];
}

function packageNote(o, products) {
  const sizes = (o.items || []).map(l => products.get(String(l.productId))?.dimensions).filter(Boolean);
  if (!sizes.length) return '';
  const max = (k) => Math.max(...sizes.map(d => Number(d[k]) || 0));
  const [l, w, h] = ['lengthCm', 'widthCm', 'heightCm'].map(max);
  return l || w || h ? `Legnagyobb tétel: ${l} × ${w} × ${h} cm` : '';
}

function courierRow(o, products) {
  let missing = false;
  const grams = (o.items || []).reduce((sum, l) => {
    const w = Number(products.get(String(l.productId))?.weightGrams);
    if (!w) { missing = true; return sum; }
    return sum + w * (Number(l.quantity) || 0);
  }, 0);
  const isPickup = o.shipping?.type === 'pickup';
  return [
    o.orderNumber, SHIPPING_LABELS[o.shipping?.type] || o.shipping?.type || '', storeLabel(o.shipping?.store),
    isPickup ? '' : o.shipping?.pointId || '',
    o.customer?.name || '', o.customer?.phone || '', o.customer?.email || '', addressText(o.shipping?.address),
    itemsText(o.items), itemCount(o.items), grams && !missing ? grams : missing && grams ? `${grams} (hiányos)` : '',
    packageNote(o, products), STATUS_LABELS[o.status] || o.status,
  ];
}

export function exportRows(preset, orders, { vatRate = 0, products = new Map() } = {}) {
  if (preset === 'courier') return [COURIER_HEAD, ...orders.map(o => courierRow(o, products))];
  return [ACCOUNTING_HEAD, ...orders.map(o => accountingRow(o, vatRate))];
}

export const exportWidths = (preset) => (preset === 'courier'
  ? [16, 24, 18, 16, 24, 18, 28, 40, 48, 8, 14, 30, 14]
  : [16, 18, 18, 14, 18, 24, 24, 28, 24, 40, 48, 8, 12, 12, 16, 14, 16, 36, 14, 30, 30]);

export function exportFilename(preset, format, now = new Date()) {
  return `tavern-rendelesek-${PRESET_SLUG[preset] || 'export'}-${budapestDay(now)}.${format === 'csv' ? 'csv' : 'xlsx'}`;
}
