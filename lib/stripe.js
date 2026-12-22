import { createHmac, timingSafeEqual } from 'node:crypto';
import { hufToFiller } from './shop/money.js';
import { SHIPPING_LABELS } from './shop/shipping.js';

const API = 'https://api.stripe.com/v1';
export const SIGNATURE_TOLERANCE_SEC = 300;

export function stripeConfig(env = process.env) {
  return {
    secretKey: String(env.STRIPE_SECRET_KEY || ''),
    webhookSecret: String(env.STRIPE_WEBHOOK_SECRET || ''),
    mock: env.SHOP_MOCK_MODE === 'true' && env.VERCEL_ENV !== 'production',
  };
}

export function paymentMode(env = process.env) {
  const cfg = stripeConfig(env);
  if (cfg.secretKey) return 'stripe';
  return cfg.mock ? 'mock' : 'off';
}

export function formEncode(value, prefix = '', out = new URLSearchParams()) {
  if (value === undefined || value === null) return out;
  if (Array.isArray(value)) value.forEach((v, i) => formEncode(v, `${prefix}[${i}]`, out));
  else if (typeof value === 'object') Object.entries(value).forEach(([k, v]) => formEncode(v, prefix ? `${prefix}[${k}]` : k, out));
  else out.append(prefix, String(value));
  return out;
}

export function checkoutSessionParams(order, { baseUrl, expiresAt }) {
  const base = String(baseUrl).replace(/\/$/, '');
  const ref = String(order._id);
  const shipping = order.shipping || {};
  return {
    mode: 'payment',
    currency: 'huf',
    locale: 'hu',
    client_reference_id: ref,
    customer_email: order.customer.email,
    expires_at: Math.floor(new Date(expiresAt).getTime() / 1000),
    billing_address_collection: 'required',
    metadata: { orderId: ref, orderNumber: order.orderNumber },
    payment_intent_data: { metadata: { orderId: ref, orderNumber: order.orderNumber }, description: `Tavern rendelés ${order.orderNumber}` },
    line_items: order.items.map(l => ({
      quantity: l.quantity,
      price_data: { currency: 'huf', unit_amount: hufToFiller(l.unitPriceHuf), product_data: { name: l.name } },
    })),
    ...(shipping.feeHuf > 0 ? { shipping_options: [{ shipping_rate_data: { type: 'fixed_amount', display_name: SHIPPING_LABELS[shipping.type] || 'Szállítás', fixed_amount: { amount: hufToFiller(shipping.feeHuf), currency: 'huf' } } }] } : {}),
    ...(shipping.type === 'home_delivery' ? { shipping_address_collection: { allowed_countries: ['HU'] } } : {}),
    success_url: `${base}/rendeles/koszonjuk?rendeles=${encodeURIComponent(order.orderNumber)}&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${base}/rendeles/koszonjuk?rendeles=${encodeURIComponent(order.orderNumber)}&megszakitva=1`,
  };
}

export async function createCheckoutSession(params, { env = process.env, fetchImpl = fetch } = {}) {
  const { secretKey } = stripeConfig(env);
  if (!secretKey) throw new Error('A Stripe nincs beállítva (STRIPE_SECRET_KEY).');
  const res = await fetchImpl(`${API}/checkout/sessions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${secretKey}`, 'Content-Type': 'application/x-www-form-urlencoded', 'Idempotency-Key': `checkout-${params.client_reference_id}` },
    body: formEncode(params).toString(),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.id || !data?.url) throw new Error(`Stripe hiba (${res.status}): ${data?.error?.message || 'ismeretlen válasz'}`);
  return { id: data.id, url: data.url };
}

export const mockSession = (order, baseUrl) => {
  const id = `cs_mock_${order._id}`;
  return { id, url: `${String(baseUrl).replace(/\/$/, '')}/api/shop/mock-pay?session=${encodeURIComponent(id)}` };
};

export function signStripePayload(payload, secret, timestamp = Math.floor(Date.now() / 1000)) {
  const v1 = createHmac('sha256', secret).update(`${timestamp}.${payload}`).digest('hex');
  return `t=${timestamp},v1=${v1}`;
}

export function verifyStripeSignature(payload, header, secret, { now = Date.now(), toleranceSec = SIGNATURE_TOLERANCE_SEC } = {}) {
  if (!secret || !header || typeof payload !== 'string') return false;
  const parts = String(header).split(',').map(p => p.split('='));
  const t = Number(parts.find(([k]) => k === 't')?.[1]);
  const signatures = parts.filter(([k]) => k === 'v1').map(([, v]) => v).filter(Boolean);
  if (!Number.isFinite(t) || !signatures.length) return false;
  if (Math.abs(Math.floor(now / 1000) - t) > toleranceSec) return false;
  const expected = Buffer.from(createHmac('sha256', secret).update(`${t}.${payload}`).digest('hex'));
  return signatures.some(sig => {
    const given = Buffer.from(String(sig));
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}
