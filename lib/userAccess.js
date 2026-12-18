// Szervezői jogosultság csoportokból (szerveroldal).
// user_groups: { name, description, color, allowedCategories (null = minden játék), allowedStores (null = minden bolt), features: [] }
// users.groupIds: a felhasználó csoportjai; users.accessMode === 'groups': a jogait csak a csoportjai adják.
//  - Több csoport jogai összeadódnak (ha bármelyik csoport minden játékot / boltot kezelhet, akkor ő is).
//  - Csoport nélkül (accessMode 'groups' mellett) semmit nem kezelhet – így egy csoportból kivett szervező nem kap véletlenül mindenhez jogot.
//  - Régi felhasználó (még nincs csoportja, accessMode nincs): az egyénileg beállított jogai érvényesek, mint eddig.
import { ObjectId } from 'mongodb';
import { sanitizeCategories, sanitizeStores, sanitizeFeatures, FEATURES, STORE_NAMES } from '@/lib/permissions';
import { GAME_CONFIG } from '@/lib/gameConfig';

export const GROUP_COLORS = ['#E5B15D', '#1d4ed8', '#10b981', '#b91c1c', '#8b5cf6', '#f97316', '#ec4899', '#14b8c4', '#6b7280'];

export const usesGroups = (user) => user?.accessMode === 'groups';

const unionOrAll = (lists) => {
  if (lists.some(l => !Array.isArray(l))) return null; // valamelyik csoport mindent kezelhet
  return [...new Set(lists.flat())];
};

// A felhasználó tényleges jogai. groupsById: Map(csoport azonosító => csoport)
export function effectiveAccess(user, groupsById) {
  if (!usesGroups(user)) {
    return {
      allowedCategories: Array.isArray(user?.allowedCategories) ? user.allowedCategories : null,
      allowedStores: Array.isArray(user?.allowedStores) ? user.allowedStores : null,
      features: Array.isArray(user?.features) ? user.features : [],
    };
  }
  const groups = (user.groupIds || []).map(id => groupsById.get(String(id))).filter(Boolean);
  if (groups.length === 0) return { allowedCategories: [], allowedStores: [], features: [] };
  return {
    allowedCategories: unionOrAll(groups.map(g => g.allowedCategories)),
    allowedStores: unionOrAll(groups.map(g => g.allowedStores)),
    features: [...new Set(groups.flatMap(g => g.features || []))],
  };
}

export async function getGroupsMap(db, ids = null) {
  const query = ids ? { _id: { $in: ids.map(String).filter(id => ObjectId.isValid(id) && id.length === 24).map(id => new ObjectId(id)) } } : {};
  const groups = await db.collection('user_groups').find(query).toArray();
  return new Map(groups.map(g => [String(g._id), g]));
}

// Csoport adatainak ellenőrzése. { group } vagy { error }
export function sanitizeGroupInput(input) {
  const name = String(input?.name ?? '').trim().replace(/\s+/g, ' ');
  const description = String(input?.description ?? '').trim();
  if (!name || name.length > 60) return { error: 'A csoport neve kötelező (legfeljebb 60 karakter).' };
  if (description.length > 300) return { error: 'A leírás legfeljebb 300 karakter lehet.' };
  const color = /^#[0-9a-f]{6}$/i.test(String(input?.color || '')) ? input.color : GROUP_COLORS[0];
  const allowedCategories = input?.allCategories === true ? null : sanitizeCategories(input?.categories ?? []);
  const allowedStores = input?.allStores === true ? null : sanitizeStores(input?.stores ?? []);
  return { group: { name, description, color, allowedCategories, allowedStores, features: sanitizeFeatures(input?.features) } };
}

// A csoport fajtája (a felületen ez alapján csoportosítunk): egy játék, egy bolt, egy modul, vagy egyéni összeállítás
export function groupKind(g) {
  const cats = g.allowedCategories, stores = g.allowedStores, feats = g.features || [];
  if (Array.isArray(stores) && stores.length === 0 && feats.length === 0 && (cats === null || cats.length > 0)) return 'game';
  if (Array.isArray(cats) && cats.length === 0 && feats.length === 0 && (stores === null || stores.length > 0)) return 'store';
  if (Array.isArray(cats) && cats.length === 0 && Array.isArray(stores) && stores.length === 0 && feats.length > 0) return 'module';
  return 'custom';
}
export const GROUP_KIND_ORDER = { game: 0, store: 1, module: 2, custom: 3 };
// A felhasználókezelést, a személyes adatokat vagy a beérkezett leveleket adó csoport: ezt (és a tagságát) csak a tulajdonos módosíthatja
export const PROTECTED_FEATURES = ['users', 'personalData', 'mailbox', 'orders'];
export const isProtectedGroup = (g) => (g?.features || []).some(f => PROTECTED_FEATURES.includes(f));

const STORE_COLORS = { debrecen: '#E5B15D', miskolc: '#8b5cf6', jatekceh: '#10b981' };
const MODULE_COLORS = { preorders: '#f97316', leagues: '#14b8c4', leagueLog: '#0e7490', users: '#b91c1c', website: '#ec4899', tableBookings: '#22c55e', prerelease: '#ffcb05', broadcast: '#f43f5e', closures: '#ef7b74', personalBasic: '#a78bfa', personalData: '#7c3aed', mailbox: '#0ea5e9', orders: '#16a34a' };

