import { after } from 'next/server';
import { logSystemError } from '@/lib/systemLog';
import { appUrl, isMailConfigured, sendMail } from '@/lib/mailer';
import { reservedByProduct } from '@/lib/preorderData';
import { notifyRestock } from './restock.js';

export function scheduleRestockNotice(db, productId, request) {
  if (!isMailConfigured()) return;
  const id = String(productId);
  const siteUrl = appUrl(request);
  after(async () => {
    try {
      const committed = (await reservedByProduct(db, [id])).get(id) || 0;
      await notifyRestock(db, id, { send: (mail) => sendMail(mail), siteUrl, committed });
    } catch (err) {
      await logSystemError('shop: újra kapható levelek', err, { productId: id });
    }
  });
}
