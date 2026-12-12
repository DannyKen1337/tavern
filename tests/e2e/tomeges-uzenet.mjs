// Tömeges üzenet egy esemény résztvevőinek (lib/eventBulk.js, a felhasználó kérése, 2026-12-12): jogok, a mentők listája
// (név az 1. szinttől, e-mail-cím csak a 2. szinten), csoportonkénti szám, a csatornák alapból üresek, sablon, élő előnézet,
// megerősítés, kiküldés (külön levél mindenkinek, a jelentkezőnek a lemondó linkjével, a küldő aláírásával), dupla küldés
// nélkül, napi 3 üzenet, előzmény, napló; a „Felszabadult egy hely” sablon a várólistát és a mentőket jelöli.
// Hamis SMTP-szerverrel (levelezős kör).
import { openDb, token, browser, page, ok, summary, wait, SHOTS, BASE } from './lib.mjs';
import { startSmtp } from './fake-smtp.mjs';

const { client, db } = await openDb();
const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv-SE'); };
const ids = (await db.collection('users').insertMany([
  { username: 'BulkTulaj', fullName: 'Tömeges Tamás', email: 'bt@pelda.hu', password: 'x', role: 'owner', lastSeenChangelog: '9999' },
  { username: 'BulkSzerv', fullName: 'Szervező Szonja', email: 'bs@pelda.hu', password: 'x', role: 'admin', features: ['personalBasic'], allowedCategories: ['Pokémon TCG'], allowedStores: ['debrecen'], lastSeenChangelog: '9999' },
  { username: 'BulkMas', email: 'bm@pelda.hu', password: 'x', role: 'admin', features: ['personalBasic'], allowedCategories: ['Magic: The Gathering'], lastSeenChangelog: '9999' },
])).insertedIds;
const tok = { owner: await token(ids[0], 'BulkTulaj', 'owner'), org: await token(ids[1], 'BulkSzerv', 'admin'), other: await token(ids[2], 'BulkMas', 'admin') };
const ev = String((await db.collection('tournaments').insertOne({ name: 'Tömeges kupa', date: `${day(2)}T17:00`, category: 'Pokémon TCG', store: 'debrecen', max_players: 2, current_players: 2, queue_count: 1, is_open: true, createdAt: new Date() })).insertedId);
const empty = String((await db.collection('tournaments').insertOne({ name: 'Üres kupa', date: `${day(3)}T17:00`, category: 'Pokémon TCG', store: 'debrecen', max_players: 8, current_players: 0, is_open: true })).insertedId);
await db.collection('registrations').insertMany([
  { tournamentId: ev, tournamentName: 'Tömeges kupa', username: 'Ash', name: 'Kovács Ádám', email: 'ash@pelda.hu', status: 'Aktív', cancelToken: 'a'.repeat(40), date: new Date(Date.now() - 3000) },
  { tournamentId: ev, tournamentName: 'Tömeges kupa', username: 'Misty', name: 'Nagy Bianka', email: 'misty@pelda.hu', status: 'Aktív', cancelToken: 'b'.repeat(40), date: new Date(Date.now() - 2000) },
  { tournamentId: ev, tournamentName: 'Tömeges kupa', username: 'Brock', name: 'Szabó Bence', email: 'brock@pelda.hu', status: 'Várólista', cancelToken: 'c'.repeat(40), date: new Date(Date.now() - 1000) },
]);
const saver = String((await db.collection('player_accounts').insertOne({ nick: 'Mentő Marci', name: 'Mentő Márton', email: 'marci@pelda.hu', createdAt: new Date() })).insertedId);
await db.collection('saved_events').insertOne({ accountId: saver, eventId: ev, at: new Date() });