const MODULE_DESCRIPTIONS = {
  leagueLog: 'A ligák naplója: ki, mikor és mennyire írta át a pontokat. A Ligák joggal együtt használható, és csak a kezelt játékok ligáit mutatja',
  users: 'Hozzáférés a felhasználók és csoportok kezeléséhez',
  tableBookings: 'A nyilvános asztalfoglalási kérések elfogadása és elutasítása a kezelt boltokban',
  prerelease: 'A Pokémon prerelease időpontok létrehozása és szerkesztése, a jelentkezőik és a jelentkezési szabály a kezelt boltokban. A Pokémon TCG joggal együtt használható; a bolt joga dönti el, hogy a debreceni, a miskolci vagy mindkettő',
  broadcast: 'Telefonos értesítés küldése azoknak a látogatóknak, akik bekapcsolták. Csak a kezelt boltok és játékok látogatóinak küldhet',
  closures: 'Rendkívüli zárva nap beállítása (ma, holnap vagy előre egy időszakra) egy üzenettel, amit a naptár és a weboldal mutat. Csak a kezelt boltokban',
  personalBasic: 'A jelentkezők és az előrendelők felhasználóneve és teljes neve, és üzenet nekik a rendszeren keresztül (az e-mail címüket nem látja). Minden szervező megkapja; elvenni csak a tulajdonos tudja',
  personalData: 'A jelentkezők és az előrendelők minden megadott adata (név, e-mail, telefon). Csak a tulajdonos adhatja meg',
  mailbox: 'A rendszer postafiókjába érkezett összes levél olvasása (Továbbiak › Beérkezett levelek). Csak a tulajdonos adhatja meg',
  orders: 'Az online fizetett rendelések (vevő neve, e-mail-címe, telefonszáma, címe) és a Billingo-számlák kezelése a kezelt boltokban, a sikertelen számla újrapróbálása. Csak a tulajdonos adhatja meg',
  website: 'A Tavern weboldal szerkesztése (hírek, galéria, főoldali fotók) és a módosítások kirakása az előnézetből, ugyanezzel a belépéssel; a Weboldal gomb csak nekik látszik',
};

// Az alapcsoportok: játékonként, boltonként és modulonként egy-egy építőkocka (a jogok összeadódnak),
// valamint „Minden játék” és „Minden bolt”
export function defaultGroups() {
  const games = Object.keys(GAME_CONFIG).map(g => ({ name: g, description: `Játék: ${g}`, color: GAME_CONFIG[g].color || '#6b7280', allowedCategories: [g], allowedStores: [], features: [] }));
  const stores = Object.entries(STORE_NAMES).map(([id, name]) => ({ name, description: `Bolt: ${name}`, color: STORE_COLORS[id] || '#6b7280', allowedCategories: [], allowedStores: [id], features: [] }));
  const modules = Object.entries(FEATURES).map(([key, name]) => ({ name, description: MODULE_DESCRIPTIONS[key] || `Modul: ${name}`, color: MODULE_COLORS[key] || '#6b7280', allowedCategories: [], allowedStores: [], features: [key] }));
  return [
    ...games,
    { name: 'Minden játék', description: 'Minden játék eseményeit kezelheti', color: '#E5B15D', allowedCategories: null, allowedStores: [], features: [] },
    ...stores,
    { name: 'Minden bolt', description: 'Minden bolt eseményeit kezelheti', color: '#E5B15D', allowedCategories: [], allowedStores: null, features: [] },
    ...modules,
  ];
}

// Az alapcsoportok létrehozása egyszer (a már létező, azonos nevű csoportokat nem duplikálja)
export async function seedDefaultGroups(db, createdBy) {
  const settings = db.collection('settings');
  const flag = await settings.findOne({ _id: 'default_groups_v1' });
  if (flag) {
    await removeRetiredModules(db);
    return seedLaterModuleGroups(db, createdBy);
  }
  const existing = await db.collection('user_groups').find({}, { projection: { name: 1 } }).toArray();
  const names = new Set(existing.map(g => g.name.toLowerCase()));
  const toCreate = defaultGroups().filter(g => !names.has(g.name.toLowerCase())).map(g => ({ ...g, createdAt: new Date(), createdBy: createdBy || 'Rendszer' }));
  if (toCreate.length) await db.collection('user_groups').insertMany(toCreate);
  await settings.updateOne({ _id: 'default_groups_v1' }, { $set: { at: new Date(), created: toCreate.length } }, { upsert: true });
  return toCreate.length;
}

