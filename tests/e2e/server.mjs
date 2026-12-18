// Tesztszerver: memóriabeli MongoDB + next dev a 3179-es porton; a Mongo címét a .uri fájlba írja.
// E2E_PORT (párhuzamos futás, run.mjs --parhuzamos): másik port, saját adatbázis-mappa, saját build-mappa (.next-e2e-<n>)
// és saját .uri-<port> fájl, így több tesztszerver futhat egyszerre ugyanebben a mappában.
// E2E_PROD=1: next dev helyett éles build és next start (a service worker csak így fut), külön build-mappában (.next-build).
// FAKE_IMGBB=1: a képfeltöltés (Vercel Blob) hamis tárhelyre megy, 1,5 mp után sikeres (fake-imgbb.mjs), a termékkód változatlan.
import { MongoMemoryServer } from 'mongodb-memory-server-core';
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const SECRET = 'e2e_secret_e2e_secret_e2e_secret_123';
const fake = !!process.env.FAKE_IMGBB;
// Az adatbázis mindig ugyanabban a mappában, indításkor kiürítve (2026-12-09): Windowson a leállításkor (kill) a
// takarítás nem fut le, és a véletlen nevű mongo-mem-* mappák megteltek (241 db, 68 GB a C: meghajtón).
// Egyszerre csak egy tesztszerver fut (a 3179-es port), így a közös mappa nem ütközik.
const PORT = Number(process.env.E2E_PORT) || 3179;
const EXTRA = PORT !== 3179; // a 3179-es a megszokott szerver (a régi mappákkal)
const DB_PATH = join(tmpdir(), EXTRA ? `tavern-e2e-mongo-${PORT}` : 'tavern-e2e-mongo');
rmSync(DB_PATH, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
mkdirSync(DB_PATH, { recursive: true });
const mongod = await MongoMemoryServer.create({ instance: { dbPath: DB_PATH } });
writeFileSync(new URL(EXTRA ? `./.uri-${PORT}` : './.uri', import.meta.url), mongod.getUri());
// a next közvetlenül a Node-dal indul (Windowson az npx csak héjon át futna)
const prod = process.env.E2E_PROD === '1' || process.argv.includes('--prod');
const NEXT = fileURLToPath(new URL('../../node_modules/next/dist/bin/next', import.meta.url));
// E2E_SERVER_TZ=UTC: a szerver UTC-ben jár (mint a Vercelen), a böngésző és a tesztek a gép idejében (Budapest)
const env = { ...process.env, MONGODB_URI: mongod.getUri(), JWT_SECRET: SECRET, CALENDAR_URL: `http://localhost:${PORT}`, NEXT_PUBLIC_CALENDAR_URL: `http://localhost:${PORT}`, NODE_ENV: prod ? 'production' : 'development', ...(prod ? { NEXT_DIST_DIR: EXTRA ? `.next-build-${PORT - 3179}` : '.next-build' } : EXTRA && { NEXT_DIST_DIR: `.next-e2e-${PORT - 3179}` }), E2E_NO_DEV_CACHE: '1', ...(process.env.E2E_SERVER_TZ && { TZ: process.env.E2E_SERVER_TZ }), EMAIL_MX_FAKE: '1', SHOP_MOCK_MODE: 'true', STRIPE_SECRET_KEY: '', STRIPE_WEBHOOK_SECRET: '', BILLINGO_API_KEY: '', IMGBB_API_KEY: '', BLOB_READ_WRITE_TOKEN: fake ? 'vercel_blob_rw_teszt_titok' : '', VERCEL_BLOB_API_URL: fake ? 'http://127.0.0.1:25875' : (process.env.VERCEL_BLOB_API_URL || ''), RESEND_API_KEY: '', NODE_OPTIONS: fake || process.env.FAKE_PRIVATE_BLOB ? `--import ${new URL(fake ? './fake-imgbb.mjs' : './fake-zart-blob.mjs', import.meta.url).href}` : '' };
// nem spawnSync: az a memóriabeli adatbázist is megállítaná, amelyet a build olvas
const build = () => new Promise(res => spawn(process.execPath, [NEXT, 'build'], { cwd: ROOT, env, stdio: 'inherit' }).on('exit', res));
if (prod && (await build()) !== 0) { await mongod.stop(); process.exit(1); }
const next = spawn(process.execPath, [NEXT, prod ? 'start' : 'dev', '-p', String(PORT)], {
  cwd: ROOT,
  env,
  stdio: ['ignore', 'pipe', 'pipe'],
});
next.stdout.on('data', d => process.stdout.write(d));
next.stderr.on('data', d => process.stderr.write(d));
const stop = async () => { next.kill('SIGTERM'); await mongod.stop(); process.exit(0); };
process.on('SIGTERM', stop); process.on('SIGINT', stop);
next.on('exit', async () => { await mongod.stop(); process.exit(0); });