const api = async (t, body, query = `?event=${ev}`) => {
  const r = await fetch(`${BASE}/api/admin-event-bulk${body ? '' : query}`, { method: body ? 'POST' : 'GET', headers: { ...(t && { Cookie: `tavern_session=${t}` }), ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body) });
  return { status: r.status, data: await r.json().catch(() => ({})) };
};
const smtp = await startSmtp();
const b = await browser();
try {
  // --- jogok és adatok ---
  ok((await api('')).status === 401 && (await api(tok.other)).status === 403, 'belépés nélkül, vagy más játék szervezőjeként nem érhető el');
  const g1 = (await api(tok.org)).data;
  ok(g1.saverCount === 1 && g1.savers[0]?.name === 'Mentő Marci' && !('email' in g1.savers[0]) && !JSON.stringify(g1).includes('marci@pelda.hu'), '1. szint: a mentő neve látszik, az e-mail-címe nem');
  ok(g1.groups.registered === 2 && g1.groups.queue === 1 && g1.groups.saved === 1 && g1.canSend && g1.limit === 3 && g1.today === 0, `csoportonként a létszám (${JSON.stringify(g1.groups)})`);
  ok((await api(tok.owner)).data.savers[0]?.email === 'marci@pelda.hu', '2. szint (tulajdonos): az e-mail-cím is');
  const cnt = async (groups, channels) => (await api(tok.org, { action: 'count', event: ev, groups, channels })).data.total;
  ok(await cnt(['registered', 'queue', 'saved'], []) === 0 && await cnt(['registered', 'queue', 'saved'], ['email']) === 4 && await cnt(['queue', 'saved'], ['email']) === 2, 'a szám a választott csoportok és csatornák szerint');
  const draft = { groups: ['registered'], channels: ['email'], subject: 'Teszt', text: 'Szia!' };
  ok((await api(tok.org, { action: 'send', event: ev, id: crypto.randomUUID(), ...draft, channels: [] })).status === 400, 'csatorna nélkül nem küldhető');
  ok((await api(tok.org, { action: 'send', event: empty, id: crypto.randomUUID(), ...draft })).status === 409, 'ha senki nem kapná meg, nem indul');
  ok((await api(tok.org, { action: 'send', event: ev, id: crypto.randomUUID(), ...draft, channels: ['push'], pushTitle: 'x'.repeat(51), pushBody: 'y' })).status === 400, 'az értesítés címe legfeljebb 50 karakter');

  // --- a felületen: a Jelentkezők ablakból ---
  const p = await page(b, tok.org, 1280, 900);
  await p.goto(`${BASE}/admin`, { waitUntil: 'networkidle2', timeout: 240000 });
  await p.waitForFunction(() => document.body.innerText.includes('Tömeges kupa'), { timeout: 60000 }).catch(() => {});
  await p.evaluate(() => [...document.querySelectorAll('button')].find(x => x.textContent.trim() === 'Jelentkezők')?.click());
  await p.waitForSelector('.ant-modal [data-tomeges-gomb]', { timeout: 20000 }).catch(() => {});
  await p.waitForSelector('.ant-modal [data-mentettek]', { timeout: 10000 }).catch(() => {});
  ok(/Mentették \(1\)/.test(await p.$eval('.ant-modal [data-mentettek]', el => el.innerText).catch(() => '')), 'a Jelentkezők ablakban: Mentették (1)');
  await p.click('.ant-modal [data-tomeges-gomb]');
  await p.waitForSelector('[data-tomeges-ablak] [data-csoport="saved"]', { timeout: 15000 }).catch(() => {});
  await p.waitForFunction(() => /Mentették \(1\)/.test(document.querySelector('[data-tomeges-ablak]')?.innerText || ''), { timeout: 10000 }).catch(() => {});
  const st = await p.evaluate(() => {
    const box = document.querySelector('[data-tomeges-ablak]');
    const checked = (sel) => !!box.querySelector(`${sel} input`)?.checked;
    return { groups: ['registered', 'queue', 'saved'].map(g => checked(`[data-csoport="${g}"]`)), email: checked('[data-csatorna="email"]'), push: checked('[data-csatorna="push"]'), send: box.querySelector('[data-tomeges-kuld]')?.disabled, text: box.innerText };
  });
  ok(st.groups.every(Boolean), 'alapból mindhárom csoport bejelölve');
  ok(!st.email && !st.push && st.send === true, 'a csatornák alapból nincsenek bejelölve, a Küldés tiltva');
  ok(/Jelentkezők \(2\)/.test(st.text) && /Várólista \(1\)/.test(st.text) && /Mentették \(1\)/.test(st.text), 'a csoportok mellett a létszám');
  await p.click('[data-csatorna="email"] input');
  await p.waitForSelector('[data-mezo="subject"]', { timeout: 5000 });
  // sablon: Fontos tudnivaló
  await p.evaluate(() => [...document.querySelectorAll('[data-sablonok] button')].find(x => x.textContent.includes('Fontos tudnivaló'))?.click());
  await wait(300);
  ok((await p.$eval('[data-mezo="subject"]', el => el.value)) === 'Fontos tudnivaló: Tömeges kupa', 'a sablon kitölti a tárgyat');
  await p.click('[data-mezo="text"]');
  await p.keyboard.press('End');
  await p.evaluate(() => { const t = document.querySelector('[data-mezo="text"]'); t.selectionStart = t.selectionEnd = t.value.length; });
  await p.keyboard.type('Hozzatok saját kártyavédőt!');
  await p.waitForFunction(() => /Ennyien kapják meg: 4 fő/.test(document.querySelector('[data-cimzettek]')?.innerText || ''), { timeout: 8000 }).catch(() => {});
  ok(/Ennyien kapják meg: 4 fő/.test(await p.$eval('[data-cimzettek]', el => el.innerText)), 'élő szám: 4 fő kapja meg');
  const prev = await p.$eval('[data-email-elonezet]', el => el.innerText).catch(() => '');
  ok(/Hozzatok saját kártyavédőt!/.test(prev) && /Üdv:\s*Szervező Szonja\s*Tavern/.test(prev), 'az előnézetben a szöveg és a küldő aláírása');
  await p.screenshot({ path: `${SHOTS}tomeges-ablak.jpg`, quality: 60, fullPage: true });
  // sablonváltás a beírt szöveg után: rákérdez
  await p.evaluate(() => [...document.querySelectorAll('[data-sablonok] button')].find(x => x.textContent.includes('Elmarad'))?.click());
  await p.waitForFunction(() => [...document.querySelectorAll('.ant-modal-confirm-title')].some(x => /Lecseréled/.test(x.textContent)), { timeout: 5000 }).catch(() => {});
  ok(await p.evaluate(() => [...document.querySelectorAll('.ant-modal-confirm-title')].some(x => /Lecseréled/.test(x.textContent))), 'a beírt szöveg felülírása előtt rákérdez');
  await p.evaluate(() => [...document.querySelectorAll('.ant-modal-confirm-btns button')].find(x => x.textContent.trim() === 'Mégse')?.click());
  await wait(400);
  ok(/kártyavédőt/.test(await p.$eval('[data-mezo="text"]', el => el.value)), 'Mégse: a szöveg megmaradt');

  // küldés: megerősítés, dupla kattintásra is egy
  await p.click('[data-tomeges-kuld]');
  await p.waitForFunction(() => [...document.querySelectorAll('.ant-modal-confirm-title')].some(x => /Elküldöd 4 főnek/.test(x.textContent)), { timeout: 5000 }).catch(() => {});
  ok(await p.evaluate(() => [...document.querySelectorAll('.ant-modal-confirm-title')].some(x => /Elküldöd 4 főnek/.test(x.textContent))), 'küldés előtt megerősítés a létszámmal');
  await p.evaluate(() => { const btn = [...document.querySelectorAll('.ant-modal-confirm-btns button')].find(x => x.textContent.trim() === 'Elküldöm'); btn?.click(); btn?.click(); });
  let mails = [];
  for (let i = 0; i < 60 && mails.length < 4; i++) { mails = (await smtp.mails()).filter(m => /Fontos tudnivaló: Tömeges kupa/.test(m.subject)); if (mails.length < 4) await wait(250); }
  await wait(800);
  mails = (await smtp.mails()).filter(m => /Fontos tudnivaló: Tömeges kupa/.test(m.subject));
  ok(mails.length === 4, `négy külön levél ment ki, dupla kattintásra sem több (${mails.map(m => m.to).join(' | ')})`);
  const ash = mails.find(m => m.to.includes('ash@pelda.hu'));
  const marci = mails.find(m => m.to.includes('marci@pelda.hu'));
  ok(!!ash && /kártyavédőt/.test(ash.text) && /Üdv:\nSzervező Szonja\nTavern/.test(ash.text) && ash.text.includes(`/leiratkozas?token=${'a'.repeat(40)}`), 'a jelentkező levele: a szöveg, az aláírás és a saját lemondó linkje');
  ok(!!marci && /elmentetted ezt az eseményt/.test(marci.text) && !/leiratkozas/.test(marci.text), 'a mentő levele: miért kapta, lemondó link nélkül');
  ok(mails.every(m => [].concat(m.to).length === 1 && !String(m.to).includes(',')), 'mindenki külön levelet kap (a címek nem látszanak egymásnak)');
  ok((await db.collection('event_bulk_messages').countDocuments({ eventId: ev })) === 1 && (await db.collection('audit_logs').countDocuments({ action: 'TÖMEGES ÜZENET' })) === 1, 'egy küldés, naplózva');
  const doc = await db.collection('event_bulk_messages').findOne({ eventId: ev });
  ok(doc.status === 'done' && doc.counts?.email === 4 && !JSON.stringify(doc.recipients || []).includes('@'), 'a küldés adataiban nincs e-mail-cím');

  // előzmény és napi korlát
  const g2 = (await api(tok.org)).data;
  ok(g2.history.length === 1 && g2.history[0].subject === 'Fontos tudnivaló: Tömeges kupa' && g2.today === 1, 'az előzményben ott az üzenet');
  for (let i = 0; i < 2; i++) ok((await api(tok.org, { action: 'send', event: ev, id: crypto.randomUUID(), ...draft })).status === 200, `a(z) ${i + 2}. üzenet még mehet`);
  ok((await api(tok.org, { action: 'send', event: ev, id: crypto.randomUUID(), ...draft })).status === 429, 'a 4. aznap már nem');

  // --- „Felszabadult egy hely”: a várólistát és a mentőket jelöli (új ablakban, friss állapottal) ---
  await db.collection('event_bulk_messages').deleteMany({ eventId: ev });
  await p.goto(`${BASE}/admin`, { waitUntil: 'networkidle2' });
  await p.waitForFunction(() => document.body.innerText.includes('Tömeges kupa'), { timeout: 60000 }).catch(() => {});
  await p.evaluate(() => [...document.querySelectorAll('button')].find(x => x.textContent.trim() === 'Jelentkezők')?.click());
  await p.waitForSelector('.ant-modal [data-tomeges-gomb]', { timeout: 60000 }).catch(() => {});
  // a kattintás a betöltés vége előtt elveszhet: addig nyomja, amíg az ablak megnyílik
  await p.waitForFunction(() => {
    if (document.querySelector('[data-tomeges-ablak]')) return true;
    document.querySelector('.ant-modal [data-tomeges-gomb]')?.click();
    return false;
  }, { timeout: 60000, polling: 1500 }).catch(() => {});
  // terhelés alatt (párhuzamos futás) az ablak és a csoportok lassabban jönnek: a sablon gombját addig nyomja, amíg átáll
  await p.waitForSelector('[data-tomeges-ablak] [data-csatorna="push"] input', { timeout: 60000 }).catch(() => {});
  await p.waitForFunction(() => {
    const btn = [...document.querySelectorAll('[data-tomeges-ablak] [data-sablonok] button')].find(x => x.textContent.includes('Felszabadult'));
    if (btn && btn.getAttribute('aria-pressed') !== 'true') btn.click();
    return btn?.getAttribute('aria-pressed') === 'true' && !document.querySelector('[data-tomeges-ablak] [data-csoport="registered"] input')?.checked;
  }, { timeout: 30000, polling: 500 }).catch(() => {});
  ok(await p.evaluate(() => { const c = (g) => !!document.querySelector(`[data-tomeges-ablak] [data-csoport="${g}"] input`)?.checked; return !c('registered') && c('queue') && c('saved'); }), 'a „Felszabadult egy hely” a várólistát és a mentőket jelöli');
  await p.click('[data-csatorna="push"] input');
  await wait(200);
  const pushPrev = await p.$eval('[data-push-elonezet]', el => el.innerText).catch(() => '');
  ok(/Szabad hely: Tömeges kupa/.test(pushPrev), 'a telefonos értesítés előnézete');
  ok(p.errs.length === 0, `nincs hiba az oldalon (${p.errs.slice(0, 2).join(' | ')})`);
} finally {
  await smtp.close?.();
  await b.close();
  await client.close();
}
summary();
