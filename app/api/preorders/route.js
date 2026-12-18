import { NextResponse } from 'next/server';
import { checkEmailDomain } from '@/lib/emailDomain';
import { logSystemError } from '@/lib/systemLog';
import { getTavernDb } from '@/lib/mongodb';
import { consumeRateLimit, isValidEmail } from '@/lib/rateLimit';
import { normalizePhone, normalizeQuantity, phoneKey, productStock, productLimit, stripeCheckoutUrl, storeLabel, storesText, asksPickup, resolvePickupStore, PREORDER_MAX_ITEMS } from '@/lib/preorders';
import { toObjectId } from '@/lib/preorderData';
import { isMailConfigured, sendMail, appUrl } from '@/lib/mailer';
import { newPreorderToken, preorderCancelLink } from '@/lib/preorderCancel';
import { preorderMail } from '@/lib/preorderMail';
import { refreshPublic, TAG } from '@/lib/publicCache';
import { getPlayerAccount } from '@/lib/playerAccount';

export const dynamic = 'force-dynamic';

// Elérhető mennyiség és személyenkénti limit ellenőrzése egy termékre.
// A vásárló saját (azonos e-mail című) sora lecserélődik, ezért az nem számít bele; a limitbe viszont
// beleszámít, ha ugyanezzel a telefonszámmal egy másik e-mail címről már van előrendelés. null = rendben.
function checkProductLimits(p, rows, { email, pKey, qty }) {
  const others = rows.filter(r => r.email !== email);
  const stock = productStock(p);
  if (stock !== null) {
    const left = stock - (Number.isInteger(p.reservedStock) ? p.reservedStock : 0) - others.reduce((s, r) => s + (r.quantity || 0), 0);
    if (qty > left) {
      return left <= 0
        ? `A(z) „${p.name}” elfogyott, már nem lehet előrendelni.`
        : `A(z) „${p.name}” termékből már csak ${left} db foglalható.`;
    }
  }
  const limit = productLimit(p);
  if (limit) {
    const samePhone = others.filter(r => phoneKey(r.phone) === pKey).reduce((s, r) => s + (r.quantity || 0), 0);
    if (qty + samePhone > limit) {
      return samePhone > 0
        ? `A(z) „${p.name}” termékből személyenként legfeljebb ${limit} db rendelhető elő. Ezzel a telefonszámmal egy másik e-mail címről már ${samePhone} db előrendelés van.`
        : `A(z) „${p.name}” termékből személyenként legfeljebb ${limit} db rendelhető elő.`;
    }
  }
  return null;
}

