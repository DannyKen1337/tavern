// Játékosfiókok (player_accounts) és a játékos belépési sütije. A szervezői fióktól teljesen külön: másik gyűjtemény,
// másik süti (tavern_jatekos) és másik aláírókulcs, így egy játékos belépése semmilyen hibából nem adhat hozzáférést
// az admin felülethez (és a szervezői süti sem érvényes itt). A belépés menete: lib/playerOAuth.js, app/api/fiok/.
//
// Fiók: { email (ellenőrzött, kisbetűs, vagy null), name (teljes név), nick (a jelentkezéseknél használt nyilvános név),
//   google: { id, email, name, at }, discord: { id, username, nick, email, at }, createdAt, lastLoginAt, sessionVersion,
//   prefs (lib/playerPrefs.js), emailConsentAt (mikor kérte az e-mailes értesítést), mailToken (a leiratkozó linkhez) }
// Egy szolgáltató-fiók csak egy Tavern-fiókhoz tartozhat (egyedi index). Ha az e-mail-cím már egy másik fiókhoz tartozik,
// a belépés nem köti össze őket magától: a meglévő módszerrel kell belépni, és a Fiókom oldalon összekötni.
import { jwtVerify, SignJWT } from 'jose';
import { cookies } from 'next/headers';
import { ObjectId } from 'mongodb';
import { getTavernDb } from '@/lib/mongodb';
import { cleanPrefs } from '@/lib/playerPrefs';
import { cleanProfile, PROVIDERS } from '@/lib/playerOAuth';
import { ensurePlayerIndexes } from '@/lib/playerIndexes';
import { logSystemError } from '@/lib/systemLog';

export const PLAYER_COOKIE = 'tavern_jatekos';
export const OAUTH_COOKIE = 'tavern_oauth';
export const PLAYER_MAX_AGE = 60 * 60 * 24 * 90; // 90 nap
const OAUTH_MAX_AGE = 60 * 10; // a belépésre 10 perc jut
const AUDIENCE = 'tavern-jatekos';
const prod = () => process.env.NODE_ENV === 'production';

// Saját kulcs a szervezői JWT_SECRET-ből (más kulccsal aláírt süti a másik oldalon nem érvényes)
function key() {
  const secret = process.env.JWT_SECRET || (prod() ? '' : 'dev_only_jwt_secret_not_for_production');
  if (!secret) throw new Error('JWT_SECRET must be set in production');
  return new TextEncoder().encode(`${secret}|jatekosfiok`);
}

const sign = (payload, exp) => new SignJWT(payload).setProtectedHeader({ alg: 'HS256' }).setAudience(AUDIENCE).setIssuedAt().setExpirationTime(exp).sign(key());
async function verify(token) {
  try { return (await jwtVerify(token, key(), { algorithms: ['HS256'], audience: AUDIENCE })).payload; } catch { return null; }
}
const cookieBase = () => ({ httpOnly: true, secure: prod(), sameSite: 'lax', path: '/' });
const versionOf = (v) => (Number.isInteger(v) && v > 0 ? v : 0);

export async function attachPlayerSession(response, account) {
  const token = await sign({ typ: 'player', id: String(account._id), sv: versionOf(account.sessionVersion) }, `${PLAYER_MAX_AGE}s`);
  response.cookies.set(PLAYER_COOKIE, token, { ...cookieBase(), maxAge: PLAYER_MAX_AGE });
  return response;
}
export const clearPlayerSession = (response) => { response.cookies.set(PLAYER_COOKIE, '', { ...cookieBase(), maxAge: 0 }); return response; };

// A belépés közbeni állapot (state, nonce, PKCE-kulcs, visszatérési cím) rövid életű, aláírt sütiben
export async function attachOAuthState(response, state) {
  response.cookies.set(OAUTH_COOKIE, await sign({ typ: 'oauth', ...state }, `${OAUTH_MAX_AGE}s`), { ...cookieBase(), path: '/api/fiok', maxAge: OAUTH_MAX_AGE });
  return response;
}
export async function readOAuthState(request) {
  const raw = request.cookies.get(OAUTH_COOKIE)?.value;
  const p = raw ? await verify(raw) : null;
  return p?.typ === 'oauth' ? p : null;
}
export const clearOAuthState = (response) => { response.cookies.set(OAUTH_COOKIE, '', { ...cookieBase(), path: '/api/fiok', maxAge: 0 }); return response; };

const toId = (id) => { try { return new ObjectId(String(id)); } catch { return null; } };

// A belépett játékos fiókja (vagy null). A süti 90 napig érvényes, de a törölt fiók vagy a „kijelentkezés mindenhol”
// után kiadott régi süti azonnal érvénytelen.
export async function getPlayerAccount() {
  try {
    const raw = (await cookies()).get(PLAYER_COOKIE)?.value;
    const p = raw ? await verify(raw) : null;
    if (p?.typ !== 'player' || !p.id) return null;
    const _id = toId(p.id);
    if (!_id) return null;
    const db = await getTavernDb();
    const acc = await db.collection('player_accounts').findOne({ _id });
    if (!acc || versionOf(acc.sessionVersion) !== versionOf(p.sv)) return null;
    return acc;
  } catch {
    return null;
  }
}

