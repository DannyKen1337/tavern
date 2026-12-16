import { NextResponse } from 'next/server';
import { getTavernDb } from '@/lib/mongodb';
import { logSystemError } from '@/lib/systemLog';
import { normalizeUsername } from '@/lib/attendance';
import { enabledProviders, PROVIDERS } from '@/lib/playerOAuth';
import { getPlayerAccount, publicAccount, clearPlayerSession, deleteAccount } from '@/lib/playerAccount';
import { cleanPrefs } from '@/lib/playerPrefs';
import { newMailToken, validMailToken } from '@/lib/playerMail';
import { consumeRateLimit } from '@/lib/rateLimit';
import { markNotificationsSeen } from '@/lib/playerNotifications';

export const dynamic = 'force-dynamic';

// A játékosfiók (lib/playerAccount.js). GET: a belépett játékos adatai és az elérhető belépési módok (a gombokhoz).
// POST { action }: SAVE (nyilvános név, teljes név), PREFS (érdeklődés és értesítések, lib/playerPrefs.js), UNLINK (egy belépési mód leválasztása, ha marad másik),
// LOGOUT, LOGOUT_ALL (minden eszközről), DELETE (a fiók törlése), NOTIFS_SEEN (megnézte az értesítési előzményeket: már nem újak).
// A módosítások (SAVE, PREFS, UNLINK) fiókonként óránként legfeljebb 60-szor; a kijelentkezés és a törlés mindig működik.
const LIMITED = ['SAVE', 'PREFS', 'UNLINK'];
export async function GET() {
  const acc = await getPlayerAccount();
  return NextResponse.json({ account: publicAccount(acc), providers: enabledProviders() }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function POST(request) {
  try {
    const body = await request.json().catch(() => null);
    const action = body?.action;
    const acc = await getPlayerAccount();
    if (action === 'LOGOUT') return clearPlayerSession(NextResponse.json({ success: true }));
    if (!acc) return clearPlayerSession(NextResponse.json({ error: 'Nem vagy belépve. Lépj be újra.' }, { status: 401 }));
    const db = await getTavernDb();
    const col = db.collection('player_accounts');
    if (LIMITED.includes(action) && !(await consumeRateLimit(db, `fiok:${acc._id}`, 60, 60 * 60 * 1000))) {
      return NextResponse.json({ error: 'Túl sok módosítás rövid idő alatt. Próbáld újra egy óra múlva.' }, { status: 429 });
    }

    if (action === 'SAVE') {
      const rawNick = String(body.nick ?? '').trim();
      const nick = rawNick ? normalizeUsername(rawNick) : '';
      if (nick === null) return NextResponse.json({ error: '2–24 karakter: betű, szám, szóköz, pont, aláhúzás vagy kötőjel.', field: 'nick' }, { status: 400 });
      const name = String(body.name ?? '').trim().replace(/\s+/g, ' ');
      if (name.length > 120) return NextResponse.json({ error: 'A név legfeljebb 120 karakter lehet.', field: 'name' }, { status: 400 });
      await col.updateOne({ _id: acc._id }, { $set: { nick, name, updatedAt: new Date() } });
      return NextResponse.json({ success: true, account: publicAccount({ ...acc, nick, name }) });
    }
    if (action === 'PREFS') {
      const prefs = cleanPrefs(body.prefs || {});
      if (prefs.email && !acc.email) return NextResponse.json({ error: 'E-mailes értesítéshez megerősített e-mail-cím kell. Köss hozzá egy Google-fiókot, vagy erősítsd meg az e-mail-címed a Discordban.', field: 'email' }, { status: 400 });
      const now = new Date();
      const set = { prefs, prefsAt: now };
      // az e-mailes értesítés hozzájárulás: mikor kérte (bizonyításhoz), és a leiratkozó link kulcsa
      if (prefs.email && !acc.prefs?.email) set.emailConsentAt = now;
      if (prefs.email && !validMailToken(acc.mailToken)) set.mailToken = newMailToken();
      await col.updateOne({ _id: acc._id }, { $set: set });
      // a fiókhoz kötött készülékek: push nélkül leiratkoznak, különben az új választás érvényes rájuk
      const pushes = db.collection('public_push');
      if (!prefs.push) await pushes.deleteMany({ accountId: String(acc._id) });
      else await pushes.updateMany({ accountId: String(acc._id) }, { $set: { stores: prefs.stores, games: prefs.games, topics: prefs.topics, updatedAt: now } });
      return NextResponse.json({ success: true, account: publicAccount({ ...acc, ...set }) });
    }
    if (action === 'UNLINK') {
      const p = body.provider;
      if (!PROVIDERS.includes(p) || !acc[p]?.id) return NextResponse.json({ error: 'Ez a belépési mód nincs a fiókodhoz kötve.' }, { status: 400 });
      if (!PROVIDERS.some(o => o !== p && acc[o]?.id)) return NextResponse.json({ error: 'Ez az egyetlen belépési módod. Előbb köss hozzá egy másikat, vagy töröld a fiókot.' }, { status: 400 });
      await col.updateOne({ _id: acc._id }, { $unset: { [p]: '' } });
      const rest = { ...acc };
      delete rest[p];
      return NextResponse.json({ success: true, account: publicAccount(rest) });
    }
    if (action === 'NOTIFS_SEEN') {
      await markNotificationsSeen(db, acc._id);
      return NextResponse.json({ success: true });
    }
    if (action === 'LOGOUT_ALL') {
      await col.updateOne({ _id: acc._id }, { $inc: { sessionVersion: 1 } });
      return clearPlayerSession(NextResponse.json({ success: true }));
    }
    if (action === 'DELETE') {
      await deleteAccount(db, acc);
      return clearPlayerSession(NextResponse.json({ success: true }));
    }
    return NextResponse.json({ error: 'Ismeretlen művelet.' }, { status: 400 });
  } catch (error) {
    console.error('player account error:', error);
    await logSystemError('játékosfiók', error);
    return NextResponse.json({ error: 'Most nem sikerült. Próbáld újra később.' }, { status: 500 });
  }
}