// Megszűnt modulok (egyszer): a csak ezt adó modul-csoport törlése, és a kulcs kivétele a csoportokból és a felhasználóktól.
// websitePublish: a „Weblap jóváhagyó” jog; a kirakás most a Weblap mester joggal jár.
const RETIRED_MODULES = ['websitePublish'];
async function removeRetiredModules(db) {
  const settings = db.collection('settings');
  for (const key of RETIRED_MODULES) {
    const flagId = `retired_${key}`;
    if (await settings.findOne({ _id: flagId })) continue;
    // csak a modul saját csoportja (játék- és boltjog nélkül); a többiből csak a kulcs kerül ki
    const only = await db.collection('user_groups').find({ features: [key], allowedCategories: { $size: 0 }, allowedStores: { $size: 0 } }, { projection: { _id: 1 } }).toArray();
    for (const { _id } of only) {
      await db.collection('users').updateMany({ groupIds: String(_id) }, { $pull: { groupIds: String(_id) } });
      await db.collection('user_groups').deleteOne({ _id });
    }
    await db.collection('user_groups').updateMany({ features: key }, { $pull: { features: key } });
    await db.collection('users').updateMany({ features: key }, { $pull: { features: key } });
    await settings.updateOne({ _id: flagId }, { $set: { at: new Date() } }, { upsert: true });
  }
}

// Az alapcsoportok első létrehozása után bevezetett modulok csoportja (egyszer, ha még nincs ilyen nevű csoport)
const LATER_MODULES = ['website', 'tableBookings', 'leagueLog', 'personalData', 'personalBasic', 'mailbox', 'prerelease', 'broadcast', 'closures', 'orders'];
async function seedLaterModuleGroups(db, createdBy) {
  const settings = db.collection('settings');
  let created = 0;
  for (const key of LATER_MODULES) {
    const flagId = `module_group_${key}`;
    // a jelzőt előbb lefoglaljuk (az _id egyedi): két egyszerre érkező kérésből csak az egyik hozza létre a csoportot
    if (await settings.findOne({ _id: flagId })) continue;
    try {
      await settings.insertOne({ _id: flagId, at: new Date() });
    } catch (err) {
      if (err?.code === 11000) continue;
      throw err;
    }
    try {
      const group = defaultGroups().find(g => g.features.length === 1 && g.features[0] === key);
      if (!(await db.collection('user_groups').findOne({ name: group.name }))) {
        await db.collection('user_groups').insertOne({ ...group, createdAt: new Date(), createdBy: createdBy || 'Rendszer' });
        created++;
      }
    } catch (err) {
      await settings.deleteOne({ _id: flagId }); // legközelebb újra próbálja
      throw err;
    }
  }
  return created;
}

// --- Személyes adatok szintjei (1. szint: név + üzenet, 2. szint: minden adat) ---
// A két szint csoportjának tagságát csak a tulajdonos módosíthatja (a felhasználókezelő szervező mentésekor változatlan marad).
export const LEVEL_FEATURES = ['personalBasic', 'personalData'];
export const isLevelGroup = (g) => (g?.features || []).some(f => LEVEL_FEATURES.includes(f));

// Egy modul saját csoportja (csak ezt a jogot adja), ha nincs, létrehozza
async function moduleGroup(db, key) {
  const groups = db.collection('user_groups');
  const found = await groups.findOne({ features: [key], allowedCategories: { $size: 0 }, allowedStores: { $size: 0 } });
  if (found) return found;
  const doc = { ...defaultGroups().find(g => g.features.length === 1 && g.features[0] === key), createdAt: new Date(), createdBy: 'Rendszer' };
  const ins = await groups.insertOne(doc);
  return { ...doc, _id: ins.insertedId };
}

// Az 1. szint egy szervezőnek: csoportos fióknál a csoport, régi (egyéni jogú) fióknál a jog kerül hozzá
export async function grantLevel1(db, userId) {
  const user = await db.collection('users').findOne({ _id: userId }, { projection: { accessMode: 1 } });
  if (!user) return;
  if (usesGroups(user)) await db.collection('users').updateOne({ _id: userId }, { $addToSet: { groupIds: String((await moduleGroup(db, 'personalBasic'))._id) } });
  else await db.collection('users').updateOne({ _id: userId }, { $addToSet: { features: 'personalBasic' } });
}
export const level1GroupId = async (db) => String((await moduleGroup(db, 'personalBasic'))._id);

// Egyszer: minden meglévő szervező megkapja az 1. szintet, és a korábbi „Személyes adatok” csoport neve „…: 2. szint” lesz
export async function ensureLevel1ForAll(db) {
  const settings = db.collection('settings');
  if (!(await settings.findOne({ _id: 'personal_basic_v1' }))) {
    await db.collection('user_groups').updateMany({ name: 'Személyes adatok', features: ['personalData'] }, { $set: { name: FEATURES.personalData } });
    const gid = String((await moduleGroup(db, 'personalBasic'))._id);
    const users = db.collection('users');
    const a = await users.updateMany({ role: 'admin', accessMode: 'groups' }, { $addToSet: { groupIds: gid } });
    const b = await users.updateMany({ role: 'admin', accessMode: { $ne: 'groups' } }, { $addToSet: { features: 'personalBasic' } });
    await settings.updateOne({ _id: 'personal_basic_v1' }, { $set: { at: new Date(), users: a.modifiedCount + b.modifiedCount } }, { upsert: true });
  }
}
