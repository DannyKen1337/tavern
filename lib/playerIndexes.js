const done = new WeakMap();

export function ensurePlayerIndexes(db) {
  if (done.has(db)) return done.get(db);
  const players = db.collection('player_accounts');
  const unique = (field) => players.createIndex({ [field]: 1 }, { unique: true, partialFilterExpression: { [field]: { $type: 'string' } } });
  const job = Promise.all([
    unique('google.id'),
    unique('discord.id'),
    unique('email'),
    unique('mailToken'),
    db.collection('registrations').createIndex({ accountId: 1 }, { sparse: true }),
    db.collection('preorders').createIndex({ accountId: 1 }, { sparse: true }),
  ]);
  done.set(db, job);
  job.catch(() => done.delete(db));
  return job;
}
