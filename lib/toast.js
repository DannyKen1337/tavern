export const TOAST_EVENT = 'tavern-toast';
export const TOAST_MS = 3500;

export function toast(text) {
  if (typeof window === 'undefined' || !text) return;
  window.dispatchEvent(new CustomEvent(TOAST_EVENT, { detail: { text: String(text) } }));
}

export async function copyText(text, okText = 'Kimásoltuk a linket.') {
  try {
    await navigator.clipboard.writeText(text);
    toast(okText);
    return true;
  } catch {
    return false;
  }
}
