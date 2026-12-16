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
    // mentett események (lib/savedEvents.js): fiókonként egy eseményt egyszer, és esemény szerint is keresünk
    db.collection('saved_events').createIndex({ accountId: 1, eventId: 1 }, { unique: true }),
    db.collection('saved_events').createIndex({ eventId: 1 }),
    db.collection('event_bulk_messages').createIndex({ eventId: 1, at: -1 }),
    // értesítési előzmények (lib/playerNotifications.js): fiókonként egy értesítés egyszer, a legújabbak elöl, 30 nap után törlés
    db.collection('player_notifications').createIndex({ accountId: 1, tag: 1 }, { unique: true }),
    db.collection('player_notifications').createIndex({ accountId: 1, at: -1 }),
    db.collection('player_notifications').createIndex({ at: 1 }, { expireAfterSeconds: 30 * 24 * 3600 }), // 30 nap után magától törlődik (KEEP_DAYS)
    db.collection('event_bulk_messages').createIndex({ 'recipients.token': 1 }, { sparse: true }),
  ]);
  done.set(db, job);
  job.catch(() => done.delete(db));
  return job;
}
