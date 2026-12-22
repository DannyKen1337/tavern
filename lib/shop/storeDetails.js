import { STORE_INFO } from '../storeInfo.js';
import { STORE_HOURS } from '../storeHours.js';

export const SHOP_CONTACT = { email: 'info@tavern.hu', phone: '+36 70 543 0443' };

const DAY_SHORT = ['V', 'H', 'K', 'Sze', 'Cs', 'P', 'Szo'];
const WEEK = [1, 2, 3, 4, 5, 6, 0];

export function hoursText(hours) {
  if (!hours) return '';
  const groups = [];
  for (const day of WEEK) {
    const slot = hours[day] ? hours[day].join('–') : 'zárva';
    const last = groups[groups.length - 1];
    if (last && last.slot === slot) last.to = day;
    else groups.push({ from: day, to: day, slot });
  }
  const open = groups.filter(g => g.slot !== 'zárva');
  const closed = groups.filter(g => g.slot === 'zárva');
  const label = (g) => (g.from === g.to ? DAY_SHORT[g.from] : `${DAY_SHORT[g.from]}–${DAY_SHORT[g.to]}`);
  return [...open.map(g => `${label(g)} ${g.slot}`), ...(closed.length ? [`${closed.map(label).join(', ')} zárva`] : [])].join(' · ');
}

export function storeDetails(id) {
  const info = STORE_INFO[id];
  if (!info) return null;
  return {
    id,
    name: info.name,
    address: [info.postalCode, info.addressLocality].filter(Boolean).join(' ') + (info.streetAddress ? `, ${info.streetAddress}` : ''),
    hours: hoursText(STORE_HOURS[id]),
  };
}

export const SHOP_STORES = ['debrecen', 'jatekceh', 'miskolc'].map(storeDetails);
