import { NextResponse } from 'next/server';
import { getTavernDb } from '@/lib/mongodb';
import { verifyAdmin } from '@/lib/auth';
import { logSystemError } from '@/lib/systemLog';
import { deleteAccount } from '@/lib/playerAccount';
import { loadOwnData } from '@/lib/playerData';
import { playerAccountAccess, listAccounts, accountRow, countOwned, safeOwnData, toAccountId, accountLabel, logPlayerAccountAction } from '@/lib/playerAccountsAdmin';

export const dynamic = 'force-dynamic';

const reply = (body, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
const NOT_SIGNED_IN = { error: 'Lépj be újra.' };
const NO_RIGHT = { error: 'A játékosfiókokat csak a „Személyes adatok: 2. szint” joggal láthatod.' };

export async function GET(request) {
  try {
    const { session, canView, canDelete } = playerAccountAccess(await verifyAdmin());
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
    return reply({ account: accountRow(acc, { registrations: regs.get(key), preorders: orders.get(key) }), ...safeOwnData(own), canDelete });
  } catch (err) {
    await logSystemError('admin: játékosfiókok', err);
    return reply({ error: 'Most nem sikerült betölteni. Próbáld újra később.' }, 500);
  }
}

export async function POST(request) {
  try {
    const { session, canView, canDelete } = playerAccountAccess(await verifyAdmin());
    if (!session) return reply(NOT_SIGNED_IN, 401);
    if (!canView) return reply(NO_RIGHT, 403);
    const body = await request.json().catch(() => null);
    const action = body?.action;
    const _id = toAccountId(body?.id);
    if (!['LOGOUT_ALL', 'DELETE'].includes(action) || !_id) return reply({ error: 'Hibás kérés.' }, 400);
    if (action === 'DELETE' && !canDelete) return reply({ error: 'Játékosfiókot csak a tulajdonos törölhet.' }, 403);

    const db = await getTavernDb();
    const col = db.collection('player_accounts');
    const acc = await col.findOne({ _id });
    if (!acc) return reply({ error: 'Ez a játékosfiók már nem létezik.' }, 404);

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
