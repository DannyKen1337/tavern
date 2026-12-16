// Heti takarítás (app/api/cron/cleanup): a régi adatok törlése, előtte mentés a zárt mentési tárhelyre (lib/backupStore.js).
// 1) buildCleanupPlan: összegyűjti, mi törlődne (a teljes dokumentumokkal)
// 2) ha a mentési tárhely be van állítva (lib/backupStore.js): egy JSON-fájlba menti ezeket; ha a mentés nem sikerül, NEM töröl semmit (a hiba a
//    Rendszer oldalon látszik, a következő héten újra próbálja)
// 3) executeCleanupPlan: pontosan a mentett elemeket törli (azonosító szerint)
// Ha a mentési tárhely nincs beállítva, a takarítás a mentés nélkül fut; a Rendszer oldal ezt jelzi.
//
// Megőrzési idők:
//  - események (a jelentkezőkkel): 2 hónap a dátumuk után
//  - megjelenési előzmények: 1 év
//  - előrendelés: a lezárt termék a jelentkezőivel 6 hónappal a lezárás után (lib/retention.js)
//  - ligajátékos: 12 hónap megjelenés nélkül (lib/retention.js; a ranglistákban csak a becenév marad)
//  - asztalfoglalási kérés: 2 hónap (lib/tableBookings.js)
//  - beérkezett levelek, üzenetszálak (az utolsó üzenet után), napló: 12 hónap
//  - játékos-nyilvántartás: 12 hónap az utolsó részvétel után (részvétel nélkül: a felvétel / utolsó módosítás után)
//  - feketelista: 12 hónap a letiltás után
//  - játékosfiók (Google / Discord belépés, lib/playerAccount.js): 12 hónap az utolsó belépés után
//  - a takarítás előtti mentések: 1 év (pruneBackups, a zárt mentési tárhelyen: lib/backupStore.js)
//  - a postafiók (Gmail) levelei: 12 hónap (lib/mailboxPrune.js: a Kukába, onnan a Gmail 30 nap múlva végleg törli)
//  - a feltöltött képek (Vercel Blob): amelyikre már semmi nem hivatkozik (pl. a Galériából levett fotó), 2 nap után törlődik
// (a tulajdonosok döntése, 2026-11-29; az adatkezelési tájékoztató is ezt írja: jogi/adatkezeles.md)
import { PREORDER_RETENTION_MONTHS, LEAGUE_PLAYER_RETENTION_MONTHS } from './retention.js';
import { TABLE_RETENTION_MONTHS } from './tableBookings.js';
import { backupConfigured, saveBackup, pruneBackups } from './backupStore.js';
import { logSystemError } from './systemLog.js';
import { pruneMailbox } from './mailboxPrune.js';
import { attachmentStore } from './attachmentStore.js';
import { pruneOrphanImages, collectImageUrls, blobOn } from './imageStore.js';

export const EVENT_RETENTION_MONTHS = 2;
export const MAIL_RETENTION_MONTHS = 12;
export const LOG_RETENTION_MONTHS = 12;
export const PLAYER_RETENTION_MONTHS = 12;
export const BLACKLIST_RETENTION_MONTHS = 12;
export const PLAYER_ACCOUNT_RETENTION_MONTHS = 12;
export const CLEANUP_BACKUP_RETENTION_DAYS = 365;
export const CLEANUP_BACKUP_PREFIX = 'tavern-takaritas-';

const monthsAgo = (n, now) => { const d = new Date(now); d.setMonth(d.getMonth() - n); return d; };
const dayString = (d) => d.toISOString().slice(0, 10);

