'use client';
import { useEffect, useState } from 'react';

// A tesztkörnyezet jelzése (components/TestBadge.jsx). A × elrejti (a felhasználó kérése, 2026-12-09: eltakarta a mögötte
// lévő gombokat); a lap bezárásáig rejtve marad, a böngésző újranyitásakor visszajön, hogy ne lehessen összekeverni az élővel.
const KEY = 'tavern-teszt-jelzes-rejtve';
const pill = { padding: '6px 12px', borderRadius: 999, font: '800 12px/1.2 system-ui, sans-serif', boxShadow: '0 4px 14px rgba(0,0,0,0.45)' };

export default function TestBadgeView() {
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    try { if (sessionStorage.getItem(KEY) === '1') setHidden(true); } catch {}
  }, []);
  if (hidden) return null;
  const hide = () => {
    try { sessionStorage.setItem(KEY, '1'); } catch {}
    setHidden(true);
  };
  return (
    <div style={{ position: 'fixed', left: 12, bottom: 12, zIndex: 2147483000, pointerEvents: 'none', display: 'flex', alignItems: 'center', gap: 8 }}>
      <div data-tesztkornyezet role="note" style={{ ...pill, background: '#d9363e', color: '#fff', letterSpacing: '0.08em', textTransform: 'uppercase' }}>
        Tesztkörnyezet
      </div>
      {/* a tesztből „kiküldött” levelek (lib/testMailbox.js); új lapon, hogy a megnyitott oldal megmaradjon */}
      <a href="/teszt-posta" target="tavern-teszt-posta" data-teszt-posta-link style={{ ...pill, pointerEvents: 'auto', background: '#fff', color: '#7a1216', textDecoration: 'none' }}>Teszt postafiók</a>
      <button type="button" onClick={hide} data-teszt-jelzes-rejt aria-label="Tesztkörnyezet jelzés elrejtése" title="Elrejtés (a böngésző újranyitásakor visszajön)" style={{ ...pill, pointerEvents: 'auto', width: 28, height: 28, padding: 0, border: 0, display: 'grid', placeItems: 'center', background: '#2a2022', color: '#fff', fontSize: 16, cursor: 'pointer' }}>×</button>
    </div>
  );
}
