import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRbCsv, sanitizeRbRules, rbPoints, rbTitleFromFileName, rbRoundFromFileName } from './rbCsv.js';

const SAMPLE = '\uFEFFRank,Player Name,Record,Score,OMW%,GW%,OGW%,Deck Legend\r\n'
  + '1,Gegegeri#EUNE,"=""4-0-0""",12,52.00,80.00,50.01,\r\n'
  + '5,Jäg#PASUY,"=""2-1-1""",7,54.08,62.50,50.72,\r\n'
  + '10,Flagger#7777,"=""1-2-1""",4,58.25,44.44,53.87,\r\n';

test('Riftbound állás: Riot-azonosító, győzelem-vereség-döntetlen a Record mezőből', () => {
  const { players, fingerprint, error } = parseRbCsv(SAMPLE);
  assert.equal(error, undefined);
  assert.equal(players.length, 3);
  assert.deepEqual(players[1], { name: 'Jäg#PASUY', place: 5, wins: 2, losses: 1, draws: 1, displayName: 'Jäg', tag: 'PASUY', score: 7 });
  assert.match(fingerprint, /^[0-9a-f]{8}$/);
  assert.equal(parseRbCsv(SAMPLE).fingerprint, fingerprint);
  assert.notEqual(parseRbCsv(SAMPLE.replace('"=""4-0-0"""', '"=""3-1-0"""')).fingerprint, fingerprint);
});

test('pontozás: megjelenés + győzelem, döntetlen és vereség szerint', () => {
  const rules = sanitizeRbRules({ win: 3, draw: 1, loss: 0, attendance: 1 });
  assert.deepEqual(rules, { win: 3, draw: 1, loss: 0, attendance: 1 });
  const [first, jag, flagger] = parseRbCsv(SAMPLE).players;
  assert.equal(rbPoints(first, rules), 13);
  assert.equal(rbPoints(jag, rules), 8);
  assert.equal(rbPoints(flagger, { win: 2, draw: 1, loss: 1, attendance: 0 }), 5);
  assert.equal(sanitizeRbRules({ win: 3, draw: 1, loss: 0 }), null);
  assert.equal(sanitizeRbRules({ win: 3, draw: -1, loss: 0, attendance: 1 }), null);
  assert.deepEqual(sanitizeRbRules({ win: '3', draw: '0', loss: '0', attendance: '2' }), { win: 3, draw: 0, loss: 0, attendance: 2 });
});

test('hibás fájl: más oszlopok, rossz Record, kétszer szereplő játékos', () => {
  assert.match(parseRbCsv('Ranking,Membership Number,User Name,Win Points\n1,1,a,3').error, /nem a Riftbound/);
  assert.match(parseRbCsv('Rank,Player Name,Record\n1,A#1,semmi').error, /Record/);
  assert.match(parseRbCsv('Rank,Player Name,Record\n1,A#1,2-0-0\n2,a#1,1-1-0').error, /kétszer/);
  assert.equal(parseRbCsv('').error, 'A fájl üres.');
});

test('megnevezés és forduló a fájlnévből', () => {
  assert.equal(rbTitleFromFileName('tavern-évzáró-nexus-night-bo3-standings-round-4.csv'), 'tavern évzáró nexus night bo3');
  assert.equal(rbRoundFromFileName('tavern-évzáró-nexus-night-bo3-standings-round-4.csv'), 4);
  assert.equal(rbRoundFromFileName('valami.csv'), null);
});
