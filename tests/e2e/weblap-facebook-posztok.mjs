// Weboldal, Hírek: a boltok Facebook-posztjai a Meta Graph API-ból (META_PAGES), a mi kártyáinkon (SocialPost): a bolt
// neve, a poszt szövege és képei, és az oldal profilképe a fejlécben (a bolt betűje helyett; ha a Facebook csak az
// alapértelmezett sziluettet adja, marad a betű). A boltok egymás posztjainak megosztása csak egyszer jelenik meg (az
// eredeti marad). A Facebook-oldalak gombjai a blokk tetején. Hamis Graph API szerverrel (META_GRAPH_TEST_BASE, a run.mjs adja).
import http from 'node:http';
import { browser, page, ok, summary, wait, settle, SHOTS, BASE } from './lib.mjs';

const PIC = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96" fill="#2b6"/></svg>');
const IMG = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="#836"/></svg>');
const now = new Date().toISOString().replace(/\.\d+Z$/, '+0000');
const earlier = new Date(Date.now() - 86400000).toISOString().replace(/\.\d+Z$/, '+0000');
const LONG = 'Szombaton One Piece Store Tournament a Tavern Debrecenben! A nevezés a helyszínen 3000 Ft, a díjazás a létszámtól függ.\n\n\n\nAz első három helyezett promó lapot kap, és mindenki visz haza egy Don!! kártyát.\n\n\nRegisztráció a Bandai TCG+ appban: https://www.bandai-tcg-plus.com/event/123456789?lang=hu&utm_source=facebook.\n\nA kezdés 16:30, a regisztráció 16:00-kor zárul, kérünk, időben érkezz, mert a párosítás pontosan indul.\n\n#OnePieceCardGame #OPTCG #TavernDebrecen #StoreTournament #Debrecen #TCG';
const POSTS = {
  'oldal-deb': [
    { id: 'oldal-deb_1001', message: 'Black Friday a Tavernben!', created_time: now, permalink_url: 'https://www.facebook.com/taverndebrecen/posts/1', full_picture: IMG },
    { id: 'oldal-deb_1002', message: LONG, created_time: earlier, permalink_url: 'https://www.facebook.com/taverndebrecen/posts/2' },
  ],
  'oldal-misk': [
    // valódi alakú azonosító: a link a bolt oldal-azonosítójával készül, nem a Facebook permalink_url-jéből (az bejelentkezve nem nyílik meg)
    { id: '1209022745638820_2001', message: 'Restock Miskolcon', created_time: now, permalink_url: 'https://www.facebook.com/122135367669474905/posts/2001', full_picture: IMG },
    // a debreceni poszt megosztása (a Facebook a megosztásnál más előtaggal adja meg az eredetit)
    { id: 'oldal-misk_2002', message: 'Black Friday a Tavernben!', parent_id: '28942209968814549_1001', created_time: now, permalink_url: 'https://www.facebook.com/tavernmiskolc/posts/2', full_picture: IMG },
  ],
};
const calls = [];
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  const [, id, edge] = u.pathname.split('/');
  calls.push({ id, edge, token: u.searchParams.get('access_token') });
  const send = (json) => res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(json));
  if (edge === 'posts') return send({ data: POSTS[id] || [] });
  // a debreceni oldalnak saját profilképe van, a miskolcinak csak a Facebook sziluettje
  if (edge === 'picture') return send({ data: id === 'oldal-deb' ? { url: PIC, is_silhouette: false, width: 96, height: 96 } : { url: PIC, is_silhouette: true } });
  send({ data: [] });
});
await new Promise(r => server.listen(25873, '127.0.0.1', r));