export async function buildCleanupPlan(db, now = new Date()) {
  const col = (n) => db.collection(n);
  // események: a dátumuk (szöveg) alapján, mint eddig
  const eventLimit = monthsAgo(EVENT_RETENTION_MONTHS, now);
  const tournaments = (await col('tournaments').find({}).toArray()).filter(e => new Date(e.date) < eventLimit);
  const eventIds = tournaments.map(e => String(e._id));
  const [registrations, externalRegistrations, externalEvents] = eventIds.length ? await Promise.all([
    col('registrations').find({ tournamentId: { $in: eventIds } }).toArray(),
    col('external_registrations').find({ tournamentId: { $in: eventIds } }).toArray(),
    col('external_registration_events').find({ tournamentId: { $in: eventIds } }).toArray(),
  ]) : [[], [], []];

  const yearAgo = new Date(now); yearAgo.setFullYear(yearAgo.getFullYear() - 1);
  const attendanceHistory = await col('attendance_history').find({ recordedAt: { $lt: yearAgo } }).toArray();

  const preorderProducts = await col('preorder_products').find({ isOpen: false, closedAt: { $lt: monthsAgo(PREORDER_RETENTION_MONTHS, now) } }).toArray();
  const preorders = preorderProducts.length ? await col('preorders').find({ productId: { $in: preorderProducts.map(p => String(p._id)) } }).toArray() : [];

  // ligajátékos: legalább 12 hónapja vették fel, és azóta egy alkalmon sem jelent meg
  const leagueLimit = monthsAgo(LEAGUE_PLAYER_RETENTION_MONTHS, now);
  const candidates = await col('league_players').find({ createdAt: { $lt: leagueLimit } }).toArray();
  let leaguePlayers = [];
  let leagueResults = [];
  if (candidates.length) {
    const recent = await col('league_sessions').find({ date: { $gte: dayString(leagueLimit) } }, { projection: { results: 1 } }).toArray();
    const active = new Set(recent.flatMap(s => (s.results || []).filter(r => r.attended).map(r => r.playerId)));
    leaguePlayers = candidates.filter(p => !active.has(String(p._id)));
    if (leaguePlayers.length) {
      const ids = new Set(leaguePlayers.map(p => String(p._id)));
      const sessions = await col('league_sessions').find({ 'results.playerId': { $in: [...ids] } }, { projection: { leagueId: 1, date: 1, results: 1 } }).toArray();
      leagueResults = sessions.map(s => ({ sessionId: String(s._id), leagueId: s.leagueId, date: s.date, results: (s.results || []).filter(r => ids.has(r.playerId)) }));
    }
  }

  const tableBookings = await col('table_bookings').find({ date: { $lt: dayString(monthsAgo(TABLE_RETENTION_MONTHS, now)) } }).toArray();
  const mailLimit = monthsAgo(MAIL_RETENTION_MONTHS, now);
  const inboxMails = await col('inbox_mails').find({ date: { $lt: mailLimit } }).toArray();
  const messageThreads = await col('message_threads').find({ lastAt: { $lt: mailLimit } }).toArray();
  const auditLogs = await col('audit_logs').find({ date: { $lt: monthsAgo(LOG_RETENTION_MONTHS, now) } }).toArray();
  // játékos-nyilvántartás: az utolsó részvétel (ennek híján a felvétel / utolsó módosítás) óta 12 hónap
  const playerLimit = monthsAgo(PLAYER_RETENTION_MONTHS, now);
  const players = (await col('players').find({}).toArray()).filter(p => {
    const last = p.lastSeen || p.updatedAt || p.createdAt;
    return last && new Date(last) < playerLimit;
  });
  const blacklist = await col('blacklist').find({ date: { $lt: monthsAgo(BLACKLIST_RETENTION_MONTHS, now) } }).toArray();
  // játékosfiók: 12 hónapja nem lépett be (belépés nélkül: a létrehozás óta)
  const accountLimit = monthsAgo(PLAYER_ACCOUNT_RETENTION_MONTHS, now);
  const playerAccounts = (await col('player_accounts').find({}).toArray()).filter(a => {
    const last = a.lastLoginAt || a.createdAt;
    return last && new Date(last) < accountLimit;
  });

  const data = { tournaments, registrations, externalRegistrations, externalEvents, attendanceHistory, preorderProducts, preorders, leaguePlayers, leagueResults, tableBookings, inboxMails, messageThreads, auditLogs, players, blacklist, playerAccounts };
  const counts = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v.length]));
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  return { at: now, data, counts, total };
}

const idsOf = (docs) => docs.map(d => d._id);

export async function executeCleanupPlan(db, plan) {
  const d = plan.data;
  const del = (name, docs) => (docs.length ? db.collection(name).deleteMany({ _id: { $in: idsOf(docs) } }) : null);
  await del('tournaments', d.tournaments);
  await del('registrations', d.registrations);
  await del('external_registrations', d.externalRegistrations);
  await del('external_registration_events', d.externalEvents);
  // a régi események mentései és tömeges üzenetei (ezek nem kerülnek a mentésbe: a fiókban és az admin előzményben csak az esemény idejéig kellenek)
  const oldEventIds = d.tournaments.map(e => String(e._id));
  if (oldEventIds.length) {
    await db.collection('saved_events').deleteMany({ eventId: { $in: oldEventIds } });
    await db.collection('event_bulk_messages').deleteMany({ eventId: { $in: oldEventIds } });
  }
  await del('attendance_history', d.attendanceHistory);
  await del('preorders', d.preorders);
  await del('preorder_products', d.preorderProducts);
  if (d.leaguePlayers.length) {
    const ids = d.leaguePlayers.map(p => String(p._id));
    await db.collection('league_sessions').updateMany({}, { $pull: { results: { playerId: { $in: ids } } } });
    await del('league_players', d.leaguePlayers);
  }
  await del('table_bookings', d.tableBookings);
  // a levelek mellékletei a zárt tárhelyről (a takarítás előtti mentésben nincsenek benne)
  const files = d.inboxMails.flatMap(m => (m.attachments || []).map(a => a.path).filter(Boolean));
  if (files.length) await attachmentStore()?.remove(files).catch((err) => logSystemError('mellékletek törlése', err));
  await del('inbox_mails', d.inboxMails);
  await del('message_threads', d.messageThreads);
  await del('audit_logs', d.auditLogs);
  await del('players', d.players || []);
  await del('blacklist', d.blacklist || []);
  if ((d.playerAccounts || []).length) {
    const ids = d.playerAccounts.map(a => String(a._id));
    await db.collection('registrations').updateMany({ accountId: { $in: ids } }, { $unset: { accountId: '' } });
    await db.collection('preorders').updateMany({ accountId: { $in: ids } }, { $unset: { accountId: '' } });
    await db.collection('saved_events').deleteMany({ accountId: { $in: ids } });
    await db.collection('player_notifications').deleteMany({ accountId: { $in: ids } });
    await del('player_accounts', d.playerAccounts);
  }
}

