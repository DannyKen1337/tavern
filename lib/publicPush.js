// A látogató értesítései a böngészőben (a szerver része: app/api/ertesitesek). A nyilvános service workerre (app/sw.js) iratkozik
// fel, ezért csak éles builden működik; iPhone-on csak a kezdőképernyőre tett alkalmazásban.
export const OPEN_EVENT = 'tavern-ertesitesek';
export const openNotifications = () => window.dispatchEvent(new Event(OPEN_EVENT));

export const canNotify = () => process.env.NODE_ENV === 'production' && window.self === window.top
  && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

const bytes = (b64) => Uint8Array.from(atob((b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

async function post(body) {
  const res = await fetch('/api/ertesitesek', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new Error(data?.error || 'Most nem sikerült. Próbáld újra.');
  return data;
}

// A saját, nyilvános service worker (az adminé külön: /admin)
const worker = () => navigator.serviceWorker.getRegistration('/').then(r => r || navigator.serviceWorker.ready);
const current = async () => (await worker()).pushManager.getSubscription();

// { on, stores, games }
export async function readNotifications() {
  const sub = Notification.permission === 'granted' ? await current() : null;
  return sub ? post({ action: 'read', subscription: sub.toJSON() }) : { on: false, stores: [], games: [] };
}

// account: true – a „Fiókom” oldalról: a készülék a játékosfiókhoz kötődik (a fiók beállításai érvényesek rá)
export async function saveNotifications({ stores, games, account = false }) {
  if (Notification.permission !== 'granted' && (await Notification.requestPermission()) !== 'granted') throw new Error('Az értesítéseket a telefonod vagy a böngésződ beállításaiban tudod engedélyezni a Tavernnek.');
  let sub = await current();
  if (!sub) {
    const { publicKey } = await fetch('/api/ertesitesek').then(r => r.json());
    sub = await (await worker()).pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(publicKey) });
  }
  return post({ action: 'save', subscription: sub.toJSON(), stores, games, ...(account ? { account: true } : {}) });
}

// Emlékeztető egy jelentkezéshez (lib/eventReminder.js): a készülék a jelentkezéshez kötődik, más értesítést nem kap
export async function remindMe(token) {
  if (Notification.permission !== 'granted' && (await Notification.requestPermission()) !== 'granted') throw new Error('Az értesítéseket a telefonod vagy a böngésződ beállításaiban tudod engedélyezni a Tavernnek.');
  let sub = await current();
  if (!sub) {
    const { publicKey } = await fetch('/api/ertesitesek').then(r => r.json());
    sub = await (await worker()).pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(publicKey) });
  }
  return post({ action: 'remind', subscription: sub.toJSON(), token });
}

export async function stopNotifications() {
  const sub = await current();
  if (!sub) return;
  await post({ action: 'remove', subscription: sub.toJSON() });
  await sub.unsubscribe().catch(() => {});
}
