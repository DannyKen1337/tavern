// A Beérkezett levelek olvasottsága (2026-11-30, az admin felhívásához): felhasználónként (inbox_mails.readBy: a
// felhasználók azonosítói). Új levél: ami a bevezetés után érkezett (storedAt), nem egy szervezői szál válasza (azok
// az Üzeneteknél számítanak), senki nem válaszolt még rá (2026-12-01: a megválaszolt levél senkinek nem új), és az
// adott felhasználó még nem nyitotta meg. A régebbi levelek nem számítanak újnak.
export const INBOX_UNREAD_SINCE = new Date('2026-11-30T09:00:00Z');

export const unreadInboxFilter = (userId) => ({
  storedAt: { $gte: INBOX_UNREAD_SINCE },
  threadId: { $exists: false },
  readBy: { $ne: String(userId) },
  'replies.0': { $exists: false },
  spam: { $ne: true }, // a „***SPAM***” jelölésű levél nem új (lib/mailboxRead.js isSpamSubject)
});

const replyCount = (m) => (Array.isArray(m.replies) ? m.replies.length : Number(m.replies) || 0);
export const isUnreadInbox = (m, userId) => !!m.storedAt && new Date(m.storedAt) >= INBOX_UNREAD_SINCE && !m.threadId && !m.spam && !replyCount(m) && !(m.readBy || []).includes(String(userId));
