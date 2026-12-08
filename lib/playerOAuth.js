// Játékosfiók: belépés Google- vagy Discord-fiókkal (OAuth 2.0 / OpenID Connect). Jelszót nem tárolunk: a fiók
// biztonsága (jelszó, kétlépcsős védelem, elfelejtett jelszó) a Google, illetve a Discord dolga. Ebben a fájlban csak a
// tiszta, adatbázis nélküli részek vannak (a címek, a válaszok értelmezése), így unit teszttel ellenőrizhetők
// (lib/playerOAuth.test.mjs). A fiókok és a süti: lib/playerAccount.js; az útvonalak: app/api/fiok/.
//
// Beállítás (Vercel env): GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET, DISCORD_CLIENT_ID / DISCORD_CLIENT_SECRET.
// Amelyik nincs megadva, annak a gombja nem jelenik meg. A visszatérési cím: <oldal>/api/fiok/vissza/google|discord.
// A tesztekben (nem éles build) OAUTH_TEST_BASE egy hamis szolgáltatóra irányít.
import { decodeJwt } from 'jose';

export const PROVIDERS = ['google', 'discord'];
export const PROVIDER_LABELS = { google: 'Google', discord: 'Discord' };

const testBase = (env) => (env.NODE_ENV !== 'production' && env.OAUTH_TEST_BASE ? String(env.OAUTH_TEST_BASE).replace(/\/$/, '') : '');

export function providerConfig(name, env = process.env) {
  const base = testBase(env);
  if (name === 'google') {
    const clientId = env.GOOGLE_CLIENT_ID, clientSecret = env.GOOGLE_CLIENT_SECRET;
    if (!clientId || !clientSecret) return null;
    return {
      name, clientId, clientSecret,
      authUrl: base ? `${base}/google/auth` : 'https://accounts.google.com/o/oauth2/v2/auth',
      tokenUrl: base ? `${base}/google/token` : 'https://oauth2.googleapis.com/token',
      // csak a név és az ellenőrzött e-mail-cím
      scope: 'openid email profile',
    };
  }
  if (name === 'discord') {
    const clientId = env.DISCORD_CLIENT_ID, clientSecret = env.DISCORD_CLIENT_SECRET;
    if (!clientId || !clientSecret) return null;
    return {
      name, clientId, clientSecret,
      authUrl: base ? `${base}/discord/auth` : 'https://discord.com/oauth2/authorize',
      tokenUrl: base ? `${base}/discord/token` : 'https://discord.com/api/oauth2/token',
      userUrl: base ? `${base}/discord/user` : 'https://discord.com/api/users/@me',
      // azonosító, név és e-mail-cím; a szerverek listáját és az üzeneteket nem kérjük
      scope: 'identify email',
    };
  }
  return null;
}

// Melyik belépés érhető el (a gombokhoz)
export const enabledProviders = (env = process.env) => PROVIDERS.filter(p => providerConfig(p, env));

// Hová térjen vissza a belépés után: csak saját, relatív cím (nyílt átirányítás ellen), az API és a // kezdet nem
export function safeReturnPath(value, fallback = '/fiok') {
  const v = typeof value === 'string' ? value.trim() : '';
  if (!v || v.length > 500 || !v.startsWith('/') || v.startsWith('//') || v.startsWith('/\\') || /[\u0000-\u001f\u007f]/.test(v)) return fallback;
  let u;
  try { u = new URL(v, 'https://tavern.invalid'); } catch { return fallback; }
  if (u.origin !== 'https://tavern.invalid' || u.pathname.startsWith('//')) return fallback;
  if (/^\/api(\/|$)/i.test(u.pathname)) return fallback;
  return u.pathname + u.search + u.hash;
}

export function oauthOrigin(requestUrl, env = process.env) {
  const own = new URL(requestUrl).origin;
  if (env.NODE_ENV !== 'production' || !env.APP_URL) return own;
  try {
    const fixed = new URL(env.APP_URL);
    return fixed.protocol === 'https:' || fixed.hostname === 'localhost' ? fixed.origin : own;
  } catch {
    return own;
  }
}

// Véletlen azonosító (state, nonce, PKCE-kulcs)
export function randomToken(bytes = 32) {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return Buffer.from(a).toString('base64url');
}

export async function pkceChallenge(verifier) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return Buffer.from(digest).toString('base64url');
}

// A szolgáltató belépő oldalának címe
export function authorizeUrl(cfg, { redirectUri, state, nonce, challenge, link = false }) {
  const u = new URL(cfg.authUrl);
  const q = { client_id: cfg.clientId, redirect_uri: redirectUri, response_type: 'code', scope: cfg.scope, state, code_challenge: challenge, code_challenge_method: 'S256' };
  if (cfg.name === 'google') Object.assign(q, { nonce, prompt: 'select_account' });
  if (cfg.name === 'discord') q.prompt = link ? 'consent' : 'none';
  for (const [k, v] of Object.entries(q)) if (v) u.searchParams.set(k, v);
  return u.toString();
}

