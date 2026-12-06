import { getTavernDb } from '@/lib/mongodb';
import { getPlayerAccount, publicAccount } from '@/lib/playerAccount';
import { enabledProviders, safeReturnPath, ERROR_TEXTS, PROVIDERS } from '@/lib/playerOAuth';
import { loadOwnData } from '@/lib/playerData';
import PlayerAccountPage from '@/components/PlayerAccountPage';

export const metadata = { title: 'Fiókom – Tavern', robots: { index: false } };

// A játékos fiókja (lib/playerAccount.js): belépés Google- vagy Discord-fiókkal, a jelentkezései és előrendelései,
// az adatai, a belépési módjai, kilépés és a fiók törlése. ?hiba=…: a belépés hibája (lib/playerOAuth.js ERROR_TEXTS),
// ?vissza=…: ahonnan a belépés indult; ?uj=1: most készült a fiók; ?osszekotve=google|discord: most kötötte össze; ?torolve=1: törölte a fiókját.
export default async function Page({ searchParams }) {
  const sp = await searchParams;
  const acc = await getPlayerAccount();
  let data = null;
  if (acc) {
    try { data = await loadOwnData(await getTavernDb(), acc); } catch (err) { console.error('fiok page error:', err); data = null; }
  }
  const error = typeof sp.hiba === 'string' ? ERROR_TEXTS[sp.hiba] || ERROR_TEXTS.szolgaltato : '';
  const back = typeof sp.vissza === 'string' ? safeReturnPath(sp.vissza, '') : '';
  const notice = sp.uj === '1' ? 'new' : PROVIDERS.includes(sp.osszekotve) ? sp.osszekotve : sp.torolve === '1' && !acc ? 'deleted' : '';
  return <PlayerAccountPage account={publicAccount(acc)} providers={enabledProviders()} data={data} error={error} back={back === '/fiok' ? '' : back} notice={notice} />;
}
