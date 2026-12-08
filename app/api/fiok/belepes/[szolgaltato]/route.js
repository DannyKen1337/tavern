import { NextResponse } from 'next/server';
import { getTavernDb } from '@/lib/mongodb';
import { consumeRateLimit } from '@/lib/rateLimit';
import { providerConfig, safeReturnPath, randomToken, pkceChallenge, authorizeUrl, oauthOrigin } from '@/lib/playerOAuth';
import { attachOAuthState, getPlayerAccount } from '@/lib/playerAccount';

export const dynamic = 'force-dynamic';

// Belépés indítása: GET /api/fiok/belepes/google|discord?vissza=/jelentkezes/…[&osszekotes=1]
// Az állapot (state, nonce, PKCE) aláírt, 10 perces sütibe kerül, a böngésző a szolgáltató belépő oldalára megy.
// osszekotes=1: a már belépett játékos a fiókjához köti ezt a szolgáltatót is (a fiók oldaláról).
export async function GET(request, { params }) {
  const { szolgaltato } = await params;
  const url = new URL(request.url);
  const back = safeReturnPath(url.searchParams.get('vissza'));
  const fail = (code) => NextResponse.redirect(new URL(`/fiok?hiba=${code}&vissza=${encodeURIComponent(back)}`, url.origin), 303);
  const cfg = providerConfig(szolgaltato);
  if (!cfg) return fail('nincs');
  const origin = oauthOrigin(request.url);
  if (origin !== url.origin) return NextResponse.redirect(new URL(url.pathname + url.search, origin), 307);
  try {
    const db = await getTavernDb();
    const ip = (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown';
    if (!(await consumeRateLimit(db, `player-login-ip:${ip}`, 40, 15 * 60 * 1000))) return fail('sok');
  } catch { /* az adatbázis hibája ne akassza meg a belépés indítását */ }

  let linkTo = null;
  if (url.searchParams.get('osszekotes') === '1') {
    const acc = await getPlayerAccount();
    if (acc) linkTo = String(acc._id);
  }
  const state = randomToken();
  const nonce = randomToken(16);
  const verifier = randomToken(48);
  const redirectUri = `${origin}/api/fiok/vissza/${cfg.name}`;
  const target = authorizeUrl(cfg, { redirectUri, state, nonce, challenge: await pkceChallenge(verifier), link: Boolean(linkTo) });
  const res = NextResponse.redirect(target, 303);
  res.headers.set('Cache-Control', 'no-store');
  res.headers.set('Referrer-Policy', 'no-referrer');
  return attachOAuthState(res, { p: cfg.name, state, nonce, verifier, back: linkTo ? '/fiok' : back, linkTo, redirectUri });
}
