// A boltok nyitvatartásával és heti programjával kapcsolatos számítások. A boltok adatai (név, cím, nyitvatartás,
// fotó) a szerkeszthető tartalomban vannak (weblap/lib/content.js, Boltok fül); a naptárban a boltok azonosítója:
// debrecen (Tavern Debrecen), jatekceh (JátékCéh), miskolc (Tavern Miskolc).
import { budapestNow, addDays, weekdayOf, dayOf, ON_DAY, DAY_NAMES } from '@/weblap/lib/calendar';

// Nyitva van-e most az adott bolt. Visszaad: { open, text } (null, ha nincs megadva nyitvatartás).
// closures: a bolt zárva napjai ({ from, to, message }, lib/storeClosures.js; alapból a store.closures). Zárva napon:
// { open: false, closed: true, text: 'Ma zárva', next: 'Holnap 15:00-kor nyit', note: <az admin üzenete> }.
export function storeStatus(store, now = budapestNow(), closures = store.closures) {
  const h = store.hours;
  if (!h) return null;
  const closedOn = (day) => (closures || []).find(c => c && c.from <= day && day <= c.to) || null;
  const closedToday = closedOn(now.day);
  const today = closedToday ? null : h[now.weekday];
  // closesIn: hány perc múlva zár (a weboldal visszaszámlálásához)
  const mins = (hm) => { const [h, m] = hm.split(':').map(Number); return h * 60 + m; };
  if (today && now.time >= today[0] && now.time < today[1]) return { open: true, text: `Nyitva ${today[1]}-ig`, closesIn: mins(today[1]) - mins(now.time) };
  if (today && now.time < today[0]) return { open: false, text: `Ma ${today[0]}-kor nyit` };
  // a következő nyitás: a zárva napokat átugorja (egy zárva bejegyzés legfeljebb 31 napos)
  let next = null;
  for (let i = 1; i <= 40 && !next; i++) {
    const day = addDays(now.day, i);
    const wd = weekdayOf(day);
    if (!h[wd] || closedOn(day)) continue;
    const when = i === 1 ? 'Holnap' : i < 7 ? ON_DAY[wd][0].toUpperCase() + ON_DAY[wd].slice(1) : `${MONTH_NAMES[Number(day.slice(5, 7)) - 1]} ${Number(day.slice(8))}.`;
    next = `${when}${i >= 7 ? ',' : ''} ${h[wd][0]}-kor nyit`;
  }
  if (closedToday) return { open: false, closed: true, text: 'Ma zárva', next, note: closedToday.message || '' };
  return { open: false, text: next || 'Zárva' };
}
const MONTH_NAMES = ['Január', 'Február', 'Március', 'Április', 'Május', 'Június', 'Július', 'Augusztus', 'Szeptember', 'Október', 'November', 'December'];

// A következő hét nap boltonként: [{ day, wd, events: { debrecen: [...], jatekceh: [...], miskolc: [...] } }]
export function weekByStore(events, storeIds, now = budapestNow()) {
  return Array.from({ length: 7 }, (_, i) => {
    const day = addDays(now.day, i);
    const list = events.filter(e => dayOf(e.date) === day);
    return { day, wd: weekdayOf(day), offset: i, events: Object.fromEntries(storeIds.map(id => [id, list.filter(e => (e.store || 'debrecen') === id)])) };
  });
}

export const HOURS_ORDER = [1, 2, 3, 4, 5, 6, 0];

// Összevont nyitvatartás: az egymást követő, azonos nyitvatartású napok egy sorban
// ([["Szerda–Péntek", "15:00–21:00"], ["Szombat", "10:00–21:00"], ...])
export function compactHours(hours) {
  if (!hours) return null;
  const runs = [];
  for (const wd of HOURS_ORDER) {
    const h = hours[wd];
    const last = runs[runs.length - 1];
    if (h && last && last.h.join() === h.join() && last.to === HOURS_ORDER[HOURS_ORDER.indexOf(wd) - 1]) last.to = wd;
    else if (h) runs.push({ from: wd, to: wd, h });
  }
  return runs.map(r => [`${DAY_NAMES[r.from]}${r.to !== r.from ? `–${DAY_NAMES[r.to]}` : ''}`, r.h.join('–')]);
}

// A zárt nap utáni első nyitás: "szerdán 15:00-kor" (null, ha nincs megadva nyitvatartás)
export function nextOpening(store, wd) {
  if (!store.hours) return null;
  for (let i = 1; i <= 7; i++) {
    const next = (wd + i) % 7;
    if (store.hours[next]) return `${i === 1 ? 'másnap' : ON_DAY[next]} ${store.hours[next][0]}-kor`;
  }
  return null;
}

// A teljes heti nyitvatartás hétfőtől vasárnapig, napról napra (a zárt napok is):
// [{ day: 'Hétfő', text: 'zárva', today: false }, { day: 'Szerda', text: '15:00–21:00', today: true }, ...]
// Ha a mai nap is meg van adva (today: "ÉÉÉÉ-HH-NN"), a következő hét nap zárva napjai (closures) „zárva” felirattal
// és closed: true jelöléssel szerepelnek.
export function weekHours(hours, todayWd, { today, closures } = {}) {
  if (!hours) return null;
  return HOURS_ORDER.map(wd => {
    const day = today ? addDays(today, (wd - todayWd + 7) % 7) : null;
    const closed = !!day && (closures || []).some(c => c && c.from <= day && day <= c.to);
    return { day: DAY_NAMES[wd], text: closed || !hours[wd] ? 'zárva' : hours[wd].join('–'), today: wd === todayWd, closed };
  });
}
