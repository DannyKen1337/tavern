import { getTavernDb } from '@/lib/mongodb';
import { publicName, queuePosition } from '@/lib/attendance';
import UnsubscribeConfirm from '@/components/UnsubscribeConfirm';
import { getPlayerAccount } from '@/lib/playerAccount';

export const metadata = { title: 'Leiratkozás – Tavern', robots: { index: false } };

// Az e-mailben kapott leiratkozó link oldala. A leiratkozás csak a gombra kattintva történik meg (POST),
// mert a levelezők linkellenőrzői előre megnyithatják a linket – egy sima megnyitás nem iratkoztathat le senkit.
export default async function UnsubscribePage({ searchParams }) {
  const { token } = await searchParams;
  let reg = null;
  let pos = null; // várólistán: hányadik a sorban
  if (typeof token === 'string' && token.length >= 20 && token.length <= 100) {
    try {
      const db = await getTavernDb();
      reg = await db.collection('registrations').findOne({ cancelToken: token }, { projection: { tournamentName: 1, name: 1, username: 1, tournamentId: 1, status: 1, date: 1 } });
      pos = reg ? await queuePosition(db, reg) : null;
    } catch {
      reg = null;
    }
  }

  // belépett játékos: vissza a fiókjába (onnan is ide visz a lemondás)
  const signedIn = !!(await getPlayerAccount());
  return (
    <main className="min-h-screen bg-[#121212] flex items-center justify-center p-4">
      <div className="bg-[#1a1012] p-8 rounded-2xl border-2 border-[#4A2E33] shadow-xl w-full max-w-lg text-center">
        <h1 className="text-3xl font-bold text-[#E5B15D] font-serif mb-4">Leiratkozás</h1>
        {reg ? (
          <>
            {pos && <p className="text-[#E0D6C8] text-lg mb-4" data-varolista-hely>Jelenleg <b className="text-[#E5B15D]">{pos}.</b> vagy a várólistán. Ha felszabadul egy hely, automatikusan előlépsz.</p>}
            <UnsubscribeConfirm token={token} tournamentName={reg.tournamentName} name={publicName(reg)} />
            {reg.tournamentId && <p className="mt-4"><a href={`/esemeny/${encodeURIComponent(reg.tournamentId)}`} className="text-[#E5B15D] inline-flex items-center min-h-[44px]" data-esemeny-link>Mégis megyek, megnézem az eseményt</a></p>}
          </>
        ) : (
          <p className="text-[#E0D6C8]">Ez a link már nem érvényes – lehet, hogy már leiratkoztál, vagy az esemény törlésre került.</p>
        )}
        {signedIn && <p className="mt-6"><a href="/fiok" className="text-[#E5B15D] inline-flex items-center min-h-[44px]" data-fiok-link>Vissza a fiókodba</a></p>}
      </div>
    </main>
  );
}
