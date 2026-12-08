import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { getTavernDb } from '@/lib/mongodb';
import { verifyAdmin } from '@/lib/auth';
import { consumeRateLimit } from '@/lib/rateLimit';
import { logSystemError } from '@/lib/systemLog';
import { deleteAccount } from '@/lib/playerAccount';
import { loadOwnData } from '@/lib/playerData';
import { playerAccountAccess, listAccounts, accountRow, countOwned, safeOwnData, toAccountId, accountLabel, logPlayerAccountAction, cleanAccountChanges, accountUpdate, EDIT_FIELDS } from '@/lib/playerAccountsAdmin';

export const dynamic = 'force-dynamic';

const reply = (body, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
const NOT_SIGNED_IN = { error: 'Lépj be újra.' };
const NO_RIGHT = { error: 'A játékosfiókokat csak a „Személyes adatok: 2. szint” joggal láthatod.' };
const PASSWORD_WINDOW_MS = 15 * 60 * 1000;
const EMAIL_TAKEN = { error: 'Ez az e-mail-cím már egy másik játékosfiókhoz tartozik. Semmi nem változott.', field: 'email' };

export async function GET(request) {
  try {
    const { session, canView, canDelete, canEdit } = playerAccountAccess(await verifyAdmin());
    if (!session) return reply(NOT_SIGNED_IN, 401);
    if (!canView) return reply(NO_RIGHT, 403);
    const db = await getTavernDb();
    const id = new URL(request.url).searchParams.get('id');
    if (!id) return reply({ accounts: await listAccounts(db), canDelete });

    const _id = toAccountId(id);
    const acc = _id ? await db.collection('player_accounts').findOne({ _id }) : null;
    if (!acc) return reply({ error: 'Ez a játékosfiók már nem létezik.' }, 404);
    const [own, regs, orders] = await Promise.all([
      loadOwnData(db, acc),
      countOwned(db, 'registrations', [acc]),
      countOwned(db, 'preorders', [acc]),
    ]);
    const key = String(acc._id);
    return reply({ account: accountRow(acc, { registrations: regs.get(key), preorders: orders.get(key) }), ...safeOwnData(own), canDelete, canEdit });
  } catch (err) {
    await logSystemError('admin: játékosfiókok', err);
    return reply({ error: 'Most nem sikerült betölteni. Próbáld újra később.' }, 500);
  }
}

export async function POST(request) {
  try {
    const { session, canView, canDelete, canEdit } = playerAccountAccess(await verifyAdmin());
    if (!session) return reply(NOT_SIGNED_IN, 401);
    if (!canView) return reply(NO_RIGHT, 403);
    const body = await request.json().catch(() => null);
    const action = body?.action;
    const _id = toAccountId(body?.id);
    if (!['LOGOUT_ALL', 'DELETE', 'UPDATE'].includes(action) || !_id) return reply({ error: 'Hibás kérés.' }, 400);
    if (action === 'DELETE' && !canDelete) return reply({ error: 'Játékosfiókot csak a tulajdonos törölhet.' }, 403);
    if (action === 'UPDATE' && !canEdit) return reply({ error: 'Játékosfiókot csak a tulajdonos szerkeszthet.' }, 403);

    const db = await getTavernDb();
    const col = db.collection('player_accounts');
    const acc = await col.findOne({ _id });
    if (!acc) return reply({ error: 'Ez a játékosfiók már nem létezik.' }, 404);

    if (action === 'UPDATE') {
      const { set, changed, error, field } = cleanAccountChanges(body.changes, acc);
      if (error) return reply({ error, field }, 400);
      if (!changed.length) return reply({ error: 'Nincs mit menteni: semmi nem változott.' }, 400);
      if (set.email && (await col.findOne({ email: set.email, _id: { $ne: _id } }))) return reply(EMAIL_TAKEN, 409);
      if (!(await consumeRateLimit(db, `jatekosfiok-jelszo:${session.id}`, 10, PASSWORD_WINDOW_MS))) return reply({ error: 'Túl sok próbálkozás. Próbáld újra 15 perc múlva.', field: 'password' }, 429);
      const ownerId = toAccountId(session.id);
      const owner = ownerId ? await db.collection('users').findOne({ _id: ownerId }, { projection: { password: 1 } }) : null;
      const password = typeof body.password === 'string' ? body.password : '';
      const passwordOk = !!password && typeof owner?.password === 'string' && (await bcrypt.compare(password, owner.password));
      if (!passwordOk) return reply({ error: 'Hibás jelszó. Semmi nem változott.', field: 'password' }, 403);
      try {
        await col.updateOne({ _id }, accountUpdate(acc, set, { by: session.username }));
      } catch (err) {
        if (err?.code === 11000) return reply(EMAIL_TAKEN, 409);
        throw err;
      }
      await logPlayerAccountAction(db, session.username, `Adatok módosítva: ${accountLabel(acc)} – ${changed.map(f => EDIT_FIELDS[f]).join(', ')}`);
      return reply({ success: true, changed });
    }
    if (action === 'LOGOUT_ALL') {
      await col.updateOne({ _id }, { $inc: { sessionVersion: 1 } });
      await logPlayerAccountAction(db, session.username, `Kijelentkeztetve minden eszközről: ${accountLabel(acc)}`);
      return reply({ success: true });
    }
    await deleteAccount(db, acc);
    await logPlayerAccountAction(db, session.username, `Fiók törölve: ${accountLabel(acc)}`);
    return reply({ success: true });
  } catch (err) {
    await logSystemError('admin: játékosfiókok', err);
    return reply({ error: 'Most nem sikerült. Próbáld újra később.' }, 500);
  }
}
