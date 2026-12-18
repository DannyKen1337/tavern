const API = 'https://api.billingo.hu/v3';
export const BILLINGO_VAT_VALUES = ['27%', '18%', '5%', '0%', 'AAM', 'TAM', 'EU', 'EUK', 'MAA', 'F.AFA', 'K.AFA', 'ÁKK', 'TEHK', 'HO', 'KBAET'];

export function billingoConfig(env = process.env) {
  const blockId = Number(env.BILLINGO_BLOCK_ID);
  const vat = String(env.BILLINGO_VAT || '27%').trim();
  return {
    apiKey: String(env.BILLINGO_API_KEY || ''),
    blockId: Number.isInteger(blockId) && blockId > 0 ? blockId : null,
    vat: BILLINGO_VAT_VALUES.includes(vat) ? vat : null,
    rawVat: vat,
  };
}

export const isBillingoConfigured = (env = process.env) => {
  const cfg = billingoConfig(env);
  return !!cfg.apiKey && cfg.blockId !== null && cfg.vat !== null;
};

const budapestDay = (date = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Budapest', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);

export function partnerPayload(order) {
  const a = order.customer?.billingAddress || {};
  return {
    name: String(order.customer?.billingName || order.customer?.name || '').slice(0, 200),
    address: { country_code: String(a.country || 'HU').toUpperCase(), post_code: String(a.postalCode || ''), city: String(a.city || ''), address: [a.line1, a.line2].filter(Boolean).join(' ') },
    emails: order.customer?.email ? [order.customer.email] : [],
    taxcode: '',
    tax_type: 'NO_TAX_NUMBER',
  };
}

export function invoicePayload(order, partnerId, { blockId, vat, today = budapestDay() }) {
  const items = order.items.map(l => ({ name: l.name, unit_price: l.unitPriceHuf, unit_price_type: 'gross', quantity: l.quantity, unit: 'db', vat }));
  if (order.shipping?.feeHuf > 0) items.push({ name: 'Szállítási díj', unit_price: order.shipping.feeHuf, unit_price_type: 'gross', quantity: 1, unit: 'db', vat });
  return {
    partner_id: partnerId,
    block_id: blockId,
    type: 'invoice',
    fulfillment_date: today,
    due_date: today,
    payment_method: 'bankcard',
    language: 'hu',
    currency: 'HUF',
    electronic: true,
    paid: true,
    comment: `Rendelésszám: ${order.orderNumber}`,
    items,
  };
}

async function call(path, { method = 'GET', body, apiKey, fetchImpl }) {
  const res = await fetchImpl(`${API}${path}`, {
    method,
    headers: { 'X-API-KEY': apiKey, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`Billingo hiba (${res.status}): ${data?.error?.message || data?.message || 'ismeretlen válasz'}`);
  return data;
}

export async function createPaidInvoice(order, { env = process.env, fetchImpl = fetch, today } = {}) {
  const cfg = billingoConfig(env);
  if (!cfg.apiKey || cfg.blockId === null) throw new Error('A Billingo nincs beállítva (BILLINGO_API_KEY, BILLINGO_BLOCK_ID).');
  if (cfg.vat === null) throw new Error(`Ismeretlen áfakulcs a BILLINGO_VAT beállításban: ${cfg.rawVat}`);
  const opts = { apiKey: cfg.apiKey, fetchImpl };
  const partner = await call('/partners', { ...opts, method: 'POST', body: partnerPayload(order) });
  if (!partner?.id) throw new Error('A Billingo nem adott partnerazonosítót.');
  const doc = await call('/documents', { ...opts, method: 'POST', body: invoicePayload(order, partner.id, { blockId: cfg.blockId, vat: cfg.vat, today }) });
  if (!doc?.id) throw new Error('A Billingo nem adott számlaazonosítót.');
  let url = null;
  try { url = (await call(`/documents/${doc.id}/public-url`, opts))?.public_url || null; } catch (err) { console.error('billingo public url:', err?.message || err); }
  if (order.customer?.email) {
    try { await call(`/documents/${doc.id}/send`, { ...opts, method: 'POST', body: { emails: [order.customer.email] } }); } catch (err) { console.error('billingo send:', err?.message || err); }
  }
  return { id: String(doc.id), url, number: doc.invoice_number || null };
}

export const billingoAdapter = (env = process.env, fetchImpl = fetch) => ({
  isConfigured: () => isBillingoConfigured(env),
  createPaidInvoice: (order) => createPaidInvoice(order, { env, fetchImpl }),
});
