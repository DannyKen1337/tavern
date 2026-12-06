// Elküldött levelek és spamjelölés a Beérkezett levelek oldalon (2026-12-06, a felhasználó kérése).
// A rendszer kimenő levelei az „Elküldött” fülön látszanak (a személyes linkek nélkül), csak a „Beérkezett levelek”
// joggal; a DTank „***SPAM***” jelölésű levele „Spam?” címkét kap, és nem számít újnak.
import { openDb, token, browser, page, ok, summary, wait, SHOTS, BASE } from './lib.mjs';
import { startSmtp } from './fake-smtp.mjs';

const { client, db } = await openDb();
const inDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv-SE'); };
const ids = (await db.collection('users').insertMany([
  { username: 'Tulaj', email: 'o@x.hu', password: 'x', role: 'owner', lastSeenChangelog: '9999' },
  { username: 'Sima', email: 's@x.hu', password: 'x', role: 'admin', features: [], lastSeenChangelog: '9999' },
])).insertedIds;
const tok = { owner: await token(ids[0], 'Tulaj', 'owner'), plain: await token(ids[1], 'Sima', 'admin') };
const ev = String((await db.collection('tournaments').insertOne({ name: 'Elküldött Kupa', date: `${inDays(3)}T18:00`, category: 'Pokémon TCG', store: 'debrecen', max_players: 16, current_players: 0, is_open: true, createdAt: new Date() })).insertedId);
const smtp = await startSmtp();
const post = (path, body, cookie) => fetch(`${BASE}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(cookie && { Cookie: `tavern_session=${cookie}` }) }, body: JSON.stringify(body) }).then(async r => ({ status: r.status, data: await r.json().catch(() => ({})) }));
const get = (path, cookie) => fetch(`${BASE}${path}`, { headers: { Cookie: `tavern_session=${cookie}` } }).then(async r => ({ status: r.status, data: await r.json().catch(() => ({})) }));
const waitFor = async (fn) => { for (let i = 0; i < 50; i++) { const v = await fn(); if (v) return v; await wait(200); } return null; };

const b = await browser();
try {
  // --- kimenő levelek: jelentkezés (leiratkozó linkkel) és kérdés a weboldalról ---
  ok((await post('/api/actions', { actionType: 'JOIN_TOURNAMENT', payload: { tournamentId: ev, username: 'Ash', name: 'Kovács Ádám', email: 'ash@pelda.hu' } })).status === 200, 'jelentkezés');
  ok((await post('/api/preorders/contact', { name: 'Kérdező Kata', email: 'kata@pelda.hu', message: 'Mikor jön az új doboz?', source: 'weboldal' })).status === 200, 'kérdés a weboldalról');
  const joinMail = await waitFor(async () => (await smtp.mails()).find(m => /Jelentkezés: Elküldött Kupa/.test(m.subject)));
  ok(!!joinMail, 'a jelentkezési levél kiment');
  const saved = await waitFor(async () => { const n = await db.collection('sent_mails').countDocuments(); return n >= 1 ? n : null; });
  ok(saved >= 1, `a kimenő levél másolata elmentve (${saved})`);
  const join = await db.collection('sent_mails').findOne({ subject: /Jelentkezés: Elküldött Kupa/ });
  // ebben a körben egy postafiók van (bolt@teszt.hu): a versenyek levele is arról megy
  ok(join && join.to === 'ash@pelda.hu' && join.from === 'bolt@teszt.hu' && join.account === 'info' && !join.fromName, `a jelentkezési levél adatai: címzett, a küldő postafiók, automatikus (${join?.to}, ${join?.account}, ${join?.from})`);
  ok(join && !/token=/.test(join.text) && /\[személyes link\]/.test(join.text), 'a leiratkozó link (token) nincs a másolatban');
  const t = await db.collection('tournaments').findOne({ name: 'Elküldött Kupa' });
  ok(join?.expireAt && join.expireAt.getTime() === new Date(t.date).getTime() + 14 * 86400000, `a visszaigazolás az esemény után 2 héttel törlődik (${join?.expireAt?.toISOString?.()})`);
  // az „Írj nekünk” kérdését a rendszer a saját postafiókjába küldi: az a Beérkezett levelek közé kerül, nem az elküldöttek közé
  ok(!!(await waitFor(async () => (await smtp.mails()).find(m => /Üzenet a weboldalról/.test(m.subject)))), 'a weboldal kérdése kiment a bolt postafiókjába');
  ok(!(await db.collection('sent_mails').findOne({ subject: /Üzenet a weboldalról/ })), 'a saját postafiókba küldött kérdés nincs az elküldöttek között');
  // a 12 hónapos törlés: TTL index (lib/mongodb.js); itt nem ellenőrizhető, mert a tesztkeret tesztenként üríti az adatbázist

  // --- jogosultság ---
  // a 2026-12-06 előtt elmentett, saját postafiókba küldött levél sem látszik a listában
  await db.collection('sent_mails').insertOne({ at: new Date(), to: 'bolt@teszt.hu', subject: 'Régi kérdés a weboldalról', text: 'x', from: 'bolt@teszt.hu', fromName: null, account: 'info' });
  ok((await get('/api/inbox?elkuldott=1', tok.plain)).status === 403, 'a „Beérkezett levelek” jog nélkül nem látható');
  const list = await get('/api/inbox?elkuldott=1', tok.owner);
  ok(list.status === 200 && list.data.mails.length >= 1 && list.data.mails.some(m => m.to === 'ash@pelda.hu'), 'a tulajdonos látja a listát');
  ok(!list.data.mails.some(m => m.subject === 'Régi kérdés a weboldalról'), 'a régi, saját postafiókba küldött levél nem látszik');
  const one = await get(`/api/inbox?elkuldott=1&id=${list.data.mails.find(m => m.to === 'ash@pelda.hu').id}`, tok.owner);
  ok(one.status === 200 && /Elküldött Kupa/.test(one.data.mail.text), 'egy levél teljes szövege');
  ok((await get('/api/inbox?elkuldott=1&id=nincsilyen', tok.owner)).status === 404, 'hibás azonosítóra 404');

  // --- spam a beérkezettek között ---
  await db.collection('inbox_mails').insertMany([
    { _id: '<spam1@teszt>', uid: 1, from: { name: 'Nyeremény', address: 'nyer@spam.example' }, to: [{ address: 'info@teszt.hu' }], subject: '***SPAM*** Ön nyert!', spam: true, date: new Date(), storedAt: new Date(), text: 'Kattintson ide.' },
    { _id: '<jo1@teszt>', uid: 2, from: { name: 'Vevő Vera', address: 'vera@pelda.hu' }, to: [{ address: 'info@teszt.hu' }], subject: 'Kérdés a dobozról', date: new Date(Date.now() - 60000), storedAt: new Date(), text: 'Szia!' },
  ]);
  const inbox = await get('/api/inbox', tok.owner);
  const sp = inbox.data.mails.find(m => m.id === '<spam1@teszt>'), good = inbox.data.mails.find(m => m.id === '<jo1@teszt>');
  ok(sp?.spam === true && sp.unread === false && good?.unread === true && !good.spam, 'a spam jelölve, és nem számít újnak (a jó levél igen)');

  // --- a felületen ---
  for (const [w, h] of [[1280, 900], [402, 874]]) {
    const p = await page(b, tok.owner, w, h);
    await p.goto(`${BASE}/admin/levelek`, { waitUntil: 'networkidle2', timeout: 240000 });
    await p.waitForSelector('[data-level]', { timeout: 60000 });
    ok(await p.$eval('[data-level="<spam1@teszt>"]', el => !!el.querySelector('[data-spam]') && /Spam\?/.test(el.textContent)), `${w} px: a spam „Spam?” címkével`);
    ok(await p.$eval('[data-level="<spam1@teszt>"]', el => !el.querySelector('[data-uj-level]')), `${w} px: a spam nem kap „új” pöttyöt`);
    await p.evaluate(() => [...document.querySelectorAll('[data-mappa] label, [data-mappa] .ant-segmented-item')].find(x => x.textContent.trim() === 'Elküldött').click());
    await p.waitForSelector('[data-elkuldott]', { timeout: 15000 });
    ok(await p.waitForFunction(() => location.search.includes('mappa=elkuldott'), { timeout: 5000 }).then(() => true, () => false), `${w} px: az „Elküldött” fül címe megosztható (?mappa=elkuldott)`);
    await wait(500);
    const seg = await p.evaluate(() => { const it = document.querySelector('[data-mappa] .ant-segmented-item-selected'); const lab = it?.querySelector('.ant-segmented-item-label') || it; return { color: getComputedStyle(lab).color, bg: getComputedStyle(it).backgroundColor, text: it?.textContent }; });
    const lum = (c) => { const [r, g, bb] = (c.match(/\d+(\.\d+)?/g) || [0, 0, 0]).slice(0, 3).map(Number).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * bb; };
    const contrast = (a, c) => { const [x, y] = [lum(a), lum(c)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
    ok(seg.text === 'Elküldött' && contrast(seg.color, seg.bg) >= 4.5, `${w} px: a kiválasztott fül felirata olvasható (${seg.color} a ${seg.bg} háttéren, kontraszt ${contrast(seg.color, seg.bg).toFixed(1)})`);
    const rows = await p.$$eval('[data-elkuldott]', els => els.map(e => e.textContent));
    ok(rows.some(t => /ash@pelda\.hu/.test(t) && /Jelentkezés: Elküldött Kupa/.test(t)), `${w} px: a listában a címzett és a tárgy`);
    await p.evaluate(() => [...document.querySelectorAll('[data-elkuldott]')].find(e => /ash@pelda\.hu/.test(e.textContent)).click());
    await p.waitForFunction(() => /Elküldött Kupa/.test(document.querySelector('[data-levelszoveg]')?.textContent || ''), { timeout: 15000 });
    const v = await p.evaluate(() => ({ text: document.querySelector('[data-levelnezet]').innerText, reply: !!document.querySelector('[data-valasz]'), note: !!document.querySelector('[data-elkuldott-megjegyzes]') }));
    ok(/Címzett: ash@pelda\.hu/.test(v.text) && /automatikus levél/.test(v.text) && !v.reply && v.note, `${w} px: a megnyitott levél: címzett, automatikus, válaszmező nélkül, a linkekről megjegyzés`);
    ok(!/token=/.test(v.text), `${w} px: a személyes link nem látszik`);
    ok((await p.evaluate(() => document.documentElement.scrollWidth)) === w, `${w} px: nincs vízszintes görgetés`);
    await p.screenshot({ path: `${SHOTS}levelek-elkuldott-${w}.jpg`, quality: 70 });
    console.log('  böngészőhibák:', p.errs.join(' | ') || 'nincs');
    await p.close();
  }
} finally {
  await b.close();
  await smtp.close?.();
  await client.close();
}
summary();