const LABELS = {
  tournaments: 'esemény', registrations: 'jelentkezés', preorderProducts: 'lezárt előrendelési termék', preorders: 'előrendelés',
  leaguePlayers: 'inaktív ligajátékos', tableBookings: 'asztalfoglalási kérés', inboxMails: 'beérkezett levél',
  messageThreads: 'üzenetszál', auditLogs: 'naplóbejegyzés', attendanceHistory: 'megjelenési előzmény',
  players: 'inaktív játékos (nyilvántartás)', blacklist: 'lejárt tiltás', playerAccounts: 'nem használt játékosfiók',
};
export const describeCounts = (counts) => Object.entries(LABELS).filter(([k]) => counts[k]).map(([k, label]) => `${counts[k]} ${label}`).join(', ');

// A teljes takarítás. by: ki indította (napló). save: a mentés (lib/backupStore.js, a teszthez cserélhető).
// Visszaad: a törölt darabszámok és a mentés adatai ({ backup: { name, link } | null, backupSkipped }).
export async function runCleanup(db, { by = 'Vercel Automata', now = new Date(), save = saveBackup, prune = pruneBackups, mailbox = pruneMailbox, images = pruneOrphanImages } = {}) {
  // a dátum nélküli régi tiltások mostantól számítanak (különben azonnal törlődnének)
  await db.collection('blacklist').updateMany({ date: { $exists: false } }, { $set: { date: now } });
  const plan = await buildCleanupPlan(db, now);
  let backup = null;
  if (plan.total > 0 && backupConfigured()) {
    const name = `tavern-takaritas-${dayString(now)}.json`;
    // ha a mentés nem sikerül, kivételt dob: ilyenkor semmi nem törlődik
    backup = await save(db, name, { kind: 'Tavern naptár – heti takarítás előtti mentés', createdAt: now, counts: plan.counts, ...plan.data });
  }
  if (plan.total > 0) {
    await executeCleanupPlan(db, plan);
    await db.collection('audit_logs').insertOne({
      adminName: by, action: 'AUTOMATA TAKARÍTÁS', date: new Date(),
      details: `Törölve: ${describeCounts(plan.counts)}.${backup ? ` Előtte elmentve: ${backup.name}.` : ' mentés tárhelye nincs beállítva.'}`,
    });
  }
  // a takarítás előtti mentések 1 év után törlődnek a mentési tárhelyről (ha nem sikerül, a takarítás attól még kész)
  let prunedBackups = 0;
  if (backupConfigured()) {
    try {
      prunedBackups = (await prune(db, CLEANUP_BACKUP_PREFIX, Infinity, { before: new Date(now.getTime() - CLEANUP_BACKUP_RETENTION_DAYS * 86400000) })).length;
    } catch (err) {
      await logSystemError('mentés: régi takarítási mentések törlése', err);
    }
  }
  // a postafiók 12 hónapnál régebbi levelei a Kukába (ha nem sikerül, a takarítás attól még kész; a hiba a Rendszer oldalon)
  let mailboxMoved = 0;
  try {
    mailboxMoved = (await mailbox({ now })).moved || 0;
  } catch (err) {
    await logSystemError('postafiók: régi levelek törlése', err);
  }
  // az árva képek a tárhelyről (amelyekre a weboldal tartalma, a hírek és az események már nem hivatkoznak)
  let orphanImages = 0;
  if (blobOn()) {
    try {
      const refs = new Set();
      for (const col of ['website_content', 'website_posts', 'website_posts_live', 'tournaments', 'settings', 'preorder_products']) collectImageUrls(await db.collection(col).find({}).toArray(), refs);
      orphanImages = await images(refs, { now: now.getTime() });
    } catch (err) {
      await logSystemError('képtárhely: árva képek törlése', err);
    }
  }
  return {
    prunedBackups, mailboxMoved, orphanImages, players: plan.counts.players, blacklist: plan.counts.blacklist,
    deletedCount: plan.counts.tournaments, preorderProducts: plan.counts.preorderProducts, leaguePlayers: plan.counts.leaguePlayers,
    tableBookings: plan.counts.tableBookings, inboxMails: plan.counts.inboxMails, messageThreads: plan.counts.messageThreads, auditLogs: plan.counts.auditLogs,
    total: plan.total, backup: backup ? { name: backup.name, link: backup.link, bytes: backup.bytes } : null, backupSkipped: plan.total > 0 && !backupConfigured(),
  };
}
