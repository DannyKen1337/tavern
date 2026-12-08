export const ACCOUNT_FILTERS = ['mind', 'google', 'discord', 'nincs-email'];

export function filterAccounts(rows, { q = '', filter = 'mind' } = {}) {
  const needle = String(q || '').trim().toLocaleLowerCase('hu');
  return rows.filter(r => {
    if (filter === 'google' && !r.google) return false;
    if (filter === 'discord' && !r.discord) return false;
    if (filter === 'nincs-email' && r.email) return false;
    if (!needle) return true;
    return [r.name, r.nick, r.email, r.google?.name, r.google?.email, r.discord?.username, r.discord?.nick, r.discord?.email]
      .filter(Boolean).join(' ').toLocaleLowerCase('hu').includes(needle);
  });
}