// A visszakapott kód beváltása (a szolgáltató szerverével, közvetlenül)
export async function exchangeCode(cfg, { code, redirectUri, verifier }, fetchImpl = fetch) {
  const body = new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirectUri, client_id: cfg.clientId, client_secret: cfg.clientSecret });
  if (verifier) body.set('code_verifier', verifier);
  const res = await fetchImpl(cfg.tokenUrl, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, body, signal: AbortSignal.timeout(10000) });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new Error(`${cfg.name} token: ${res.status} ${data?.error || ''}`.trim());
  return data;
}

// Egységes profil: { provider, id, email (csak ha a szolgáltató ellenőrizte, különben null), name, nick }
// A Google azonosító tokenje közvetlenül a Google szerverétől jön (TLS), ezért elég a mezőit ellenőrizni (OpenID Connect 3.1.3.7).
export function googleProfile(idToken, { clientId, nonce, now = Date.now() }) {
  let c;
  try { c = decodeJwt(String(idToken || '')); } catch { throw new Error('google: hibás azonosító token'); }
  if (!['https://accounts.google.com', 'accounts.google.com'].includes(c.iss)) throw new Error('google: idegen kiadó');
  const aud = Array.isArray(c.aud) ? c.aud : [c.aud];
  if (!aud.includes(clientId)) throw new Error('google: más alkalmazásnak szól');
  if (!c.exp || c.exp * 1000 < now - 60000) throw new Error('google: lejárt token');
  if (!nonce || c.nonce !== nonce) throw new Error('google: hibás nonce');
  if (!c.sub) throw new Error('google: nincs azonosító');
  const verified = c.email_verified === true || c.email_verified === 'true';
  return {
    provider: 'google',
    id: String(c.sub),
    email: verified && c.email ? String(c.email).trim().toLowerCase() : null,
    name: String(c.name || [c.given_name, c.family_name].filter(Boolean).join(' ') || '').trim().slice(0, 120),
    nick: '',
  };
}

export function discordProfile(user) {
  if (!user || !user.id) throw new Error('discord: nincs azonosító');
  return {
    provider: 'discord',
    id: String(user.id),
    email: user.verified === true && user.email ? String(user.email).trim().toLowerCase() : null,
    name: '',
    nick: String(user.global_name || user.username || '').trim(),
    username: String(user.username || '').trim(),
  };
}

const cleanText = (v, max) => String(v ?? '').normalize('NFC').replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩﻿]/g, '').replace(/\s+/g, ' ').trim().slice(0, max).trim();

const cleanEmail = (v) => {
  const e = cleanText(v, 254).toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : null;
};

export function cleanProfile(profile) {
  const provider = PROVIDERS.includes(profile?.provider) ? profile.provider : null;
  const id = cleanText(profile?.id, 64);
  if (!provider || !/^[\w-]+$/.test(id)) throw new Error('hibás profil');
  return {
    provider,
    id,
    email: profile.email ? cleanEmail(profile.email) : null,
    name: cleanText(profile.name, 120),
    nick: cleanText(profile.nick, 32),
    username: cleanText(profile.username, 32),
  };
}

export async function fetchDiscordUser(cfg, accessToken, fetchImpl = fetch) {
  const res = await fetchImpl(cfg.userUrl, { headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`discord user: ${res.status}`);
  return res.json();
}

// A jelentkezésnél használt felhasználónév szabálya (lib/attendance.js normalizeUsername): 2–24 karakter, betű, szám,
// szóköz, pont, aláhúzás, kötőjel. A Discord-névből javaslat, ha megfelel.
export function suggestNick(value) {
  const v = String(value || '').trim();
  return v.length >= 2 && v.length <= 24 && /^[\p{L}\p{N} ._-]+$/u.test(v) ? v : '';
}

// A hibakódok szövege (a /fiok oldal mutatja, ?hiba=…)
export const ERROR_TEXTS = {
  megszakitva: 'A belépés megszakadt. Próbáld újra.',
  lejart: 'A belépés túl sokáig tartott, vagy egy másik lapon indult. Próbáld újra.',
  nincs: 'Ez a belépési mód most nem érhető el.',
  szolgaltato: 'A belépés most nem sikerült. Próbáld újra pár perc múlva.',
  foglalt: 'Ez a fiók már egy másik Tavern-fiókhoz van kötve. Ott lépj be vele, vagy előbb ott válaszd le.',
  sok: 'Túl sok belépési kísérlet. Próbáld újra később.',
  kotve: 'Ehhez a Tavern-fiókhoz már van ilyen belépés kötve. Előbb válaszd le, utána köthetsz be másikat.',
  letezik_google: 'Ezzel az e-mail-címmel már van Tavern-fiókod. Lépj be Google-lel, utána a Fiókom oldalon kösd össze a Discordot is.',
  letezik_discord: 'Ezzel az e-mail-címmel már van Tavern-fiókod. Lépj be Discorddal, utána a Fiókom oldalon kösd össze a Google-fiókodat is.',
  letezik_mas: 'Ezzel az e-mail-címmel már van Tavern-fiókod, egy másik belépéssel. Azzal lépj be.',
};
