import { NextResponse } from 'next/server';
import { getTavernDb } from '@/lib/mongodb';
import { logSystemError } from '@/lib/systemLog';
import { providerConfig, exchangeCode, googleProfile, discordProfile, fetchDiscordUser, suggestNick, safeReturnPath } from '@/lib/playerOAuth';
import { readOAuthState, clearOAuthState, attachPlayerSession, loginWithProfile, getPlayerAccount } from '@/lib/playerAccount';

export const dynamic = 'force-dynamic';

// Visszatérés a szolgáltatótól: GET /api/fiok/vissza/google|discord?code=…&state=…
// A state-nek egyeznie kell a sütiben tárolttal (más oldalról indított vagy ellopott belépés ellen), a kódot a szerver
// váltja be a szolgáltatónál. Utána belép (vagy létrehozza / összeköti a fiókot), és visszaviszi oda, ahonnan indult.
export async function GET(request, { params }) {
  const { szolgaltato } = await params;
  const url = new URL(request.url);
  const saved = await readOAuthState(request);
  const back = safeReturnPath(saved?.back);
  const done = (res) => { clearOAuthState(res); res.headers.set('Cache-Control', 'no-store'); res.headers.set('Referrer-Policy', 'no-referrer'); return res; };
  const fail = (code) => done(NextResponse.redirect(new URL(`/fiok?hiba=${code}&vissza=${encodeURIComponent(back)}`, url.origin), 303));

  const cfg = providerConfig(szolgaltato);
  if (!cfg) return fail('nincs');
  // a látogató a szolgáltatónál megszakította (pl. „Mégse”)
  if (url.searchParams.get('error')) return fail('megszakitva');
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  if (!saved || saved.p !== cfg.name || !code || !state || state !== saved.state) return fail('lejart');
  if (saved.linkTo) {
    const current = await getPlayerAccount();
    if (!current || String(current._id) !== String(saved.linkTo)) return fail('lejart');
  }

  let profile;
  try {
    const tokens = await exchangeCode(cfg, { code, redirectUri: saved.redirectUri, verifier: saved.verifier });
    profile = cfg.name === 'google'
      ? googleProfile(tokens.id_token, { clientId: cfg.clientId, nonce: saved.nonce })
      : discordProfile(await fetchDiscordUser(cfg, tokens.access_token));
  } catch (err) {
    await logSystemError(`játékosfiók: ${cfg.name} belépés`, err);
    return fail('szolgaltato');
  }

  try {
    const db = await getTavernDb();
    const result = await loginWithProfile(db, profile, { linkTo: saved.linkTo || null, suggestNick });
    if (result.error) return fail(result.error);
    // új fiók: először a /fiok oldal megkérdezi, mi érdekli (lib/playerPrefs.js), utána visszaviszi oda, ahonnan jött
    const to = result.created && !saved.linkTo
      ? new URL(`/fiok${back !== '/fiok' ? `?vissza=${encodeURIComponent(back)}` : ''}`, url.origin)
      : new URL(back, url.origin);
    // a fiók oldalán egy rövid visszajelzés (más oldalon nem kell)
    if (to.pathname === '/fiok') {
      if (saved.linkTo) to.searchParams.set('osszekotve', cfg.name);
      else if (result.created) to.searchParams.set('uj', '1');
    }
    const res = NextResponse.redirect(to, 303);
    await attachPlayerSession(res, result.account);
    return done(res);
  } catch (err) {
    await logSystemError('játékosfiók: belépés', err);
    return fail('szolgaltato');
  }
}