// A böngészőnek kiadható adatok (azonosítók és belső mezők nélkül)
export function publicAccount(acc) {
  if (!acc) return null;
  return {
    name: acc.name || '',
    nick: acc.nick || '',
    email: acc.email || '',
    providers: {
      ...(acc.google?.id ? { google: { email: acc.google.email || '', name: acc.google.name || '' } } : {}),
      ...(acc.discord?.id ? { discord: { username: acc.discord.username || '', nick: acc.discord.nick || '' } } : {}),
    },
    // az érdeklődés és az értesítések (lib/playerPrefs.js); null: még nem állította be (az első belépés után rákérdezünk)
    prefs: acc.prefs ? cleanPrefs(acc.prefs) : null,
    createdAt: acc.createdAt || null,
  };
}

// A szolgáltatótól kapott adatok a fiókon (a belépéskor frissülnek)
const providerFields = (profile, now) => (profile.provider === 'google'
  ? { google: { id: profile.id, email: profile.email, name: profile.name, at: now } }
  : { discord: { id: profile.id, username: profile.username || '', nick: profile.nick || '', email: profile.email, at: now } });

const emailOwner = (col, email) => (email ? col.findOne({ email }) : null);

const existingError = (acc, provider) => {
  const other = PROVIDERS.find(p => p !== provider && acc[p]?.id);
  return other ? `letezik_${other}` : 'letezik_mas';
};

async function createAccount(col, profile, now, suggestNick) {
  const doc = {
    email: profile.email,
    name: profile.name,
    nick: suggestNick(profile.nick || profile.username),
    ...providerFields(profile, now),
    lastLoginAt: now,
    createdAt: now,
    sessionVersion: 0,
  };
  try {
    const { insertedId } = await col.insertOne({ ...doc });
    return { account: { ...doc, _id: insertedId }, created: true };
  } catch (err) {
    if (err?.code !== 11000) throw err;
  }
  const again = await col.findOne({ [`${profile.provider}.id`]: profile.id });
  if (again) return { target: again };
  const owner = await emailOwner(col, profile.email);
  if (owner) return { error: existingError(owner, profile.provider) };
  const { insertedId } = await col.insertOne({ ...doc, email: null });
  return { account: { ...doc, email: null, _id: insertedId }, created: true };
}

export async function loginWithProfile(db, rawProfile, { linkTo = null, now = new Date(), suggestNick = (v) => v } = {}) {
  const profile = cleanProfile(rawProfile);
  await ensurePlayerIndexes(db).catch(err => logSystemError('játékosfiók: indexek', err));
  const col = db.collection('player_accounts');
  const key = `${profile.provider}.id`;
  const byProvider = await col.findOne({ [key]: profile.id });
  let target = null;
  if (linkTo) {
    target = await col.findOne({ _id: toId(linkTo) });
    if (!target) return { error: 'lejart' };
    if (byProvider && String(byProvider._id) !== String(target._id)) return { error: 'foglalt' };
    if (!byProvider && target[profile.provider]?.id) return { error: 'kotve' };
  } else if (byProvider) {
    target = byProvider;
  } else {
    const owner = await emailOwner(col, profile.email);
    if (owner) return { error: existingError(owner, profile.provider) };
  }
  if (!target) {
    const made = await createAccount(col, profile, now, suggestNick);
    if (made.account || made.error) return made;
    target = made.target;
  }

  const set = { ...providerFields(profile, now), lastLoginAt: now };
  if (!target.email && profile.email && !(await col.findOne({ email: profile.email, _id: { $ne: target._id } }))) set.email = profile.email;
  if (!target.name && profile.name) set.name = profile.name;
  if (!target.nick) { const n = suggestNick(profile.nick || profile.username); if (n) set.nick = n; }
  const filter = { _id: target._id, $or: [{ [key]: null }, { [key]: profile.id }] };
  let r;
  try {
    r = await col.updateOne(filter, { $set: set });
  } catch (err) {
    if (err?.code !== 11000 || !set.email) throw err;
    delete set.email;
    r = await col.updateOne(filter, { $set: set });
  }
  if (!r.matchedCount) return { error: linkTo ? 'kotve' : 'szolgaltato' };
  return { account: { ...target, ...set }, created: false };
}

// A fiókhoz tartozó jelentkezések / előrendelések keresése: a fiókkal leadottak, és az ellenőrzött e-mail-címmel leadottak
export function ownedQuery(acc) {
  const or = [{ accountId: String(acc._id) }];
  if (acc.email) or.push({ email: acc.email });
  return { $or: or };
}

// Fiók törlése: a fiók adatai törlődnek; a jelentkezések és előrendelések megmaradnak (azokat a saját megőrzési idejük
// szerint töröljük), csak a fiók azonosítója kerül le róluk
export async function deleteAccount(db, acc) {
  const id = String(acc._id);
  await db.collection('registrations').updateMany({ accountId: id }, { $unset: { accountId: '' } });
  await db.collection('preorders').updateMany({ accountId: id }, { $unset: { accountId: '' } });
  await db.collection('public_push').deleteMany({ accountId: id });
  await db.collection('saved_events').deleteMany({ accountId: id });
  await db.collection('player_notifications').deleteMany({ accountId: id });
  await db.collection('player_accounts').deleteOne({ _id: acc._id });
}
