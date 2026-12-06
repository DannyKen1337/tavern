import { getTavernDb } from '@/lib/mongodb';
import { validMailToken } from '@/lib/playerMail';
import MailOptOut from '@/components/MailOptOut';

export const metadata = { title: 'Leiratkozás az e-mailekről – Tavern', robots: { index: false } };

// A játékosfiók értesítő leveleinek leiratkozó linkje (lib/playerMail.js). Csak a gomb iratkoztat le (POST).
export default async function Page({ searchParams }) {
  const { t } = await searchParams;
  let state = 'invalid';
  if (validMailToken(t)) {
    try {
      const acc = await (await getTavernDb()).collection('player_accounts').findOne({ mailToken: t }, { projection: { 'prefs.email': 1 } });
      state = !acc ? 'invalid' : acc.prefs?.email ? 'on' : 'off';
    } catch { state = 'invalid'; }
  }
  return (
    <main className="min-h-screen bg-[#121212] flex items-center justify-center p-4">
      <div className="bg-[#1a1012] p-8 rounded-2xl border-2 border-[#4A2E33] shadow-xl w-full max-w-lg text-center" data-fiok-leiratkozas={state}>
        <h1 className="text-3xl font-bold text-[#E5B15D] font-serif mb-4">E-mailes értesítések</h1>
        {state === 'on' ? <MailOptOut token={t} />
          : state === 'off' ? <p className="text-[#E0D6C8]">Már leiratkoztál: nem küldünk több értesítő levelet. A „Fiókom” oldalon bármikor újra bekapcsolhatod.</p>
          : <p className="text-[#E0D6C8]">Ez a link már nem érvényes. Lehet, hogy a fiókot törölték.</p>}
        <p className="mt-6"><a href="/fiok" className="text-[#E5B15D] inline-flex items-center min-h-[44px]">Fiókom</a></p>
      </div>
    </main>
  );
}
