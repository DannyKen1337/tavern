// Közös segédek az e2e tesztekhez: adatbázis (a tesztszerver memóriabeli Mongo-ja), sütik, böngésző, ellenőrzés.
// A tesztszervert a run.mjs indítja (server.mjs); a Mongo címe a .uri fájlban van.
import puppeteer from 'puppeteer-core';
import { readFileSync, mkdirSync } from 'node:fs';
import { MongoClient, ObjectId } from 'mongodb';
import { fileURLToPath } from 'node:url';
import { SignJWT } from 'jose';
import assert from 'node:assert/strict';
export { ObjectId };
export const SECRET = 'e2e_secret_e2e_secret_e2e_secret_123';
// E2E_PORT: a párhuzamos futás további tesztszervereinek portja (run.mjs --parhuzamos)
export const PORT = Number(process.env.E2E_PORT) || 3179;
export const BASE = `http://localhost:${PORT}`;
export const SHOTS = fileURLToPath(new URL('./shots/', import.meta.url));
mkdirSync(SHOTS, { recursive: true });
export const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
export const wait = (ms) => new Promise(r => setTimeout(r, ms));
let passed = 0, failed = 0;
export const ok = (c, name) => { if (c) { passed++; console.log('  ok -', name); } else { failed++; console.log('  NOT OK -', name); } };
// A Content-Security-Policy (proxy.js) sértései: minden teszt minden oldalán figyeljük, és a teszt végén hibának számítanak
// (ha egy oldal saját scriptjét, stílusát, képét vagy keretét letiltaná a szabály). A szándékos próbáknál (csp.mjs) kikapcsolható.
const cspViolations = [];
const CSP_MESSAGE = /Content Security Policy|Refused to (load|execute|apply|frame|connect|evaluate|create)/i;
export const summary = () => {
  for (const v of [...new Set(cspViolations)].slice(0, 10)) { failed++; console.log('  NOT OK - CSP letiltotta:', v); }
  console.log(`\n${passed} ok, ${failed} hiba`); if (failed) process.exitCode = 1;
};

export async function openDb() {
  const client = await new MongoClient(readFileSync(new URL(PORT === 3179 ? './.uri' : `./.uri-${PORT}`, import.meta.url), 'utf8')).connect();
  const db = client.db('Tavern');
  await db.dropDatabase();
  return { client, db };
}
export const token = (id, username, role) => new SignJWT({ id: String(id), username, email: 'x', role }).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime('1h').sign(new TextEncoder().encode(SECRET));
export const get = (url, cookie) => fetch(`${BASE}${url}`, { headers: cookie ? { Cookie: `tavern_session=${cookie}` } : {}, redirect: 'manual' });
// LATHATO=1: a böngésző látható ablakban és lassítva fut (LASSIT=ms, alapból 60), hogy a teszt menet közben követhető legyen
const VISIBLE = !!process.env.LATHATO;
export async function browser() {
  return puppeteer.launch({ executablePath: CHROME, headless: VISIBLE ? false : 'new', ...(VISIBLE && { slowMo: Number(process.env.LASSIT) || 60, args: ['--window-size=1320,980'] }) });
}
// intro: true esetén a weboldal töltőképernyője is látszik (alapból kimarad, mintha már látta volna a munkamenetben)
export async function page(b, cookie, w = 1280, h = 900, { intro = false, cspProbe = false } = {}) {
  const p = await b.newPage();
  p.csp = [];
  p.on('console', m => { const t = m.text(); if (CSP_MESSAGE.test(t)) { p.csp.push(t); if (!cspProbe) cspViolations.push(`${p.url()} – ${t.slice(0, 300)}`); } });
  if (!intro) await p.evaluateOnNewDocument(() => { try { sessionStorage.setItem('tavern-tolto', '1'); } catch { /* nincs tárhely */ } });
  await p.setViewport({ width: w, height: h, isMobile: w < 500, hasTouch: w < 500 });
  p.on('dialog', d => d.accept());
  p.errs = []; p.on('pageerror', e => p.errs.push(e.message));
  if (cookie) await b.setCookie({ name: 'tavern_session', value: cookie, domain: 'localhost', path: '/' });
  return p;
}
// Frissen indult fejlesztői szervernél a Next az első fordítás után egyszer újratöltheti az oldalt: megvárjuk, amíg
// quietMs ideig nincs újabb betöltés (különben a közben elindított feltöltés az újratöltéssel elveszne)
export async function settle(p, quietMs = 2500, maxMs = 60000) {
  let last = Date.now();
  const onNav = (f) => { if (f === p.mainFrame()) last = Date.now(); };
  p.on('framenavigated', onNav);
  const start = Date.now();
  while (Date.now() - last < quietMs && Date.now() - start < maxMs) await wait(200);
  p.off('framenavigated', onNav);
}
export const bodyText = (p) => p.evaluate(() => document.body.innerText);
export const clickText = (p, sel, text) => p.evaluate((s, t) => { const el = [...document.querySelectorAll(s)].find(e => e.textContent.includes(t)); if (!el) throw new Error('nincs: ' + t); el.click(); }, sel, text);
export { assert };
