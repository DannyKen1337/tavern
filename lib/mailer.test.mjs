// SMTP-s küldés (átmeneti megoldás a Resend előtt): egy kis helyi, hamis SMTP-szerver fogadja a levelet, és ellenőrizzük,
// hogy kiment-e, jó-e a feladó, a címzett, a tárgy és a válaszcím; hibás jelszónál érthető hibát ad.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';

const received = [];
let server;
let port;

// Minimális SMTP-szerver: EHLO, AUTH PLAIN/LOGIN, MAIL, RCPT, DATA. A "rossz" jelszót elutasítja.
before(async () => {
  server = net.createServer((sock) => {
    let data = false; let buf = ''; let mail = { rcpt: [] }; let authStep = 0;
    const say = (l) => sock.write(`${l}\r\n`);
    say('220 teszt ESMTP');
    sock.on('data', (chunk) => {
      buf += chunk.toString();
      let i;
      while ((i = buf.indexOf('\r\n')) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 2);
        if (data) {
          if (line === '.') { data = false; received.push(mail); mail = { rcpt: [] }; say('250 OK'); } else mail.body = `${mail.body || ''}${line}\n`;
          continue;
        }
        if (authStep === 1) { authStep = 2; say('334 UGFzc3dvcmQ6'); continue; }
        if (authStep === 2) { authStep = 0; say(Buffer.from(line, 'base64').toString() === 'rossz' ? '535 Hibás jelszó' : '235 OK'); continue; }
        const cmd = line.slice(0, 4).toUpperCase();
        if (cmd === 'EHLO') { sock.write('250-teszt\r\n250 AUTH PLAIN LOGIN\r\n'); }
        else if (cmd === 'AUTH') {
          if (/^AUTH PLAIN /i.test(line)) say(Buffer.from(line.slice(11), 'base64').toString().split('\0')[2] === 'rossz' ? '535 Hibás jelszó' : '235 OK');
          else { authStep = 1; say('334 VXNlcm5hbWU6'); }
        }
        else if (cmd === 'MAIL') { mail.from = line; say('250 OK'); }
        else if (cmd === 'RCPT') { mail.rcpt.push(line); say('250 OK'); }
        else if (cmd === 'DATA') { data = true; say('354 Mehet'); }
        else if (cmd === 'QUIT') { say('221 Viszlát'); sock.end(); }
        else say('250 OK');
      }
    });
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  port = server.address().port;
});
after(() => server.close());

const setEnv = (pass) => Object.assign(process.env, {
  SMTP_HOST: '127.0.0.1', SMTP_PORT: String(port), SMTP_USER: 'taverncalendar@gmail.com', SMTP_PASS: pass, SMTP_INSECURE_TEST: '1',
  RESEND_API_KEY: '', MAIL_FROM: '',
});

test('SMTP beállítva: a levél kimegy a postafiókból', async () => {
  setEnv('jo-jelszo');
  const { isMailConfigured, sendMail } = await import('./mailer.js');
  assert.equal(isMailConfigured(), true);
  await sendMail({ to: 'jatekos@example.com', subject: 'Sikeres jelentkezés', html: '<p>Szia!</p>', text: 'Szia!', replyTo: 'valasz@example.com' });
  assert.equal(received.length, 1);
  const m = received[0];
  assert.match(m.from, /taverncalendar@gmail\.com/);
  assert.match(m.rcpt[0], /jatekos@example\.com/);
  assert.match(m.body, /^From: =\?UTF-8\?Q\?Tavern_Napt=C3=A1r\?= <taverncalendar@gmail\.com>/m); // „Tavern Naptár” kódolva
  assert.match(m.body, /Reply-To: valasz@example\.com/i);
  assert.match(m.body, /^Subject: =\?UTF-8\?Q\?Sikeres_jelentkez=C3=A9s\?=/m);
});

test('hibás jelszó: érthető hiba, és utána újra próbálkozik', async () => {
  setEnv('rossz');
  const mod = await import(`./mailer.js?v=${Date.now()}`); // új példány, friss kapcsolattal
  await assert.rejects(() => mod.sendMail({ to: 'a@example.com', subject: 'x', html: 'x' }), /E-mail küldés sikertelen \((535|EAUTH)\)/);
  process.env.SMTP_PASS = 'jo-jelszo';
  await mod.sendMail({ to: 'b@example.com', subject: 'y', html: 'y' });
  assert.match(received.at(-1).rcpt[0], /b@example\.com/);
});

test('két postafiók: a versenyek levele a saját címéről megy, beállítás nélkül az alapról', async () => {
  setEnv('jo-jelszo');
  const { sendMail, mailAccounts, imapConfig } = await import('./mailer.js');
  received.length = 0;
  await sendMail({ to: 'a@example.com', subject: 'Jelentkezés', html: '<p>x</p>', account: 'op' });
  assert.match(received[0].from, /taverncalendar@gmail\.com/, 'nincs második postafiók: az alapról');
  assert.deepEqual(mailAccounts(), ['info']);
  assert.equal(imapConfig('op'), null);
  Object.assign(process.env, { SMTP_OP_USER: 'organized.play@tavern.hu', SMTP_OP_PASS: 'masik', IMAP_HOST: 'mail.example.com' });
  try {
    await sendMail({ to: 'a@example.com', subject: 'Jelentkezés', html: '<p>x</p>', account: 'op' });
    await sendMail({ to: 'b@example.com', subject: 'Előrendelés', html: '<p>x</p>' });
    assert.match(received[1].from, /organized\.play@tavern\.hu/);
    assert.match(received[2].from, /taverncalendar@gmail\.com/);
    assert.match(received[1].body, /Tavern Organized Play/);
    assert.deepEqual(mailAccounts(), ['info', 'op']);
    assert.equal(imapConfig('op').user, 'organized.play@tavern.hu');
    assert.equal(imapConfig('op').pass, 'masik');
    assert.equal(imapConfig('op').host, 'mail.example.com');
  } finally { delete process.env.SMTP_OP_USER; delete process.env.SMTP_OP_PASS; delete process.env.IMAP_HOST; }
});

test('semmi nincs beállítva: nincs e-mail', async () => {
  Object.assign(process.env, { SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '', RESEND_API_KEY: '', MAIL_FROM: '' });
  const { isMailConfigured } = await import('./mailer.js');
  assert.equal(isMailConfigured(), false);
});

test('az info@ jelszava előre beírható: csak az SMTP_INFO_USER-rel együtt lép a Gmail helyére', async () => {
  const { infoLogin, mailAccount } = await import('./mailer.js');
  const gmail = { SMTP_USER: 'tavern.naptar@gmail.com', SMTP_PASS: 'gmail' };
  assert.deepEqual(infoLogin({ ...gmail, SMTP_INFO_PASS: 'info' }), { user: 'tavern.naptar@gmail.com', pass: 'gmail' }, 'csak a jelszó: marad a Gmail');
  assert.deepEqual(infoLogin({ ...gmail, SMTP_INFO_USER: 'info@tavern.hu', SMTP_INFO_PASS: 'info' }), { user: 'info@tavern.hu', pass: 'info' });
  const old = { ...process.env };
  Object.assign(process.env, { SMTP_HOST: 'mail.dtank.hu', SMTP_USER: 'tavern.naptar@gmail.com', SMTP_PASS: 'gmail', SMTP_INFO_USER: 'info@tavern.hu', SMTP_INFO_PASS: 'info', MAIL_FROM: '' });
  try {
    const acc = mailAccount();
    assert.equal(acc.user, 'info@tavern.hu');
    assert.equal(acc.pass, 'info');
    assert.match(acc.from, /<info@tavern\.hu>$/);
  } finally {
    for (const k of ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'SMTP_INFO_USER', 'SMTP_INFO_PASS', 'MAIL_FROM']) { if (old[k] === undefined) delete process.env[k]; else process.env[k] = old[k]; }
  }
});

