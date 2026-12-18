"use client";
import { useSyncExternalStore } from 'react';

const KEY = 'tavern_kosar';
const EMPTY = [];
const OBJECT_ID = /^[a-f0-9]{24}$/;
let cache = null;
const listeners = new Set();

export function cleanCart(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Map();
  for (const it of raw) {
    const productId = String(it?.productId || '').toLowerCase();
    const quantity = Number(it?.quantity);
    if (OBJECT_ID.test(productId) && Number.isInteger(quantity) && quantity > 0) seen.set(productId, Math.min(10, (seen.get(productId) || 0) + quantity));
  }
  return [...seen].slice(0, 20).map(([productId, quantity]) => ({ productId, quantity }));
}

function read() {
  if (cache) return cache;
  try { cache = cleanCart(JSON.parse(localStorage.getItem(KEY) || '[]')); } catch { cache = []; }
  return cache;
}

function write(next) {
  cache = cleanCart(next);
  try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch (err) { console.warn('kosár mentése:', err?.message || err); }
  listeners.forEach(l => l());
}

function subscribe(fn) {
  listeners.add(fn);
  const onStorage = (e) => { if (e.key === KEY) { cache = null; fn(); } };
  window.addEventListener('storage', onStorage);
  return () => { listeners.delete(fn); window.removeEventListener('storage', onStorage); };
}

export const clearCart = () => write([]);

export function useCart() {
  const items = useSyncExternalStore(subscribe, read, () => EMPTY);
  const qtyOf = (id) => items.find(i => i.productId === id)?.quantity || 0;
  const setQty = (id, qty, max = 10) => {
    const q = Math.max(0, Math.min(max, Math.floor(qty)));
    const cur = read();
    if (q === 0) return write(cur.filter(i => i.productId !== id));
    write(cur.some(i => i.productId === id) ? cur.map(i => (i.productId === id ? { productId: id, quantity: q } : i)) : [...cur, { productId: id, quantity: q }]);
  };
  return {
    items,
    count: items.reduce((s, i) => s + i.quantity, 0),
    qtyOf,
    setQty,
    add: (id, qty = 1, max = 10) => setQty(id, qtyOf(id) + qty, max),
    remove: (id) => write(read().filter(i => i.productId !== id)),
    clear: () => write([]),
  };
}
