export const HUF_MAX = 10000000;
export const STRIPE_MIN_HUF = 175;

export const isHuf = (value) => Number.isSafeInteger(value) && value >= 0 && value <= HUF_MAX;

export function hufToFiller(huf) {
  if (!isHuf(huf)) throw new RangeError(`Érvénytelen forintösszeg: ${huf}`);
  return huf * 100;
}

export function fillerToHuf(filler) {
  if (!Number.isSafeInteger(filler) || filler < 0 || filler % 100 !== 0) throw new RangeError(`Érvénytelen fillérösszeg: ${filler}`);
  return filler / 100;
}

export const formatHuf = (n) => `${String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0')}\u00a0Ft`;