test('átállás után a régi Gmail-fiók 30 napig csak olvasásra: a postafiókok között, de levél nem megy belőle', async () => {
  const { legacyOn, mailAccounts, mailAccount, imapConfig } = await import('./mailer.js');
  const keys = ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'SMTP_INFO_USER', 'SMTP_INFO_PASS', 'SMTP_OP_USER', 'SMTP_OP_PASS', 'IMAP_HOST', 'TEST_ENV', 'RESEND_API_KEY'];
  const old = Object.fromEntries(keys.map(k => [k, process.env[k]]));
  try {
    for (const k of keys) delete process.env[k];
    Object.assign(process.env, { SMTP_HOST: 'mail.dtank.hu', IMAP_HOST: 'mail.dtank.hu', SMTP_USER: 'tavern.naptar@gmail.com', SMTP_PASS: 'gmail',
      SMTP_INFO_USER: 'info@tavern.hu', SMTP_INFO_PASS: 'info', SMTP_OP_USER: 'organized.play@tavern.hu', SMTP_OP_PASS: 'op' });
    assert.equal(legacyOn(), true);
    assert.deepEqual(mailAccounts(), ['info', 'op', 'gmail']);
    assert.deepEqual(imapConfig('gmail'), { host: 'imap.gmail.com', port: 993, user: 'tavern.naptar@gmail.com', pass: 'gmail' }, 'a Gmailt a saját szerverén olvassa');
    assert.equal(imapConfig('info').host, 'mail.dtank.hu');
    assert.equal(imapConfig('info').user, 'info@tavern.hu');
    assert.equal(mailAccount('gmail').user, 'tavern.naptar@gmail.com');
    // a Gmail-adatok törlése után (30 nap) magától kimarad
    delete process.env.SMTP_USER; delete process.env.SMTP_PASS;
    assert.equal(legacyOn(), false);
    assert.deepEqual(mailAccounts(), ['info', 'op']);
    assert.equal(imapConfig('gmail'), null);
    // átállás előtt (csak a Gmail): nincs külön régi fiók
    for (const k of keys) delete process.env[k];
    Object.assign(process.env, { SMTP_HOST: 'smtp.gmail.com', SMTP_USER: 'tavern.naptar@gmail.com', SMTP_PASS: 'gmail', SMTP_INFO_PASS: 'info' });
    assert.equal(legacyOn(), false);
    assert.deepEqual(mailAccounts(), ['info']);
    assert.equal(imapConfig('info').user, 'tavern.naptar@gmail.com');
  } finally {
    for (const [k, v] of Object.entries(old)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
});

test('saját postafiók: az ide küldött levél nem kerül az elküldöttek közé (isOwnMailbox)', async () => {
  const { isOwnMailbox } = await import('./mailer.js');
  const env = { SMTP_USER: 'tavern.naptar@gmail.com', SMTP_INFO_USER: 'info@tavern.hu', SMTP_OP_USER: 'organized.play@tavern.hu', MAIL_FROM: '"Tavern" <info@tavern.hu>' };
  for (const to of ['info@tavern.hu', 'Info@Tavern.hu', 'organized.play+proba@tavern.hu', 'tavern.naptar@gmail.com', 'Tavern <info@tavern.hu>']) assert.equal(isOwnMailbox(to, env), true, to);
  for (const to of ['ash@pelda.hu', 'info@pelda.hu', '', null]) assert.equal(isOwnMailbox(to, env), false, String(to));
});
