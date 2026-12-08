import { ObjectId } from 'mongodb';
import { cleanPrefs } from './playerPrefs.js';
import { hasFeature } from './permissions.js';
import { normalizeUsername } from './attendance.js';
import { isValidEmail } from './rateLimit.js';

export { ACCOUNT_FILTERS, filterAccounts } from './playerAccountFilter.js';

export const LIST_LIMIT = 2000;

const iso = (d) => (d ? new Date(d).toISOString() : null);

export function playerAccountAccess(session) {
  return {
    session: session || null,
    canView: hasFeature(session, 'personalData'),
    canDelete: session?.role === 'owner',
    canEdit: session?.role === 'owner',
  };
}

export const toAccountId = (id) => {
  const s = String(id ?? '');
  return ObjectId.isValid(s) && s.length === 24 ? new ObjectId(s) : null;
};

export function accountRow(acc, counts = {}) {
  return {
    id: String(acc._id),
    name: acc.name || '',
    nick: acc.nick || '',
    email: acc.email || '',
    google: acc.google?.id ? { name: acc.google.name || '', email: acc.google.email || '' } : null,
    discord: acc.discord?.id ? { username: acc.discord.username || '', nick: acc.discord.nick || '', email: acc.discord.email || '' } : null,
    prefs: acc.prefs ? cleanPrefs(acc.prefs) : null,
    emailConsentAt: iso(acc.emailConsentAt),
    createdAt: iso(acc.createdAt),
    lastLoginAt: iso(acc.lastLoginAt),
    registrations: counts.registrations || 0,
    preorders: counts.preorders || 0,
  };
}

export async function countOwned(db, collection, accounts) {
  const counts = new Map();
  if (!accounts.length) return counts;
  const ids = new Set(accounts.map(a => String(a._id)));
  const byEmail = new Map(accounts.filter(a => a.email).map(a => [a.email, String(a._id)]));
  const or = [{ accountId: { $in: [...ids] } }];
  if (byEmail.size) or.push({ email: { $in: [...byEmail.keys()] } });
  for await (const d of db.collection(collection).find({ $or: or }, { projection: { accountId: 1, email: 1 } })) {
    const owner = ids.has(String(d.accountId)) ? String(d.accountId) : byEmail.get(String(d.email || '').toLowerCase());
    if (owner) counts.set(owner, (counts.get(owner) || 0) + 1);
  }
  return counts;
}

export async function listAccounts(db) {
  const accounts = await db.collection('player_accounts')
    .find({}, { projection: { mailToken: 0, sessionVersion: 0 } })
    .sort({ createdAt: -1 })
    .limit(LIST_LIMIT)
    .toArray();
  const [regs, orders] = await Promise.all([countOwned(db, 'registrations', accounts), countOwned(db, 'preorders', accounts)]);
  return accounts.map(a => accountRow(a, { registrations: regs.get(String(a._id)), preorders: orders.get(String(a._id)) }));
}

const withoutLink = (item) => {
  const copy = { ...item };
  delete copy.cancelUrl;
  return copy;
};

export function safeOwnData(own) {
  return {
    registrations: (own?.registrations || []).map(withoutLink),
    preorders: (own?.preorders || []).map(withoutLink),
  };
}

export const accountLabel = (acc) => `${acc.nick || acc.name || 'névtelen játékos'} (#${String(acc._id).slice(-6)})`;

export async function logPlayerAccountAction(db, adminName, details) {
  await db.collection('audit_logs').insertOne({ adminName: adminName || 'Rendszer', action: 'JÁTÉKOSFIÓK', details, date: new Date() });
}

export const EDIT_FIELDS = { nick: 'becenév', name: 'teljes név', email: 'e-mail-cím' };

export function cleanAccountChanges(input, current = {}) {
  const src = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const set = {};
  const changed = [];
  if (Object.hasOwn(src, 'nick')) {
    const raw = String(src.nick ?? '').trim();
    const nick = raw ? normalizeUsername(raw) : '';
    if (nick === null) return { error: 'A becenév 2–24 karakter lehet: betű, szám, szóköz, pont, aláhúzás vagy kötőjel.', field: 'nick' };
    if (nick !== (current.nick || '')) { set.nick = nick; changed.push('nick'); }
  }
  if (Object.hasOwn(src, 'name')) {
    const name = String(src.name ?? '').trim().replace(/\s+/g, ' ');
    if (name.length > 120) return { error: 'A teljes név legfeljebb 120 karakter lehet.', field: 'name' };
    if (name !== (current.name || '')) { set.name = name; changed.push('name'); }
  }
  if (Object.hasOwn(src, 'email')) {
    const raw = String(src.email ?? '').trim().toLowerCase();
    if (raw && !isValidEmail(raw)) return { error: 'Ez nem érvényes e-mail-cím.', field: 'email' };
    const email = raw || null;
    if (email !== (current.email || null)) { set.email = email; changed.push('email'); }
  }
  return { set, changed };
}

export function accountUpdate(acc, set, { by, now = new Date() } = {}) {
  const update = { $set: { ...set, updatedAt: now, updatedBy: by || 'Tulajdonos' } };
  if (Object.hasOwn(set, 'email')) {
    if (acc.prefs) update.$set['prefs.email'] = false;
    update.$unset = { mailToken: '', emailConsentAt: '' };
  }
  return update;
}