const b = await browser();
try {
  const p = await page(b, null, 1280, 900);
  await p.goto(`${BASE}/`, { waitUntil: 'networkidle2', timeout: 240000 });
  // a frissen indult fejlesztői szerver az első fordítás után egyszer újratöltheti az oldalt: megvárjuk
  await settle(p);
  // belépés: a képernyőn kívüli kártya rejtve vár; a képernyőre érve felúszik, a képe redőnyként nyílik, utána minden látszik
  const pending = await p.$eval('[data-nagy]', el => getComputedStyle(el).opacity === '0');
  await p.$eval('#hirek', el => el.scrollIntoView({ block: 'start' }));
  await wait(250);
  const mid = await p.$eval('[data-nagy]', el => ({ anims: el.getAnimations({ subtree: true }).map(a => a.animationName || a.transitionProperty).filter(Boolean), clip: getComputedStyle(el.querySelector('[data-db]')).clipPath }));
  ok(pending && mid.anims.some(n => n.endsWith('postShutterSide')) && mid.anims.some(n => n.endsWith('postRise')) && mid.clip !== 'none', `a poszt a képernyőre érve animálva jelenik meg (${mid.anims.map(n => n.split('__').pop()).join(', ')})`);
  await wait(2200);
  const done = await p.$eval('[data-nagy]', el => ({ op: getComputedStyle(el).opacity, left: el.getAnimations({ subtree: true }).length, img: getComputedStyle(el.querySelector('[data-db] img')).transform }));
  ok(done.op === '1' && done.left === 0 && done.img === 'none', `a végén minden a helyén, nem marad rajta animáció (${JSON.stringify(done)})`);
  const cards = await p.$$eval('#hirek [data-poszt="facebook"]', els => els.map(el => ({
    who: el.querySelector('b')?.textContent,
    text: el.textContent,
    avatar: el.querySelector('[data-profilkep]')?.getAttribute('src') || null,
    loaded: (() => { const i = el.querySelector('[data-profilkep]'); return !!i && i.complete && i.naturalWidth > 0; })(),
    pics: el.querySelectorAll('img:not([data-profilkep])').length,
    href: el.querySelector('a')?.getAttribute('href') || null,
  })));
  const deb = cards.find(c => c.who === 'Tavern Debrecen' && /Black Friday/.test(c.text));
  const misk = cards.find(c => c.who === 'Tavern Miskolc');
  ok(cards.length === 3 && /Black Friday/.test(deb?.text || '') && /Restock/.test(misk?.text || ''), `a két bolt posztja a saját nevével (${cards.map(c => c.who).join(', ')})`);
  ok(cards.filter(c => /Black Friday/.test(c.text)).length === 1 && /Black Friday/.test(deb?.text || ''), 'a megosztott poszt csak egyszer, az eredeti bolt nevével');
  const order = await p.evaluate(() => { const l = document.querySelector('[data-facebook-linkek]'); const g = document.querySelector('#hirek [data-poszt]'); return { before: !!(l.compareDocumentPosition(g) & Node.DOCUMENT_POSITION_FOLLOWING), n: l.querySelectorAll('a').length, h: Math.min(...[...l.querySelectorAll('a')].map(a => a.getBoundingClientRect().height)) }; });
  ok(order.before && order.n === 3 && order.h >= 44, `a három Facebook-gomb a posztok fölött, legalább 44 px (${order.n} db, ${Math.round(order.h)} px)`);
  ok(deb?.avatar?.startsWith('data:image/svg') && deb.loaded, 'a debreceni kártyán az oldal profilképe');
  ok(misk && !misk.avatar && /^M/.test(misk.text.trim()), 'sziluettnél marad a bolt betűje');
  ok(deb?.pics === 1 && misk?.pics === 1, 'a poszt képe is megvan');
  ok(misk?.href === 'https://www.facebook.com/permalink.php?story_fbid=2001&id=1209022745638820', `a poszt linkje a bolt oldal-azonosítójával (${misk?.href})`);
  ok(calls.some(c => c.id === 'oldal-deb' && c.edge === 'picture' && c.token === 'deb-token') && calls.some(c => c.id === 'oldal-misk' && c.edge === 'posts' && c.token === 'misk-token'), 'minden oldal a saját tokenjével kérdez');
  const box = await p.$eval('#hirek [data-profilkep]', i => { const r = i.getBoundingClientRect(); const a = i.parentElement.getBoundingClientRect(); return { w: r.width, h: r.height, aw: a.width, ah: a.height, radius: getComputedStyle(i.parentElement).borderRadius }; });
  ok(Math.round(box.w) === Math.round(box.aw) && Math.round(box.h) === Math.round(box.ah) && box.radius === '50%', `a profilkép kitölti a kerek helyet (${Math.round(box.w)}×${Math.round(box.h)})`);
  const longCard = await p.evaluateHandle(() => [...document.querySelectorAll('#hirek [data-poszt="facebook"]')].find(el => /Store Tournament/.test(el.textContent)));
  const closed = await longCard.evaluate(el => {
    const t = el.querySelector('[data-poszt-szoveg]'); const btn = el.querySelector('[data-tovabb]');
    const link = t.querySelector('a');
    const lh = parseFloat(getComputedStyle(t).lineHeight);
    return { h: t.getBoundingClientRect().height, lh, clip: getComputedStyle(t).webkitLineClamp, tags: !!el.querySelector('[data-hashtagek]'), hashInText: /#OPTCG/.test(t.textContent), paras: t.querySelectorAll('p').length, label: btn?.textContent, exp: btn?.getAttribute('aria-expanded'), ctl: btn?.getAttribute('aria-controls') === t.id, btnH: btn?.getBoundingClientRect().height, linkText: link?.textContent, linkHref: link?.getAttribute('href') };
  });
  ok(closed.label === 'Tovább olvasom' && closed.exp === 'false' && closed.ctl && closed.btnH >= 44, `hosszú poszt: „Tovább olvasom” gomb, aria-expanded=false, legalább 44 px (${JSON.stringify({ l: closed.label, e: closed.exp, h: Math.round(closed.btnH) })})`);
  ok(closed.h <= closed.lh * 4.6 && closed.clip !== 'none', `összecsukva legfeljebb 4 sor (${Math.round(closed.h)} px, sor ${closed.lh} px, clamp ${closed.clip})`);
  ok(!closed.tags && !closed.hashInText, 'összecsukva nincs hashtag-blokk');
  ok(closed.paras === 4, `a többszörös üres sorokból egy-egy bekezdéshatár lesz (${closed.paras} bekezdés)`);
  ok(closed.linkText === 'bandai-tcg-plus.com/…' && closed.linkHref === 'https://www.bandai-tcg-plus.com/event/123456789?lang=hu&utm_source=facebook', `a link rövid felirattal, a teljes címre mutat (${closed.linkText} → ${closed.linkHref})`);
  await longCard.evaluate(el => el.querySelector('[data-tovabb]').click());
  await wait(100);
  const opened = await longCard.evaluate(el => { const t = el.querySelector('[data-poszt-szoveg]'); const btn = el.querySelector('[data-tovabb]'); return { h: t.getBoundingClientRect().height, label: btn.textContent, exp: btn.getAttribute('aria-expanded'), tags: el.querySelector('[data-hashtagek]')?.textContent || '' }; });
  ok(opened.label === 'Kevesebb' && opened.exp === 'true' && opened.h > closed.h + closed.lh && /#OPTCG/.test(opened.tags), `kinyitva a teljes szöveg a hashtagekkel, a gomb „Kevesebb” (${Math.round(opened.h)} px)`);
  await longCard.evaluate(el => el.querySelector('[data-tovabb]').click());
  await wait(100);
  const again = await longCard.evaluate(el => ({ exp: el.querySelector('[data-tovabb]').getAttribute('aria-expanded'), h: el.querySelector('[data-poszt-szoveg]').getBoundingClientRect().height }));
  ok(again.exp === 'false' && Math.abs(again.h - closed.h) < 2, 'a „Kevesebb” visszacsukja');
  const short = await p.evaluate(() => [...document.querySelectorAll('#hirek [data-poszt="facebook"]')].filter(el => /Black Friday|Restock/.test(el.textContent)).map(el => !!el.querySelector('[data-tovabb]')));
  ok(short.every(x => !x), 'rövid posztnál nincs „Tovább olvasom”');
  await p.$eval('#hirek [data-poszt]', el => el.scrollIntoView({ block: 'center' }));
  await wait(400);
  await p.screenshot({ path: `${SHOTS}weblap-facebook-posztok.jpg`, quality: 60 });
  console.log('  böngészőhibák:', p.errs.join(' | ') || 'nincs');

  // a képtovábbító (/api/fb-kep): csak a Meta képszervereiről, https-en; más címet nem kér le (SSRF ellen)
  const proxy = async (u) => (await fetch(`${BASE}/api/fb-kep?u=${encodeURIComponent(u)}`)).status;
  const st = await Promise.all(['https://evil.com/kep.jpg', 'http://scontent.xx.fbcdn.net/kep.jpg', 'https://fbcdn.net.evil.com/kep.jpg', 'http://127.0.0.1:25873/oldal-deb/posts', 'https://user:pw@scontent.xx.fbcdn.net/k.jpg'].map(proxy));
  ok(st.every(s => s === 400), `a képtovábbító idegen címet nem kér le (${st.join(', ')})`);
  ok((await fetch(`${BASE}/api/fb-kep`)).status === 400, 'cím nélkül 400');

  // csökkentett mozgásnál nincs belépő animáció, minden rögtön látszik
  const m = await page(b, null, 390, 844);
  await m.goto(`${BASE}/`, { waitUntil: 'networkidle2', timeout: 240000 });
  await m.$eval('#hirek', el => el.scrollIntoView({ block: 'start' }));
  await wait(300);
  const over = await m.evaluate(() => ({ sw: document.documentElement.scrollWidth, wide: [...document.querySelectorAll('#hirek *')].filter(el => el.getBoundingClientRect().right > innerWidth + 1).length }));
  ok(over.sw <= 390 && over.wide === 0, `telefonon (390 px) semmi nem lóg ki a Hírekből (${JSON.stringify(over)})`);

  const r = await page(b, null, 1280, 900);
  await r.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await r.goto(`${BASE}/`, { waitUntil: 'networkidle2', timeout: 240000 });
  await r.$eval('#hirek', el => el.scrollIntoView({ block: 'start' }));
  await wait(150);
  const still = await r.$eval('[data-nagy]', el => ({ op: getComputedStyle(el).opacity, anims: el.getAnimations({ subtree: true }).length }));
  ok(still.op === '1' && still.anims === 0, `csökkentett mozgásnál rögtön látszik, animáció nélkül (${JSON.stringify(still)})`);
} finally {
  await b.close(); server.close(); summary();
}
