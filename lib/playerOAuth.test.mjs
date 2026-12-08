import { test } from 'node:test';
import assert from 'node:assert/strict';
import { UnsecuredJWT } from 'jose';
import { providerConfig, enabledProviders, safeReturnPath, authorizeUrl, googleProfile, discordProfile, suggestNick, pkceChallenge, oauthOrigin } from './playerOAuth.js';

const env = { NODE_ENV: 'production', GOOGLE_CLIENT_ID: 'g-id', GOOGLE_CLIENT_SECRET: 'g-titok', DISCORD_CLIENT_ID: 'd-id', DISCORD_CLIENT_SECRET: 'd-titok' };

test('csak a beállított belépési módok érhetők el', () => {
  assert.deepEqual(enabledProviders(env), ['google', 'discord']);
  assert.deepEqual(enabledProviders({ GOOGLE_CLIENT_ID: 'x', GOOGLE_CLIENT_SECRET: 'y' }), ['google']);
  assert.deepEqual(enabledProviders({ DISCORD_CLIENT_ID: 'x' }), []);
  assert.equal(providerConfig('facebook', env), null);
});

test('a hamis szolgáltató (OAUTH_TEST_BASE) éles buildben nem kapcsolható be', () => {
  assert.equal(providerConfig('google', { ...env, OAUTH_TEST_BASE: 'http://127.0.0.1:1' }).tokenUrl, 'https://oauth2.googleapis.com/token');
  assert.equal(providerConfig('google', { ...env, NODE_ENV: 'development', OAUTH_TEST_BASE: 'http://127.0.0.1:1/' }).tokenUrl, 'http://127.0.0.1:1/google/token');
});

test('visszatérés csak saját, relatív címre', () => {
  assert.equal(safeReturnPath('/jelentkezes/abc?x=1'), '/jelentkezes/abc?x=1');
  assert.equal(safeReturnPath('/fiok#adatok'), '/fiok#adatok');
  assert.equal(safeReturnPath('/naptar/../profil'), '/profil');
  for (const bad of ['https://gonosz.hu', '//gonosz.hu', '/\\gonosz.hu', '\\\\gonosz.hu', ' //gonosz.hu', '/\t/gonosz.hu', '/\u0000/gonosz.hu', '/\u000b/gonosz.hu', 'javascript:alert(1)', 'data:text/html,x', '/api/fiok', '/API/fiok', '/api', '/x/../api/fiok', '', null, '/a\nb', '/' + 'x'.repeat(600)]) {
    assert.equal(safeReturnPath(bad), '/fiok', JSON.stringify(String(bad).slice(0, 30)));
  }
  assert.equal(safeReturnPath('//x', ''), '');
  assert.equal(new URL(safeReturnPath('/%2F%2Fgonosz.hu'), 'https://www.tavern.hu').origin, 'https://www.tavern.hu');
});

