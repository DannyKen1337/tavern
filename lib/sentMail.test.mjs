// Az elküldött levelek másolata: a személyes (tokenes) linkek kiszűrése, a mentett adatok (lib/sentMail.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { redactLinks, sentRecord } from './sentMail.js';
import { isSpamSubject } from './mailboxRead.js';

test('a tokenes linkek helyén „[személyes link]”, a sima linkek maradnak', () => {
  const t = [
    'Leiratkozás (https://www.tavern.hu/leiratkozas?token=AbC-123_xyz)',
    'Lemondás: https://www.tavern.hu/elorendeles/lemondas/Q2xhdWRlIGlzIGEgZ29vZCBib3Q_hosszu',
    'Esemény: https://www.tavern.hu/esemeny/65a1b2c3d4e5f60718293a4b',
    'Weboldal: https://www.tavern.hu/naptar',
    'Admin: https://www.tavern.hu/titkos-admin-utvonal-ami-nagyon-hosszu-123/esemenyek',
  ].join('\n');
  const r = redactLinks(t);
  assert.ok(!/token=/.test(r), 'a lekérdezéses link eltűnik');
  assert.ok(!/Q2xhdWRl/.test(r), 'az útvonalban lévő token eltűnik');
  assert.ok(!/titkos-admin/.test(r), 'a hosszú, titkos útvonal eltűnik');
  assert.match(r, /esemeny\/65a1b2c3d4e5f60718293a4b/, 'az esemény azonosítója marad');
  assert.match(r, /https:\/\/www\.tavern\.hu\/naptar/, 'a sima link marad');
  assert.equal((r.match(/\[személyes link\]/g) || []).length, 3);
});

test('a mentett adatok: rövidítve, a fiók csak info vagy op', () => {
  const r = sentRecord({ to: 'a@b.hu', subject: 'x'.repeat(400), text: 'y'.repeat(30000), from: 'info@tavern.hu', fromName: 'Kata – Tavern', account: 'gmail', at: new Date(0) });
  assert.equal(r.subject.length, 300);
  assert.equal(r.text.length, 20000);
  assert.equal(r.account, 'info');
  assert.equal(r.fromName, 'Kata – Tavern');
  assert.equal(sentRecord({ to: 'a@b.hu', account: 'op' }).account, 'op');
  assert.equal(sentRecord({ to: 'a@b.hu' }).fromName, null);
});

test('a DTank spamjelölése a tárgy elején', () => {
  assert.equal(isSpamSubject('***SPAM*** Ön nyert'), true);
  assert.equal(isSpamSubject('****SPAM*** Ön nyert'), true);
  assert.equal(isSpamSubject('  ** spam ** Ön nyert'), true);
  assert.equal(isSpamSubject('Re: SPAM a postafiókban?'), false);
  assert.equal(isSpamSubject('Spam szűrő kérdés'), false);
  assert.equal(isSpamSubject(undefined), false);
});
