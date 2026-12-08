import { MongoClient } from 'mongodb';
import { isTestEnv, LIVE_DB } from './testEnv.js';

// Az adatbázis neve: élesben „Tavern”; a tesztkörnyezetben (TEST_ENV=1) a MONGODB_DB (pl. TavernTeszt), az élesre
// sosem kapcsolódik (lib/testEnv.js)
export function tavernDbName(env = process.env) {
  const name = env.MONGODB_DB || LIVE_DB;
  if (isTestEnv(env) && name === LIVE_DB) throw new Error('A tesztkörnyezet nem használhatja az éles adatbázist: állítsd be a MONGODB_DB-t (pl. TavernTeszt).');
  return name;
}

const uri = process.env.MONGODB_URI;
if (!uri) {
  throw new Error('Please add your Mongo URI to .env.local');
}

let client;
let clientPromise;

if (process.env.NODE_ENV === 'development') {
  if (!global._mongoClientPromise) {
    client = new MongoClient(uri);
    global._mongoClientPromise = client.connect();
  }
  clientPromise = global._mongoClientPromise;
} else {
  client = new MongoClient(uri);
  clientPromise = client.connect();
}

let tavernIndexesEnsured = false;

// Ugyanarra az eseményre egy e-mail címmel csak egyszer lehessen jelentkezni (dupla kattintás / párhuzamos kérés ellen is).
// Részleges index: csak a kitöltött e-mail címekre vonatkozik, mert az admin által hozzáadott (helyszíni) versenyzőknek
// nem kötelező e-mail cím, és több e-mail nélküli jelentkező nem ütközhet egymással.
// A korábbi, nem részleges indexet egyszer lecseréljük. Ha a meglévő adatokban duplikáció van, az index nem jön létre –
// ilyenkor a kódbeli ellenőrzés marad.
// Ligák: egy játékhoz több liga is lehet (pl. boltonként), ezért a játék szerinti egyedi indexet egyszer lecseréljük
// egy sima indexre; a liga linkje (slug) egyedi (a régi, slug nélküli ligáknál nincs).
async function ensureLeagueIndexes(db) {
  const coll = db.collection('leagues');
  const old = (await coll.indexes().catch(() => [])).find(i => i.name === 'category_1' && i.unique);
  if (old) await coll.dropIndex('category_1');
  await coll.createIndex({ category: 1 }, { name: 'category_1' });
  await coll.createIndex({ slug: 1 }, { name: 'slug_1', unique: true, partialFilterExpression: { slug: { $type: 'string' } } });
}

async function ensureRegistrationEmailIndex(db) {
  const coll = db.collection('registrations');
  const name = 'tournamentId_1_email_1';
  const existing = (await coll.indexes().catch(() => [])).find(i => i.name === name);
  if (existing && !existing.partialFilterExpression) await coll.dropIndex(name);
  if (!existing || !existing.partialFilterExpression) {
    await coll.createIndex({ tournamentId: 1, email: 1 }, { name, unique: true, partialFilterExpression: { email: { $type: 'string' } } });
  }
}

// Segédfüggvény, ami fixen a Tavern adatbázist adja vissza
export async function getTavernDb() {
  const client = await clientPromise;
  const db = client.db(tavernDbName());

  if (!tavernIndexesEnsured) {
    tavernIndexesEnsured = true;
    db.collection('rate_limits')
      .createIndex({ at: 1 }, { expireAfterSeconds: 86400 })
      .catch(() => {});
    ensureRegistrationEmailIndex(db).catch(() => {});
    // Megjelenési előzmények (check-in): jelentkezésenként egy bejegyzés, e-mail szerint összesítve
    db.collection('attendance_history').createIndex({ registrationId: 1 }, { unique: true }).catch(() => {});
    db.collection('attendance_history').createIndex({ email: 1 }).catch(() => {});
    // Előrendelés: termékenként egy e-mail címmel egy sor (újraküldéskor frissül)
    db.collection('preorders').createIndex({ productId: 1, email: 1 }, { unique: true }).catch(() => {});
    db.collection('message_threads').createIndex({ token: 1 }, { unique: true }).catch(() => {});
    db.collection('message_threads').createIndex({ createdById: 1, lastAt: -1 }).catch(() => {});
    db.collection('inbox_mails').createIndex({ date: -1 }).catch(() => {});
    // az elküldött levelek másolata 12 hónap után magától törlődik (lib/sentMail.js)
    db.collection('sent_mails').createIndex({ at: 1 }, { expireAfterSeconds: 365 * 24 * 3600 }).catch(() => {});
    // az eseményekhez kapcsolódó visszaigazolások az esemény után 2 héttel (expireAt, lib/sentMail.js eventExpiry)
    db.collection('sent_mails').createIndex({ expireAt: 1 }, { expireAfterSeconds: 0 }).catch(() => {});
    db.collection('players').createIndex({ category: 1, lastSeen: -1 }).catch(() => {});
    // Ligák: játékonként egy liga
    ensureLeagueIndexes(db).catch(() => {});
    db.collection('league_players').createIndex({ leagueId: 1 }).catch(() => {});
    db.collection('league_sessions').createIndex({ leagueId: 1 }).catch(() => {});
    db.collection('league_seasons').createIndex({ leagueId: 1, closedAt: -1 }).catch(() => {});
    db.collection('audit_logs').createIndex({ date: -1 }).catch(() => {});
    // Riftbound (külső oldalas) jelentkezők és előzményeik
    db.collection('external_registrations').createIndex({ tournamentId: 1, rgnId: 1 }).catch(() => {});
    db.collection('external_registration_events').createIndex({ tournamentId: 1, at: -1 }).catch(() => {});
    // Játékosfiókok (lib/playerAccount.js): egy Google- / Discord-fiók és egy e-mail-cím csak egy fiókhoz tartozhat
    const players = db.collection('player_accounts');
    players.createIndex({ 'google.id': 1 }, { unique: true, partialFilterExpression: { 'google.id': { $type: 'string' } } }).catch(() => {});
    players.createIndex({ 'discord.id': 1 }, { unique: true, partialFilterExpression: { 'discord.id': { $type: 'string' } } }).catch(() => {});
    players.createIndex({ email: 1 }, { unique: true, partialFilterExpression: { email: { $type: 'string' } } }).catch(() => {});
    players.createIndex({ mailToken: 1 }, { unique: true, partialFilterExpression: { mailToken: { $type: 'string' } } }).catch(() => {});
    db.collection('registrations').createIndex({ accountId: 1 }, { sparse: true }).catch(() => {});
    db.collection('preorders').createIndex({ accountId: 1 }, { sparse: true }).catch(() => {});
  }

  return db;
}

export default clientPromise;