"use client";
import { useState } from 'react';

// Leiratkozás a játékosfiók értesítő leveleiről (app/(naptar)/fiok/leiratkozas): megerősítő gomb
export default function MailOptOut({ token }) {
  const [state, setState] = useState('idle'); // idle | loading | done | error
  const [error, setError] = useState('');
  const confirm = async () => {
    setState('loading');
    try {
      const res = await fetch('/api/fiok/leiratkozas', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ t: token }) });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) throw new Error(data?.error || 'Most nem sikerült. Próbáld újra.');
      setState('done');
    } catch (e) {
      setError(e.message || 'Hálózati hiba történt. Próbáld újra.');
      setState('error');
    }
  };
  if (state === 'done') return <p className="text-[#E0D6C8] text-lg" data-leiratkozva>Leiratkoztál. Nem küldünk több értesítő levelet. A „Fiókom” oldalon bármikor újra bekapcsolhatod.</p>;
  return (
    <>
      <p className="text-[#E0D6C8] text-lg mb-6">Leiratkozol a Tavern értesítő leveleiről? A jelentkezéseid visszaigazolását továbbra is megkapod.</p>
      {state === 'error' && <p className="text-red-400 mb-4" role="alert">{error}</p>}
      <button type="button" onClick={confirm} disabled={state === 'loading'} data-leiratkozas-gomb
        className="bg-[#E5B15D] text-black font-bold rounded-lg px-6 min-h-[48px] disabled:opacity-60">
        {state === 'loading' ? 'Egy pillanat…' : 'Igen, leiratkozom'}
      </button>
    </>
  );
}