test('a belépő oldal címe: PKCE mindkettőnél, Google nonce-szal, Discord csak a szükséges engedélyekkel', async () => {
  const challenge = await pkceChallenge('verifier');
  const g = new URL(authorizeUrl(providerConfig('google', env), { redirectUri: 'https://www.tavern.hu/api/fiok/vissza/google', state: 's1', nonce: 'n1', challenge }));
  assert.equal(g.origin, 'https://accounts.google.com');
  assert.equal(g.searchParams.get('scope'), 'openid email profile');
  assert.equal(g.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(g.searchParams.get('code_challenge'), challenge);
  assert.equal(g.searchParams.get('nonce'), 'n1');
  assert.equal(g.searchParams.get('state'), 's1');
  const d = new URL(authorizeUrl(providerConfig('discord', env), { redirectUri: 'https://www.tavern.hu/api/fiok/vissza/discord', state: 's2', nonce: 'n2', challenge }));
  assert.equal(d.origin, 'https://discord.com');
  assert.equal(d.searchParams.get('scope'), 'identify email');
  assert.equal(d.searchParams.get('state'), 's2');
  assert.equal(d.searchParams.get('client_id'), 'd-id');
  assert.equal(d.searchParams.get('code_challenge'), challenge);
  assert.equal(d.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(d.searchParams.get('prompt'), 'none');
  assert.equal(d.searchParams.get('nonce'), null);
  const dl = new URL(authorizeUrl(providerConfig('discord', env), { redirectUri: 'https://www.tavern.hu/api/fiok/vissza/discord', state: 's3', challenge, link: true }));
  assert.equal(dl.searchParams.get('prompt'), 'consent');
});

const idToken = (claims) => new UnsecuredJWT({ iss: 'https://accounts.google.com', aud: 'g-id', sub: '123', email: 'Jatekos@Gmail.com', email_verified: true, name: 'Teszt Elek', nonce: 'n1', exp: Math.floor(Date.now() / 1000) + 3600, ...claims }).encode();

test('Google: a token mezőinek ellenőrzése, csak ellenőrzött e-mail', () => {
  const p = googleProfile(idToken(), { clientId: 'g-id', nonce: 'n1' });
  assert.deepEqual(p, { provider: 'google', id: '123', email: 'jatekos@gmail.com', name: 'Teszt Elek', nick: '' });
  assert.equal(googleProfile(idToken({ email_verified: false }), { clientId: 'g-id', nonce: 'n1' }).email, null);
  assert.throws(() => googleProfile(idToken({ aud: 'mas-app' }), { clientId: 'g-id', nonce: 'n1' }), /más alkalmazásnak/);
  assert.throws(() => googleProfile(idToken({ iss: 'https://gonosz.hu' }), { clientId: 'g-id', nonce: 'n1' }), /idegen/);
  assert.throws(() => googleProfile(idToken({ nonce: 'mas' }), { clientId: 'g-id', nonce: 'n1' }), /nonce/);
  assert.throws(() => googleProfile(idToken({ exp: 1000 }), { clientId: 'g-id', nonce: 'n1' }), /lejárt/);
  assert.throws(() => googleProfile('nem-token', { clientId: 'g-id', nonce: 'n1' }), /hibás/);
});

test('Discord: azonosító, név, és csak a megerősített e-mail', () => {
  assert.deepEqual(discordProfile({ id: '42', username: 'kartyas_karcsi', global_name: 'Karcsi', email: 'K@x.hu', verified: true }), { provider: 'discord', id: '42', email: 'k@x.hu', name: '', nick: 'Karcsi', username: 'kartyas_karcsi' });
  assert.equal(discordProfile({ id: '42', username: 'a', email: 'k@x.hu', verified: false }).email, null);
  assert.throws(() => discordProfile({}), /azonosító/);
});

test('felhasználónév-javaslat csak a jelentkezés szabálya szerint', () => {
  assert.equal(suggestNick('kartyas_karcsi'), 'kartyas_karcsi');
  assert.equal(suggestNick('Kovács Béla'), 'Kovács Béla');
  assert.equal(suggestNick('x'), '');
  assert.equal(suggestNick('🔥Karcsi🔥'), '');
  assert.equal(suggestNick('a'.repeat(25)), '');
});

test('a visszatérési cím alapja: élesben az APP_URL, különben a kérés címe', () => {
  const prod = { NODE_ENV: 'production', APP_URL: 'https://www.tavern.hu/' };
  assert.equal(oauthOrigin('https://www.tavern.hu/api/fiok/belepes/google', prod), 'https://www.tavern.hu');
  assert.equal(oauthOrigin('https://tavern-abc123.vercel.app/api/fiok/belepes/google', prod), 'https://www.tavern.hu');
  assert.equal(oauthOrigin('http://localhost:3100/api/fiok/belepes/google', { NODE_ENV: 'development', APP_URL: 'https://www.tavern.hu' }), 'http://localhost:3100');
  assert.equal(oauthOrigin('https://www.tavern.hu/x', { NODE_ENV: 'production' }), 'https://www.tavern.hu');
  assert.equal(oauthOrigin('https://www.tavern.hu/x', { NODE_ENV: 'production', APP_URL: 'http://gonosz.hu' }), 'https://www.tavern.hu');
  assert.equal(oauthOrigin('https://www.tavern.hu/x', { NODE_ENV: 'production', APP_URL: 'nem cím' }), 'https://www.tavern.hu');
});
