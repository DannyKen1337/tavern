import { rgnEventId } from '@/lib/rgn';

// Létszám egy eseménynél az adminban: { text, full, counted, cur, max, reserved }
// (az AdminApp és az AdminDashboard közös része)
export function capacity(e) {
  // Közösségi esemény: nincs jelentkezés, a megadott helyeket foglalja le (csak az adminban látszik)
  if (e.eventType === 'community') return { text: `${e.reservedSeats || 0} hely`, counted: false, reserved: e.reservedSeats || 0 };
  if (e.isOpenAttendance) return { text: 'kötetlen', counted: false };
  if (e.external_url && !(rgnEventId(e.external_url) && e.rgn?.syncedAt)) return { text: 'külső', counted: false };
  const cur = e.current_players || 0;
  const max = e.external_url ? e.rgn?.capacity : e.max_players;
  return { text: max ? `${cur} / ${max}` : String(cur), full: !!max && cur >= max, counted: true, cur, max };
}
