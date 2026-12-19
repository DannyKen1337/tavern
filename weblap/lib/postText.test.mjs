import test from 'node:test';
import assert from 'node:assert/strict';
import { tidyPost, shortUrl } from './postText.js';

test('a többszörös üres sorokból egy bekezdéshatár lesz, a szöveg nem vész el', () => {
  const r = tidyPost('Első sor\n\n\n\nMásodik bekezdés\nfolytatás   \n\n\n');
  assert.equal(r.paragraphs.length, 2);
  assert.deepEqual(r.paragraphs[1].map(l => l.map(x => x.text).join('')), ['Második bekezdés', 'folytatás']);
});

test('a poszt végi hashtag-blokk külön kerül, a szöveg közbeni hashtag marad', () => {
  const r = tidyPost('Gyere a #onepiece versenyre!\n\n\n#onepiece #tcg #debrecen\n#tavern');
  assert.deepEqual(r.tags, ['#onepiece', '#tcg', '#debrecen', '#tavern']);
  assert.equal(r.paragraphs.length, 1);
  assert.match(r.paragraphs[0][0][0].text, /#onepiece versenyre/);
  assert.equal(r.long, true);
});

test('a hosszú linkek rövid felirattal, kattintható címmel jelennek meg', () => {
  const r = tidyPost('Regisztráció: https://www.bandai-tcg-plus.com/event/2026/12/tavern?utm_source=fb. Paklilista: https://melee.gg/Tournament/View/381927');
  const parts = r.paragraphs[0][0];
  const links = parts.filter(x => x.href);
  assert.equal(links.length, 2);
  assert.equal(links[0].href, 'https://www.bandai-tcg-plus.com/event/2026/12/tavern?utm_source=fb');
  assert.equal(links[0].label, 'bandai-tcg-plus.com/…');
  assert.equal(links[1].label, 'melee.gg/…');
  assert.ok(parts.some(x => x.text === '.'));
  assert.equal(shortUrl('https://tavern.hu/'), 'tavern.hu');
});

test('rövid poszthoz nem kell „Tovább olvasom”', () => {
  const r = tidyPost('Kedd esti Commander, kezdés 18:00.');
  assert.equal(r.long, false);
  assert.deepEqual(r.tags, []);
  assert.deepEqual(tidyPost('').paragraphs, []);
});
