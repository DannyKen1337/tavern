// A postafiók 12 hónapnál régebbi leveleinek törlése (lib/mailboxPrune.js) ál-IMAP klienssel: Gmailnél az „Összes levél”
// mappából (beérkezett és küldött együtt) a Kukába, más szolgáltatónál a Beérkezett és az Elküldött mappából; a frissek
// maradnak; futásonként legfeljebb `max`; beállított postafiók nélkül nem csinál semmit.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { existsSync, statSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith('@/')) {
      const base = ROOT + spec.slice(2);
      const file = ['', '.js', '.jsx'].map(e => base + e).find(f => existsSync(f) && statSync(f).isFile()) || `${base}.js`;
      return next(pathToFileURL(file).href, ctx);
    }
    return next(spec, ctx);
  },
});

const NOW = new Date('2026-11-29T10:00:00Z');
const d = (s) => new Date(s);

// ál-IMAP: mappánként a levelek (uid, dátum); a BEFORE keresés a dátum szerint; az áthelyezést feljegyzi
function fakeImap(folders, { gmail = true } = {}) {
  const moves = [];
  let current = null;
  const boxes = gmail
    ? [{ path: 'INBOX' }, { path: '[Gmail]/Összes levél', specialUse: '\\All' }, { path: '[Gmail]/Kuka', specialUse: '\\Trash' }, { path: '[Gmail]/Elküldött levelek', specialUse: '\\Sent' }]
    : [{ path: 'INBOX' }, { path: 'Sent', specialUse: '\\Sent' }, { path: 'Trash', specialUse: '\\Trash' }];
  return {
    moves,
    loggedOut: false,
    async list() { return boxes; },
    async getMailboxLock(path) { current = path; return { release() { current = null; } }; },
    async search(q, opts) {
      assert.equal(opts?.uid, true);
      return (folders[current] || []).filter(m => m.date < q.before).map(m => m.uid);
    },
    deletes: [],
    async messageMove(uids, dest, opts) {
      assert.equal(opts?.uid, true); moves.push({ from: current, uids: [...uids], dest });
      // a levelek átkerülnek a célmappába (a dátumuk marad)
      const moving = (folders[current] || []).filter(m => uids.includes(m.uid));
      folders[current] = (folders[current] || []).filter(m => !uids.includes(m.uid));
      folders[dest] = [...(folders[dest] || []), ...moving];
    },
    async messageDelete(uids, opts) { assert.equal(opts?.uid, true); this.deletes.push({ from: current, uids: [...uids] }); },
    async logout() { this.loggedOut = true; },
  };
}

const withGmailEnv = async (fn) => {
  const keep = { ...process.env };
  Object.assign(process.env, { SMTP_HOST: 'smtp.gmail.com', IMAP_HOST: 'imap.gmail.com', SMTP_USER: 'bolt@gmail.com', SMTP_PASS: 'x' });
  delete process.env.TEST_ENV; delete process.env.MAIL_REPLY_DOMAIN; delete process.env.RESEND_API_KEY;
  try { return await fn(); } finally { process.env = keep; }
};

test('Gmail: az Összes levél mappából a 12 hónapnál régebbiek a Kukába, a frissek maradnak', () => withGmailEnv(async () => {
  const { pruneMailbox } = await import('./mailboxPrune.js');
  const imap = fakeImap({ '[Gmail]/Összes levél': [{ uid: 1, date: d('2025-06-01') }, { uid: 2, date: d('2025-11-20') }, { uid: 3, date: d('2025-12-15') }, { uid: 4, date: d('2026-11-01') }] });
  const r = await pruneMailbox({ now: NOW, connect: async () => imap });
  assert.equal(r.moved, 2);
  assert.equal(r.before, '2025-11-29');
  assert.deepEqual(imap.moves, [{ from: '[Gmail]/Összes levél', uids: [1, 2], dest: '[Gmail]/Kuka' }]);
  assert.equal(imap.loggedOut, true);
}));

test('más szolgáltató: a Beérkezett és az Elküldött mappából; futásonként legfeljebb max', () => withGmailEnv(async () => {
  const { pruneMailbox } = await import('./mailboxPrune.js');
  const old = (uids) => uids.map(uid => ({ uid, date: d('2024-01-01') }));
  const imap = fakeImap({ INBOX: old([1, 2, 3]), Sent: old([10, 11]) }, { gmail: false });
  const r = await pruneMailbox({ now: NOW, max: 4, connect: async () => imap });
  assert.equal(r.moved, 4);
  assert.deepEqual(imap.moves, [{ from: 'INBOX', uids: [1, 2, 3], dest: 'Trash' }, { from: 'Sent', uids: [10], dest: 'Trash' }]);
  // a Kukából is véglegesen törli a régieket (nem tudni, a szolgáltató üríti-e)
  assert.deepEqual(imap.deletes, [{ from: 'Trash', uids: [1, 2, 3, 10] }]);
}));

test('Gmail: a Kukából nem töröl (azt a Gmail 30 nap múlva magától üríti)', () => withGmailEnv(async () => {
  const { pruneMailbox } = await import('./mailboxPrune.js');
  const imap = fakeImap({ '[Gmail]/Összes levél': [{ uid: 1, date: d('2024-01-01') }] });
  await pruneMailbox({ now: NOW, connect: async () => imap });
  assert.deepEqual(imap.deletes, []);
}));

test('nincs régi levél: nem helyez át semmit', () => withGmailEnv(async () => {
  const { pruneMailbox } = await import('./mailboxPrune.js');
  const imap = fakeImap({ '[Gmail]/Összes levél': [{ uid: 5, date: d('2026-10-01') }] });
  const r = await pruneMailbox({ now: NOW, connect: async () => imap });
  assert.equal(r.moved, 0);
  assert.deepEqual(imap.moves, []);
}));

test('Kuka nélkül hibát jelez, és kilép a postafiókból', () => withGmailEnv(async () => {
  const { pruneMailbox } = await import('./mailboxPrune.js');
  const imap = fakeImap({});
  imap.list = async () => [{ path: 'INBOX' }];
  await assert.rejects(pruneMailbox({ now: NOW, connect: async () => imap }), /nincs Kuka/);
  assert.equal(imap.loggedOut, true);
}));

test('beállított postafiók nélkül (pl. a tesztkörnyezetben) nem csatlakozik', async () => {
  const keep = { ...process.env };
  process.env.TEST_ENV = '1';
  try {
    const { pruneMailbox } = await import('./mailboxPrune.js');
    let called = false;
    const r = await pruneMailbox({ now: NOW, connect: async () => { called = true; } });
    assert.equal(r.skipped, true);
    assert.equal(called, false);
  } finally { process.env = keep; }
});