// Nyilvános előrendelés (feliratkozás) beküldése: név, e-mail, telefon, a kiválasztott termékek darabszámmal és az átvétel
// helye (pickupStore, a termékek boltjai közül; a 2026-12-01 előtti soroknál nincs).
// Ugyanarra a termékre egy e-mail címmel egy sor tartozik: újraküldéskor a meglévő sor frissül (pl. más darabszám).
async function handlePOST(request) {
  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') return NextResponse.json({ error: 'Hiányzó adatok.' }, { status: 400 });

    // Rejtett mező: ember nem tölti ki, a robotok általában igen
    if (body.website) return NextResponse.json({ success: true, count: 0, updated: 0 });

    const name = String(body.name ?? '').trim().replace(/\s+/g, ' ');
    const email = String(body.email ?? '').trim().toLowerCase();
    const phone = normalizePhone(body.phone);
    if (!name || name.length > 120) return NextResponse.json({ error: 'Add meg a teljes neved.', field: 'name' }, { status: 400 });
    if (!isValidEmail(email)) return NextResponse.json({ error: 'Érvényes e-mail címet adj meg.', field: 'email' }, { status: 400 });
    if (!phone) return NextResponse.json({ error: 'Érvényes telefonszámot adj meg (pl. +36 30 123 4567).', field: 'phone' }, { status: 400 });
    // az ÁSZF elfogadása kötelező (a felhasználó kérése, 2026-11-29); az időpontja a sorral együtt mentődik
    if (body.acceptTerms !== true) return NextResponse.json({ error: 'Az előrendeléshez fogadd el az ÁSZF-et.', field: 'terms' }, { status: 400 });

    const rawItems = Array.isArray(body.items) ? body.items.slice(0, PREORDER_MAX_ITEMS) : [];
    const items = new Map(); // productId => darab
    for (const item of rawItems) {
      const oid = toObjectId(item?.productId);
      const qty = normalizeQuantity(item?.quantity);
      if (!oid || !qty) return NextResponse.json({ error: 'Hibás termék vagy darabszám.' }, { status: 400 });
      items.set(String(oid), qty);
    }
    if (items.size === 0) return NextResponse.json({ error: 'Válassz legalább egy terméket.', field: 'items' }, { status: 400 });
    // „Megveszem most”: egyszerre egy termék, amelynek van Stripe linkje. A jelentkezés fizetés nélkül is bekerül a listába.
    const buyNow = body.buyNow === true;
    if (buyNow && items.size !== 1) return NextResponse.json({ error: 'A „Megveszem most” egyszerre egy termékre használható.', field: 'items' }, { status: 400 });

    const db = await getTavernDb();

    const settings = await db.collection('settings').findOne({ _id: 'global_settings' });
    if (settings?.isMaintenance) return NextResponse.json({ error: 'Az előrendelés átmenetileg nem elérhető. Kérjük, nézz vissza később!' }, { status: 503 });

    const ip = (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown';
    const allowed = await consumeRateLimit(db, `preorder-ip:${ip}`, 40, 60 * 60 * 1000)
      && await consumeRateLimit(db, `preorder:${email}`, 10, 60 * 60 * 1000);
    if (!allowed) return NextResponse.json({ error: 'Túl sok próbálkozás. Próbáld újra később.' }, { status: 429 });
    // fogad-e levelet a cím (MX-rekord; elírásnál javaslat)
    { const mail = await checkEmailDomain(email); if (!mail.ok) return NextResponse.json({ error: mail.error, field: 'email', ...(mail.suggestion && { suggestion: mail.suggestion }) }, { status: 400 }); }

    const products = await db.collection('preorder_products')
      .find({ _id: { $in: [...items.keys()].map(id => toObjectId(id)) }, isOpen: true })
      .toArray();
    if (products.length !== items.size) {
      return NextResponse.json({ error: 'Valamelyik kiválasztott termék előrendelése közben lezárult. Frissítsd az oldalt, és próbáld újra.' }, { status: 409 });
    }

    // átvétel helye (csak az új, választós termékeknél): a termékekhez megadott boltok közül (egy lehetőségnél az)
    const pickup = resolvePickupStore(products, body.pickupStore);
    if (pickup.error) return NextResponse.json({ error: pickup.error, field: pickup.field }, { status: 400 });

    if (buyNow && !products[0].stripeUrl) {
      return NextResponse.json({ error: 'Ennél a terméknél most nem lehet azonnal fizetni. Frissítsd az oldalt, és próbáld újra.', field: 'items' }, { status: 409 });
    }

    const pKey = phoneKey(phone);
    const orders = db.collection('preorders');
    const rowsOf = (p) => orders.find({ productId: String(p._id) }, { projection: { email: 1, phone: 1, quantity: 1 } }).toArray();

    // 1. Ellenőrzés mentés előtt: elérhető mennyiség és személyenkénti limit (e-mail cím és telefonszám alapján)
    for (const p of products) {
      const error = checkProductLimits(p, await rowsOf(p), { email, pKey, qty: items.get(String(p._id)) });
      if (error) return NextResponse.json({ error, field: 'items', productId: String(p._id) }, { status: 409 });
    }

    // 2. Mentés: a korábbi állapotot megjegyezzük, hogy szükség esetén visszaállíthassuk
    const now = new Date();
    let updated = 0;
    const written = [];
    // belépett játékos (lib/playerAccount.js): az előrendelés a fiókjához kerül (a „Saját” oldalon látszik)
    const account = await getPlayerAccount();
    const accountSet = account ? { accountId: String(account._id) } : {};
    for (const p of products) {
      const upsert = () => orders.findOneAndUpdate(
        { productId: String(p._id), email },
        { $set: { name, phone, phoneKey: pKey, quantity: items.get(String(p._id)), ...(asksPickup(p) && pickup.store ? { pickupStore: pickup.store } : {}), updatedAt: now, termsAcceptedAt: now, ...(buyNow ? { checkoutAt: now } : {}), ...accountSet }, $setOnInsert: { productId: String(p._id), email, date: now, cancelToken: newPreorderToken() } },
        { upsert: true, returnDocument: 'before' }
      );
      // Két párhuzamos beküldésnél (dupla kattintás) az egyedi index miatt az egyik upsert ütközhet: ilyenkor még egyszer próbáljuk, akkor már frissít
      const prev = await upsert().catch(err => (err?.code === 11000 ? upsert() : Promise.reject(err)));
      written.push({ productId: String(p._id), prev });
      if (prev) updated++;
    }

    // 3. Ellenőrzés mentés után: ha közben valaki más elfoglalta a maradék darabokat, a mostani beküldést visszavonjuk
    for (const p of products) {
      const error = checkProductLimits(p, await rowsOf(p), { email, pKey, qty: items.get(String(p._id)) });
      if (error) {
        for (const w of written) {
          if (w.prev) await orders.replaceOne({ _id: w.prev._id }, w.prev);
          else await orders.deleteOne({ productId: w.productId, email });
        }
        return NextResponse.json({ error: `${error} Közben mások is előrendeltek, frissítsd az oldalt.`, field: 'items', productId: String(p._id) }, { status: 409 });
      }
    }

    // A fizetési cím a szerveren készül a termék elmentett linkjéből (a böngészőből nem jöhet idegen cím)
    let checkoutUrl = null;
    if (buyNow) {
      const row = await orders.findOne({ productId: String(products[0]._id), email }, { projection: { _id: 1 } });
      checkoutUrl = stripeCheckoutUrl(products[0].stripeUrl, { email, ref: row ? String(row._id) : '' });
    }

    // lemondó link termékenként (lib/preorderCancel.js); a régi, token nélküli sor most kap egyet
    const cancelUrl = new Map();
    for (const p of products) {
      const r = await orders.findOne({ productId: String(p._id), email }, { projection: { cancelToken: 1 } });
      let t = r?.cancelToken;
      if (r && !t) { t = newPreorderToken(); await orders.updateOne({ _id: r._id }, { $set: { cancelToken: t } }); }
      if (t) cancelUrl.set(String(p._id), preorderCancelLink(appUrl(request), t));
    }

    let mailSent = false;
    if (isMailConfigured()) {
      try {
        await sendMail({ to: email, ...preorderMail({ name, items: products.map(p => ({ name: p.name, category: p.category, stores: asksPickup(p) && pickup.store ? storeLabel(pickup.store) : storesText(p), quantity: items.get(String(p._id)), cancelUrl: cancelUrl.get(String(p._id)) || null })), checkoutUrl }) });
        mailSent = true;
      } catch (mailErr) {
        console.error('preorder mail error:', mailErr);
        await logSystemError('preorder mail', mailErr);
      }
    }

    return NextResponse.json({ success: true, count: products.length, updated, mailSent, ...(checkoutUrl ? { checkoutUrl } : {}) });
  } catch (error) {
    console.error('preorder error:', error);
    await logSystemError('preorder', error);
    return NextResponse.json({ error: 'Az előrendelés most nem sikerült. Próbáld újra később.' }, { status: 500 });
  }
}

// Sikeres előrendelés után a nyilvános oldalak (szabad darabszám) azonnal frissülnek (lib/publicCache.js)
export async function POST(request) {
  const res = await handlePOST(request);
  if (res.status < 400) refreshPublic(TAG.elorendeles);
  return res;
}
