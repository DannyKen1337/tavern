import { notFound, redirect } from 'next/navigation';
import { isPokemonPrerelease } from '@/lib/eventTypes';
import { getPublicEvent, isMaintenanceOn } from '@/lib/events';
import RegistrationPage from '@/components/RegistrationPage';
import { getPlayerAccount, publicAccount } from '@/lib/playerAccount';
import { enabledProviders } from '@/lib/playerOAuth';

export async function generateMetadata({ params }) {
  const { id } = await params;
  const event = await getPublicEvent(id).catch(() => null);
  return { title: event ? `Jelentkezés: ${event.name} – Tavern` : 'Jelentkezés – Tavern' };
}

// Külön, játékhoz tematikus jelentkezési oldal. ?embed=1: a webshopba ágyazott naptárból nyitva (iframe-en belül)
export default async function JoinPage({ params, searchParams }) {
  const { id } = await params;
  const { embed } = await searchParams;
  const isEmbed = embed === '1';

  if (await isMaintenanceOn().catch(() => false)) {
    return <RegistrationPage event={null} maintenance embed={isEmbed} />;
  }
  const event = await getPublicEvent(id).catch(() => null);
  if (!event) notFound();
  // a prerelease-re csak a megosztott linkkel, a saját oldalán lehet jelentkezni (több időpont, a szabály ott érvényes: lib/prerelease.js)
  if (isPokemonPrerelease(event)) redirect(`/esemeny/${encodeURIComponent(id)}`);
  // belépett játékos: az űrlap a fiók adataival kitöltve (lib/playerAccount.js)
  const account = publicAccount(await getPlayerAccount());
  return <RegistrationPage event={event} embed={isEmbed} account={account} providers={enabledProviders()} />;
}
