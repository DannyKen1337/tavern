export const STORE_KEY = 'tavern-webshop-bolt';

export function pickStore(stores, chosen = '', saved = '') {
  if (!Array.isArray(stores) || !stores.length) return '';
  if (chosen && stores.includes(chosen)) return chosen;
  if (stores.length === 1) return stores[0];
  if (saved && stores.includes(saved)) return saved;
  return '';
}

export function readSavedStore(storage) {
  try { return storage?.getItem(STORE_KEY) || ''; } catch { return ''; }
}

export function saveStore(storage, id) {
  try { if (id) storage?.setItem(STORE_KEY, id); } catch { return false; }
  return true;
}

export const CHECKOUT_FIELDS = ['store', 'name', 'email', 'phone', 'terms'];

export const firstError = (errors) => CHECKOUT_FIELDS.find(f => errors?.[f]) || (errors?.form ? 'form' : null);
